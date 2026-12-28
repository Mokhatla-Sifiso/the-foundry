import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";

const MIGRATIONS = "prisma/migrations";
const DATA = "prisma/made-up-data";
const BASELINE = "0_init";
const SERVER_DEADLINE_MS = 20_000;
const TOOL_DEADLINE_MS = 60_000;
const TOOL = path.resolve("node_modules/.bin/prisma");
const COMPARE =
  "migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code".split(" ");
const AGREES = "No difference detected.";
const NAME = /^\d{14}_\w+$/;
const WITHOUT_THE_LINES = [BASELINE, "20261105120000_add_update_subscriber"];
const OPENING = ["BEGIN", "SET LOCAL lock_timeout = '3s'"];
const FORM = [...OPENING, "COMMIT"];
const CONTROL =
  /^((BEGIN|START|COMMIT|END|ROLLBACK|ABORT|SAVEPOINT|RELEASE)\b|SET\b.*lock_timeout)/i;
const WORD = "[a-z_]\\w*";
const LIST = `${WORD}(?: ?, ?${WORD})*`;
const ORDERED = `${WORD}(?: (?:asc|desc))?`;
const TYPE = `(?!(?:small|big)?serial[248]?\\b)${WORD}(?: ?\\( ?\\d+(?: ?, ?\\d+)? ?\\))?(?: ?\\[\\])?`;
const VALUE = "(?:'|-?\\d+(?:\\.\\d+)?|true|false|current_timestamp)";
const ON = "(?: on (?:delete|update) (?:cascade|restrict|no action|set null|set default))*";
const COLUMN = `add column ${WORD} ${TYPE}(?: not null)?(?: default ${VALUE})?`;
const KEY = `add constraint ${WORD} foreign key ?\\( ?${LIST} ?\\) ?references ${WORD} ?\\( ?${LIST} ?\\)${ON}`;
const FORMS = [
  `create type ${WORD} as enum ?\\( ?(?:'(?: ?, ?')*)? ?\\)`,
  `create table ${WORD} ?#`,
  `create (?:unique )?index ${WORD} on ${WORD} ?\\( ?${ORDERED}(?: ?, ?${ORDERED})* ?\\)`,
  `alter type ${WORD} add value '`,
  `alter table ${WORD} (?:${COLUMN}|${KEY})(?: ?, ?(?:${COLUMN}|${KEY}))*`,
].map((form) => new RegExp(`^${form}$`, "i"));
const ROW_FORM = new RegExp(`^insert into ${WORD} ?(?:# ?)?values ?#(?: ?, ?#)*$`, "i");
const UNREADABLE = /[$\\]|\/\*/;
const GROUP = /\([^()]*\)/g;
const TOKEN =
  /--[^\n]*|\/\*[\s\S]*?\*\/|\b[eE]'(?:\\[\s\S]|''|[^'\\])*'|'(?:''|[^'])*'|"(?:""|[^"])*"|\$([A-Za-z_]\w*|)\$[\s\S]*?\$\1\$|;|[\s\S]/g;
const STRUCTURE = `
  WITH t AS (
    SELECT c.oid, c.relname, c.relkind FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace
  )
  SELECT 'table' AS kind, relname AS name, relkind::text AS def FROM t WHERE relkind <> 'i'
  UNION ALL
  SELECT 'column', t.relname || '.' || a.attname,
    concat_ws(' ', format_type(a.atttypid, a.atttypmod), CASE WHEN a.attnotnull THEN 'required' END,
      'default ' || pg_get_expr(d.adbin, d.adrelid))
  FROM t JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum
  WHERE t.relkind <> 'i'
  UNION ALL
  SELECT 'index', tablename || '.' || indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'
  UNION ALL
  SELECT 'constraint', t.relname || '.' || k.conname, pg_get_constraintdef(k.oid)
  FROM pg_constraint k JOIN t ON t.oid = k.conrelid WHERE k.contype <> 'n'
  UNION ALL
  SELECT 'value', y.typname || '.' || e.enumlabel,
    (rank() OVER (PARTITION BY y.oid ORDER BY e.enumsortorder))::text
  FROM pg_enum e JOIN pg_type y ON y.oid = e.enumtypid
  WHERE y.typnamespace = 'public'::regnamespace
  UNION ALL
  SELECT 'function', p.oid::regprocedure::text, p.prosrc
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
  UNION ALL
  SELECT 'trigger', t.relname || '.' || g.tgname, pg_get_triggerdef(g.oid)
  FROM pg_trigger g JOIN t ON t.oid = g.tgrelid WHERE NOT g.tgisinternal`;

