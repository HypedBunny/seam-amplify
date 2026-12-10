// The first-time tour (SEAM-ONBOARD-1): the steps that fit each state, on the real pages, only with
// the repository application; its state kept for each person on the server through form posts;
// started again from Settings; "How Seam works" for a page without scripts; and the page script
// that shows one step, rings its element, moves the focus and skips on Esc. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { HOST } from "../src/facts.js";
import { TOUR } from "../src/pages.js";
import { connect, makeApp, runScans, setUp, testRepository } from "./madeuphost.mjs";

const SCRIPT = readFileSync(new URL("../../control/static/seam.js", import.meta.url), "utf8");
const steps = (page) => [...page.matchAll(/data-step="([0-9])"/g)].map((m) => Number(m[1]));
const at = (w, login = "ada") => w.p.storage.one("SELECT tour FROM person WHERE login = ?", login).tour;

async function ready() {
  const w = await setUp();
  await makeApp(w);
  await w.ada.post(`/systems/${w.system}/settings/remove`, { sure: "yes" }); // the setup's own system goes: the list is empty
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  testRepository(w);
  w.advisories.advisories["GHSA-dj-1"] = { id: "GHSA-dj-1", summary: "A problem in django", aliases: [], database_specific: { severity: "CRITICAL" }, affected: [{ package: { name: "django", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed: "5.2.17" }] }] }] };
  return w;
}

test("the five steps are the places of Home, each names a real element and says it in one or two plain sentences", () => {
  assert.equal(TOUR.length, 5);
  assert.deepEqual(TOUR.map((step) => step.title), ["Seam speaks first", "Seam asks you", "Ask Seam", "Seam suggests", "Your system"]);
  assert.deepEqual(TOUR.map((step) => step.target), [".fx-state h1", "#asks", '.sh-nav a[href$="/change"]', "#suggests", '.sh-nav a[href$="/model"]']);
  assert.ok(TOUR.every((step) => step.places.join() === "home" && step.afterLook), "all on Home, after the first look");
  assert.ok(TOUR[1].words(HOST).includes("Yes, put it live") && TOUR[3].words(HOST).includes("Let Seam do it") && TOUR[2].words(HOST).includes("Ask Seam"), "each step names the button it is about");
  for (const step of TOUR) {
    assert.ok(step.target && step.places.length, step.title);
    const words = step.words(HOST);
    const sentences = words.split(/(?<=\.) /);
    assert.ok(sentences.length <= 2 && sentences.every((one) => one.split(" ").length <= 25), step.title);
    assert.ok(!/!/.test(words), "no exclamation");
  }
});

test("the old way has no tour: without the repository application no page holds it", async () => {
  const w = await setUp();
  for (const path of ["/systems/", `/systems/${w.system}/`, `/systems/${w.system}/settings`]) {
    const page = (await w.ada.get(path)).text;
    assert.ok(!page.includes("sx-tour") && !page.includes("how-seam-works"), path);
  }
});

