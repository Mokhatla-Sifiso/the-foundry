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

## When a migration fails

If `migrate deploy` fails, stop. Run nothing else against that database, keep the output and bring
it to the architect. Until the failure is recovered from, the tool refuses every later migration, a
corrective one included.

## When a migration is wrong

1. Put the code back if the site needs it, as under "Rollback" in the [README](../../README.md). This
   changes the code, not the database.
2. Leave the live database as it is and write a corrective migration that takes it forward. It goes
   through a pull request like any other change.
3. Never run a `down.sql` against the live database, and never remove a row from its migration
   history.

A `down.sql` is for a test on a throwaway database: apply the migrations there, run it, and check
the result.
Do this only in a separate copy of the repository that has no `.env.local` and no `.env`, in a
terminal where neither `DIRECT_URL` nor `DATABASE_URL` is set. There, a command without the address
in front stops with an error. In your usual copy it would act on the database that `.env.local`
names. Never run these two commands there.

```bash
DIRECT_URL="<throwaway address>" npx prisma migrate deploy
DIRECT_URL="<throwaway address>" npx prisma db execute --file prisma/migrations/<name>/down.sql
```

The baseline (`0_init`) has no `down.sql`: reversing it would drop every table.

## Adding a migration

1. Change `prisma/schema.prisma`.
2. Generate the SQL from the schema on `main` to the changed one. These commands do not connect to
   a database:

   ```bash
   git fetch origin main
   git show origin/main:prisma/schema.prisma > "${TMPDIR:-/tmp}/previous.prisma"
   npx prisma migrate diff --from-schema "${TMPDIR:-/tmp}/previous.prisma" --to-schema prisma/schema.prisma --script -o prisma/migrations/<yyyymmddhhmmss>_<name>/migration.sql
   ```

   Keep the `-o`: sent to the file with `>`, the SQL is mixed with lines the tool prints itself, and
   the migration fails. The last command needs `DIRECT_URL` or `DATABASE_URL` to be set: without one
   it writes no file and still succeeds. If the file holds only `-- This is an empty migration.`,
   the two schemas match: delete the new folder.

3. Put these three lines around the SQL in `migration.sql`. The tool does not write them:

   ```sql
   BEGIN;
   SET LOCAL lock_timeout = '3s';

   <the generated SQL stands here>

   COMMIT;
   ```

   The tool sends the statements one by one, so without `BEGIN;` and `COMMIT;` a migration that
   fails leaves its first part behind. The second line makes it give up when it has waited three
   seconds for a table. The migrations already in the folder stay as they are: a changed file no
   longer matches the record of the database.

4. Write the matching `down.sql` with the same three lines around it.
5. Review both files, and keep the change additive where you can. Never drop a column in the same
   migration that renames it.