class Refused extends Error {}

const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const oneLine = (text) => String(text).replace(/\s+/g, " ");

function statements(text) {
  const found = [""];
  for (const [token] of text.matchAll(TOKEN)) {
    if (token === ";") found.push("");
    else found[found.length - 1] += /^(--|\/\*)/.test(token) ? " " : token;
  }
  return found.map((statement) => statement.trim()).filter(Boolean);
}

function inTheLines(text) {
  const all = statements(text);
  const inside = all.slice(OPENING.length, -1);
  const opened = OPENING.every((line, index) => all[index] === line);
  return opened && all.at(-1) === "COMMIT" && !inside.some((statement) => CONTROL.test(statement));
}

function shapes(statement) {
  const tokens = [...statement.matchAll(TOKEN)].map(([token]) => {
    if (token.startsWith("'")) return "'";
    if (token.startsWith('"')) return /^"\w+"$/.test(token) ? token.slice(1, -1) : "quoted";
    return token;
  });
  const bare = tokens.join("").replace(/[ \t\n\f]+/g, " ");
  let flat = bare;
  while (flat.match(GROUP)) flat = flat.replace(GROUP, "#");
  return { bare, flat };
}

function listed(statement) {
  const { bare, flat } = shapes(statement);
  return FORMS.some((form) => form.test(/^create table /i.test(bare) ? flat : bare));
}

function judge(shape, after) {
  const found = [];
  for (const [key, def] of shape) {
    if (!after.has(key)) found.push(`gone: ${key}`);
    else if (key.startsWith("column ") && after.get(key) !== def) found.push(`changed: ${key}`);
  }
  for (const [key, def] of after) {
    const [, kind, name, table] = /^(\w+) (([^.]*).*)$/s.exec(key);
    if (shape.has(key) || !shape.has(`table ${table}`)) continue;
    const required = / required\b/.test(def) && !/ default /.test(def);
    if (kind === "column" && required) found.push(`new, required without a default: ${name}`);
    if (kind === "constraint") found.push(`new constraint on an existing table: ${name}`);
    if (kind === "index" && def.startsWith("CREATE UNIQUE")) {
      found.push(`new unique index on an existing table: ${name}`);
    }
  }
  return found;
}

function rowsLost(data, now) {
  const found = [];
  for (const [table, rows] of data) {
    const there = now.get(table);
    if (!there) continue;
    const columns = Object.keys(JSON.parse(rows[0])).filter(
      (column) => there.length && column in JSON.parse(there[0]),
    );
    const pick = (row) => JSON.stringify(columns.map((column) => JSON.parse(row)[column]));
    const left = there.map(pick);
    const kept = rows.every((row) => {
      const at = left.indexOf(pick(row));
      if (at >= 0) left.splice(at, 1);
      return at >= 0;
    });
    if (!kept) found.push(`rows of ${table} are gone or changed`);
  }
  return found;
}