test("a person with no system has no tour (the first run is one question); a system's steps wait for its first look, then come", async () => {
  const w = await ready();
  const empty = (await w.ada.get("/systems/")).text;
  assert.deepEqual(steps(empty), []);
  assert.ok(!empty.includes('id="sx-tour"'));
  await connect(w);
  const system = w.p.storage.one("SELECT id FROM system WHERE via = 'app'").id;
  assert.deepEqual(steps((await w.ada.get(`/systems/${system}/`)).text), [], "before the first look: no step");
  await runScans(w);
  const first = (await w.ada.get(`/systems/${system}/`)).text;
  assert.deepEqual(steps(first), [0, 1, 2, 3, 4]);
  assert.ok(first.includes('<form method="post" action="/tour" id="sx-tour" class="sx-tour" role="dialog" aria-modal="false" aria-labelledby="tour-0" data-at="0" data-last="4" hidden>'));
  assert.ok(first.includes(`<input type="hidden" name="back" value="/systems/${system}/">`));
  assert.ok(first.includes('<noscript><p class="sx-note sx-tour-note">New to Seam? <a href="/how-seam-works">Read how Seam works</a>.</p></noscript>'));
  // Next: the state is kept, and the page goes on from the stored step
  const next = await w.ada.post("/tour", { to: "2", back: `/systems/${system}/` });
  assert.deepEqual([next.status, next.headers.get("location")], [302, `/systems/${system}/`]);
  assert.equal(at(w), "2");
  assert.deepEqual(steps((await w.ada.get("/systems/")).text), [], "the list of systems has no step");
  const home = (await w.ada.get(`/systems/${system}/`)).text;
  assert.deepEqual(steps(home), [0, 1, 2, 3, 4], "the earlier steps of the page stay, for Back");
  assert.ok(home.includes('aria-labelledby="tour-2" data-at="2"'));
  // the reviewer has the tour of their own, from the start
  await w.p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) SELECT ?, id, 'reviewer', '', 1 FROM person WHERE login = 'ben'", system);
  assert.deepEqual(steps((await w.reviewer.get(`/systems/${system}/`)).text), [0, 1, 2, 3, 4]);
});

test("the state is kept on the server: done or skipped ends it in every browser; a value from outside is refused; Settings starts it again", async () => {
  const w = await ready();
  await connect(w);
  await runScans(w);
  const system = w.p.storage.one("SELECT id FROM system WHERE via = 'app'").id;
  for (const bad of ["9", "7", "5", "-1", "x", "", "done ", "again2"]) {
    const sent = await w.ada.post("/tour", { to: bad, back: "/systems/" });
    assert.equal(sent.status, 400, bad);
  }
  assert.equal(at(w), "");
  assert.equal((await w.ada.post("/tour", { to: "skipped" }, { token: false })).status, 403); // the form token is checked before the view
  const away = await w.ada.post("/tour", { to: "skipped", back: "https://elsewhere.example.com/" });
  assert.equal(away.headers.get("location"), "/systems/", "back only to a page of this site");
  assert.equal(at(w), "skipped");
  for (const path of ["/systems/", `/systems/${system}/`]) assert.ok(!(await w.ada.get(path)).text.includes('id="sx-tour"'), path);
  const settings = (await w.ada.get(`/systems/${system}/settings`)).text;
  assert.ok(settings.includes(`<form method="post" action="/tour" class="sx-tour-again">`) && settings.includes('<button class="sx-btn" type="submit" name="to" value="again">Show me around again</button>'));
  assert.ok(settings.includes('<a href="/how-seam-works">How Seam works</a>'));
  const again = await w.ada.post("/tour", { to: "again", back: `/systems/${system}/` });
  assert.equal(again.headers.get("location"), `/systems/${system}/`);
  assert.equal(at(w), "");
  assert.deepEqual(steps((await w.ada.get(`/systems/${system}/`)).text), [0, 1, 2, 3, 4]);
  await w.ada.post("/tour", { to: "done", back: "/systems/" });
  assert.equal(at(w), "done");
  assert.equal((await w.nobody.post("/tour", { to: "done" })).status, 403);
});

test("How Seam works says the same steps with links to the same places, for a signed-in person", async () => {
  const w = await ready();
  const none = (await w.ada.get("/how-seam-works")).text;
  for (const step of TOUR) assert.ok(none.includes(`<h3 class="fx-t">${step.title}</h3>`), step.title);
  assert.ok(none.includes("<h1>How Seam works.</h1>") && none.includes('href="/systems/"') && none.includes(">Start the tour again</button>"));
  assert.equal(none.split('<li class="fx-card">').length - 1, TOUR.length);
  await connect(w);
  const system = w.p.storage.one("SELECT id FROM system WHERE via = 'app'").id;
  const one = (await w.ada.get("/how-seam-works")).text;
  for (const path of [`/systems/${system}/`, `/systems/${system}/#asks`, `/systems/${system}/change`, `/systems/${system}/#suggests`, `/systems/${system}/model`, `/systems/${system}/settings`]) assert.ok(one.includes(`href="${path}"`), path);
  // the tour starts again on the system's Home, where its steps are (seen live: it opened Your systems, with no tour card)
  assert.ok(one.includes(`name="back" value="/systems/${system}/"`));
  assert.equal((await w.nobody.get("/how-seam-works")).status, 302);
});

