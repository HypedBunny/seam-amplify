// The founder's home (apply-founder-experience): the verdict in its three states, each group, the question card with its three controls,
// "Yes, put it live" in place, "Not now" until the next look, the step of consent, the box, the faces of the cards, and the old addresses.
// Against the made-up host, provider and Nova. No network, no model, no money.
//
//     node --test edge/tests/home.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { MERGE_PLAIN } from "../src/facts.js";
import { snoozed } from "../src/fixes.js";
import { ALLOW, changeReady, toastOf } from "./madeupagents.mjs";
import { world } from "./fixworld.mjs";

const unescape = (page) => page.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const main = (page) => page.slice(page.indexOf("<main"), page.indexOf("</main>"));
const h1 = (page) => /<h1>([^<]*)<\/h1>/.exec(page)?.[1];
const cards = (page) => main(page).split('<section class="fx-card').slice(1).map((one) => one.split("</section>")[0]);
const face = (card) => card.replace(/<details[\s\S]*?<\/details>/g, ""); // the card without its detail
const YES = ">Yes, put it live</button>";

test("the verdict in its three states, and the one more that does not say All good over an urgent problem", async () => {
  const r = await changeReady();
  assert.equal(h1(await r.home()), "Nothing is waiting for your yes. Seam can fix 3 things."); // Seam can fix what matters: not "All good"
  await r.press("Add a page that lists our opening hours.");
  assert.equal(h1(await r.home()), "Nothing needs you. Seam is working on 1 thing.");
  await r.alarm();
  assert.equal(h1(await r.home()), "1 thing is waiting for your yes.");
  await r.w.ada.post(`/systems/${r.system.id}/jobs/${r.job().id}/merge`, {});
  r.w.p.storage.run("UPDATE finding SET gone = 1 WHERE system_id = ?", r.system.id);
  assert.equal(h1(await r.home()), "All good. Nothing needs you.");
  assert.match(unescape(await r.home()), /<p>Seam checked your software today at \d\d:\d\d\. It checks again tomorrow\.<\/p>/);
});

test("each group shows in its own state: asks, working, suggests and done, and one with no card is not drawn", async () => {
  const r = await changeReady();
  const ids = (page) => [...page.matchAll(/<section class="fx-grp" id="([a-z]+)"/g)].map((one) => one[1]);
  assert.deepEqual(ids(await r.home()), ["suggests"]);
  await r.press("Add a page that lists our opening hours.");
  assert.deepEqual(ids(await r.home()), ["working", "suggests"]);
  await r.alarm();
  assert.deepEqual(ids(await r.home()), ["asks", "suggests"]);
  await r.w.ada.post(`/systems/${r.system.id}/jobs/${r.job().id}/merge`, {});
  assert.deepEqual(ids(await r.home()), ["suggests", "done"]);
  assert.ok(unescape(await r.home()).includes('<a href="/systems/' + r.system.id + '/history">See everything</a>'));
});