function find() {
  const entries = existsSync(MIGRATIONS) ? readdirSync(MIGRATIONS, { withFileTypes: true }) : [];
  const link = entries.find((entry) => entry.isSymbolicLink());
  if (link) throw new Refused(`${link.name}: a symbolic link; put the folder itself in its place`);
  const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  names.sort();
  if (names[0] !== BASELINE || !existsSync(path.join(MIGRATIONS, BASELINE, "BASELINE.md"))) {
    throw new Refused(`the first migration must be ${BASELINE}, with its BASELINE.md`);
  }
  return names.map((name, index) => {
    const up = read(path.join(MIGRATIONS, name, "migration.sql"));
    const down = read(path.join(MIGRATIONS, name, "down.sql"));
    if (index > 0 && !NAME.test(name)) throw new Refused(`${name}: not named as a migration`);
    if (!up.trim()) throw new Refused(`${name}: migration.sql is missing or empty`);
    if (index > 0 && !down.trim()) throw new Refused(`${name}: down.sql is missing or empty`);
    if ([up, down].some((text) => text.includes("\r"))) {
      throw new Refused(`${name}: write the file with plain line ends`);
    }
    if (!WITHOUT_THE_LINES.includes(name) && ![up, down].every(inTheLines)) {
      throw new Refused(`${name}: migration.sql and down.sql must each stand in the three lines`);
    }
    const approval = read(path.join(MIGRATIONS, name, "architect-approval.txt"));
    const rows = read(path.join(DATA, `${name}.sql`));
    if (rows.includes("\r") || UNREADABLE.test(rows)) {
      throw new Refused(`${name}: a made-up rows file may hold no carriage return, $, \\ or /*`);
    }
    if (!statements(rows).every((statement) => ROW_FORM.test(shapes(statement).flat))) {
      throw new Refused(`${name}: made-up rows may only INSERT INTO a table VALUES (...)`);
    }
    return { name, up, down, approval, rows };
  });
}

function connect(port, database) {
  const password = () => "";
  const fixed = { host: "127.0.0.1", port, user: "postgres", password, database };
  return postgres({ ...fixed, ssl: false, max: 1, connect_timeout: 10, onnotice: () => {} });
}

async function emptyDatabaseOn(port) {
  const name = `migration_check_${randomBytes(8).toString("hex")}`;
  const first = connect(port, "postgres");
  await first.unsafe(`CREATE DATABASE ${name}`);
  await first.end();
  const sql = connect(port, name);
  return {
    run: (text) => sql.unsafe(text),
    rows: async (text) => [...(await sql.unsafe(text))],
    end: () => sql.end(),
    url: `postgres://postgres@127.0.0.1:${port}/${name}`,
  };
}

async function emptyDatabase(port) {
  if (port) return emptyDatabaseOn(port);
  const database = new PGlite();
  return {
    run: (sql) => database.exec(sql),
    rows: async (sql) => (await database.query(sql)).rows,
    end: () => database.close(),
  };
}

async function structure(db) {
  const found = await db.rows(STRUCTURE);
  return new Map(found.map(({ kind, name, def }) => [`${kind} ${name}`, def]));
}

async function contents(db, shape) {
  const found = new Map();
  for (const [key, kind] of shape) {
    if (!key.startsWith("table ") || kind !== "r") continue;
    const table = key.slice("table ".length);
    const rows = await db.rows(`SELECT to_jsonb(t) AS row FROM public."${table}" t`);
    found.set(table, rows.map(({ row }) => JSON.stringify(row)).sort());
  }
  return found;
}

const differences = (one, other) =>
  [...new Set([...one.keys(), ...other.keys()])].filter(
    (key) => JSON.stringify(one.get(key)) !== JSON.stringify(other.get(key)),
  );

async function send(db, name, text) {
  const before = await structure(db);
  for (const [index, statement] of statements(text).entries()) {
    try {
      await db.run(statement);
    } catch (error) {
      await db.run("ROLLBACK");
      const stayed = differences(before, await structure(db)).length > 0;
      const left = stayed ? "part of it stayed" : "nothing of it stayed";
      throw new Refused(`${name}: statement ${index + 1}: ${oneLine(error.message)} (${left})`);
    }
  }
}

async function straight(db, migrations) {
  for (const { name, up } of migrations) await send(db, name, up);
  return structure(db);
}

function everyTableHasARow(name, data) {
  const bare = [...data].filter(([, found]) => found.length === 0).map(([table]) => table);
  if (bare.length) throw new Refused(`${name}: no made-up row: ${bare.join(", ")}`);
}

