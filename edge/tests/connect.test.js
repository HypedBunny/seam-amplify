// Connecting through Seam's application (SEAM-APP (2)): the founder signs in, presses Connect, picks
// repositories on the host's own page (made up here), and comes back to Seam, where each repository
// is a system by itself, its first scan due at once. The installation the host's address names is
// never believed: only one that the host lists for this person's own token is acted on. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { MODEL, REPOSITORY_APP, SIGNIN } from "../src/facts.js";
import { connect, dump, MADE, makeApp, repository, runScans, setUp } from "./madeuphost.mjs";
import { ORIGIN, plane, signedIn } from "./plane.mjs";

// A refusal of the way back (SEAM-SPEC-1, S1): a redirect to Your systems, which then says why. The words said, or null.
async function refusal(who, answer) {
  if (answer.status !== 302 || answer.headers.get("location") !== "/systems/") return null;
  const said = /<div id="sx-toast" class="sx-toast is-error" role="alert"><p>([^<]*)/.exec((await who.get("/systems/")).text);
  return said && /not asked for here|does not list this installation/.test(said[1]) ? said[1] : null;
}

const systemsOf = (w, login) =>
  w.p.storage.all("SELECT system.* FROM system JOIN membership ON membership.system_id = system.id JOIN person ON person.id = membership.person_id WHERE person.login = ? AND membership.role = 'owner' AND system.removed IS NULL ORDER BY system.repository", login);

test("after installing, each repository picked on the host is a system by itself, its scan due at once, and the person's token is dropped", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.calls.length = 0;
  const { asked, location, back } = await connect(w);
  assert.equal(location.origin + location.pathname, SIGNIN.authorize);
  assert.equal(location.searchParams.get("client_id"), MADE.clientId);
  assert.equal(location.searchParams.get("redirect_uri"), `${ORIGIN}/systems/connected/back`);
  assert.ok(location.searchParams.get("state").length >= 40);
  assert.equal(asked.status, 302);
  assert.equal(back.status, 302);
  assert.equal(back.headers.get("location"), "/systems/");
  const made = systemsOf(w, "ada").filter((one) => one.via === "app");
  assert.deepEqual(made.map((one) => [one.name, one.repository, one.branch, one.installation_id, one.access_lost]), [["shop", "ada/shop", "main", "11", null], ["site", "ada/site", "trunk", "11", null]]);
  for (const one of made) {
    assert.ok(one.pairing.length >= 40 && one.pairing_digest.length === 64); // a code at random that nobody knows: no runner pairs with it
    const scan = w.p.storage.one("SELECT * FROM scan WHERE system_id = ?", one.id);
    assert.equal(scan.state, "waiting");
    assert.ok(scan.next_at <= w.p.state.now);
  }
  assert.deepEqual(w.host.calls.map((one) => [one.method, new URL(one.address).pathname]), [["POST", new URL(SIGNIN.exchange).pathname], ["GET", "/user/installations"], ["GET", "/user/installations/11/repositories"]]);
  for (const call of w.host.calls) assert.equal(call.redirect, "manual");
  assert.ok(!dump(w.p.storage).includes(MADE.token));
  const home = await w.ada.get(`/systems/${made[0].id}/`);
  assert.ok(home.text.includes("Looking now") && !home.text.includes("setup file"));
  const page = await w.ada.get("/systems/");
  assert.ok(page.text.includes("Seam added 2 systems and looks at each now."));
  assert.ok(!(await w.ada.get("/systems/")).text.includes("Seam added 2 systems")); // said once
});

test("an installation of one repository goes straight to its system; connecting again changes nothing", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  const { back } = await connect(w);
  const shop = systemsOf(w, "ada").find((one) => one.repository === "ada/shop");
  assert.equal(back.headers.get("location"), `/systems/${shop.id}/`);
  const again = await connect(w, w.ada, { setupAction: "update" });
  assert.equal(again.back.headers.get("location"), "/systems/");
  assert.equal(systemsOf(w, "ada").filter((one) => one.via === "app").length, 1);
  assert.ok((await w.ada.get("/systems/")).text.includes("Nothing changed"));
});

