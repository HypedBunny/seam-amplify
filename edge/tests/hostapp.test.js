// The repository application and the list of repositories (JavaScript only), against a made-up
// Git host: the operator makes the application in one step and nobody else can; what the host hands
// back is checked and its secret kept sealed; the sign-in moves to it; a person sees the
// repositories they let Seam see, page by page, account by account, and every refusal of the way
// back, and every host that is slow, down, too large or odd, is answered in words. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { CONTENT_POLICY, formPolicy } from "../src/handle.js";
import { appProblems, HOST_WEB, manifest, REPOSITORY_APP } from "../src/facts.js";
import { current } from "../src/hostapp.js";
import { open, seal } from "../src/secretbox.js";
import { dump, installation, listed, MADE, makeApp, repository, setUp, signInClient, stateOf, WORKER } from "./madeuphost.mjs";
import { browser, ORIGIN, plane, signedIn } from "./plane.mjs";

// --- Who may make it.

test("only the operator reaches the application's three addresses: the reviewer, an invited person, a stranger and nobody are refused", async () => {
  const w = await setUp();
  for (const who of ["reviewer", "invited", "stranger"]) {
    for (const [method, path] of [["GET", "/operator/repository-app"], ["GET", "/operator/repository-app/back?code=c&state=s"], ["POST", "/operator/repository-app/forget"]]) {
      const answer = await w[who].go(method, path, method === "POST" ? { form: { sure: "yes" } } : {});
      assert.equal(answer.status, 403, `${who} ${path}`);
      assert.equal(answer.text, "Only the operator of this Seam, the first account on its list, may do this.");
    }
  }
  assert.equal((await w.nobody.get("/operator/repository-app")).headers.get("location"), "/?next=/operator/repository-app");
  assert.equal((await w.nobody.post("/operator/repository-app/forget", { sure: "yes" })).status, 403);
  assert.equal(w.host.calls.length, 0); // nobody's request reached the host
  assert.equal((await w.ada.get("/operator/repository-app")).status, 200);
});

test("break: with the operator's check taken out of the rule, a reviewer reaches the operator's page", async () => {
  const roles = await import("../src/roles.js");
  const loose = (req, view, name, rules, isAllowed) => roles.enforce(req, view.rule === roles.OPERATOR ? { ...view, rule: roles.PERSON } : view, name, rules, isAllowed);
  const p = await plane({ settings: WORKER, parts: { enforce: loose } });
  const ben = await signedIn(p, "code-of-ben");
  assert.equal((await ben.get("/operator/repository-app")).status, 200);
});

test("the operator is the first account on the list, and an empty list has none", async () => {
  const { readSettings } = await import("../src/settings.js");
  assert.equal(readSettings({ ...WORKER, SEAM_ALLOWED_ACCOUNTS: "104, 101" }, {}).operator, "104");
  assert.equal(readSettings({ ...WORKER, SEAM_ALLOWED_ACCOUNTS: "", SEAM_DEBUG: "1" }, {}).operator, null);
});

// --- Making it from a manifest.