async function oneAtATime(db, migrations, forLive) {
  const [baseline, ...later] = migrations;
  await send(db, baseline.name, baseline.up);
  await send(db, baseline.name, baseline.rows);
  console.log(`${baseline.name}: passed`);
  let refused = false;
  for (const { name, up, down, rows, approval } of later) {
    const shape = await structure(db);
    const data = await contents(db, shape);
    everyTableHasARow(name, data);
    await send(db, name, up);
    const after = await structure(db);
    const flags = [
      ...(UNREADABLE.test(up) ? ["cannot be read with certainty"] : []),
      ...judge(shape, after),
      ...rowsLost(data, await contents(db, after)),
      ...statements(up)
        .filter((statement) => !FORM.includes(statement) && !listed(statement))
        .map((statement) => `not on the list: ${oneLine(statement).slice(0, 80)}`),
    ];
    if (!flags.length && approval) throw new Refused(`${name}: an approval is not needed here`);
    const text = createHash("sha256").update(up).digest("hex");
    const approved = !forLive && approval.trimEnd() === `Architect approval: ${text}`;
    const held = flags.length > 0 && !approved;
    await send(db, name, down);
    const back = await structure(db);
    const wrong = [
      ...differences(shape, back),
      ...differences(data, await contents(db, back)).map((table) => `rows of ${table}`),
    ];
    if (wrong.length) throw new Refused(`${name}: down.sql does not restore ${wrong.join(", ")}`);
    await send(db, name, up);
    await send(db, name, rows);
    const said = `${held ? "" : "approved: "}${flags.join("; ")}`;
    console.log(`${name}: ${flags.length ? said : "passed"}`);
    refused ||= held;
  }
  const shape = await structure(db);
  everyTableHasARow(migrations.at(-1).name, await contents(db, shape));
  return { shape, refused };
}

function compareWithSchema(url) {
  const env = { PATH: process.env.PATH, CHECKPOINT_DISABLE: "1", DIRECT_URL: url };
  const settings = { env, encoding: "utf8", timeout: TOOL_DEADLINE_MS };
  const { status, stdout, stderr, error } = spawnSync(TOOL, COMPARE, settings);
  if (status !== 0 || !stdout.includes(AGREES)) {
    const said = oneLine(error?.message ?? `exit ${status} ${stdout}${stderr}`);
    throw new Refused(`schema.prisma was not shown to agree with the migrations: ${said}`);
  }
  console.log(`schema.prisma and the migrations: ${AGREES}`);
}

async function check({ forLive, port, deadline }) {
  const migrations = find();
  const first = await emptyDatabase(port);
  const second = await emptyDatabase(port);
  try {
    if (port) console.log((await first.rows("SELECT version()"))[0].version);
    const wanted = await straight(first, migrations);
    const { shape, refused } = await oneAtATime(second, migrations, forLive);
    const differs = differences(wanted, shape);
    if (differs.length) throw new Refused(`the structure differs with rows: ${differs.join(", ")}`);
    clearTimeout(deadline);
    if (port) compareWithSchema(second.url);
    else console.log("schema.prisma was not compared with the migrations; that needs --server");
    return !refused;
  } finally {
    await first.end();
    await second.end();
  }
}

function options(args) {
  const found = { forLive: false, port: 0 };
  for (let at = 0; at < args.length; at += 1) {
    if (args[at] === "--for-live") {
      found.forLive = true;
      continue;
    }
    const address = /^127\.0\.0\.1:([1-9]\d{0,4})$/.exec(args[at + 1] ?? "");
    if (args[at] !== "--server" || !address || Number(address[1]) > 65535) return null;
    found.port = Number(address[1]);
    at += 1;
  }
  return found;
}

const given = options(process.argv.slice(2));
if (!given) {
  console.error("Use: migration-check.mjs [--for-live] [--server 127.0.0.1:<port>]");
  process.exitCode = 2;
} else {
  for (const name of Object.keys(process.env)) {
    if (name.startsWith("PG")) delete process.env[name];
  }
  if (given.port) {
    given.deadline = setTimeout(() => {
      console.error("the check on the server did not finish within 20 seconds");
      process.exit(1);
    }, SERVER_DEADLINE_MS).unref();
  }
  try {
    const passed = await check(given);
    process.exitCode = passed ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Refused ? error.message : error);
    process.exitCode = 1;
  }
}
