import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo, type Server } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const SCRIPT = path.resolve(".github/scripts/migration-check.mjs");
const BASE = 'CREATE TABLE "thing" ("id" TEXT NOT NULL PRIMARY KEY, "note" TEXT);';
const ROW = `INSERT INTO "thing" VALUES ('one', NULL);`;
const ADD = 'ALTER TABLE "thing" ADD COLUMN "a" TEXT;';
const DROP = 'ALTER TABLE "thing" DROP COLUMN "a";';
const LOSE = 'ALTER TABLE "thing" DROP COLUMN "note";';
const BACK = 'ALTER TABLE "thing" ADD COLUMN "note" TEXT;';
const FILL = `UPDATE "thing" SET "a" = 'x'; ALTER TABLE "thing" ALTER "a" SET NOT NULL;`;
const GROWS =
  'DO $$ BEGIN IF EXISTS (SELECT 1 FROM "thing") THEN CREATE INDEX "extra" ON "thing" ("note"); END IF; END $$;';
const LINKED =
  'CREATE TABLE "part" ("id" TEXT PRIMARY KEY, "of" TEXT REFERENCES "thing" ON DELETE CASCADE);';
const MORE = `ALTER TABLE "thing" ADD CONSTRAINT "c" CHECK ("id" <> ''); CREATE TYPE "k" AS ENUM ('v');
  CREATE FUNCTION f() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RETURN NEW; END';
  CREATE TRIGGER "t" BEFORE INSERT ON "thing" FOR EACH ROW EXECUTE FUNCTION f();`;
const LINK = "a link to 0_init";

jest.setTimeout(60_000);

const wrap = (sql: string): string => `BEGIN;\nSET LOCAL lock_timeout = '3s';\n${sql}\nCOMMIT;\n`;

const approval = (sql: string): string =>
  `Architect approval: ${createHash("sha256").update(wrap(sql)).digest("hex")}\n`;

