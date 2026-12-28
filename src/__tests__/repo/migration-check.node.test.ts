import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(".github/scripts/migration-check.mjs");
const BASE = 'CREATE TABLE "thing" ("id" TEXT NOT NULL PRIMARY KEY, "note" TEXT);';
const ROW = `INSERT INTO "thing" VALUES ('one', NULL);`;
const ADD = 'ALTER TABLE "thing" ADD COLUMN "a" TEXT;';
const DROP = 'ALTER TABLE "thing" DROP COLUMN "a";';
const LINKED =
  'CREATE TABLE "part" ("id" TEXT PRIMARY KEY, "of" TEXT REFERENCES "thing" ON DELETE CASCADE);';
const MORE = `ALTER TABLE "thing" ADD CONSTRAINT "c" CHECK ("id" <> ''); CREATE TYPE "k" AS ENUM ('v');
  CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';
  CREATE TRIGGER "t" BEFORE INSERT ON "thing" FOR EACH ROW EXECUTE FUNCTION f();`;
const LINK = "a link to 0_init";

jest.setTimeout(60_000);

const wrap = (sql: string): string => `BEGIN;\nSET LOCAL lock_timeout = '3s';\n${sql}\nCOMMIT;\n`;

interface Change {
  up: string;
  down?: string;
  rows?: string;
}

function made(changes: Change[], rows = ROW, baseline = true): string {
  const dir = mkdtempSync(path.join(tmpdir(), "migrations-"));
  const put = (name: string, text: string): void => {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  };
  put("prisma/migrations/migration_lock.toml", "");
  if (baseline) {
    put("prisma/migrations/0_init/migration.sql", BASE);
    put("prisma/migrations/0_init/BASELINE.md", "Made up.");
    put("prisma/made-up-data/0_init.sql", rows);
  }
  changes.forEach((change, index) => {
    const name = `2027010100000${index}_change`;
    const at = `prisma/migrations/${name}`;
    put(`${at}/migration.sql`, wrap(change.up));
    if (change.down !== undefined) put(`${at}/down.sql`, change.down && wrap(change.down));
    if (change.rows) put(`prisma/made-up-data/${name}.sql`, change.rows);
  });
  return dir;
}

function check(cwd: string, args: string[] = [], env: Record<string, string> = {}) {
  return new Promise<{ code: number; out: string }>((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT, ...args],
      { cwd, env: { NODE_ENV: "test", PATH: process.env.PATH, ...env }, timeout: 45_000 },
      (error, stdout, stderr) => {
        const failed = typeof error?.code === "number" ? error.code : -1;
        resolve({ code: error ? failed : 0, out: stdout + stderr });
      },
    );
  });
}

const REFUSED: [string, Change[], RegExp][] = [
  ["a broken migration", [{ up: `${ADD} SELECT nothing;`, down: DROP }], /nothing of it stayed/],
  ["a down file that is wrong", [{ up: ADD, down: "SELECT 1;" }], /restore column thing\.a/],
  ["no down file", [{ up: ADD }], /down\.sql is missing/],
  ["an empty down file", [{ up: ADD, down: "" }], /down\.sql is missing/],
  [
    "a down file that loses a row",
    [{ up: ADD, down: `DELETE FROM "thing"; ${DROP}` }],
    /restore rows of thing/,
  ],
  [
    "a down file that leaves a constraint, a list value, a function and a trigger",
    [{ up: MORE, down: "SELECT 1;" }],
    /restore constraint thing\.c, value k\.v, function f\(\), trigger thing\.t/,
  ],
  [
    "a table without a made-up row",
    [
      { up: LINKED, down: 'DROP TABLE "part";' },
      { up: ADD, down: DROP },
      { up: DROP, down: ADD },
    ],
    /1_change: no made-up row: part/,
  ],
  [
    "a table without a made-up row that the last migration adds",
    [{ up: LINKED, down: 'DROP TABLE "part";' }],
    /_change: no made-up row: part/,
  ],
  [
    "rows that make the two ways end differently",
    [
      {
        up: 'DO $$ BEGIN IF EXISTS (SELECT 1 FROM "thing") THEN CREATE INDEX "extra" ON "thing" ("note"); END IF; END $$;',
        down: 'DROP INDEX IF EXISTS "extra";',
      },
    ],
    /differs with rows: index extra/,
  ],
];