test("the operator's page posts the manifest of the least to the host's own page, and only that form may leave the site", async () => {
  const w = await setUp();
  const page = await w.ada.get("/operator/repository-app");
  assert.equal(page.headers.get("content-security-policy"), CONTENT_POLICY.replace("form-action 'self';", `form-action 'self' ${HOST_WEB};`));
  const form = /<form method="post" action="([^"]+)"><input type="hidden" name="manifest" value="([^"]+)">/.exec(page.text);
  const action = new URL(form[1].replaceAll("&amp;", "&"));
  assert.equal(action.origin + action.pathname, REPOSITORY_APP.register);
  assert.ok(action.searchParams.get("state").length >= 40);
  const sent = JSON.parse(form[2].replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#x27;", "'"));
  assert.deepEqual(sent, manifest(ORIGIN, "Seam (seam)"));
  assert.deepEqual(sent.default_permissions, { metadata: "read", contents: "write", issues: "write", pull_requests: "write", vulnerability_alerts: "read", secret_scanning_alerts: "read" });
  assert.deepEqual(sent.default_events, []);
  assert.deepEqual(appProblems(sent), []);
  assert.ok(!page.text.slice(page.text.indexOf(form[0])).split("</form>")[0].includes("csrfmiddlewaretoken")); // Seam's form token never goes to the host
  for (const path of ["/", "/systems/", `/systems/${w.system}/setup`, "/systems/add"]) assert.equal((await w.ada.get(path)).headers.get("content-security-policy"), CONTENT_POLICY, path);
});

test("break: the policy takes the Git host's address and no other, so a page cannot post a form elsewhere", () => {
  assert.throws(() => formPolicy("https://evil.example.com"), /nowhere else/);
  assert.ok(formPolicy(HOST_WEB).includes(`form-action 'self' ${HOST_WEB};`));
  assert.equal(formPolicy(HOST_WEB).replace(` ${HOST_WEB}`, ""), CONTENT_POLICY);
});

test("break: a manifest with other permissions than Seam's six, or what the host says it made, is found", () => {
  for (const change of [(m) => (m.default_permissions.contents = "read"), (m) => (m.default_permissions.metadata = "write"), (m) => delete m.default_permissions.issues, (m) => (m.default_permissions.administration = "write"), (m) => (m.default_permissions.workflows = "write"), (m) => (m.default_permissions.secrets = "read"), (m) => m.default_events.push("push"), (m) => (m.hook_attributes.active = true), (m) => (m.request_oauth_on_install = true)]) {
    const made = manifest(ORIGIN, "Seam");
    change(made);
    assert.notDeepEqual(appProblems(made), []);
  }
  assert.notDeepEqual(appProblems({ permissions: { metadata: "read" } }), []); // events not said
});

test("the way back keeps the application, its secret sealed and never shown, and the sign-in moves to it", async () => {
  const w = await setUp();
  assert.equal(await signInClient(w), "first-client");
  const { back } = await makeApp(w);
  assert.equal(back.headers.get("location"), "/operator/repository-app");
  const conversions = w.host.calls.filter((one) => one.address === REPOSITORY_APP.conversion("made-up-code"));
  assert.equal(conversions.length, 1);
  assert.equal(conversions[0].redirect, "manual");
  assert.ok(conversions[0].signal);
  const row = current(w.p.storage);
  assert.equal(row.client_id, MADE.clientId);
  assert.equal(row.slug, MADE.slug);
  assert.ok(!dump(w.p.storage).includes(MADE.secret) && !dump(w.p.storage).includes("PRIVATE KEY"));
  const shown = await w.ada.get("/operator/repository-app");
  assert.ok(shown.text.includes("Done. People now sign in through Seam (seam)"));
  assert.ok(!shown.text.includes(MADE.secret) && shown.text.includes(REPOSITORY_APP.install(MADE.slug)));
  assert.equal(shown.headers.get("content-security-policy"), CONTENT_POLICY); // no form to the host once it is kept
  assert.equal(await signInClient(w), MADE.clientId);
});

test("the way back refuses no state, another state, a used state and a state of another session, and asks the host nothing then", async () => {
  const w = await setUp();
  assert.equal((await w.ada.get("/operator/repository-app/back?code=made-up-code&state=none")).status, 403); // no state was made
  const page = await w.ada.get("/operator/repository-app");
  const state = stateOf(/action="([^"]+)"/.exec(page.text.split('<form method="post" action="https://')[1] ? page.text.slice(page.text.indexOf('<form method="post" action="https://')) : "")[1].replaceAll("&amp;", "&"));
  const otherSession = await signedIn(w.p, "code-of-ada"); // the same account, another browser
  assert.equal((await otherSession.get(`/operator/repository-app/back?code=made-up-code&state=${state}`)).status, 403);
  assert.equal((await w.ada.get(`/operator/repository-app/back?code=made-up-code&state=${state}x`)).status, 403); // another state: and this one is now used
  assert.equal((await w.ada.get(`/operator/repository-app/back?code=made-up-code&state=${state}`)).status, 403);
  assert.equal(w.host.calls.length, 0);
  assert.equal(current(w.p.storage), null);
  await makeApp(w);
  const again = await w.ada.get(`/operator/repository-app/back?code=made-up-code&state=${state}`);
  assert.equal(again.status, 403); // used
});