test("a made-up installation, or another person's, is refused, nothing is made, and its repositories are never asked for", async () => {
  for (const installation of ["13", "99999", "12x", ""]) {
    const w = await setUp();
    await makeApp(w);
    w.host.calls.length = 0;
    const { back } = await connect(w, w.ada, { installation });
    if (installation === "12x" || installation === "") {
      // not a number: taken as none named, so the person's own installations are acted on, and only those
      assert.deepEqual(systemsOf(w, "ada").filter((one) => one.via === "app").every((one) => ["11", "12"].includes(one.installation_id)), true);
      continue;
    }
    assert.equal(back.status, 302, installation);
    assert.equal(back.headers.get("location"), "/systems/", installation);
    assert.match((await w.ada.get("/systems/")).text, /does not list this installation of Seam&#x27;s application for your account, so Seam added nothing/);
    assert.equal(systemsOf(w, "ada").filter((one) => one.via === "app").length, 0);
    assert.ok(!w.host.calls.some((one) => one.address.includes(`/user/installations/${installation}/`)), installation);
  }
});

test("break: with the check of whose installation it is taken out, another person's repositories would become this person's systems", async () => {
  const loose = (installations, wanted) => (wanted === null ? installations : [{ id: wanted, login: "anyone" }]); // the address believed
  const p = await plane({ settings: (await import("./madeuphost.mjs")).WORKER, parts: { ownedInstallations: loose }, tuning: { SEAM_HOST_TIMEOUT_MS: 200 } });
  const { madeUpHost } = await import("./madeuphost.mjs");
  const host = madeUpHost();
  host.now = () => p.state.now;
  host.lax = true; // a host whose listing of an installation's repositories would answer any token
  p.context.fetch = host.fetch;
  const w = { p, host, ada: await signedIn(p, "code-of-ada") };
  await makeApp(w);
  const { back } = await connect(w, w.ada, { installation: "13" });
  assert.equal(await refusal(w.ada, back), null);
  assert.deepEqual(systemsOf(w, "ada").map((one) => one.repository), ["ben/books"]); // what the check stops
  // and with the check in place, the same lax host gives nothing
  const real = await setUp();
  real.host.lax = true;
  await makeApp(real);
  assert.ok(await refusal(real.ada, (await connect(real, real.ada, { installation: "13" })).back));
  assert.equal(systemsOf(real, "ada").length, 1); // the system of the setup file that setUp made, and nothing else
});

test("the way back refuses no state, another state, a used state and another session's state, and asks the host nothing then", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.calls.length = 0;
  assert.ok(await refusal(w.ada, await w.ada.get("/systems/connected/back?code=made-up-code&state=none")));
  const asked = await w.ada.get("/systems/connected?installation_id=11&setup_action=install");
  const state = new URL(asked.headers.get("location")).searchParams.get("state");
  const other = await signedIn(w.p, "code-of-ada"); // the same account, another browser
  assert.ok(await refusal(other, await other.get(`/systems/connected/back?code=made-up-code&state=${state}`)));
  assert.ok(await refusal(w.ada, await w.ada.get(`/systems/connected/back?code=made-up-code&state=${state}x`))); // another: and the state is used now
  assert.ok(await refusal(w.ada, await w.ada.get(`/systems/connected/back?code=made-up-code&state=${state}`)));
  assert.ok(await refusal(w.ada, await w.ada.get(`/systems/connected/back?state=${state}`))); // no code
  assert.equal(w.host.calls.length, 0);
  assert.equal(systemsOf(w, "ada").filter((one) => one.via === "app").length, 0);
});

test("each person's way back acts on their own installations: the reviewer connects theirs, and gets no one else's", async () => {
  const w = await setUp();
  await makeApp(w);
  const { back } = await connect(w, w.reviewer, { installation: "13", code: "code-of-ben-at-host" });
  assert.equal(back.status, 302);
  assert.deepEqual(systemsOf(w, "ben").map((one) => one.repository), ["ben/books"]);
  assert.ok(await refusal(w.reviewer, (await connect(w, w.reviewer, { installation: "11", code: "code-of-ben-at-host" })).back));
  assert.equal(systemsOf(w, "ada").filter((one) => one.via === "app").length, 0);
});

