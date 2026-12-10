// The landing page (SEAM_LANDING=1), "Try it yourself now" at /try, and sign-in for any account
// (SEAM_OPEN_SIGN_IN=1). SEAM-AMPLIFY-1.

import assert from "node:assert/strict";
import { test } from "node:test";
import { MERGE_PLAIN } from "../src/facts.js";
import { FILM } from "../src/pages-landing.js";
import { allowed, readSettings } from "../src/settings.js";
import { browser, plane, SETTINGS, signedIn } from "./plane.mjs";

const LANDING = { ...SETTINGS, SEAM_LANDING: "1" };

test("without SEAM_LANDING the front page is the sign-in page, as before, and /try leads there", async () => {
  const p = await plane();
  const front = await browser(p).get("/");
  assert.equal(front.status, 200);
  assert.match(front.text, /Find out how old and how safe your system is\./);
  assert.doesNotMatch(front.headers.get("content-security-policy"), /media-src/);
  const tryIt = await browser(p).get("/try");
  assert.equal(tryIt.status, 302);
  assert.equal(tryIt.headers.get("location"), "/");
});

test("the landing page says what Seam is, has its two doors at the top, the ad with its poster, and each stage as it is today", async () => {
  const p = await plane({ settings: LANDING });
  const page = await browser(p).get("/");
  assert.equal(page.status, 200);
  const text = page.text;
  assert.match(text, /<h1 id="ln-title">Your software, looked after\.<\/h1>/);
  assert.match(text, /Seam finds what is unsafe, prepares the fix, and waits for your yes\./);
  assert.doesNotMatch(text.replace(/<head>[\s\S]*<\/head>/, ""), /free|read-only|keeps none of your code|never merges|never writes/i); // a merge is a write, and the AI provider keeps the code for 7 days
  const top = text.slice(text.indexOf('<header class="ln-top">'), text.indexOf("</header>"));
  assert.match(top, /<a class="sx-btn ln-quiet" href="\/demo">Demo<\/a><a class="sx-btn sx-btn-primary" href="\/try">Try it yourself now<\/a>/);
  assert.ok(text.includes(`<source src="${FILM.video}" type="video/mp4">`));
  assert.ok(text.includes(`poster="${FILM.poster}"`)); // the ad's captions are in its picture
  // the four stages in one line, as the product's left column marks them: two live (no tag), one being built, one coming next
  assert.deepEqual([...text.matchAll(/<li class="ln-stage is-(\w+)">([^<]+)/g)].map((m) => [m[1], m[2].trim()]), [["live", "Check"], ["live", "Fix and change"], ["building", "Learn the application"], ["next", "Look after it"]]);
  assert.deepEqual([...text.matchAll(/<span class="ln-tag">([^<]+)<\/span>/g)].map((m) => m[1]), ["Being built", "Coming next"]);
  assert.ok(text.includes("<h3>Seam checks every day.</h3>") && text.includes("<h3>Seam prepares the fix.</h3>") && text.includes("<h3>You say yes.</h3>") && text.includes(MERGE_PLAIN)); // the promise, in the plain words of the founder's screens (the terms keep the precise ones)
  // the sample under the hero is Home in small: the verdict, one question card, one suggestion, marked as made up
  const sample = text.slice(text.indexOf('<section class="ln-sign"'), text.indexOf("</section>", text.indexOf('class="ln-note"')));
  assert.ok(sample.includes("<h2>1 thing is waiting for your yes.</h2>") && sample.includes('<h3 class="fx-q" id="ln-q">Seam fixed 2 urgent security gaps. Can it put the fix live?</h3>') && sample.includes(">Yes, put it live</span>"));
  assert.equal(sample.split('<section class="fx-card').length - 1, 2, "one question card and one suggestion");
  assert.ok(sample.includes(">Let Seam do it</span>") && sample.includes('<p class="ln-note">An example with made-up data.</p>'));
  assert.ok(!/Prepare fix|Needs you|need you/.test(sample), "none of the old sample's words");
  assert.ok(text.indexOf("<video") > text.indexOf("Need a change? Ask in your own words.")); // the film is lower down
  assert.doesNotMatch(text, /safety net/); // Learn is the graph and the model of the system, not a net of tests
  assert.equal(text.match(/<h1[ >]/g).length, 1);
  const levels = [...text.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
  for (let at = 1; at < levels.length; at++) assert.ok(levels[at] <= levels[at - 1] + 1, `h${levels[at - 1]} then h${levels[at]}`);
  // the film may play on this page, and on no other
  assert.match(page.headers.get("content-security-policy"), /img-src 'self'; media-src 'self';/);
  assert.match(page.headers.get("content-security-policy"), /default-src 'none'/);
  const terms = await browser(p).get("/terms");
  assert.doesNotMatch(terms.headers.get("content-security-policy"), /media-src/);
  const css = await browser(p).get("/static/landing.css");
  assert.equal(css.status, 200);
  assert.match(css.headers.get("content-type"), /^text\/css/);
});

test("Try it yourself now is the sign-in page; a page that asked for the sign-in still gets it at /", async () => {
  const p = await plane({ settings: LANDING });
  const tryIt = await browser(p).get("/try");
  assert.equal(tryIt.status, 200);
  assert.match(tryIt.text, /Find out how old and how safe your system is\./);
  const asked = await browser(p).get("/?next=/systems/");
  assert.match(asked.text, /Find out how old and how safe your system is\./);
  assert.match(asked.text, /\/sign-in\/start\?next=/);
  const ada = await signedIn(p);
  const back = await ada.get("/try");
  assert.equal(back.status, 302); // a signed-in person goes on
});

test("with SEAM_OPEN_SIGN_IN any account of the host may sign in; break: without it, one off the list is refused", async () => {
  const open = readSettings({ ...SETTINGS, SEAM_ALLOWED_ACCOUNTS: "101", SEAM_OPEN_SIGN_IN: "1" }, {});
  assert.equal(allowed(open, "105"), true);
  assert.equal(allowed(open, "demo"), false); // the demo person is never an account
  assert.equal(allowed(open, ""), false);
  assert.equal(open.operator, "101"); // the operator stays the first on the list
  const listed = readSettings({ ...SETTINGS, SEAM_ALLOWED_ACCOUNTS: "101" }, {});
  assert.equal(allowed(listed, "105"), false);

  const p = await plane({ settings: { ...SETTINGS, SEAM_ALLOWED_ACCOUNTS: "101", SEAM_OPEN_SIGN_IN: "1" } });
  const eve = await signedIn(p, "code-of-eve");
  assert.equal((await eve.get("/systems/")).status, 200);
  const q = await plane({ settings: { ...SETTINGS, SEAM_ALLOWED_ACCOUNTS: "101" } });
  const refused = await signedIn(q, "code-of-eve");
  assert.notEqual((await refused.get("/systems/")).status, 200);
});
