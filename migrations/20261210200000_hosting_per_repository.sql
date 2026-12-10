-- Seam migration 13 of edge/src/storage.js.
-- Made by `node edge/src/storage-pg-schema.js 13`; edge/tests/storage-pg.test.js holds this file to it.
-- Do not edit: a change to the schema is a new file in migrations/.
DROP INDEX "public".hosted_app_system;

CREATE UNIQUE INDEX hosted_app_repository ON "public".hosted_app (system_id, repository);

INSERT INTO "public".migration (number, about, applied) VALUES (13, 'hosting in each system''s Look after it: one hosted app for each repository of a system, not one for each system (SEAM-HOST-1, JavaScript only)', 1796601600000);
