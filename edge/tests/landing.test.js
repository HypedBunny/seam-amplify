// The landing page (SEAM_LANDING=1), "Try it yourself now" at /try, and sign-in for any account
// (SEAM_OPEN_SIGN_IN=1). SEAM-AMPLIFY-1.

import assert from "node:assert/strict";
import { test } from "node:test";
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

test("the landing page says what Seam is, who it is for, how it works, what it does and never does, the film, and each stage as it is today", async () => {
  const p = await plane({ settings: LANDING });
  const page = await browser(p).get("/");
  assert.equal(page.status, 200);
  const text = page.text;
  assert.match(text, /<h1 id="ln-title">Keep it running\. Make it new\.<\/h1>/);
  // the two doors: at the top, in the hero and at the end
  const doors = '<a class="ln-btn ln-btn-quiet" href="/demo">Demo</a><a class="ln-btn ln-btn-primary" href="/try">Try it yourself now</a>';
  const top = text.slice(text.indexOf('<header class="ln-top">'), text.indexOf("</header>"));
  assert.ok(top.includes(doors));
  assert.equal(text.split(doors).length - 1, 3);
  assert.match(top, /href="#how">How it works<\/a>.*href="\/try">Sign in<\/a>/);
  // the sections, in order, each with its heading
  const labels = [...text.matchAll(/<section class="[^"]*"(?: id="[a-z]+")? aria-labelledby="(ln-(?:[a-z]+-)?title)"/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["ln-title", "ln-problem-title", "ln-how-title", "ln-today-title", "ln-never-title", "ln-film-title", "ln-aws-title", "ln-next-title", "ln-end-title"]);
  // the film is one section, with its poster
  const film = text.slice(text.indexOf('id="film"'), text.indexOf('id="aws"'));
  assert.match(film, /<h2 id="ln-film-title">See it in 41 seconds<\/h2>/);
  assert.ok(film.includes(`<source src="${FILM.video}" type="video/mp4">`));
  assert.ok(film.includes(`poster="${FILM.poster}"`)); // the ad's captions are in its picture
  assert.equal(text.match(/<video/g).length, 1);
  // the product: four live parts, two that are coming, never merges, never touches main
  for (const part of ["Check", "Explain this", "Fix this", "Ask for a change", "Learn the application", "Look after it"]) assert.ok(text.includes(`<h3>${part}</h3>`), part);
  assert.equal(text.match(/class="ln-tag is-live">Live/g).length, 4);
  assert.equal(text.match(/class="ln-tag">Coming next</g).length, 2);
  assert.match(text, /Seam never merges a pull request\. A person does\./);
  assert.match(text, /Seam never writes to your main branch\./);
  assert.match(text, /Amazon Nova Lite/);
  assert.match(text, /<footer class="ln-foot"><a href="\/terms">Terms<\/a><a href="\/privacy">Privacy<\/a>/);
  // keyboard users can skip the header
  assert.match(text, /<a class="ln-skip" href="#main">/);
  assert.match(text, /<main id="main">/);
  // headings in order, one h1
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

  // nothing loads from another site, and the page has no script, no style element, no style attribute, no frame
  for (const [, value] of text.matchAll(/\b(?:src|href)="([^"]*)"/g)) assert.match(value, /^[/#]/, `loads ${value}`);
  assert.doesNotMatch(text, /<script|<style|<iframe|\sstyle=|\sonclick=/);
  assert.doesNotMatch(css.text, /url\(|@import|https?:/);
  // the owner's house style: no em dash, no en dash
  assert.doesNotMatch(text + css.text, new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`));
  // every picture has alt text
  for (const [tag] of text.matchAll(/<img\b[^>]*>/g)) assert.match(tag, /\balt="/);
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
