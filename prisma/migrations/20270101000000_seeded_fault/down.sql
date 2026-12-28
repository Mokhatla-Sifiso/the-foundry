BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE "user" DROP COLUMN "seededFault";
COMMIT;