test("an exchange that fails half-way keeps nothing and says what to look for on the host", async () => {
  for (const mode of ["down", "slow", "moved", "large"]) {
    const w = await setUp();
    w.host.mode = mode;
    const { back } = await makeApp(w);
    assert.equal(back.status, 302, mode);
    assert.equal(current(w.p.storage), null, mode);
    const said = (await w.ada.get("/operator/repository-app")).text;
    assert.ok(said.includes("Seam kept nothing") && said.includes("delete it, and start again"), mode);
  }
  const w = await setUp();
  w.host.permissions = { ...REPOSITORY_APP.permissions, workflows: "write" }; // the host made more than the manifest asked
  await makeApp(w);
  assert.equal(current(w.p.storage), null);
  assert.ok((await w.ada.get("/operator/repository-app")).text.includes("asks for other permissions than Seam&#x27;s six"));
  const fence = (word) => `-----${word} RSA ${["PRIVATE", "KEY"].join(" ")}-----`; // joined here: the tree scan finds a key's fence
  for (const pem of ["", "not a key", fence("BEGIN") + "\n" + "A".repeat(200) + "\n" + fence("END") + "\n", fence("BEGIN") + "\n" + "A=A".repeat(60) + "\n" + fence("END") + "\n", "x".repeat(9000)]) {
    const v = await setUp();
    v.host.pem = pem; // a key that is no key: nothing is kept, and the words say so
    await makeApp(v);
    assert.equal(current(v.p.storage), null);
    const said = (await v.ada.get("/operator/repository-app")).text;
    assert.ok(said.includes("Seam kept nothing"), pem.slice(0, 20));
  }
});

test("a second application is never kept beside the first, and only the operator can go back to the first", async () => {
  const w = await setUp();
  await makeApp(w);
  const first = current(w.p.storage);
  w.host.calls.length = 0;
  const page = await w.ada.get("/operator/repository-app");
  assert.ok(!page.text.includes('name="manifest"')); // nothing to start while one is kept
  assert.equal((await w.reviewer.post("/operator/repository-app/forget", { sure: "yes" })).status, 403);
  assert.deepEqual(current(w.p.storage), first);
  await w.ada.post("/operator/repository-app/forget", {}); // without the box: nothing
  assert.deepEqual(current(w.p.storage), first);
  await w.ada.post("/operator/repository-app/forget", { sure: "yes" });
  assert.equal(current(w.p.storage), null);
  assert.equal(await signInClient(w), "first-client");
});

test("the database's one row holds at most one application", async () => {
  const w = await setUp();
  await makeApp(w);
  assert.throws(() => w.p.storage.run("INSERT INTO host_app (id, app_id, slug, name, owner, client_id, secret_box, made_by, made) VALUES (2, '1', 's', 'n', 'o', 'c', 'b', 1, 1)"), /CHECK/i);
});

// --- The sealed secret.

test("a copy of the database gives no secret: the secret opens only with the Worker's key and in its own row", async () => {
  const w = await setUp();
  await makeApp(w);
  const row = current(w.p.storage);
  assert.equal(await open({}, WORKER.SEAM_SECRET_KEY, row.secret_box, row.client_id), MADE.secret);
  assert.equal(await open({}, "another-" + "k".repeat(40), row.secret_box, row.client_id), null); // a copy, without the Worker's secret
  assert.equal(await open({}, WORKER.SEAM_SECRET_KEY, row.secret_box, "another-client"), null); // moved to another row
  const [version, iv, sealed] = row.secret_box.split(".");
  const flipped = sealed.slice(0, 4) + (sealed[4] === "A" ? "B" : "A") + sealed.slice(5);
  assert.equal(await open({}, WORKER.SEAM_SECRET_KEY, [version, iv, flipped].join("."), row.client_id), null); // changed
  assert.ok(!dump(w.p.storage).includes(MADE.secret));
});

test("break: a secret kept as it came would be in every copy of the database", async () => {
  const w = await setUp();
  await makeApp(w);
  w.p.storage.run("UPDATE host_app SET secret_box = ? WHERE id = 1", MADE.secret); // what a store without the seal keeps
  assert.ok(dump(w.p.storage).includes(MADE.secret));
});

test("two seals of the same secret differ, and each opens", async () => {
  const random = (length) => crypto.getRandomValues(new Uint8Array(length));
  const one = await seal({}, "k".repeat(50), "the secret", "bound", random);
  const two = await seal({}, "k".repeat(50), "the secret", "bound", random);
  assert.notEqual(one, two);
  assert.equal(await open({}, "k".repeat(50), two, "bound"), "the secret");
});

