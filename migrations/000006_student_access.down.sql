BEGIN;

ALTER TABLE student
    DROP COLUMN is_suspended;

COMMIT;
