BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE "user" ADD COLUMN "seededFault" TEXT;
COMMIT;
