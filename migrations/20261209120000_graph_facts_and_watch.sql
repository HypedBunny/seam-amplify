-- Seam migration 11 of edge/src/storage.js.
-- Made by `node edge/src/storage-pg-schema.js 11`; edge/tests/storage-pg.test.js holds this file to it.
-- Do not edit: a change to the schema is a new file in migrations/.
CREATE TABLE "public".repo_facts (
        repo_graph_id BIGINT PRIMARY KEY REFERENCES "public".repo_graph (id),
        facts TEXT COLLATE "C" NOT NULL);

ALTER TABLE "public".repo_graph ADD COLUMN checked BIGINT;

ALTER TABLE "public".repo_graph ADD COLUMN outside TEXT COLLATE "C" NOT NULL DEFAULT '';

ALTER TABLE "public".repo_graph ADD COLUMN saved TEXT COLLATE "C" NOT NULL DEFAULT '';

INSERT INTO "public".migration (number, about, applied) VALUES (11, 'the facts of each file kept for updates, what the daily look saw of each branch, and the pull request that saves a graph in its repository (SEAM-LEARN-1, slice 4, JavaScript only): the live Seam cannot go back past it', 1796601600000);

ALTER TABLE "public".repo_facts ENABLE ROW LEVEL SECURITY;