// --- The page script, on a stand-in page.

function page({ at = 0, last = 4, here = [], have = [] }) {
  const seen = { focused: null, clicked: null, scrolled: 0, keys: [], classes: [], vars: [] };
  const element = (attributes = {}) => {
    const classes = new Set();
    const one = {
      hidden: true,
      value: "",
      textContent: "",
      attributes: { ...attributes },
      getAttribute: (name) => one.attributes[name] ?? null,
      setAttribute: (name, value) => (one.attributes[name] = value),
      classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name), has: (name) => classes.has(name) },
      listeners: [],
      addEventListener: (type, fn) => one.listeners.push([type, fn]),
      scrollIntoView: () => seen.scrolled++,
      getClientRects: () => ({ length: 1 }), // on the screen
      visibility: "visible",
      focus: () => (seen.focused = one),
      click: () => (seen.clicked = one),
    };
    return one;
  };
  const targets = Object.fromEntries(have.map((selector) => [selector, element()]));
  const stepEls = here.map((n) => {
    const step = element({ "data-step": String(n), "data-target": TOUR[n].target });
    step.title = element();
    step.querySelector = () => step.title;
    return step;
  });
  const buttons = { back: element(), next: element(), skip: element() };
  for (const button of Object.values(buttons)) button.hidden = false; // as on the page: only the card and its steps start hidden
  const tour = element({ "data-at": String(at), "data-last": String(last) });
  tour.action = "/tour";
  tour.offsetHeight = 180;
  tour.querySelectorAll = () => stepEls;
  tour.querySelector = (selector) => buttons[/data-tour-(back|next|skip)/.exec(selector)[1]];
  const document = {
    body: { getAttribute: () => null, classList: { add: (name) => seen.classes.push(name) }, style: { setProperty: (name, value) => seen.vars.push([name, value]) } },
    getElementById: (id) => (id === "sx-tour" ? tour : null),
    querySelectorAll: (selector) => (targets[selector] ? [targets[selector]] : []),
    addEventListener: (type, fn) => seen.keys.push([type, fn]),
    activeElement: null,
  };
  class FormData {
    constructor() {
      this.fields = new Map([["csrfmiddlewaretoken", "made-up-token"], ["back", "/systems/1/"]]);
    }
    set(name, value) {
      this.fields.set(name, value);
    }
    [Symbol.iterator]() {
      return this.fields[Symbol.iterator]();
    }
  }
  seen.fetched = [];
  const fetch = (to, options) => seen.fetched.push([to, options]) && Promise.resolve();
  vm.runInNewContext(SCRIPT, { window: { location: { hash: "" }, setTimeout: () => {}, history: {}, getComputedStyle: (el) => ({ visibility: el.visibility }), fetch, FormData, URLSearchParams }, document, navigator: {}, FormData, URLSearchParams });
  return { seen, tour, stepEls, buttons, targets };
}