test("with SEAM_SECRET_KEY changed, the sign-in goes back to the Worker's application and the operator is told", async () => {
  const w = await setUp();
  await makeApp(w);
  w.p.context.settings = { ...WORKER, SEAM_SECRET_KEY: "changed-" + "k".repeat(40) };
  const fresh = await signedIn(w.p, "code-of-ada");
  assert.equal(await signInClient(w), "first-client");
  assert.ok((await fresh.get("/operator/repository-app")).text.includes("Its secret no longer opens with this Seam's key"));
});

// --- The list.

test("before the application is kept, the pages are as they were and the list's address leads to the typed form", async () => {
  const w = await setUp();
  assert.equal((await w.ada.get("/systems/add/choose")).headers.get("location"), "/systems/add");
  assert.ok(!(await w.ada.get("/systems/add")).text.includes("Choose from my repositories"));
  assert.ok(!(await w.ada.get("/systems/")).text.includes("Connect a repository"));
});

test("a person sees the repositories they let Seam see: name, private or public, the default branch as the branch's first value, and the host's own page to choose more", async () => {
  const w = await setUp();
  await makeApp(w);
  const systems = await w.ada.get("/systems/add");
  assert.ok(systems.text.includes("Connect Seam to your repositories") && systems.text.includes(`href="${REPOSITORY_APP.install(MADE.slug)}" rel="noopener noreferrer">`)); // the connect step is behind Add a system
  const add = await w.ada.get("/systems/add");
  // SEAM-APP: the list and the typed address stay, under the earlier way of the setup file
  assert.ok(add.text.includes('href="/systems/add/choose">Choose from my repositories') && add.text.includes("The earlier way: add a setup file to the repository yourself"));
  w.host.calls.length = 0;
  const page = await listed(w);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes("<b>shop</b><span class=\"sx-small sx-muted\">ada/shop · public</span>"));
  assert.ok(page.text.includes("<b>site</b><span class=\"sx-small sx-muted\">ada/site · private</span>"));
  assert.ok(page.text.includes('name="branch" type="text" maxlength="100" value="trunk"'));
  assert.ok(page.text.includes(`Choose more or fewer on`) && page.text.includes('aria-label="Accounts"'));
  for (const call of w.host.calls) assert.equal(call.redirect, "manual");
  assert.deepEqual(w.host.calls.map((one) => one.method), ["POST", "GET", "GET"]);
  assert.ok(!dump(w.p.storage).includes(MADE.token)); // the person's token is not kept: not in a row, not in the session
});

test("a choice is posted as a typed address is, and passes the same checks", async () => {
  const w = await setUp();
  await makeApp(w);
  const chosen = await w.ada.post("/systems/add", { name: "site", repository: "ada/site", branch: "trunk" });
  assert.equal(chosen.status, 302);
  const system = w.p.storage.one("SELECT * FROM system WHERE repository = 'ada/site'");
  assert.equal(system.branch, "trunk");
  assert.equal(system.paired, null); // a listed name proves nothing: the job's pairing does
  // A repository the person cannot see, asked for by hand: taken as a typed address is, and proven only by pairing.
  assert.equal((await w.ada.post("/systems/add", { name: "other", repository: "someone-else/private-thing", branch: "main" })).status, 302);
  assert.equal(w.p.storage.one("SELECT paired FROM system WHERE repository = 'someone-else/private-thing'").paired, null);
  assert.equal((await w.ada.post("/systems/add", { name: "bad", repository: "not a repository", branch: "main" })).status, 400);
});

test("several pages, and several accounts: one page of one account at a time, and an account the host did not list is never asked about", async () => {
  const w = await setUp();
  await makeApp(w);
  const first = await listed(w, w.ada, "?installation_id=12");
  assert.equal((first.text.match(/<li class="sx-sys">/g) ?? []).length, 50);
  assert.ok(first.text.includes('href="/systems/add/choose?installation_id=12&amp;page=2">More repositories'));
  const third = await listed(w, w.ada, "?installation_id=12&page=3");
  assert.equal((third.text.match(/<li class="sx-sys">/g) ?? []).length, 20);
  assert.ok(third.text.includes("page=2\">Back") && !third.text.includes("More repositories"));
  w.host.calls.length = 0;
  const forged = await listed(w, w.ada, "?installation_id=99");
  assert.ok(forged.text.includes("ada/shop"));
  assert.ok(!w.host.calls.some((one) => one.address.includes("/99/")));
});