interface Change {
  up: string;
  down?: string;
  raw?: string;
  approved?: string;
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
    put(`${at}/migration.sql`, change.raw ?? wrap(change.up));
    if (change.down !== undefined) put(`${at}/down.sql`, change.down && wrap(change.down));
    if (change.approved) put(`${at}/architect-approval.txt`, change.approved);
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

const OLD = `INSERT INTO "old" VALUES ('two');`;
const DROP_OLD = 'DROP TABLE "old";';
const DROP_INDEX = 'DROP INDEX "i";';
const KIND = "CREATE TYPE k AS ENUM ('a');";
const UNREAD = /cannot be read with certainty/;
const ENDS = /write the file with plain line ends/;
const PLAIN_ROWS = /rows file may hold no/;
const column = (rest: string): string => `ALTER TABLE "thing" ADD COLUMN "a" ${rest};`;
const moved = (change: string): string =>
  `CREATE TABLE "old" AS WITH moved AS (${change} WHERE "note" <> 'n' RETURNING "id") SELECT * FROM moved;`;

const HELD: [string, Change, RegExp][] = [
  [
    "a DROP after a carriage return",
    { up: `${ADD} -- note\rDROP TABLE "thing";`, down: DROP },
    ENDS,
  ],
  [
    "a DELETE after a carriage return",
    { up: `${ADD} -- note\rDELETE FROM "thing";`, down: DROP },
    ENDS,
  ],
  [
    "a DELETE inside CREATE TABLE AS",
    { up: moved('DELETE FROM "thing"'), down: DROP_OLD, rows: OLD },
    /not on the list: CREATE TABLE/,
  ],
  [
    "an UPDATE inside CREATE TABLE AS",
    { up: moved('UPDATE "thing" SET "note" = NULL'), down: DROP_OLD, rows: OLD },
    /not on the list: CREATE TABLE/,
  ],
  [
    "a DELETE between two names with a dollar sign",
    {
      up: `CREATE TABLE a$x$ ("i" TEXT); DELETE FROM "thing" WHERE "note" <> 'n'; CREATE TABLE b$x$ ("i" TEXT);`,
      down: "DROP TABLE a$x$; DROP TABLE b$x$;",
      rows: "INSERT INTO a$x$ VALUES ('1'); INSERT INTO b$x$ VALUES ('1');",
    },
    PLAIN_ROWS,
  ],
  [
    "made-up rows that delete",
    { up: ADD, down: DROP, rows: 'DELETE FROM "thing";' },
    /only INSERT INTO/,
  ],
  [
    "a DELETE between two columns with a dollar sign",
    {
      up: `ALTER TABLE "thing" ADD a$x$ TEXT; DELETE FROM "thing" WHERE "note" <> 'n'; ALTER TABLE "thing" ADD b$x$ TEXT;`,
      down: 'ALTER TABLE "thing" DROP a$x$, DROP b$x$;',
    },
    UNREAD,
  ],
  [
    "made-up rows that hide a DELETE behind an alias",
    {
      up: ADD,
      down: DROP,
      rows: `INSERT INTO "thing" AS a$x$ VALUES ('2'); DELETE FROM "thing"; INSERT INTO "thing" AS b$x$ VALUES ('3');`,
    },
    PLAIN_ROWS,
  ],
  [
    "a sign inside quotes in a made-up row",
    { up: ADD, down: DROP, rows: `INSERT INTO "thing" VALUES ('2', '$');` },
    PLAIN_ROWS,
  ],
  [
    "a made-up row that changes an earlier one",
    {
      up: ADD,
      down: DROP,
      rows: `INSERT INTO "thing" ("id") VALUES ('one') ON CONFLICT ("id") DO UPDATE SET "note" = 'x';`,
    },
    /only INSERT INTO/,
  ],
  [
    "made-up rows that are selected",
    { up: ADD, down: DROP, rows: `INSERT INTO "thing" SELECT '2', NULL;` },
    /only INSERT INTO/,
  ],
  ["a carriage return in a down file", { up: ADD, down: `${DROP}\r` }, ENDS],
  ["a carriage return in made-up rows", { up: ADD, down: DROP, rows: `${ROW}\r` }, PLAIN_ROWS],
  ["a dollar sign in quotes", { up: column("TEXT DEFAULT '$'"), down: DROP }, UNREAD],
  ["a backslash", { up: column("TEXT DEFAULT E'\\n'"), down: DROP }, UNREAD],
  ["a block comment", { up: `/* note */ ${ADD}`, down: DROP }, UNREAD],
  [
    "a table that inherits",
    { up: 'CREATE TABLE "old" () INHERITS ("thing");', down: DROP_OLD, rows: OLD },
    /not on the list: CREATE TABLE/,
  ],
  [
    "a table in another schema",
    { up: 'CREATE TABLE public."old" ("id" TEXT);', down: DROP_OLD, rows: OLD },
    /not on the list: CREATE TABLE/,
  ],
  [
    "a list value put before another",
    { up: `${KIND} ALTER TYPE k ADD VALUE 'b' BEFORE 'a';`, down: "DROP TYPE k;" },
    /not on the list: ALTER TYPE/,
  ],
  [
    "IF NOT EXISTS",
    { up: 'ALTER TABLE "thing" ADD COLUMN IF NOT EXISTS "a" TEXT;', down: DROP },
    /not on the list: ALTER/,
  ],
  [
    "an index on an expression",
    { up: 'CREATE INDEX "i" ON "thing" (lower("note"));', down: DROP_INDEX },
    /not on the list: CREATE INDEX/,
  ],
  [
    "an index with WHERE",
    { up: 'CREATE INDEX "i" ON "thing" ("note") WHERE "note" IS NULL;', down: DROP_INDEX },
    /not on the list: CREATE INDEX/,
  ],
  [
    "a default from a function",
    { up: column("TIMESTAMP DEFAULT now()"), down: DROP },
    /not on the list: ALTER/,
  ],
  ["SERIAL", { up: column("SERIAL"), down: DROP }, /not on the list: ALTER/],
  ["a quoted serial8", { up: column('"serial8"'), down: DROP }, /not on the list: ALTER/],
  [
    "a generated column",
    { up: column('TEXT GENERATED ALWAYS AS ("note") STORED'), down: DROP },
    /not on the list: ALTER/,
  ],
];

const EVERY_FORM: Change = {
  up: `CREATE TYPE "kind" AS ENUM ('a', 'b');
    CREATE TABLE "old" ("id" TEXT PRIMARY KEY);
    CREATE UNIQUE INDEX "once" ON "old"("id" DESC);
    create index "i" on "thing" ("note" ASC, "id");
    ALTER TABLE "thing" ADD COLUMN "a" VARCHAR(9) NOT NULL DEFAULT 'x, y',
      ADD COLUMN "b" DECIMAL(10, 2) DEFAULT -1.5, ADD COLUMN "c" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN "d" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, ADD COLUMN "e" TEXT[],
      ADD COLUMN "f" "kind";
    ALTER TYPE "kind" ADD VALUE 'c';
    ALTER TABLE "old" ADD CONSTRAINT "of" FOREIGN KEY ("id") REFERENCES "thing"("id") ON DELETE SET NULL ON UPDATE CASCADE;`,
  down: `${DROP_INDEX} ${DROP_OLD}
    ALTER TABLE "thing" DROP "a", DROP "b", DROP "c", DROP "d", DROP "e", DROP "f";
    DROP TYPE "kind";`,
  rows: `insert into "old" ("id") values ('one'); INSERT INTO "thing" VALUES ('2', 'a, (b); c'), ('3', NULL);`,
};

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
    [{ up: GROWS, down: 'DROP INDEX IF EXISTS "extra";', approved: approval(GROWS) }],
    /differs with rows: index thing\.extra/,
  ],
  ["no BEGIN", [{ up: ADD, raw: ADD, down: DROP }], /in the three lines/],
  ["a second COMMIT", [{ up: `COMMIT; ${ADD}`, down: DROP }], /in the three lines/],
  ["a second COMMIT in a down file", [{ up: ADD, down: `COMMIT; ${DROP}` }], /in the three lines/],
  ["no COMMIT", [{ up: ADD, raw: wrap(ADD).slice(0, -8), down: DROP }], /in the three lines/],
  ["another wait", [{ up: `SET lock_timeout = 0; ${ADD}`, down: DROP }], /in the three lines/],
  ["a dropped column", [{ up: LOSE, down: BACK }], /gone: column thing\.note/],
  [
    "a renamed column",
    [{ up: 'ALTER TABLE "thing" RENAME "note" TO "a";', down: `${DROP} ${BACK}` }],
    /gone: column thing\.note/,
  ],
  [
    "a changed type",
    [
      {
        up: 'ALTER TABLE "thing" ALTER "note" TYPE VARCHAR(9);',
        down: 'ALTER TABLE "thing" ALTER "note" TYPE TEXT;',
      },
    ],
    /changed: column thing\.note/,
  ],
  [
    "a new required column without a default",
    [{ up: 'ALTER TABLE "thing" ADD COLUMN "a" TEXT NOT NULL;', down: DROP }],
    /statement 3: .*null/,
  ],
  [
    "a column that is filled and then required",
    [{ up: `${ADD} ${FILL}`, down: DROP }],
    /required without a default: thing\.a/,
  ],
  [
    "an UPDATE",
    [{ up: `UPDATE "thing" SET "note" = 'x' WHERE false;`, down: "SELECT 1;" }],
    /not on the list: UPDATE/,
  ],
  ["a DELETE", [{ up: 'DELETE FROM "thing" WHERE false;', down: "SELECT 1;" }], /list: DELETE/],
  ["a TRUNCATE", [{ up: 'TRUNCATE "thing";', down: ROW }], /rows of thing are gone or changed/],
  ["a DO block", [{ up: "DO $$ BEGIN NULL; END $$;", down: "SELECT 1;" }], /not on the list: DO/],
  [
    "a second action in one statement",
    [{ up: `${ADD.slice(0, -1)}, DISABLE TRIGGER ALL;`, down: DROP }],
    /not on the list: ALTER/,
  ],
  [
    "a unique index on a table that exists",
    [{ up: 'CREATE UNIQUE INDEX "once" ON "thing"("note");', down: 'DROP INDEX "once";' }],
    /unique index on an existing table: thing\.once/,
  ],
  [
    "a constraint on a table that exists",
    [
      {
        up: 'ALTER TABLE "thing" ADD CONSTRAINT "short" CHECK (length("note") < 9);',
        down: 'ALTER TABLE "thing" DROP CONSTRAINT "short";',
      },
    ],
    /constraint on an existing table: thing\.short/,
  ],
  [
    "an approval for another text",
    [{ up: LOSE, down: BACK, approved: approval(ADD) }],
    /gone: column thing\.note/,
  ],
  [
    "an approval that is not needed",
    [{ up: ADD, down: DROP, approved: approval(ADD) }],
    /approval is not needed/,
  ],
];

