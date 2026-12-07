-- Seam migration 8 of edge/src/storage.js.
-- Made by `node edge/src/storage-pg-schema.js 8`; edge/tests/storage-pg.test.js holds this file to it.
-- Do not edit: a change to the schema is a new file in migrations/.
ALTER TABLE "public".person ADD COLUMN contact_email TEXT COLLATE "C" NOT NULL DEFAULT '';

ALTER TABLE "public".person ADD COLUMN contact_consent BIGINT;

ALTER TABLE "public".person ADD COLUMN contact_asked BIGINT;

INSERT INTO "public".migration (number, about, applied) VALUES (8, 'a person''s e-mail address and consent to be written to, opt-in only (SEAM-AMPLIFY-1, JavaScript only): the live Seam cannot go back past it', 1796601600000);