test("an empty list says so and offers the host's own page", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.installations = [];
  const none = await listed(w);
  assert.ok(none.text.includes("You have not let Seam see any repository yet") && none.text.includes("sx-btn sx-btn-primary\" href=\"" + REPOSITORY_APP.install(MADE.slug)));
  w.host.installations = [installation(11, "ada")];
  w.host.repositories[11] = [];
  assert.ok((await listed(w)).text.includes("You have not let Seam see any repository of ada yet"));
});

test("a host that is slow, down, sends another shape, redirects, or answers too much, gets a page in words and the typed form", async () => {
  for (const [mode, words] of [["slow", "did not answer in time"], ["down", "could not be reached"], ["shape", "another shape"], ["moved", "refused (status 302)"], ["large", "too large"]]) {
    const w = await setUp();
    await makeApp(w);
    w.host.mode = mode === "shape" ? "plain" : mode;
    if (mode === "shape") w.host.installations = "not a list";
    const page = await listed(w);
    assert.equal(page.status, 502, mode);
    assert.ok(page.text.includes(words) && page.text.includes("address under More") && page.text.includes('action="/systems/add"'), `${mode}: ${/sx-note" role="alert">([^<]*)/.exec(page.text)?.[1]}`);
  }
});

test("every text of the host is data: markup, odd names and a name of 300,000 characters are not shown, and the rest is", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.installations = [installation(11, "ada"), installation(12, '<img src=x onerror="alert(1)">')];
  w.host.repositories[11] = [repository("ada/<b>bold</b>"), repository('ada/x"onclick="alert(1)'), { full_name: "ada/" + "a".repeat(300000), private: false, default_branch: "main" }, { ...repository("ada/kept"), private: "yes" }, { ...repository("ada/odd-branch"), default_branch: "a".repeat(300000) }, repository("ada/../etc"), { full_name: 7 }, null];
  const page = await listed(w);
  assert.equal(page.status, 200);
  for (const bad of ["<b>bold", "onclick", "<img src=x", "a".repeat(200), "../etc"]) assert.ok(!page.text.includes(bad), bad);
  assert.ok(page.text.includes("ada/kept · public")); // "yes" is not true
  assert.ok(page.text.includes('<input type="hidden" name="repository" value="ada/odd-branch">'));
  assert.ok(!page.text.includes('aria-label="Accounts"')); // the account with markup in its name is not listed: one account is left
});

test("the way back of the list refuses no state, another state, a used state and a state of another person, and asks the host nothing then", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.calls.length = 0;
  assert.equal((await w.ada.get("/systems/add/chosen?code=c&state=none")).status, 403);
  const asked = await w.ada.get("/systems/add/choose");
  const state = stateOf(asked.headers.get("location"));
  assert.equal((await w.reviewer.get(`/systems/add/chosen?code=c&state=${state}`)).status, 403); // another person's
  assert.equal((await w.ada.get(`/systems/add/chosen?code=c&state=${state}x`)).status, 403); // another state, and now used
  assert.equal((await w.ada.get(`/systems/add/chosen?code=c&state=${state}`)).status, 403); // used
  assert.equal((await w.ada.get("/systems/add/chosen")).status, 403);
  assert.equal(w.host.calls.length, 0);
  assert.equal((await w.nobody.get("/systems/add/chosen?code=c&state=s")).headers.get("location"), "/?next=/systems/add/chosen");
  assert.equal((await w.nobody.get("/systems/add/choose")).headers.get("location"), "/?next=/systems/add/choose");
  assert.equal((await w.ada.post("/systems/add/choose", {})).status, 405);
});

test("the reviewer, an invited person and a stranger each see their own list, by their own authorization", async () => {
  const w = await setUp();
  await makeApp(w);
  for (const who of ["reviewer", "invited", "stranger"]) {
    w.host.calls.length = 0;
    const page = await listed(w, w[who]);
    assert.equal(page.status, 200, who);
    assert.ok(w.host.calls.slice(1).every((one) => one.authorization === `Bearer ${MADE.token}`), who);
  }
});

test("a person taken off the list gets no list", async () => {
  const w = await setUp();
  await makeApp(w);
  const asked = await w.stranger.get("/systems/add/choose");
  w.p.context.settings = { ...WORKER, SEAM_ALLOWED_ACCOUNTS: "101,102,103" };
  const page = await w.stranger.get(`/systems/add/chosen?code=c&state=${stateOf(asked.headers.get("location"))}`);
  assert.equal(page.status, 403);
  assert.ok(!page.text.includes("ada/shop"));
});