describe("the migration check", () => {
  it.each(REFUSED)("refuses %s", async (_name, changes, reason) => {
    const { code, out } = await check(made(changes));
    expect(out).toMatch(reason);
    expect(code).toBe(1);
  });

  it.each([
    ["no migrations", [], false],
    ["no baseline", [{ up: BASE, down: 'DROP TABLE "thing";' }], false],
  ])("refuses %s", async (_name, changes, baseline) => {
    const { code, out } = await check(made(changes, ROW, baseline));
    expect(out).toMatch(/0_init/);
    expect(code).toBe(1);
  });

  it.each([
    ["a baseline without its note", "0_init/BASELINE.md", null, /first migration must be/],
    ["a folder before the baseline", "00_early/migration.sql", BASE, /first migration must be/],
    ["a folder not named as a migration", "later/migration.sql", BASE, /not named as/],
    ["an empty migration", "0_init/migration.sql", "", /migration\.sql is missing/],
    ["a broken baseline", "0_init/migration.sql", `${BASE}--;\n;no;`, /statement 2: .*\(part of/],
    ["a folder that is a link", "20270101000000_change", LINK, /_change: a symbolic link/],
  ])("refuses %s", async (_name, file, text, reason) => {
    const dir = made([]);
    const at = path.join(dir, "prisma/migrations", file);
    mkdirSync(path.dirname(at), { recursive: true });
    if (text === null) rmSync(at);
    else if (text === LINK) symlinkSync("0_init", at);
    else writeFileSync(at, text);
    const { code, out } = await check(dir);
    expect(out).toMatch(reason);
    expect(code).toBe(1);
  });

  it.each([
    ["the repository's own migrations", () => process.cwd()],
    [
      "a new table with a cascading link",
      () => {
        const rows = `INSERT INTO "part" VALUES ('p', 'one');`;
        return made([{ up: LINKED, down: 'DROP TABLE "part";', rows }]);
      },
    ],
    ["a new column that may be empty", () => made([{ up: ADD, down: DROP }])],
  ])("passes %s", async (_name, folder) => {
    const { code, out } = await check(folder());
    expect(out).toMatch(/: passed/);
    expect(out).not.toMatch(/: (?!passed)/);
    expect(code).toBe(0);
  });
});

describe("the database the migration check works on", () => {
  let server: Server;
  let port = 0;
  let calls: string[] = [];

  beforeAll(async () => {
    server = createServer((socket) => {
      calls.push("connected");
      socket.destroy();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => server.close());
  beforeEach(() => (calls = []));

  const live = (): Record<string, string> => {
    const url = `postgres://someone:secret@127.0.0.1:${port}/live`;
    return {
      DATABASE_URL: url,
      DIRECT_URL: url,
      PGHOST: "127.0.0.1",
      PGPORT: String(port),
      PGUSER: "someone",
      PGPASSWORD: "secret",
      PGDATABASE: "live",
    };
  };

  it("refuses an argument it does not know", async () => {
    const { code, out } = await check(made([]), [`postgres://127.0.0.1:${port}/live`], live());
    expect(out).toMatch(/Use: /);
    expect(code).toBe(2);
    expect(calls).toEqual([]);
  });

  it("never calls the address that the settings name", async () => {
    const dir = made([{ up: ADD, down: DROP }]);
    const settings = Object.entries(live())
      .map(([name, value]) => `${name}=${value}\n`)
      .join("");
    writeFileSync(path.join(dir, ".env"), settings);
    writeFileSync(path.join(dir, ".env.local"), settings);
    const { code } = await check(dir, [], live());
    expect(code).toBe(0);
    expect(calls).toEqual([]);
  });
});