test("after signing in on the way, a person with no number in the address gets their own installations, at most three", async () => {
  const w = await setUp();
  await makeApp(w);
  assert.equal((await w.nobody.get("/systems/connected?installation_id=11")).headers.get("location"), "/?next=/systems/connected");
  w.host.calls.length = 0;
  const { back } = await connect(w, w.ada, { installation: null });
  assert.equal(back.status, 302);
  const made = systemsOf(w, "ada").filter((one) => one.via === "app");
  assert.deepEqual([...new Set(made.map((one) => one.installation_id))].sort(), ["11", "12"]);
  assert.equal(made.filter((one) => one.installation_id === "12").length, 47); // the first page of 100 of acme-org, up to Seam's 50 systems a person (setUp's one, ada's two)
  const said = (await w.ada.get("/systems/")).text;
  assert.ok(said.includes("as many systems as Seam takes for one person") && said.includes("the first 100 repositories of an account"));
});

test("a repository taken off on the host is said and no longer looked at; given again, it is looked at again; one of the setup file stays as it is", async () => {
  const w = await setUp();
  await makeApp(w);
  await w.ada.post("/systems/add", { name: "Site", repository: "ada/site", branch: "trunk" }); // the earlier way
  await connect(w);
  const shop = () => systemsOf(w, "ada").find((one) => one.repository === "ada/shop" && one.via === "app");
  assert.equal(systemsOf(w, "ada").filter((one) => one.repository === "ada/site").map((one) => one.via).join(), ""); // not made twice
  assert.ok((await w.ada.get("/systems/")).text.includes("ada/site is in Seam already, through the setup file, and stays as it is."));
  const all = w.host.repositories[11];
  w.host.repositories[11] = all.filter((one) => one.full_name !== "ada/shop");
  await connect(w, w.ada, { setupAction: "update" });
  assert.ok(shop().access_lost !== null);
  assert.ok((await w.ada.get(`/systems/${shop().id}/`)).text.includes("This repository is no longer given to Seam on"));
  assert.ok((await w.ada.get("/systems/")).text.includes("Seam no longer looks at ada/shop: it is no longer given to Seam"));
  w.p.storage.run("UPDATE scan SET state = 'stopped' WHERE system_id = ?", shop().id);
  w.host.repositories[11] = all;
  await connect(w, w.ada, { setupAction: "update" });
  assert.equal(shop().access_lost, null);
  assert.equal(w.p.storage.one("SELECT state FROM scan WHERE system_id = ?", shop().id).state, "waiting");
  assert.ok((await w.ada.get("/systems/")).text.includes("Seam looks again at ada/shop."));
});

test("a host that fails on the way back keeps nothing and says so in words; with no application, or the earlier one, nothing is offered", async () => {
  for (const mode of ["down", "slow", "moved", "large"]) {
    const w = await setUp();
    await makeApp(w);
    w.host.mode = mode;
    const { back } = await connect(w);
    assert.equal(back.headers.get("location"), "/systems/", mode);
    assert.equal(systemsOf(w, "ada").filter((one) => one.via === "app").length, 0, mode);
    w.host.mode = "plain";
    assert.ok((await w.ada.get("/systems/")).text.includes("Seam added nothing; press Check what"), mode);
  }
  const w = await setUp();
  assert.equal((await w.ada.get("/systems/connected?installation_id=11")).headers.get("location"), "/systems/");
  await makeApp(w);
  w.p.storage.run("UPDATE host_app SET key_box = ''"); // the earlier application, with no key
  assert.equal((await w.ada.get("/systems/connected?installation_id=11")).headers.get("location"), "/systems/");
  assert.ok(!(await w.ada.get("/systems/")).text.includes("Connect Seam to your repositories"));
});

