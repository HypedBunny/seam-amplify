-- Seam migration 15 of edge/src/storage.js.
-- Made by `node edge/src/storage-pg-schema.js 15`; edge/tests/storage-pg.test.js holds this file to it.
-- Do not edit: a change to the schema is a new file in migrations/.
ALTER TABLE "public".hosted_app ADD COLUMN environment TEXT COLLATE "C" NOT NULL DEFAULT 'production';

ALTER TABLE "public".hosted_app ADD COLUMN sha TEXT COLLATE "C" NOT NULL DEFAULT '';

DROP INDEX "public".hosted_app_repository;

CREATE UNIQUE INDEX hosted_app_repository ON "public".hosted_app (system_id, repository, environment);

INSERT INTO "public".migration (number, about, applied) VALUES (15, 'hosting environments: production and staging rows for one repository, each with the commit it last put live (SEAM-HOST-2, JavaScript only)', 1796601600000);