test("the script shows the first step from the stored one whose element is on the page, rings it and moves the focus to it", () => {
  const home = page({ at: 1, here: [1, 2, 3, 4], have: [TOUR[1].target, TOUR[3].target, TOUR[4].target] }); // a system with no box: no step 2 here
  assert.equal(home.tour.hidden, false);
  assert.deepEqual(home.stepEls.map((one) => one.hidden), [false, true, true, true]);
  assert.ok(home.targets[TOUR[1].target].classList.has("sx-tour-ring"));
  assert.deepEqual(home.seen.classes, ["sx-has-tour"], "the page keeps room under the card (a phone)");
  assert.deepEqual(home.seen.vars, [["--sx-tour-h", "180px"]], "a toast on a phone sits above the card, at its real height");
  assert.equal(home.seen.focused, home.stepEls[0].title);
  assert.equal(home.tour.getAttribute("aria-labelledby"), "tour-1");
  assert.equal(home.buttons.back.hidden, true, "no Back on the first step of the page");
  assert.equal(home.buttons.next.value, "3", "Next passes over the step whose element is not here");
  // the last step says Done
  const last = page({ at: 4, here: [4], have: [TOUR[4].target] });
  assert.deepEqual([last.buttons.next.value, last.buttons.next.textContent], ["done", "Done"]);
  // Back goes to the step before on this page
  const third = page({ at: 2, here: [1, 2, 3, 4], have: [TOUR[1].target, TOUR[2].target, TOUR[3].target] });
  assert.deepEqual([third.buttons.back.hidden, third.buttons.back.value, third.buttons.next.value], [false, "1", "3"]);
});

test("Esc skips the tour; a page with none of its elements shows nothing; the script presses no button of the page", () => {
  const shown = page({ at: 0, here: [0, 1], have: [TOUR[0].target, TOUR[1].target] });
  const keydown = shown.seen.keys.find(([type]) => type === "keydown")[1];
  keydown({ key: "Enter" });
  assert.equal(shown.seen.clicked, null);
  keydown({ key: "Escape" });
  assert.equal(shown.seen.clicked, shown.buttons.skip);
  const waiting = page({ at: 3, here: [3, 4], have: [] });
  assert.equal(waiting.tour.hidden, true);
  assert.equal(waiting.seen.focused, null);
  assert.ok(!waiting.seen.keys.some(([type]) => type === "keydown"));
  assert.ok(!/\.click\(\)/.test(SCRIPT.replace(/querySelector\("\[data-tour-skip\]"\)\.click\(\)/, "")), "the only press is the tour's own Skip");
});

test("SEAM-AMPLIFY-1: Next to a step on this page shows it at once and saves the place in the background; break: a step on another page posts the form", () => {
  const home = page({ at: 1, here: [1, 2, 3, 4], have: [TOUR[1].target, TOUR[2].target, TOUR[3].target] });
  const click = home.tour.listeners.find(([type]) => type === "click")[1];
  let stopped = false;
  click({ target: { closest: () => home.buttons.next }, preventDefault: () => (stopped = true) });
  assert.equal(stopped, true, "no form post, no reload");
  assert.deepEqual(home.stepEls.map((one) => one.hidden), [true, false, true, true]);
  assert.ok(home.targets[TOUR[2].target].classList.has("sx-tour-ring"));
  assert.ok(!home.targets[TOUR[1].target].classList.has("sx-tour-ring"));
  assert.deepEqual([home.buttons.back.hidden, home.buttons.back.value, home.buttons.next.value], [false, "1", "3"]);
  assert.equal(home.seen.fetched.length, 1);
  const [to, options] = home.seen.fetched[0];
  assert.equal(to, "/tour");
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "manual");
  const sent = new URLSearchParams(options.body);
  assert.deepEqual([sent.get("to"), sent.get("csrfmiddlewaretoken")], ["2", "made-up-token"]);
  // break: the step after the last one here is on another page, so the form posts as before
  const end = page({ at: 3, here: [1, 2, 3, 4], have: [TOUR[3].target] });
  const endClick = end.tour.listeners.find(([type]) => type === "click")[1];
  let endStopped = false;
  endClick({ target: { closest: () => end.buttons.next }, preventDefault: () => (endStopped = true) });
  assert.equal(endStopped, false);
  assert.equal(end.seen.fetched.length, 0);
});

test("SEAM-AMPLIFY-1: only a page that holds the tour may call this site; every other page may not", async () => {
  const { plane, SETTINGS } = await import("./plane.mjs");
  const p = await plane({ settings: SETTINGS });
  const terms = await (await import("./plane.mjs")).browser(p).get("/terms");
  assert.match(terms.headers.get("content-security-policy"), /connect-src 'none'/);
});
