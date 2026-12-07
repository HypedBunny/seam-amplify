// Who signed in and when (SEAM-ONBOARD-1): each sign-in counted and kept with the least, a refused
// sign-in kept apart, the record deleted after its keeping time, the operator's People page that
// nobody else opens, the privacy policy that says it, and a live Seam that moves to it with its
// sessions open. Made-up people only. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { signIn, SIGNIN } from "../src/facts.js";
import { REFUSED_MOST, SIGN_IN_KEEP_DAYS, tidySignIns } from "../src/model.js";
import { ALARM_STEPS } from "../src/durable.js";
import { keyDigest } from "../src/session.js";
import { migrate, MIGRATIONS } from "../src/storage.js";
import { openNode } from "../src/storage-node.js";
import { setUp } from "./madeuphost.mjs";
import { browser, PEOPLE, plane, SETTINGS, signedIn } from "./plane.mjs";
import { columnNames } from "./storage.mjs";

const DAY = 24 * 60 * 60 * 1000;
const columns = (storage, table) => columnNames(storage, table);

test("each sign-in is counted and kept with the least: who and when, and nothing of a token, an e-mail address, an address or a browser", async () => {
  const w = await setUp(); // ada signed in once
  w.p.state.people = { ...PEOPLE, "code-of-ada": ["101", "ada", "Ada Example"] };
  const first = w.p.storage.one("SELECT * FROM person WHERE host_id = '101'");
  assert.equal(first.sign_ins, 1);
  assert.equal(first.last_sign_in, first.joined);
  const before = w.p.state.now;
  await signedIn(w.p, "code-of-ada");
  const ada = w.p.storage.one("SELECT * FROM person WHERE host_id = '101'");
  assert.deepEqual([ada.sign_ins, ada.name, ada.joined], [2, "Ada Example", first.joined]);
  assert.ok(ada.last_sign_in > before);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM sign_in WHERE person_id = ?", ada.id).n, 2);
  assert.deepEqual(columns(w.p.storage, "person"), ["contact_asked", "contact_consent", "contact_email", "host_id", "id", "joined", "last_sign_in", "login", "name", "sign_ins", "tour"]);
  assert.deepEqual([ada.contact_email, ada.contact_consent], ["", null]); // a sign-in keeps no e-mail address
  assert.deepEqual(columns(w.p.storage, "sign_in"), ["at", "id", "person_id"]);
  assert.deepEqual(columns(w.p.storage, "refused_sign_in"), ["at", "id", "login"]);
});

test("the host's answer gives the display name and nothing else of the account", async () => {
  const settings = { [SIGNIN.clientId]: "made-up-id", [SIGNIN.clientSecret]: "made-up-secret" };
  const fetcher = async (address) => new Response(JSON.stringify(address === SIGNIN.exchange ? { access_token: "made-up-token" } : { id: 7, login: "ada", name: "Ada Example", email: ["ada", "example.com"].join("@") }), { status: 200 });
  assert.deepEqual(await signIn.finish(settings, fetcher, "made-up-code", "https://seam.example.com/sign-in/back"), ["7", "ada", "Ada Example"]);
  const unnamed = async (address) => new Response(JSON.stringify(address === SIGNIN.exchange ? { access_token: "made-up-token" } : { id: 7, login: "ada", name: null }), { status: 200 });
  assert.deepEqual(await signIn.finish(settings, unnamed, "made-up-code", "https://seam.example.com/sign-in/back"), ["7", "ada", ""]);
});

test("a refused sign-in is kept apart, with its login name and the time, and makes no person", async () => {
  const w = await setUp();
  const at = w.p.state.now;
  const eve = await signedIn(w.p, "code-of-eve"); // 105 is not on the list
  assert.equal((await eve.get("/systems/")).status, 302);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM person WHERE host_id = '105'").n, 0);
  const refused = w.p.storage.all("SELECT login, at FROM refused_sign_in");
  assert.equal(refused.length, 1);
  assert.equal(refused[0].login, "eve");
  assert.ok(refused[0].at > at);
});

