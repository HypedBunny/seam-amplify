// The founder's pages of a system of the application, judged as a founder reads them (SEAM-UX-1):
// the state at a glance, the actions explained before the press, the result where the press was,
// the first run as steps, words true for the way in; and the access rules on every page (one h1,
// no skipped heading, a label for each control, a name of its own for each action button, 44 px
// controls on a phone, contrast from the CSS values), each check with its break. Against the
// made-up host and the made-up advisory service. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HOST, MERGE_WORDS } from "../src/facts.js";
import { dateFormat } from "../src/py.js";
import { connect, makeApp, runScans, setUp, testRepository } from "./madeuphost.mjs";
import { toastOf } from "./madeupagents.mjs";

const CSS = readFileSync(new URL("../../control/static/seam.css", import.meta.url), "utf8");
const unescape = (page) => page.replaceAll("&#x27;", "'").replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const advisory = (id, ecosystem, name, fixed, severity) => ({ id, summary: `A problem in ${name} (${id})`, aliases: [], database_specific: { severity }, affected: [{ package: { name, ecosystem }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed }] }] }] });

// The checks of the access rule, on one page's HTML. Each returns what is wrong: nothing when right.
export function headingProblems(html) {
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
  const out = levels.filter((l) => l === 1).length === 1 ? [] : [`${levels.filter((l) => l === 1).length} h1`];
  levels.forEach((level, at) => level > (at ? levels[at - 1] : 0) + 1 && out.push(`h${at ? levels[at - 1] : 0} then h${level}`));
  return out;
}
export function labelProblems(html) {
  const out = [];
  for (const m of html.matchAll(/<(input|textarea|select)\b[^>]*>/g)) {
    if (/type="(hidden|submit)"/.test(m[0])) continue;
    const id = /\bid="([^"]+)"/.exec(m[0])?.[1];
    const before = html.slice(0, m.index);
    if ((id && html.includes(`<label for="${id}"`)) || before.lastIndexOf("<label") > before.lastIndexOf("</label>")) continue;
    out.push(m[0]);
  }
  return out;
}
export function nameProblems(html) {
  const out = [];
  const names = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attributes, inside]) => {
    const text = inside.replace(/<[^>]+>/g, "").trim();
    const label = /aria-label="([^"]*)"/.exec(attributes)?.[1];
    if (label !== undefined && !label.startsWith(text)) out.push(`the name "${label}" does not start with "${text}"`);
    return label ?? text;
  });
  if (names.some((name) => name === "")) out.push("a button with no name");
  const actions = names.filter((name) => /^(Fix this|Open an issue)/.test(name));
  for (const name of new Set(actions)) if (actions.filter((one) => one === name).length > 1) out.push(`"${name}" more than once`);
  return out;
}
const PHONE = [".sx-btn", ".sx-btn-small", ".sx-btn-quiet", ".sx-nav a", ".sx-detail summary"];
export function tapProblems(css) {
  const block = /@container \(max-width: 700px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const covered = [...block.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, , body]) => /min-height:\s*44px/.test(body)).flatMap(([, selectors]) => selectors.split(",").map((one) => one.trim().replace(/^\.seam-ui /, "")));
  return PHONE.filter((selector) => !covered.includes(selector));
}
const PAIRS = [["text", "bg"], ["text", "panel"], ["muted", "bg"], ["muted", "panel"], ["muted", "sunken"], ["accent", "bg"], ["accent", "panel"], ["good", "good-soft"], ["warn", "warn-soft"], ["bad", "bad-soft"], ["wait", "wait-soft"], ["accent", "accent-soft"], ["on-primary", "primary"], ["top-muted", "top"], ["top-text", "top-chip"], ["bad", "panel"], ["good", "bg"], ["head", "bg"], ["muted", "accent-soft"], ["signal-ink", "signal"], ["rail-text", "rail"], ["rail-muted", "rail"], ["rail-off", "rail"], ["rail-good", "rail"], ["signal", "rail"], ["rail-text", "rail-on"], ["rail-muted", "rail-on"], ["bad", "bad-soft"], ["bg", "head"], ["bg", "accent"], ["bg", "bad"], ["bg", "good"], ["top-text", "top"], ["on-act", "act"]];
const luminance = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, at) => sum + c * [0.2126, 0.7152, 0.0722][at], 0);
export const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
export function contrastProblems(css) {
  const blocks = [...css.matchAll(/\{([^{}]*--sx-canvas[^{}]*)\}/g)].map((m) => Object.fromEntries([...m[1].matchAll(/--sx-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((v) => [v[1], v[2]])));
  const out = blocks.length === 3 ? [] : [`${blocks.length} colour blocks`];
  blocks.forEach((v, at) => PAIRS.forEach(([fg, bg]) => ratio(v[fg], v[bg]) < 4.5 && out.push(`block ${at}: ${fg} on ${bg} ${ratio(v[fg], v[bg]).toFixed(2)}`)));
  return out;
}

// A system of the application, looked at: requirements.txt and package-lock.json with old pins.
async function looked({ ai = false } = {}) {
  const w = await setUp();
  await makeApp(w);
  await w.ada.post(`/systems/${w.system}/settings/remove`, { sure: "yes" }); // the setup's own system of the setup file goes: the list is empty
  const empty = await w.ada.get("/systems/");
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  testRepository(w);
  Object.assign(w.advisories.advisories, {
    "GHSA-dj-1": advisory("GHSA-dj-1", "PyPI", "django", "5.2.17", "CRITICAL"),
    "GHSA-dj-2": advisory("GHSA-dj-2", "PyPI", "django", "5.2.17", "HIGH"),
    "GHSA-rq-1": advisory("GHSA-rq-1", "PyPI", "requests", "2.20.0", "HIGH"),
    "GHSA-py-1": advisory("GHSA-py-1", "PyPI", "pyyaml", "5.4", "CRITICAL"),
    "GHSA-lo-1": advisory("GHSA-lo-1", "npm", "lodash", "4.17.21", "MODERATE"),
  });
  if (ai) w.p.context.settings = { ...w.p.context.settings, SEAM_AI_KEY: "made-up-key" };
  await connect(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  const home = async () => (await w.ada.get(`/systems/${system.id}/`)).text;
  const settings = async () => (await w.ada.get(`/systems/${system.id}/settings`)).text; // Limits and cost
  const looking = await home();
  await runScans(w);
  const lead = (name) => w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND key LIKE ? ORDER BY rank DESC, id LIMIT 1", system.id, `vuln:%:${name}:%`).id;
  const count = w.p.storage.one("SELECT count(*) AS n, sum(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END) AS c FROM finding WHERE system_id = ? AND gone IS NULL", system.id);
  return { w, system, home, settings, looking, empty: empty.text, lead, count };
}

test("the checks of the access rule each catch a page made to break them", () => {
  assert.deepEqual(headingProblems("<h1>a</h1><h2>b</h2><h3>c</h3><h2>d</h2>"), []);
  assert.deepEqual(headingProblems("<h1>a</h1><h3>c</h3>"), ["h1 then h3"]);
  assert.deepEqual(headingProblems("<h1>a</h1><h1>b</h1>"), ["2 h1"]);
  assert.deepEqual(labelProblems('<label for="x">X</label><input id="x" type="text"><label><input type="checkbox"> yes</label><input type="hidden" name="t">'), []);
  assert.equal(labelProblems('<p>Name</p><input id="y" type="text">').length, 1);
  assert.equal(labelProblems("<textarea name=r></textarea>").length, 1);
  assert.deepEqual(nameProblems('<button aria-label="Fix this: a 1">Fix this</button><button aria-label="Fix this: b 1">Fix this</button>'), []);
  assert.equal(nameProblems("<button>Fix this</button><button>Fix this</button>").length, 1);
  assert.equal(nameProblems('<button aria-label="Mend: a">Fix this</button>').length, 1);
  assert.equal(nameProblems('<button><svg aria-hidden="true"></svg></button>').length, 1);
});

test("controls are at least 44 px high on a phone, and every text and status colour has a contrast of 4.5 or more, in light and dark", () => {
  assert.deepEqual(tapProblems(CSS), []);
  assert.deepEqual(contrastProblems(CSS), []);
  assert.ok(Math.abs(ratio("#000000", "#ffffff") - 21) < 0.01);
  // break: a phone rule of 43 px, and a muted text made pale, are each caught
  assert.notDeepEqual(tapProblems(CSS.replaceAll("min-height: 44px", "min-height: 43px")), []);
  const pale = CSS.replace("--sx-muted: #545877;", "--sx-muted: #9aa0ad;");
  assert.notEqual(pale, CSS);
  assert.notDeepEqual(contrastProblems(pale), []);
});

test("a card that the page jumps to stops below the sticky bar; the bar of four places is two rows on a phone, and its places scroll sideways inside the bar, never the page", () => {
  const margin = /\.seam-ui \[id\^="card-"\], \.seam-ui \[id\^="finding-"\], \.seam-ui \[id\^="fix-"\], \.seam-ui #ask, \.seam-ui \.fx-grp, \.seam-ui \.fx-state h1 \{ scroll-margin-top: calc\(var\(--sh-bar\) \+ 12px\); \}/;
  assert.match(CSS, margin);
  assert.match(CSS, /\.seam-ui \{ --sh-bar: 64px; \}/, "the bar's height is one variable that the bar, the toast and the targets share");
  const phone = /@media \(max-width: 760px\) \{([^]*?)\n\}/.exec(CSS)?.[1] ?? "";
  assert.ok(phone.includes(".seam-ui:has(.sh-nav) { --sh-bar: 108px; }"), "two rows: the variable is the two-row height, only where there are places");
  assert.ok(/\.sh-nav \{ order: 3; flex: 1 1 100%; flex-wrap: nowrap; overflow-x: auto;/.test(phone), "the places are the second row and scroll inside the bar");
  assert.ok(/\.sh-tab \{ flex: none;/.test(phone), "a place keeps its size");
  assert.ok(/\.seam-ui \.sh-topend \{ flex: 1 1 0;/.test(CSS), "the system and the account share the first row with the brand");
  // break: without the margin or the phone rule the checks fail
  assert.doesNotMatch(CSS.replace("{ scroll-margin-top: calc(var(--sh-bar)", "{ x: calc(var(--sh-bar)"), margin);
  assert.ok(!CSS.replace("flex-wrap: nowrap; overflow-x: auto;", "").includes("flex-wrap: nowrap; overflow-x: auto;"));
});

test("every page a founder reaches has one h1, ordered headings, a label for each control and a name of its own for each action button", async () => {
  const r = await looked({ ai: true });
  const { w, system } = r;
  const pages = { empty: r.empty, looking: r.looking, home: await r.home(), list: (await w.ada.get("/systems/")).text };
  pages.fixed = (await w.ada.get((await w.ada.post(`/systems/${system.id}/findings/${r.lead("pyyaml")}/fix`, {})).headers.get("location"))).text;
  for (const path of ["/systems/add", `/systems/${system.id}/settings`, `/systems/${system.id}/history`, "/operator/repository-app", "/operator/legal", "/operator/people", "/how-seam-works", `/systems/${system.id}/change`]) pages[path] = (await w.ada.get(path)).text;
  for (const path of ["/", "/terms", "/privacy"]) pages[`out ${path}`] = (await w.nobody.get(path)).text;
  for (const [name, html] of Object.entries(pages)) {
    assert.ok(html.length > 500, name);
    assert.deepEqual(headingProblems(html), [], name);
    assert.deepEqual(labelProblems(html), [], name);
    assert.deepEqual(nameProblems(html), [], name);
  }
  const ask = pages[`/systems/${system.id}/change`];
  // with no request yet, "Your requests" still shows and says so (seen live: the list was missing, with no word about it)
  assert.ok(ask.includes('id="requests-h">Your requests</h2>') && ask.includes("You asked for nothing here yet."), "the empty list says so");
  assert.ok(ask.includes('<label for="ask-text" class="fx-label">What do you need changed?</label>') && ask.includes('<textarea id="ask-text"'), "the box of Ask Seam is on its own tab, with its label");
  assert.ok(!pages.home.includes("ask-text") && !pages.home.includes("<textarea"), "Home has no box");
  assert.ok(pages.home.includes('id="sx-tour"'), "SEAM-ONBOARD-1: the tour's card is on the pages checked"); // with the AI key: its form is checked too
});

test("Your systems says how many systems need you, with one row for each: a status word, one line and the way in", async () => {
  const { w, system, lead } = await looked();
  // Seam can fix things, and nothing waits for a yes: the row says so, and the system still needs the person
  const calm = unescape((await w.ada.get("/systems/")).text);
  assert.ok(calm.includes("<h1>1 of 1 system needs you.</h1>") && /Seam can fix \d+ things\./.test(calm));
  // a fix that is ready waits for a yes
  await w.ada.post(`/systems/${system.id}/findings/${lead("pyyaml")}/fix`, {});
  const page = unescape((await w.ada.get("/systems/")).text);
  assert.ok(page.includes("<h1>1 of 1 system needs you.</h1>"));
  const row = page.slice(page.indexOf('<section class="fx-card is-ask"'), page.indexOf("</section>", page.indexOf('<section class="fx-card is-ask"')));
  assert.ok(row.includes(`href="/systems/${system.id}/"`) && row.includes(">Open</a>"), row);
  assert.match(row, /1 thing is waiting for your yes\./);
  assert.ok(!row.includes("Fine"));
  assert.ok(page.includes("Add a system</a>")); // one quiet link
  assert.ok(!page.includes("cost you nothing") && !page.includes("The quick check is free.")); // the cost is under Limits and cost on Settings, not here
  assert.ok(page.includes('<main class="sx-body fx">'));
  // a system with nothing open is "All good"
  w.p.storage.run("UPDATE finding SET gone = 1 WHERE system_id = ?", system.id);
  const none = unescape((await w.ada.get("/systems/")).text);
  assert.ok(none.includes("<h1>All good. Nothing needs you.</h1>") && none.includes('<p class="fx-s">All good.</p>'));
});

test("the first run reads as three steps with the current one marked, and one primary button", async () => {
  const { empty, looking } = await looked();
  assert.ok(empty.includes('aria-label="Your first steps"'));
  assert.match(empty, /<li class="did">Sign in<\/li><li class="now" aria-current="step">Pick your repositories<\/li><li class="">Seam looks and learns<\/li>/);
  assert.equal(empty.split("sx-btn-primary").length - 1, 1);
  assert.match(unescape(looking), /<li class="did">Pick your repositories<\/li><li class="now" aria-current="step">Seam looks and learns<\/li>/);
});

test("with Seam's application kept, the landing page and the operator page say what the application does; without it, the landing page reads as before", async () => {
  const w = await setUp();
  const before = unescape((await w.nobody.get("/")).text);
  assert.ok(before.includes("About ten minutes.") && !/free|read-only/i.test(before.replace(/<head>[\s\S]*<\/head>/, "")), "no word of free or read-only, with the application or without it");
  await makeApp(w);
  const after = unescape((await w.nobody.get("/")).text);
  assert.ok(!after.includes("never gets your code"));
  assert.ok(!after.includes("read-only"));
  assert.ok(after.includes("Seam's application reads the code and what each system is built from, and files issues and opens pull requests when you ask. " + MERGE_WORDS));
  const operator = unescape((await w.ada.get("/operator/repository-app")).text);
  assert.ok(operator.includes("and files issues and opens pull requests when the person asks."));
  assert.ok(operator.includes("files what it finds as issues, and opens pull requests that fix it, when they ask."));
});

test("Home leads with one sentence, then what Seam suggests, as cards with one action each; the rest is behind what exactly", async () => {
  const r = await looked();
  const page = unescape(await r.home());
  assert.match(page, /<h1>Nothing is waiting for your yes\. Seam can fix \d+ things\.<\/h1>/);
  assert.match(page, /<p>Seam checked your software today at \d\d:\d\d\. It checks again (today|tomorrow)\.<\/p>/);
  assert.ok(page.includes('id="suggests"') && !page.includes('id="problems"'));
  assert.ok(page.includes('<h3 class="fx-t"'));
  assert.ok(page.includes('aria-label="Let Seam do it: 2 urgent security gaps"')); // the group of the pins of requirements.txt
  assert.ok(page.includes("<td>django</td>") && page.includes("This is a big move, so a person must test it."));
  const first = page.indexOf(">Let Seam do it</button>");
  const fileAll = page.indexOf(">File every critical problem as an issue");
  assert.ok(first > 0 && fileAll > first); // the decision is on the card; the mass filing is behind a disclosure, at the foot
  const said = `can be read by everyone who can read this repository's issues on ${HOST}.`;
  assert.ok(page.indexOf(said) > fileAll, "said beside the button of the mass filing");
  assert.ok(!page.includes("opens a pull request for a person to review") && !page.includes("never merges"));
  const card = page.slice(page.indexOf('<section class="fx-card"'), page.indexOf("</section>"));
  assert.ok(card.includes('<details class="fx-more">') && card.includes('<div class="fx-act">') && card.indexOf('<div class="fx-act">') < card.indexOf("<details"), "the action, then the detail");
  assert.ok(page.includes(`id="entry-${r.lead("pyyaml")}"`)); // each problem, one by one, in the detail
  assert.ok(page.includes('<main class="sx-body fx">'));
  assert.ok(!page.includes("data-refresh"), "a page with nothing running does not reload");
  // a calm system: nothing is open
  r.w.p.storage.run("UPDATE finding SET gone = 1 WHERE system_id = ?", r.system.id);
  assert.ok(unescape(await r.home()).includes("<h1>All good. Nothing needs you.</h1>"));
  r.w.p.storage.run("UPDATE finding SET gone = NULL WHERE system_id = ?", r.system.id);
  // a look that could not finish is not just "checked"
  r.w.p.storage.run("UPDATE scan SET error = 'Seam could not finish this look (made up).' WHERE system_id = ?", r.system.id);
  assert.ok((await r.home()).includes("Look not finished</span>"));
});

test("after a press the page opens at what was pressed, with the note there; a running job reloads the page once a minute", async () => {
  const r = await looked();
  const { w, system } = r;
  assert.ok(r.looking.includes('data-refresh="20"'), "the first look reloads by itself, every 20 seconds so that its bar moves (SEAM-AMPLIFY-1)");
  const fixed = await w.ada.post(`/systems/${system.id}/findings/${r.lead("pyyaml")}/fix`, {});
  assert.equal(fixed.headers.get("location"), `/systems/${system.id}/#entry-${r.lead("pyyaml")}`);
  // the card that holds a problem: from its opening tag to its end
  const cardOf = (page, name) => {
    const at = page.indexOf(`id="entry-${r.lead(name)}"`);
    return page.slice(page.lastIndexOf('<section class="fx-card', at), page.indexOf("</section>", at));
  };
  const page = (await w.ada.get(fixed.headers.get("location"))).text;
  // the note is one toast above the page (not a line in the card): calm, it names the card, and the card is where the page opens
  const toast = page.slice(page.indexOf('<div class="sx-toasts">'), page.indexOf("</button>", page.indexOf('<div class="sx-toasts">')));
  assert.ok(toast.includes('role="status"') && toast.includes("Ready for you: change #") && toast.includes(`href="#entry-${r.lead("pyyaml")}"`), toast);
  assert.ok(!cardOf(page, "pyyaml").includes("Ready for you: change #"), "the card does not repeat it");
  const issued = await w.ada.post(`/systems/${system.id}/findings/${r.lead("requests")}/issue`, {});
  assert.equal(issued.headers.get("location"), `/systems/${system.id}/#entry-${r.lead("requests")}`);
  const filed = toastOf((await w.ada.get(issued.headers.get("location"))).text);
  assert.match(filed, /^<div id="sx-toast" class="sx-toast" role="status" data-seconds="10"><p>Filed as issue #\d+ on /, filed); // a filing is a calm toast
  assert.equal((await w.ada.post(`/systems/${system.id}/findings/critical/issues`, {})).headers.get("location"), `/systems/${system.id}/#suggests`);
  // a fix running, then failed
  const at = w.p.state.now;
  w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, step) VALUES (?, 'pin', 'PyPI:requests:2.19.0:2.20.0', 1, ?, 'running', 'started')", system.id, at);
  const running = unescape(await r.home());
  assert.ok(running.includes('data-refresh="60"'));
  assert.ok(running.includes("Seam is working on") && running.includes("Step 1 of 2: making the change. Nothing for you to do.")); // the fix is under "Seam is working on"
  w.p.storage.run("UPDATE job SET state = 'failed', said = 'So this move needs a person.' WHERE target LIKE 'PyPI:requests:%'");
  const failed = await r.home();
  assert.ok(!failed.includes("data-refresh"));
  assert.match(failed, /Not done: So this move needs a person\./);
  // POLISH-1: a refusal takes the button away (it would give the same answer); the reason stays on the card; Seam's next look gives the button back
  assert.ok(cardOf(failed, "requests").includes(">Try again</button>"), "a failure that a new press can mend keeps the button");
  w.p.storage.run("UPDATE job SET step = 'refused', finished = ? WHERE target LIKE '%PyPI:requests:%'", at + 1000);
  const refused = unescape(await r.home());
  assert.ok(!cardOf(refused, "requests").includes('name="fix"') && cardOf(refused, "requests").includes("So this move needs a person."), cardOf(refused, "requests"));
  w.p.storage.run("UPDATE scan SET finished = ? WHERE system_id = ?", at + 2000, system.id);
  const again = unescape(await r.home());
  assert.ok(cardOf(again, "requests").includes('name="fix"'));
  // the only fix is being made: the heading does not say "Nothing needs you" (found in the first live test)
  w.p.storage.run("DELETE FROM job WHERE system_id = ? AND target NOT LIKE '%PyPI:requests:%'", system.id);
  w.p.storage.run("DELETE FROM finding WHERE system_id = ? AND key NOT LIKE '%requests%'", system.id);
  w.p.storage.run("UPDATE job SET state = 'running', step = 'started', finished = NULL WHERE target LIKE '%PyPI:requests:%'");
  const only = unescape(await r.home());
  assert.match(only, /<h1>Nothing needs you\. Seam is working on 1 thing\.<\/h1>/, only.slice(only.indexOf("<h1"), only.indexOf("<h1") + 200));
});

test("Ask Seam is a place of its own in the bar; Home has one quiet link and no form; when changes are off the box still shows, off, with the reason; the address with ?finding= still leads to that card on Home", async () => {
  const r = await looked();
  const home = unescape(await r.home());
  const bar = home.slice(home.indexOf('<nav class="sh-nav"'), home.indexOf("</nav>"));
  assert.ok(bar.includes(`<a class="sh-tab" href="/systems/${r.system.id}/change">Ask Seam</a>`), "the place is in the bar");
  assert.ok(home.includes(`<a class="fx-card fx-go" href="/systems/${r.system.id}/change"><span>Need something changed? <b>Ask Seam</b></span>`), "one quiet row on Home leads to it");
  assert.ok(!home.includes("<textarea") && !home.includes('id="ask"') && !home.includes('name="request"'), "no form on Home");
  const old = await r.w.ada.get(`/systems/${r.system.id}/change`);
  assert.equal(old.status, 200, "the page is drawn, not redirected");
  const page = unescape(old.text);
  assert.match(page, /<a class="sh-tab" href="\/systems\/\d+\/change" aria-current="page">Ask Seam/, "the tab is active on its page");
  assert.ok(page.includes("Ask this Seam's operator to put it in.") && page.includes('<fieldset disabled>') && page.includes("<textarea"), "the box shows and is off; the reason is above it");
  assert.ok(page.indexOf("Ask this Seam's operator") < page.indexOf("<textarea"), "the reason is above the box");
  // from a card, the address opens that card's own step, on Home
  assert.equal((await r.w.ada.get(`/systems/${r.system.id}/change?finding=7`)).headers.get("location"), `/systems/${r.system.id}/?finding=7#finding-7`);
});

test("the box of Ask Seam is for the owner; a reviewer or an admin sees the tab with the reason and no box; the invited person and a stranger are refused", async () => {
  const r = await looked({ ai: true });
  const { w, system } = r;
  w.p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) SELECT ?, person_id, role, task, since FROM membership WHERE system_id = ? AND role IN ('reviewer', 'invited')", system.id, w.system);
  w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, step, cost, pr_number, pr_url, detail, branch) VALUES (?, 'change', 'change:a', 1, ?, 'done', 'done', 7, 21, 'https://example.com/pull/21', ?, 'seam/change/1')", system.id, w.p.state.now - 3600e3, JSON.stringify({ request: "Add a SECURITY.md", head: "abc", base: "main" }));
  const page = unescape((await w.reviewer.get(`/systems/${system.id}/`)).text);
  const main = page.slice(page.indexOf("<main"), page.indexOf("</main>"));
  assert.ok(main.includes("The change you asked for is ready. Can Seam put it live?") && main.includes("An owner or an admin answers this."));
  assert.ok(!main.includes("<textarea") && !main.includes('name="consent"') && !main.includes("sx-btn-primary") && !main.includes("<button"), "no form and no button for a reviewer");
  assert.ok(page.includes("pull request #21 on"), "the reviewer sees the change, in its detail");
  const owns = unescape((await w.ada.get(`/systems/${system.id}/change`)).text);
  assert.ok(owns.includes('id="ask-text"') && !owns.includes("Only the owner of this system can ask for a change."), "the owner has the box");
  for (const role of ["reviewer", "admin"]) {
    w.p.storage.run("UPDATE membership SET role = ? WHERE system_id = ? AND person_id = (SELECT person_id FROM membership WHERE role IN ('reviewer', 'admin') AND system_id = ? LIMIT 1)", role, system.id, system.id);
    const seen = await w.reviewer.get(`/systems/${system.id}/change`);
    const tab = unescape(seen.text);
    assert.equal(seen.status, 200, role);
    assert.ok(tab.includes("Only the owner of this system can ask for a change.") && !tab.includes("<textarea") && !tab.includes('name="consent"') && !tab.includes("sx-btn-primary") && !tab.includes("Your requests"), `${role}: the reason and no box`);
    assert.ok(tab.includes(`href="/systems/${system.id}/change" aria-current="page">Ask Seam`), `${role}: the tab is in the bar`);
  }
  const jobs = () => w.p.storage.one("SELECT count(*) AS n FROM job WHERE kind = 'change'").n;
  assert.equal((await w.reviewer.post(`/systems/${system.id}/change`, { request: "Add a file", consent: "yes" })).status, 403);
  assert.equal(jobs(), 1, "a reviewer's press starts nothing");
  for (const who of [w.invited, w.stranger]) {
    const refused = await who.get(`/systems/${system.id}/change`);
    assert.notEqual(refused.status, 302);
    assert.equal(refused.status, (await who.get(`/systems/${system.id}/`)).status, "refused as Home refuses");
  }
});

test("the box: a real text box, the consent in full under it with its tick box, the count and one button, on the tab of Ask Seam; the cost is under Limits and cost on Settings; a refused press answers at the box and keeps the words", async () => {
  const r = await looked({ ai: true });
  const { w, system } = r;
  const page = unescape((await w.ada.get(`/systems/${system.id}/change`)).text);
  // here ada is the operator of this Seam, who may ask for 20 changes a month (model.js OPERATOR_CHANGES)
  assert.ok(page.includes("<h1>Ask Seam for a change.</h1>") && page.includes("Say what you need in your own words. Seam makes it, checks it, and asks you before it goes live."));
  assert.match(page, /<form method="post" action="\/systems\/\d+\/change" class="fx-card fx-ask" id="ask">[^]*<fieldset>\s*<label for="ask-text" class="fx-label">What do you need changed\?<\/label>\s*<textarea id="ask-text" name="request" rows="5" maxlength="\d+" required><\/textarea>/);
  for (const words of ["Add a page with our opening hours", "Change the phone number in the footer", "Make the contact form send to a new address"]) assert.ok(page.includes(`<li class="fx-chip">${words}</li>`), words);
  assert.match(page, /<label class="sx-consent"><input type="checkbox" name="consent" value="yes" required><span>I agree that Seam sends this repository's code and my request to [^<]+ keeps them until Seam deletes them, 7 days after the job ends\.<\/span><\/label>\s*<div class="fx-acts"><button class="sx-btn sx-btn-primary" type="submit">Ask Seam<\/button><span class="fx-count">0 of 20 this month<\/span>/);
  assert.ok(!page.includes("The operator of this Seam pays.") && unescape(await r.settings()).includes("The operator of this Seam pays. One change costs at most $3.00."), "the cost is under Limits and cost, on Settings, not on the tab");
  assert.equal(page.split('type="submit">Ask Seam</button>').length - 1, 1, "one box");
  const sent = await w.ada.post(`/systems/${system.id}/change`, { request: "Add a SECURITY.md" }); // no tick: nothing is sent
  assert.equal(sent.headers.get("location"), `/systems/${system.id}/change#ask`);
  const again = unescape((await w.ada.get(sent.headers.get("location"))).text);
  assert.ok(again.includes("Seam sent nothing: tick the box first") && again.includes('required>Add a SECURITY.md</textarea>'), "the words stay in the box");
  assert.ok(unescape((await w.ada.get(`/systems/${system.id}/change`)).text).includes('required></textarea>'), "and are shown once");
  const day = 24 * 3600e3;
  const later = w.p.state.now + 1000; // after the look: a failure that is news
  w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, step, cost, said, finished) VALUES (?, 'change', 'change:b', 1, ?, 'failed', 'done', 2, ?, ?)", system.id, w.p.state.now - day, 'The AI agent changed nothing, so there is nothing to put live. It said: "I did not change anything."', later);
  w.p.storage.run("UPDATE scan SET finished = ? WHERE system_id = ?", later - 5000, system.id);
  const list = unescape((await w.ada.get(`/systems/${system.id}/`)).text);
  assert.ok(list.includes("Not done: The AI agent changed nothing, so there is nothing to put live."), "a change that failed says so, in words");
  assert.ok(list.includes("<summary>What the AI agent said</summary>") && list.includes("I did not change anything."), "the agent's words fold under it");
  assert.ok(!list.includes("Seam is making a change now."));
});

test("while a change runs, the box is off and says so, and the tab reloads itself as Home does; its cap counts until it ends, said once in Limits and cost on Settings", async () => {
  const r = await looked({ ai: true });
  const words = "A change that is running counts as $3.00 until it ends; then Seam shows what it really cost.";
  const home = async () => unescape(await r.home());
  const limits = async () => unescape(await r.settings());
  assert.ok(!(await limits()).includes(words));
  r.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, step, cost) VALUES (?, 'change', 'change:1', 1, ?, 'running', 'agent', 300)", r.system.id, r.w.p.state.now);
  const running = await limits();
  assert.ok(running.includes(words));
  // POLISH-1: said beside the spent line, in its paragraph, once
  assert.ok(running.includes(`In all: $3.00 of $10.00. ${words}</dd>`), running.slice(running.indexOf("Limits"), running.indexOf("Limits") + 300));
  assert.equal(running.split(words).length - 1, 1);
  assert.ok(!(await home()).includes(words), "Home does not carry it");
  assert.ok((await home()).includes('data-refresh="60"'), "the home looks again every minute while something runs");
  const busy = await home();
  const tab = unescape((await r.w.ada.get(`/systems/${r.system.id}/change`)).text);
  assert.ok(tab.includes("Seam is making a change now. You can ask for the next one when it is ready.") && tab.includes("<fieldset disabled>") && tab.includes("<textarea"), "the box shows and is off while a change runs, with its reason");
  assert.ok(tab.includes('data-refresh="60"'), "the tab looks again every minute while a request runs");
  assert.ok(busy.includes("Step 1 of 2: making the change. Nothing for you to do."));
  r.w.p.storage.run("UPDATE job SET state = 'done', pr_number = 21, pr_url = 'https://example.com/pull/21', cost = 7 WHERE kind = 'change'");
  assert.ok(!(await limits()).includes(words));
});
