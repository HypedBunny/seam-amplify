// E-mail from the operator, by consent only (SEAM-AMPLIFY-1, SEAM_CONTACT_OPT_IN=1): asked once on Your
// systems; kept only with an address and the box ticked; withdrawn at any time, and then deleted.

import assert from "node:assert/strict";
import { test } from "node:test";
import { CONSENT_LABEL, contactAddress } from "../src/pages-contact.js";
import { browser, plane, SETTINGS, signedIn } from "./plane.mjs";

const ON = { ...SETTINGS, SEAM_CONTACT_OPT_IN: "1" };
const row = (p, login) => ({ ...p.storage.one("SELECT contact_email, contact_consent, contact_asked FROM person WHERE login = ?", login) });

test("without the switch there is no card, no page, and nothing to keep", async () => {
  const p = await plane();
  const ada = await signedIn(p);
  assert.doesNotMatch((await ada.get("/systems/")).text, /May we e-mail you about Seam\?/);
  assert.equal((await ada.get("/contact")).status, 404);
  assert.equal((await ada.post("/contact", { do: "save", email: "ada@example.com", consent: "yes" })).status, 404);
  assert.deepEqual(row(p, "ada"), { contact_email: "", contact_consent: null, contact_asked: null });
});

test("the card asks once; No thanks keeps nothing and does not ask again", async () => {
  const p = await plane({ settings: ON });
  const ada = await signedIn(p);
  const page = (await ada.get("/systems/")).text;
  assert.match(page, /May we e-mail you about Seam\?/);
  assert.ok(page.includes(CONSENT_LABEL));
  const skipped = await ada.post("/contact", { from: "systems", do: "skip" });
  assert.equal(skipped.headers.get("location"), "/systems/");
  assert.equal(row(p, "ada").contact_email, "");
  assert.notEqual(row(p, "ada").contact_asked, null);
  assert.doesNotMatch((await ada.get("/systems/")).text, /May we e-mail you about Seam\?/);
});

test("an address is kept only with the box ticked; break: without it, or with an odd address, nothing is kept", async () => {
  const p = await plane({ settings: ON });
  const ada = await signedIn(p);
  await ada.get("/contact");
  const unticked = await ada.post("/contact", { do: "save", email: "ada@example.com" });
  assert.match(unticked.text, /Tick the box to agree/);
  assert.equal(row(p, "ada").contact_email, "");
  for (const odd of ["", "ada", "ada@example", "a b@example.com", `${"a".repeat(250)}@example.com`]) {
    const answer = await ada.post("/contact", { do: "save", email: odd, consent: "yes" });
    assert.match(answer.text, /Write one e-mail address/, odd);
  }
  assert.equal(row(p, "ada").contact_email, "");
  const saved = await ada.post("/contact", { do: "save", email: "  ada@example.com ", consent: "yes" });
  assert.equal(saved.status, 302);
  assert.equal(row(p, "ada").contact_email, "ada@example.com");
  assert.notEqual(row(p, "ada").contact_consent, null);
  assert.match((await ada.get("/contact")).text, /You agreed on \d{4}-\d{2}-\d{2} that the operator may e-mail you at <b>ada@example\.com<\/b>/);
  assert.equal((await ada.post("/contact", { do: "send-everything" })).status, 400);
});

test("withdrawing deletes the address at once; the operator sees only who agreed", async () => {
  const p = await plane({ settings: ON });
  const ada = await signedIn(p); // 101: the operator
  const ben = await signedIn(p, "code-of-ben");
  await ben.get("/contact");
  await ben.post("/contact", { do: "save", email: "ben@example.com", consent: "yes" });
  await ada.get("/systems/");
  await ada.post("/contact", { from: "systems", do: "skip" });
  const people = (await ada.get("/operator/people")).text;
  assert.match(people, /Who agreed to be e-mailed/);
  assert.match(people, /<b>ben<\/b> ben@example\.com/);
  assert.doesNotMatch(people, /<b>ada<\/b> [^<]*@/);
  await ben.post("/contact", { do: "withdraw" });
  assert.deepEqual([row(p, "ben").contact_email, row(p, "ben").contact_consent], ["", null]);
  assert.doesNotMatch((await ada.get("/operator/people")).text, /ben@example\.com/);
});

test("the address check takes one plain address and nothing else", () => {
  assert.equal(contactAddress(" mila@bakery.example "), "mila@bakery.example");
  for (const odd of ["mila", "mila@", "@bakery.example", "mila@bakery", "mila@@bakery.example", "mi la@bakery.example", "mila@bakery..example"]) assert.equal(contactAddress(odd), null, odd);
});
