# Prisma migrations

The schema is applied with versioned migrations in `prisma/migrations` (spec UG, decision D9). Each
migration after the baseline ships a `down.sql`, which is used on a throwaway database only.

On the live database, changes go forward only. If something is wrong, the code goes back to an
earlier version and the database is put right with a new, corrective migration.

Every command below reads the connection string from `DIRECT_URL` (or `DATABASE_URL`) in
`.env.local`, through `prisma.config.ts`. Run them from the repository root. A command acts on
whichever database that string names, so check which one it is before you run it.

## Before a migration reaches the live database

- Read the `migration.sql` of every migration that is waiting.
- A migration that removes or rewrites live data is not run without the founder's word, given for
  that migration.
- Such a migration also needs a backup first, and a restore of that backup tried on a separate
  database. Without both, do not run it, and do not count on a restore.

## One-time: adopt migrations on the existing database

The production database was created with `prisma db push`, so it already has every table in the
`0_init` baseline. Tell Prisma that, instead of running it.

1. Check for drift first. This is read-only and changes nothing:

   ```bash
   npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma
   ```

   The only differences listed should be the migrations that come after `0_init` (today:
   `update_subscriber`). Anything else means production has drifted from `schema.prisma`; stop
   and reconcile before going on.

2. Mark the baseline as applied:

   ```bash
   npx prisma migrate resolve --applied 0_init
   ```

3. Apply everything after it:

   ```bash
   npx prisma migrate deploy
   ```

4. Confirm there is no drift left:

   ```bash
   npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma
   ```

   Expected output: `No difference detected.`

## Every release after that

```bash
npx prisma migrate status
npx prisma migrate deploy
```

## When a migration is wrong

1. Put the code back if the site needs it, as under "Rollback" in the [README](../../README.md). This
   changes the code, not the database.
2. Leave the live database as it is and write a corrective migration that takes it forward. It goes
   through a pull request like any other change.
3. Never run a `down.sql` against the live database, and never remove a row from its migration
   history.

A `down.sql` is for a test on a throwaway database: apply the migrations there, run it, and check
the result. The baseline (`0_init`) has no `down.sql`: reversing it would drop every table.

## Adding a migration

1. Change `prisma/schema.prisma`.
2. Generate the SQL from the schema on `main` to the changed one, and review it. These commands do
   not connect to a database:

   ```bash
   git show origin/main:prisma/schema.prisma > "${TMPDIR:-/tmp}/previous.prisma"
   npx prisma migrate diff --from-schema "${TMPDIR:-/tmp}/previous.prisma" --to-schema prisma/schema.prisma --script
   ```

   The second command needs `DIRECT_URL` or `DATABASE_URL` to be set: without one it prints nothing
   and still succeeds. When the two schemas match it prints `-- This is an empty migration.`

3. Save it as `prisma/migrations/<yyyymmddhhmmss>_<name>/migration.sql`, write the matching
   `down.sql`, and keep the change additive where you can. Never drop a column in the same migration
   that renames it.