describe("the migration check", () => {
  it.each(REFUSED)("refuses %s", async (_name, changes, reason) => {
    const { code, out } = await check(made(changes));
    expect(out).toMatch(reason);
    expect(code).toBe(1);
  });

  it("refuses a new migration with an early date and no BEGIN and COMMIT", async () => {
    const dir = made([]);
    const at = path.join(dir, "prisma/migrations/20261001000000_early");
    mkdirSync(at);
    writeFileSync(path.join(at, "migration.sql"), ADD);
    writeFileSync(path.join(at, "down.sql"), DROP);
    const { code, out } = await check(dir);
    expect(out).toMatch(/20261001000000_early: .*in the three lines/);
    expect(code).toBe(1);
  });

  it.each(HELD)("does not pass %s", async (_name, change, reason) => {
    const { code, out } = await check(made([change]), ["--for-live"]);
    expect(out).toMatch(reason);
    expect(code).toBe(1);
  });

  it("passes each form on the list", async () => {
    const { code, out } = await check(made([EVERY_FORM]), ["--for-live"]);
    expect(out).toMatch(/20270101000000_change: passed/);
    expect(code).toBe(0);
  });

  it("says what was approved, and does not say passed", async () => {
    const dir = made([{ up: LOSE, down: BACK, approved: approval(LOSE) }]);
    const { code, out } = await check(dir);
    expect(out).toMatch(/_change: approved: gone: column thing\.note/);
    expect(out).not.toMatch(/_change: passed/);
    expect(code).toBe(0);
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
    expect(out).toMatch(/schema\.prisma was not compared with the migrations; that needs --server/);
    expect(code).toBe(0);
  });

  it("ignores every approval for the live database", async () => {
    const dir = made([
      { up: LOSE, down: BACK, approved: approval(LOSE) },
      { up: ADD, down: DROP },
    ]);
    const { code, out } = await check(dir, ["--for-live"]);
    expect(out).toMatch(/gone: column thing\.note/);
    expect(code).toBe(1);
  });
});