test("a question card has Yes, Not now and What exactly changes?, the four steps, and one plain line; Yes merges in place and returns to the card with a toast", async () => {
  const x = await world();
  await x.approve("pyyaml");
  const [job] = x.jobs();
  const page = await x.page();
  const [card] = cards(page);
  assert.ok(card.includes('class="fx-card is-ask"') || page.includes('class="fx-card is-ask"'));
  const ask = page.slice(page.indexOf('<section class="fx-card is-ask"'), page.indexOf("</section>", page.indexOf('<section class="fx-card is-ask"')));
  assert.match(ask, /<h3 class="fx-q"[^>]*>Seam fixed 2 urgent security gaps\. Can it put the fix live\?<\/h3>/);
  assert.ok(ask.includes("Your pages, prices and text do not change."));
  assert.deepEqual([...ask.matchAll(/<li class="(did|now|)">([^<]+)<\/li>/g)].map((one) => [one[1], one[2]]), [["did", "Found"], ["did", "Seam is fixing"], ["now", "Ready for you"], ["", "Live"]]);
  assert.ok(ask.includes(`action="/systems/${x.system.id}/jobs/${job.id}/merge"`) && ask.includes(YES));
  assert.ok(ask.includes(">Not now</button>") && ask.includes("<summary>What exactly changes?</summary>") && ask.includes("<details"));
  const press = await x.w.ada.post(`/systems/${x.system.id}/jobs/${job.id}/merge`, {});
  assert.equal(press.headers.get("location"), `/systems/${x.system.id}/#card-${job.id}`);
  const after = await x.page();
  assert.match(toastOf(after), /role="status"[^>]*><p>Live: change #\d+ on .*<a href="#card-/s);
  assert.ok(after.includes(`<li id="card-${job.id}"><b>Fixed 2 security gaps</b>`));
  assert.equal(x.w.host.merges.length, 1);
});

test("Not now: the card leaves Seam asks you until the next daily look, shows under Seam suggests, and Look at it now brings it back; only an owner or an admin presses", async () => {
  const x = await world();
  await x.approve("pyyaml");
  const [job] = x.jobs();
  const press = (when, who = x.w.ada) => who.post(`/systems/${x.system.id}/jobs/${job.id}/later`, { when });
  assert.match(await x.page(), /<h1>1 thing is waiting for your yes\.<\/h1>/);
  const answer = await press("later");
  assert.equal(answer.headers.get("location"), `/systems/${x.system.id}/#card-${job.id}`);
  const later = await x.page();
  assert.ok(!later.includes('id="asks"') && !later.includes(YES));
  assert.ok(toastOf(later).includes("Fine. Seam keeps it ready and asks again tomorrow."));
  const waiting = cards(later).find((one) => one.includes(`id="card-${job.id}"`));
  assert.ok(waiting.includes("Ready when you are. Seam asks again tomorrow.") && waiting.includes(">Look at it now</button>"));
  assert.ok(JSON.parse(x.jobs()[0].detail).later > 0); // the time is in the detail of the job: no migration
  // until the next look has ended; break: a look that ended before the press changes nothing
  const scan = x.w.p.storage.one("SELECT finished FROM scan WHERE system_id = ?", x.system.id);
  const at = JSON.parse(x.jobs()[0].detail).later;
  assert.equal(snoozed({ detail: JSON.stringify({ later: at }) }, { finished: at - 1 }), true);
  assert.equal(snoozed({ detail: JSON.stringify({ later: at }) }, { finished: at + 1 }), false);
  assert.equal(snoozed({ detail: "{}" }, { finished: 1 }), false);
  x.w.p.storage.run("UPDATE scan SET finished = ? WHERE system_id = ?", Math.max(scan.finished, at) + 1000, x.system.id);
  assert.ok((await x.page()).includes(YES), "after the next look the question is asked again");
  await press("later");
  x.w.p.storage.run("UPDATE scan SET finished = ? WHERE system_id = ?", 1, x.system.id);
  await press("now");
  assert.ok((await x.page()).includes(YES) && !("later" in JSON.parse(x.jobs()[0].detail)));
  // roles and ownership
  const before = x.jobs()[0].detail;
  assert.equal((await press("later", x.w.reviewer)).status, 403);
  assert.equal((await press("later", x.w.stranger)).status, 404);
  assert.equal((await press("later", x.w.nobody)).status, 403);
  assert.equal(x.jobs()[0].detail, before);
  assert.equal((await x.w.ada.post(`/systems/${x.system.id}/jobs/9999/later`, { when: "later" })).headers.get("location"), `/systems/${x.system.id}/`);
});

test("Let Seam do it on a change opens the step of consent on the card: the text, the whole consent, a required tick box and Yes, start; a reviewer has none", async () => {
  const r = await changeReady();
  const id = r.w.p.storage.one("SELECT id FROM finding WHERE key LIKE 'support:laravel%'").id;
  r.w.p.context.converse = r.nova.converse;
  const before = await r.home();
  assert.ok(!before.includes('class="fx-step"'));
  const pressed = await r.w.ada.post(`/systems/${r.system.id}/findings/${id}/prepare`, {});
  assert.equal(pressed.headers.get("location"), `/systems/${r.system.id}/?finding=${id}#finding-${id}`);
  const open = unescape(await r.w.ada.get(`/systems/${r.system.id}/?finding=${id}`).then((one) => one.text));
  const step = open.slice(open.indexOf('<form method="post" action="/systems/' + r.system.id + '/change" class="fx-step">'));
  assert.ok(step.includes(`<input type="hidden" name="finding" value="${id}">`) && step.includes('<blockquote class="fx-text">In the repository ada/shop'));
  assert.ok(step.includes('<input type="checkbox" name="consent" value="yes" required>') && step.includes(">Yes, start</button>"));
  assert.ok(step.includes("It keeps them until Seam deletes them, 7 days after the job ends."));
  // a reviewer and a card that is not one of a person: no step
  r.w.p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) SELECT ?, person_id, role, task, since FROM membership WHERE system_id = ? AND role = 'reviewer'", r.system.id, r.w.system);
  assert.ok(!(await r.w.reviewer.get(`/systems/${r.system.id}/?finding=${id}`)).text.includes('class="fx-step"'));
  assert.ok(!(await r.w.ada.get(`/systems/${r.system.id}/?finding=99999`)).text.includes('class="fx-step"'));
  assert.ok(ALLOW);
});