test("Your systems and Add a system lead with Connect and say what Seam can and cannot do; the setup file stays, not first", async () => {
  const w = await setUp();
  await makeApp(w);
  const fresh = await signedIn(w.p, "code-of-dee"); // no system yet
  const page = (await fresh.get("/systems/")).text;
  assert.ok(page.includes(`<a class="sx-btn sx-btn-primary" href="${REPOSITORY_APP.install(MADE.slug)}" rel="noopener noreferrer">`));
  assert.ok(page.includes("What Seam can and cannot do with this access"));
  for (const sentence of [...Object.values(REPOSITORY_APP.plain), REPOSITORY_APP.never]) assert.ok(page.includes(sentence.replaceAll("'", "&#x27;")), sentence);
  // two short lists: each can with a tick, the cannot with a cross; the one primary button above them
  const can = page.slice(page.indexOf('aria-label="What Seam can do"'), page.indexOf('aria-label="What Seam cannot do"'));
  assert.equal(can.split('<li><svg class="sx-i sx-yes"').length - 1, Object.keys(REPOSITORY_APP.plain).length);
  assert.ok(page.includes(`aria-label="What Seam cannot do"><li><svg class="sx-i sx-no"`));
  assert.equal(page.split("sx-btn-primary").length - 1, 1);
  assert.ok(page.indexOf("sx-btn-primary") < page.indexOf('aria-label="What Seam can do"'));
  assert.ok(page.includes('Add a system by hand</a>') && page.includes('href="/systems/add"'));
  const add = (await fresh.get("/systems/add")).text;
  assert.ok(add.indexOf("Connect Seam to your repositories") < add.indexOf("The earlier way: add a setup file"));
  const typed = await fresh.post("/systems/add", { name: "Books", repository: "dee/books", branch: "main" }); // and it still works
  assert.match(typed.headers.get("location"), /^\/systems\/[0-9]+\/setup$/);
  assert.ok(!(await w.ada.get("/systems/")).text.includes("What Seam can and cannot do with this access"), "with systems, the promise is at the connect step only");
});

// --- SEAM-FIX-1: what the first real test found.

// Follow Seam's own way to read again what the host gives Seam, from the help of the connect step (Add a system).
async function readAgain(w, who = w.ada) {
  const page = (await who.get("/systems/add")).text;
  const link = /href="(\/systems\/connected)"/.exec(page);
  if (link === null) return null;
  const asked = await who.get(link[1]);
  const location = new URL(asked.headers.get("location"));
  return who.get(`/systems/connected/back?code=made-up-code&state=${location.searchParams.get("state")}`);
}

test("F1: a removed system comes back as a new one, looked at from the start, though the host's own page sends nobody back", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1); // ada/shop only, as the real test had one repository
  w.host.reach[MADE.token] = [11]; // and one installation
  await connect(w);
  const first = systemsOf(w, "ada").find((one) => one.repository === "ada/shop");
  await runScans(w);
  assert.ok(w.p.storage.one("SELECT count(*) AS n FROM finding WHERE system_id = ?", first.id).n > 0);
  assert.equal((await w.ada.post(`/systems/${first.id}/settings/remove`, { sure: "yes" })).headers.get("location"), "/systems/");
  assert.equal(systemsOf(w, "ada").filter((one) => one.via === "app").length, 0);
  // Connect leads to the host's own page; the installation holds ada/shop still, so its Save does nothing and nobody comes back.
  assert.ok((await w.ada.get("/systems/add")).text.includes(`href="${REPOSITORY_APP.install(MADE.slug)}"`)); // the connect step is behind Add a system
  assert.equal(w.host.installPage(11, ["ada/shop"]), null);
  // the connect step offers Seam's own way, under the same rules as the way back.
  const back = await readAgain(w);
  assert.notEqual(back, null, "the connect step offers no way that does not wait for the host to send the person back");
  const again = systemsOf(w, "ada").find((one) => one.repository === "ada/shop");
  assert.ok(again && again.id !== first.id && again.via === "app" && again.installation_id === "11");
  assert.equal(back.headers.get("location"), `/systems/${again.id}/`);
  assert.equal(w.p.storage.one("SELECT state FROM scan WHERE system_id = ?", again.id).state, "waiting");
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM finding WHERE system_id = ?", again.id).n, 0);
  assert.ok((await w.ada.get(`/systems/${again.id}/`)).text.includes("Looking now"));
  // the same rules: a state used once, and only what the host lists for this person
  assert.ok(await refusal(w.ada, await w.ada.get(`/systems/connected/back?code=made-up-code&state=${"x".repeat(43)}`)));
  assert.equal(systemsOf(w, "ada").filter((one) => one.via === "app").length, 1);
});