describe("the database the migration check works on", () => {
  let server: Server;
  let port = 0;
  let calls: string[] = [];

  beforeAll(async () => {
    server = createServer((socket) => {
      socket.once("data", (first) => {
        calls.push(first.toString());
        socket.destroy();
      });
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
      PGAPPNAME: "someone",
    };
  };

  it.each([
    ["--anything"],
    ["--server"],
    ["--server", "localhost:5432"],
    ["--server", "10.0.0.1:5432"],
    ["--server", "127.0.0.1"],
    ["--server", "127.0.0.1:99999"],
    ["--server", "secret@127.0.0.1:5432"],
    ["--server", "postgres://postgres@127.0.0.1:5432/live"],
  ])("refuses to start with %s %s", async (...args) => {
    const { code, out } = await check(made([]), args, live());
    expect(out).toMatch(/Use: /);
    expect(code).toBe(2);
    expect(calls).toEqual([]);
  });

  it("asks a given server with its own user and database only, and fails without it", async () => {
    const { code, out } = await check(made([]), ["--server", `127.0.0.1:${port}`], live());
    expect(out).toMatch(/the check on the server did not finish within 20 seconds/);
    expect(code).toBe(1);
    expect(new Set(calls).size).toBe(1);
    expect(calls[0]).toContain("user\0postgres\0database\0postgres\0");
    expect(calls[0]).not.toMatch(/someone|secret|live/);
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

const STAND_IN = `
const { createServer } = require("node:net");
const { PGlite } = require("@electric-sql/pglite");
const databases = new Map();
createServer((socket) => {
  let database;
  let held = Buffer.alloc(0);
  let turn = Promise.resolve();
  const answer = async (message) => socket.write(await (await database).execProtocolRaw(message));
  socket.on("error", () => {});
  socket.on("data", (data) => {
    held = Buffer.concat([held, data]);
    for (;;) {
      const at = database ? 1 : 0;
      if (held.length < at + 4 || held.length < at + held.readInt32BE(at)) return;
      const message = held.subarray(0, at + held.readInt32BE(at));
      held = held.subarray(message.length);
      if (!database && message.readInt32BE(4) === 80877103) {
        socket.write("N");
        continue;
      }
      if (!database) {
        const words = message.subarray(8).toString().split("\\0");
        const name = words[words.indexOf("database") + 1];
        if (!databases.has(name)) databases.set(name, PGlite.create());
        database = databases.get(name);
      } else if (message[0] === 88) return socket.end();
      turn = turn.then(() => answer(message));
    }
  });
}).listen(0, "127.0.0.1", function () {
  console.log(this.address().port);
});`;

describe("the comparison of schema.prisma with the migrations", () => {
  const WORDS = "No difference detected.";
  let standIn: ChildProcess;
  let server = "";

  beforeAll(async () => {
    standIn = spawn(process.execPath, ["-e", STAND_IN], { stdio: ["ignore", "pipe", "inherit"] });
    const port = await new Promise<string>((resolve) =>
      standIn.stdout?.once("data", (text) => resolve(String(text).trim())),
    );
    server = `127.0.0.1:${port}`;
  });
  afterAll(() => standIn.kill());

  const withTool = (words: string, code: number): string => {
    const dir = made([{ up: ADD, down: DROP }]);
    const bin = path.join(dir, "node_modules/.bin");
    mkdirSync(bin, { recursive: true });
    const tool = `#!/usr/bin/env node
const seen = Object.entries(process.env).filter(([name]) => !name.startsWith("__"));
const note = JSON.stringify([process.argv.slice(2).join(" "), Object.fromEntries(seen)]);
require("node:fs").writeFileSync("seen.json", note);
console.log(${JSON.stringify(words)});
process.exitCode = ${code};
`;
    writeFileSync(path.join(bin, "prisma"), tool, { mode: 0o755 });
    return dir;
  };

  it("passes when the tool finds no difference, and names the server's version", async () => {
    const dir = withTool(WORDS, 0);
    const live = "postgres://someone:secret@10.0.0.1:5432/live";
    const env = { DATABASE_URL: live, DIRECT_URL: live, RESEND_API_KEY: "secret" };
    const { code, out } = await check(dir, ["--server", server], env);
    expect(out).toMatch(/^PostgreSQL \d+\.\d+/);
    expect(out).toMatch(/_change: passed\nschema\.prisma and the migrations: No difference/);
    expect(code).toBe(0);
    const [asked, given] = JSON.parse(readFileSync(path.join(dir, "seen.json"), "utf8"));
    expect(asked).toBe(
      "migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code",
    );
    expect(given).toEqual({
      PATH: process.env.PATH,
      CHECKPOINT_DISABLE: "1",
      DIRECT_URL: expect.stringMatching(
        new RegExp(`^postgres://postgres@${server}/migration_check_[0-9a-f]{16}$`),
      ),
    });
  });

  it.each([
    ["finds a difference", () => withTool("[+] Added column note", 2), /exit 2 .*Added column/],
    ["ends with 2 and the words", () => withTool(WORDS, 2), /exit 2 /],
    ["ends with 0 without the words", () => withTool("", 0), /exit 0 /],
    ["cannot start", () => made([{ up: ADD, down: DROP }]), /ENOENT/],
  ])("fails when the tool %s", async (_what, folder, reason) => {
    const { code, out } = await check(folder(), ["--server", server]);
    expect(out).toMatch(/_change: passed/);
    expect(out).toMatch(/schema\.prisma was not shown to agree with the migrations/);
    expect(out).toMatch(reason);
    expect(code).toBe(1);
  });
});