test("the box of Ask Seam shows its consent and count in the page itself, so that it shows without scripts; the script only fills the box from an example", async () => {
  const r = await changeReady();
  const page = unescape(await r.ask());
  assert.ok(page.includes('<label class="sx-consent">') && !page.includes("has-js") && !page.includes("is-open"), "no script: nothing hides it");
  assert.ok(page.includes("I agree that Seam sends this repository's code and my request to") && page.includes('<span class="fx-count">0 of 20 this month</span>'));
  assert.ok(page.includes('<li class="fx-chip">Add a page with our opening hours</li>') && !page.includes('role="button"'), "without scripts the examples are plain text");
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../../control/static/seam.css", import.meta.url), "utf8");
  assert.ok(!css.includes("has-js") && !css.includes("fx-askbox"), "the one-line box and its script rule are gone");
  const script = readFileSync(new URL("../../control/static/seam.js", import.meta.url), "utf8");
  assert.ok(script.includes('".fx-chip"') && script.includes('chips[c].setAttribute("role", "button")') && script.includes("words.value = chip.textContent"), "only the script makes the examples press and fill the box");
  assert.ok(script.includes('if (words && !words.matches(":disabled"))'), "while the box is off, the examples stay plain text");
});

test("no version, advisory id or pull request on the face of any card, in any group; the detail holds them", async () => {
  const x = await world();
  await x.approve("pyyaml");
  const wholeFace = [];
  const gather = async () => {
    const page = await x.page();
    for (const one of cards(page)) wholeFace.push(face(one).replace(/aria-label="[^"]*"/g, "").replace(/<input[^>]*>/g, ""));
    return page;
  };
  const ready = await gather();
  assert.ok(cards(ready).some((one) => face(one).includes("Can it put the fix live?")));
  await x.w.ada.post(`/systems/${x.system.id}/jobs/${x.jobs()[0].id}/later`, { when: "later" });
  await gather(); // a card after Not now
  await x.w.ada.post(`/systems/${x.system.id}/jobs/${x.jobs()[0].id}/later`, { when: "now" });
  x.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, step, detail) VALUES (?, 'lock', 'group:package-lock.json:aaaaaaaaaaaaaaaa', 1, ?, 'running', 'working', ?)", x.system.id, x.w.p.state.now, JSON.stringify({ file: "package-lock.json", packages: [{ name: "lodash", from: "4.17.15", to: "4.17.19", problems: 1, critical: 0 }] }));
  await gather(); // a card that Seam makes
  assert.ok(wholeFace.length >= 6);
  for (const text of wholeFace) {
    const visible = unescape(text.replace(/<[^>]+>/g, " "));
    assert.ok(!/\bGHSA-|\bCVE-|PYSEC-|\d+\.\d+\.\d+|\bpull request\b|#\d+|\.lock\b|package-lock|requirements\.txt/.test(visible), visible.slice(0, 200));
  }
  const detail = await x.page();
  for (const technical of ["GHSA-py-1", "<td>pyyaml</td>", '<td class="sx-ver">5.4</td>', "requirements.txt", "pull request #"]) assert.ok(detail.includes(technical), technical);
  assert.ok(unescape(detail).includes(MERGE_PLAIN) && detail.includes("For your developer"));
});

test("a reviewer sees the questions and the progress with no button, in every group; an admin may answer; only the owner has the box", async () => {
  const x = await world();
  await x.approve("pyyaml");
  const page = await x.page(x.w.reviewer);
  assert.ok(page.includes('class="fx-track"') && page.includes("Seam asks you") && page.includes("Seam suggests"));
  assert.ok(!main(page).includes("<button") && !main(page).includes('class="fx-ask"'));
  await x.w.ada.post(`/systems/${x.system.id}/settings/role`, { person: String(x.w.p.storage.one("SELECT id FROM person WHERE login = 'ben'").id), role: "admin" });
  const asAdmin = await x.page(x.w.reviewer);
  assert.ok(asAdmin.includes(YES) && !asAdmin.includes("fx-go")); // an admin says yes and starts fixes; asking for a change is the owner's: no row that leads to the box
});

test("the old addresses lead to Home: the screen of approval to its card, and a card's change to its step; Ask for a change is a page of its own", async () => {
  const x = await world();
  await x.approve("pyyaml");
  const [job] = x.jobs();
  assert.equal((await x.w.ada.get(`/systems/${x.system.id}/jobs/${job.id}/approve`)).headers.get("location"), `/systems/${x.system.id}/#card-${job.id}`);
  assert.equal((await x.w.ada.get(`/systems/${x.system.id}/jobs/9999/approve`)).status, 404);
  assert.equal((await x.w.reviewer.get(`/systems/${x.system.id}/jobs/${job.id}/approve`)).status, 403);
  assert.equal((await x.w.ada.get(`/systems/${x.system.id}/change`)).status, 200);
  assert.equal((await x.w.ada.get(`/systems/${x.system.id}/change?finding=4`)).headers.get("location"), `/systems/${x.system.id}/?finding=4#finding-4`);
  assert.equal((await x.w.stranger.get(`/systems/${x.system.id}/change`)).status, 404);
});

test("a ready change says whose it is: Seam's recommendation or the person's own request; and a long list of suggestions shows three, the rest behind one fold", async () => {
  const { questionOf } = await import("../src/words.js");
  assert.match(questionOf(null, { kind: "change", detail: JSON.stringify({ finding: 5 }) }), /^A fix that Seam recommended is ready\./);
  assert.match(questionOf(null, { kind: "change", detail: "{}" }), /^The change you asked for is ready\./);
  const w = await world();
  const page = main(unescape(await w.page()));
  const suggests = page.slice(page.indexOf('id="suggests"'));
  const all = suggests.split('<section class="fx-card').length - 1;
  assert.ok(all > 3, `the made-up system has more than three suggestions (${all})`);
  const shown = suggests.slice(0, suggests.indexOf("more that Seam can do")).split('<section class="fx-card').length - 1;
  assert.equal(shown, 3, "three show; break: without the fold all would");
  assert.ok(suggests.includes(`Show ${all - 3} more that Seam can do`));
});