test("F2: Remove Seam says what it does for a system of the application, and names no setup file; a system of the setup file reads as before", async () => {
  const w = await setUp();
  await makeApp(w);
  await connect(w);
  const shop = systemsOf(w, "ada").find((one) => one.repository === "ada/shop");
  const page = (await w.ada.get(`/systems/${shop.id}/settings`)).text;
  assert.ok(!page.includes("Delete one file") && !page.includes("seam.yml"), "the setup file's words, for a system that has no setup file");
  assert.ok(page.includes("Seam stops looking at this repository and deletes its copy of the findings."));
  assert.ok(page.includes("The repository stays given to Seam's application on"));
  assert.ok(page.includes(`href="${REPOSITORY_APP.install(MADE.slug)}"`));
  assert.ok(page.includes("brings it back as a new system, looked at from the start"));
  const old = (await w.ada.get(`/systems/${w.system}/settings`)).text;
  assert.ok(old.includes("Delete one file. There is nothing else to remove.") && !old.includes("stays given to Seam"));
});

// The row of Your systems that names this repository.
const rowOf = (page, id) => page.split('<li class="ls-row">').slice(1).find((one) => one.includes(`href="/systems/${id}/"`)) ?? "";

test("F3: Your systems says what is true for a system of the application: looking now, then what needs the person, and a system lost", async () => {
  const w = await setUp();
  await makeApp(w);
  await connect(w);
  const app = systemsOf(w, "ada").find((one) => one.via === "app");
  const looking = rowOf((await w.ada.get("/systems/")).text, app.id);
  assert.ok(!looking.includes("waiting for the setup file") && !looking.includes("Needs you"), "the setup file's state, for a system of the application");
  assert.ok(looking.includes("Looking</span>"));
  await runScans(w);
  const looked = rowOf((await w.ada.get("/systems/")).text, app.id);
  assert.ok(looked.includes("Needs you") && /\d+ things? needs? you\.|Approve a fix\.|Prepare a fix\.|A problem needs a person\./.test(looked), looked);
  w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name !== "ada/shop");
  await connect(w, w.ada, { setupAction: "update" });
  const lost = rowOf((await w.ada.get("/systems/")).text, app.id);
  assert.ok(lost.includes("No longer given to Seam on") && lost.includes("Not watched</span>"));
  // a system of the setup file: its own state and its need, as before
  const old = rowOf((await w.ada.get("/systems/")).text, w.system);
  assert.ok(old.includes("Needs you") && old.includes("Open it to see what to do."), old);
});

// --- Whose repository becomes whose system (the orchestrator's review of SEAM-APP).

const readOnly = (full) => ({ ...repository(full, { isPrivate: true }), permissions: { admin: false, maintain: false, push: false, triage: false, pull: true } });

test("a repository that the person can read but does not administer never becomes their system, is never scanned, and is named", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = [...w.host.repositories[11], readOnly("ada/payroll"), { ...repository("ada/notes"), permissions: undefined }, { ...repository("ada/wiki"), permissions: { admin: "true", push: true, pull: true } }];
  await connect(w);
  const made = systemsOf(w, "ada").filter((one) => one.via === "app").map((one) => one.repository);
  assert.deepEqual(made, ["ada/shop", "ada/site"]); // the two this person administers, and no other: not one whose answer has no permissions, not one whose "admin" is not the truth value
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM scan").n, 2);
  const page = (await w.ada.get("/systems/")).text;
  assert.match(page, /Seam did not add ada\/payroll, ada\/notes, ada\/wiki: you can see them on .* but do not administer them/);
  // a person who administers nothing of the installation gets nothing, and is told
  const none = await setUp();
  await makeApp(none);
  none.host.repositories[11] = [readOnly("ada/payroll")];
  const { back } = await connect(none);
  assert.equal(back.headers.get("location"), "/systems/");
  assert.equal(systemsOf(none, "ada").filter((one) => one.via === "app").length, 0);
  const said = (await none.ada.get("/systems/")).text;
  assert.ok(said.includes("Seam did not add ada/payroll") && !said.includes("Nothing changed"));
});

test("break: with the administrator's rule taken out, a repository the person can only read becomes their system and is scanned", async () => {
  const { madeUpHost, WORKER } = await import("./madeuphost.mjs");
  const p = await plane({ settings: WORKER, parts: { administers: () => true }, tuning: { SEAM_HOST_TIMEOUT_MS: 200 } });
  const host = madeUpHost();
  host.now = () => p.state.now;
  p.context.fetch = host.fetch;
  const w = { p, host, ada: await signedIn(p, "code-of-ada") };
  await makeApp(w);
  host.repositories[11] = [readOnly("ada/payroll")];
  await connect(w);
  assert.deepEqual(systemsOf(w, "ada").map((one) => one.repository), ["ada/payroll"]); // what the rule stops
  assert.equal(p.storage.one("SELECT count(*) AS n FROM scan").n, 1);
});