test("the record is deleted after its keeping time, at each sign-in and by a step of the alarm; the refused list stays bounded", async () => {
  assert.equal(SIGN_IN_KEEP_DAYS, 365);
  assert.ok(ALARM_STEPS.includes(tidySignIns));
  const w = await setUp();
  const now = w.p.state.now;
  const ada = w.p.storage.one("SELECT id FROM person WHERE login = 'ada'").id;
  w.p.storage.run("INSERT INTO sign_in (person_id, at) VALUES (?, ?), (?, ?)", ada, now - 366 * DAY, ada, now - DAY);
  w.p.storage.run("INSERT INTO refused_sign_in (login, at) VALUES ('old', ?), ('new', ?)", now - 366 * DAY, now - DAY);
  tidySignIns({ storage: w.p.storage, now });
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM sign_in WHERE at < ?", now - 365 * DAY).n, 0);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM sign_in WHERE at = ?", now - DAY).n, 1);
  assert.deepEqual(w.p.storage.all("SELECT login FROM refused_sign_in").map((row) => row.login), ["new"]);
  // at a sign-in too
  w.p.storage.run("INSERT INTO sign_in (person_id, at) VALUES (?, ?)", ada, w.p.state.now - 400 * DAY);
  await signedIn(w.p, "code-of-ada");
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM sign_in WHERE at < ?", w.p.state.now - 365 * DAY).n, 0);
  // a flood of refused accounts keeps the newest only
  for (let at = 0; at < REFUSED_MOST + 10; at++) w.p.storage.run("INSERT INTO refused_sign_in (login, at) VALUES (?, ?)", `x${at}`, now - 1000 + at);
  tidySignIns({ storage: w.p.storage, now });
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM refused_sign_in").n, REFUSED_MOST);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM refused_sign_in WHERE login = ?", `x${REFUSED_MOST + 9}`).n, 1);
});

test("People shows the operator each person, the last sign-ins and the refused ones; nobody else opens it", async () => {
  const w = await setUp();
  await signedIn(w.p, "code-of-eve");
  await signedIn(w.p, "code-of-ben");
  const page = await w.ada.get("/operator/people");
  assert.equal(page.status, 200);
  assert.ok(page.text.includes("<h1>People</h1>"));
  for (const login of ["ada", "ben", "cy", "dee"]) assert.ok(page.text.includes(`<td>${login}</td>`), login);
  assert.ok(/<td>ben<\/td><td>[^<]*<\/td><td>[^<]+<\/td><td>[^<]+<\/td><td>2<\/td>/.test(page.text), "ben: two sign-ins");
  assert.equal((page.text.match(/<li class="sx-signin">/g) ?? []).length, 5); // ada, ben, cy, dee, then ben again; eve was refused
  assert.ok(page.text.includes("Refused sign-ins") && page.text.includes("<b>eve</b>"));
  assert.ok((await w.ada.get("/operator/repository-app")).text.includes('href="/operator/people"'), "the operator's page leads there");
  // the owner of a system who is not the operator, a reviewer, and a signed-out visitor: as on the other operator pages
  await w.reviewer.post("/systems/add", { name: "Ben's", repository: "ben/site", branch: "main" });
  for (const who of [w.reviewer, w.invited, w.stranger]) {
    const people = await who.get("/operator/people");
    const legal = await who.get("/operator/legal");
    assert.deepEqual([people.status, people.text], [legal.status, legal.text]);
    assert.equal(people.status, 403);
  }
  const out = await w.nobody.get("/operator/people");
  assert.deepEqual([out.status, out.headers.get("location")], [302, "/?next=/operator/people"]);
  assert.equal((await w.reviewer.post("/operator/people", {})).status, 403);
});

test("the privacy policy names the record of sign-ins, why it is kept, and for how long", async () => {
  const w = await setUp();
  const privacy = (await w.nobody.get("/privacy")).text.replaceAll("&#x27;", "'");
  for (const words of ["A record of each sign-in", "so the operator knows who used this Seam and when", "12 months", "a refused sign-in", "no network address"]) assert.ok(privacy.includes(words), words);
});

test("a live Seam moves to the record: the person of before keeps their row, an open session keeps working, and the next sign-in counts", async () => {
  const storage = openNode();
  const old = Date.UTC(2026, 9, 1);
  migrate(storage, old, MIGRATIONS.filter((one) => one.number <= 6));
  const id = storage.one("INSERT INTO person (host_id, login, joined) VALUES ('101', 'ada', ?) RETURNING id", old).id;
  const key = "k".repeat(32);
  const p = await plane({ storage });
  storage.run("INSERT INTO session (key, data, expires) VALUES (?, ?, ?)", await keyDigest({}, SETTINGS.SEAM_SECRET_KEY, key), JSON.stringify({ person: id }), p.state.now + DAY);
  const open = browser(p);
  open.jar.set("__Host-session", key);
  const list = await open.get("/systems/");
  assert.equal(list.status, 200);
  assert.ok(list.text.includes("ada"));
  assert.equal(storage.one("SELECT max(number) AS n FROM migration").n, MIGRATIONS.at(-1).number);
  const kept = storage.one("SELECT * FROM person WHERE id = ?", id);
  assert.deepEqual([kept.joined, kept.sign_ins, kept.last_sign_in, kept.name, kept.tour], [old, 0, null, "", ""]);
  await signedIn(p, "code-of-ada");
  const after = storage.one("SELECT * FROM person WHERE id = ?", id);
  assert.deepEqual([after.joined, after.sign_ins], [old, 1]);
  assert.ok(after.last_sign_in > old);
});
