import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = "prisma/migrations";
const DATA = "prisma/made-up-data";
const BASELINE = "0_init";
const NAME = /^\d{14}_\w+$/;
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
  SELECT 'index', indexname, indexdef FROM pg_indexes WHERE schemaname = 'public'
  UNION ALL
  SELECT 'constraint', t.relname || '.' || k.conname, pg_get_constraintdef(k.oid)
  FROM pg_constraint k JOIN t ON t.oid = k.conrelid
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
    return { name, up, down, rows: read(path.join(DATA, `${name}.sql`)) };
  });
}

async function emptyDatabase() {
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

async function oneAtATime(db, migrations) {
  const [baseline, ...later] = migrations;
  await send(db, baseline.name, baseline.up);
  await send(db, baseline.name, baseline.rows);
  console.log(`${baseline.name}: passed`);
  for (const { name, up, down, rows } of later) {
    const shape = await structure(db);
    const data = await contents(db, shape);
    everyTableHasARow(name, data);
    await send(db, name, up);
    await send(db, name, down);
    const back = await structure(db);
    const wrong = [
      ...differences(shape, back),
      ...differences(data, await contents(db, back)).map((table) => `rows of ${table}`),
    ];
    if (wrong.length) throw new Refused(`${name}: down.sql does not restore ${wrong.join(", ")}`);
    await send(db, name, up);
    await send(db, name, rows);
    console.log(`${name}: passed`);
  }
  const shape = await structure(db);
  everyTableHasARow(migrations.at(-1).name, await contents(db, shape));
  return shape;
}

async function check() {
  const migrations = find();
  const first = await emptyDatabase();
  const second = await emptyDatabase();
  try {
    const wanted = await straight(first, migrations);
    const differs = differences(wanted, await oneAtATime(second, migrations));
    if (differs.length) throw new Refused(`the structure differs with rows: ${differs.join(", ")}`);
  } finally {
    await first.end();
    await second.end();
  }
}

if (process.argv.length > 2) {
  console.error("Use: node .github/scripts/migration-check.mjs");
  process.exitCode = 2;
} else {
  try {
    await check();
  } catch (error) {
    console.error(error instanceof Refused ? error.message : error);
    process.exitCode = 1;
  }
}