test("F7 and S1: a made-up installation, and a way back not asked for here, are said on Your systems after a redirect, so the address keeps no code of the way back", async () => {
  const w = await setUp();
  await makeApp(w);
  const cases = [
    [async () => (await connect(w, w.ada, { installation: "1" })).back, "does not list this installation of Seam&#x27;s application for your account, so Seam added nothing. Install it on your own account: press Add a system on Your systems."],
    [() => w.ada.get("/systems/connected/back?code=made-up-code&state=none"), "This was not asked for here. Go back to Your systems, press Add a system, and press Connect again."],
  ];
  for (const [refuse, words] of cases) {
    const answer = await refuse();
    assert.equal(answer.status, 302, "S1: the refusal answers at the address that holds the host's code");
    assert.equal(answer.headers.get("location"), "/systems/");
    const page = (await w.ada.get("/systems/")).text;
    assert.ok(page.includes("<title>Your systems · Seam</title>") && page.includes('class="sx-brand"') && page.includes("Add a system"));
    assert.ok(page.includes(words), words);
    assert.ok(!(await w.ada.get("/systems/")).text.includes(words), "said once");
  }
  assert.equal(systemsOf(w, "ada").filter((one) => one.via === "app").length, 0);
  // with no application kept, a refused way back is said too, and not left in the session
  const bare = await setUp();
  assert.equal((await bare.ada.get("/systems/connected/back?code=made-up-code&state=none")).headers.get("location"), "/systems/");
  assert.ok((await bare.ada.get("/systems/")).text.includes("This was not asked for here."));
  assert.ok(!(await bare.ada.get("/systems/")).text.includes("This was not asked for here."));
});

// --- SEAM-SPEC-1, S2: the pages of a system of the application say only what is true for it.

const SETUP_WORDS = /setup file|seam\.yml|pairing|monthly budget|AI stages|quick check|full check-up|Go live|your own pipeline/i;

test("S2: Settings of a system of the application names no setup file, job, pairing, budget or AI stage; a system of the setup file reads as before", async () => {
  const w = await setUp();
  await makeApp(w);
  await connect(w);
  const shop = systemsOf(w, "ada").find((one) => one.repository === "ada/shop");
  const page = (await w.ada.get(`/systems/${shop.id}/settings`)).text;
  const found = page.match(SETUP_WORDS);
  assert.equal(found, null, `Settings of a system of the application says "${found?.[0]}"`);
  assert.ok(page.includes("Seam reads what this system is built from through its application on"));
  assert.ok(page.includes(`Seam asks for no AI account and no key for this system. "Ask for a change" uses the AI account of this Seam's operator, with ${MODEL.agents.provider}.`)); // SEAM-JOBS-1, slice 3
  assert.ok(page.includes("No budget") && page.includes(`Seam's daily look, the issues it files and "Fix this" cost nothing. "Ask for a change" is paid by this Seam's operator, at most $3.00 a change.`));
  assert.ok(page.includes("Seam never gets a key to your cloud"));
  const old = (await w.ada.get(`/systems/${w.system}/settings`)).text;
  assert.ok(old.includes("First monthly budget $40, written in the setup file · $0 used") && old.includes("The quick check uses no AI") && old.includes("From Go live,"));
});

test("S2: the earlier way's setup page and its stage pages send a system of the application to its home, and never show its pairing code", async () => {
  const w = await setUp();
  await makeApp(w);
  await connect(w);
  const shop = systemsOf(w, "ada").find((one) => one.repository === "ada/shop");
  for (const path of ["setup", "stage/check-up", "stage/safety-net", "stage/plan"]) {
    const answer = await w.ada.get(`/systems/${shop.id}/${path}`);
    assert.ok(!answer.text.includes(shop.pairing), `${path} shows the pairing code that nobody may know`);
    assert.equal(answer.status, 302, path);
    assert.equal(answer.headers.get("location"), `/systems/${shop.id}/`, path);
  }
  for (const path of ["setup", "stage/check-up"]) assert.equal((await w.ada.get(`/systems/${w.system}/${path}`)).status, 200, `a system of the setup file keeps its ${path}`);
});
