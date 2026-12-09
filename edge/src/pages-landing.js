// SEAM-AMPLIFY-1: Seam's landing page (SEAM_LANDING=1): what Seam is, who it is for, how it works, what
// it does and never does, the short film, and the way in.
// Two doors at the top right: the demo (/demo) and "Try it yourself now" (/try, the sign-in page that
// was the front page). Each stage is marked as it is today: live, or coming next. Without
// SEAM_LANDING the front page is the sign-in page, as before.
//
// Its look is the product's: every colour below is a token of control/static/seam.css (the light block
// `.seam-ui`, and the dark block that follows the system setting), the type stacks are seam.css's, and
// the mark is the product's own seam-mark.png. The page loads no font file, as the product does. The
// page has no script and no style attribute: the content policy allows neither.

import { html } from "./html.js";

// The film: served by hosting/amplify/serve.js from the top-level media/ folder (the CDN keeps it).
// The ad (r8, voice and music, the owner's choice of 2026-12-03): its captions are in the picture.
// media/seam-ad.mp4 is its web encode (7.3 MB, not 18.5): ffmpeg -c:v libx264 -preset slow -crf 23
// -pix_fmt yuv420p -profile:v high -movflags +faststart -c:a copy; SSIM 0.992 against the original, the
// sound unchanged. The smaller file keeps every deploy's upload short and the page quick to start.
export const FILM = Object.freeze({ video: "/media/seam-ad.mp4", poster: "/media/seam-ad-poster.jpg", seconds: 41 });

const PROBLEMS = [
  { title: "Parts get old", words: "Every system is built from parts that other people wrote. Over time, each part falls behind." },
  { title: "Support ends", words: "A version that no longer gets security fixes stays open to every new problem. Nobody will fix it." },
  { title: "Nobody has time to look", words: "Security problems are published over time. A small team cannot read every notice for every part." },
];

const steps = (host) => [
  { title: `Connect ${host}`, words: `Sign in with ${host}. Choose the repositories that Seam may look at. Seam never gets your password.` },
  { title: "Get the first look in minutes", words: "Seam reads what your system is built from. It ranks what it finds, worst first, in plain words." },
  { title: "Fix through pull requests you review", words: "Press Fix this. Seam opens a pull request. A person reviews it and merges it." },
];

const TODAY = [
  { title: "Check", tag: "Live now", words: "Seam reads package-lock.json, requirements.txt and composer.lock, and the pages of a static site. It finds known security problems and versions that no longer get security fixes. It looks again every day." },
  { title: "Explain this", tag: "Live now", words: "Press the button, and Amazon Nova Lite explains one finding in plain words. Seam does not send your code. Each person gets 14 explanations or $1 a month." },
  { title: "Fix this", tag: "Live now", words: "Seam opens a pull request that moves one package to a safe version. It never pushes to your main branch. It never merges." },
  { title: "Ask for a change", tag: "Live, off on the public site", words: "Say what you need in plain words. Seam turns it into a pull request for a person to review." },
];

const NEVER = [
  "Seam never asks for your password.",
  "Seam never merges a pull request. A person does.",
  "Seam never writes to your main branch.",
  "Seam sees only the repositories that you pick.",
  "Explain this never sends your code to the AI model.",
];

const AWS = [
  { title: "AWS Amplify Gen 3", words: "Node.js hosting. Releases come from Git, and each pull request gets its own preview." },
  { title: "Managed Postgres", words: "The Postgres database of Amplify Gen 3 keeps Seam's data." },
  { title: "Amazon Bedrock", words: "Amazon Nova Lite writes the explanations, through the Amplify Bedrock integration." },
  { title: "Amazon EventBridge", words: "A daily schedule starts each look at your repositories." },
  { title: "AWS WAF", words: "A web firewall guards the site." },
];

const NEXT = [
  { title: "Learn the application", words: "Seam builds a graph of each repository. Amazon Nova names the parts. The owner confirms them. Later fixes and changes build on this graph." },
  { title: "Look after it", words: "Seam looks after the pipelines, the environments and the infrastructure. It takes the system through its upgrades, as pull requests you review." },
];

// One finding row of the example: the demo's own made-up data (edge/src/demo-data.js).
const ROWS = [
  { rank: "1", name: "lodash", version: "4.17.11", level: "critical", label: "Critical", what: "2 known security problems, in package-lock.json.", fix: "Move to 4.17.19 or later." },
  { rank: "2", name: "Django 2.2 no longer gets security fixes", version: "", level: "high", label: "High", what: "Support ended on 2022-04-11, in requirements.txt.", fix: "Move to Django 6.1, a line that is still supported." },
  { rank: "3", name: "Guzzle 6 no longer gets security fixes", version: "", level: "high", label: "High", what: "Support ended on 2023-10-31, in composer.lock.", fix: "Move to Guzzle 8, a line that is still supported." },
];

const card = (item) => html`<li class="ln-card"><h3>${item.title}</h3>${item.tag && html`<p class="ln-tag${item.tag.startsWith("Live") ? " is-live" : ""}">${item.tag}</p>`}<p>${item.words}</p></li>`;

export function home(f) {
  const doors = html`<nav class="ln-doors" aria-label="Get started"><a class="ln-btn ln-btn-quiet" href="/demo">Demo</a><a class="ln-btn ln-btn-primary" href="/try">Try it yourself now</a></nav>`;
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Seam: keep it running, make it new</title>
<meta name="description" content="Seam learns your software, keeps it safe and up to date, and makes the changes you ask for, as pull requests you review.">
<link rel="stylesheet" href="/static/landing.css">
<link rel="icon" type="image/png" sizes="32x32" href="/static/icon-32.png">
<link rel="apple-touch-icon" sizes="256x256" href="/static/icon-256.png">
</head>
<body class="ln">
<a class="ln-skip" href="#main">Skip to the content</a>
<header class="ln-top"><a class="ln-brand" href="/"><img src="/static/seam-mark.png" width="36" height="36" alt=""><span class="ln-word">seam</span></a><nav class="ln-links" aria-label="On this page"><a href="#how">How it works</a><a href="#today">What it does</a><a href="#aws">Built on AWS</a><a href="/try">Sign in</a></nav>${doors}</header>
<main id="main">
<section class="ln-hero" aria-labelledby="ln-title">
<div class="ln-hero-words">
<h1 id="ln-title">Keep it running. Make it new.</h1>
<p class="ln-lead">Seam looks after the software that your business runs on. It finds old parts and known security problems, says what to do in plain words, and opens pull requests that a person reviews.</p>
<p class="ln-who">Seam is for owners of small businesses, and for the developers and agencies who look after their software.</p>
${doors}
<p class="ln-note">The demo needs no sign-in. It uses made-up data about a bakery.</p>
</div>
<figure class="ln-shot">
<div class="ln-shot-bar"><span class="ln-shot-name">Bakery orders</span><span class="ln-shot-repo">mila-bakes/bakery-orders</span></div>
<p class="ln-shot-sum">6 problems, 1 of them critical, in 4 parts</p>
<p class="ln-shot-sub">What to do, most urgent first</p>
<ol class="ln-rows">${ROWS.map(
    (row) => html`<li class="ln-row"><span class="ln-rank" aria-hidden="true">${row.rank}</span><div class="ln-row-body"><p class="ln-row-title"><span>${row.name}</span>${row.version && html` <code>${row.version}</code>`} <span class="ln-sev ln-sev-${row.level}">${row.label}</span></p><p>${row.what}</p><p class="ln-row-fix">${row.fix}</p></div></li>`,
  )}</ol>
<figcaption>An example from the demo. The data is made up.</figcaption>
</figure>
</section>
<section class="ln-section" aria-labelledby="ln-problem-title">
<h2 id="ln-problem-title">Most business software is not looked after</h2>
<p class="ln-intro">The system works, so nobody opens it. Meanwhile, the risk grows.</p>
<ul class="ln-grid ln-grid-3 ln-plain">${PROBLEMS.map(card)}</ul>
</section>
<section class="ln-section" id="how" aria-labelledby="ln-how-title">
<h2 id="ln-how-title">How it works</h2>
<ol class="ln-grid ln-grid-3 ln-steps">${steps(f.host).map(
    (step, at) => html`<li class="ln-card"><p class="ln-step-num" aria-hidden="true">${String(at + 1)}</p><h3>${step.title}</h3><p>${step.words}</p></li>`,
  )}</ol>
</section>
<section class="ln-section" id="today" aria-labelledby="ln-today-title">
<h2 id="ln-today-title">What Seam does today</h2>
<ul class="ln-grid ln-grid-4">${TODAY.map(card)}</ul>
<p class="ln-aside">Seam can also open an issue for a library that a page loads from a CDN.</p>
</section>
<section class="ln-section ln-never" aria-labelledby="ln-never-title">
<h2 id="ln-never-title">What Seam never does</h2>
<ul class="ln-list">${NEVER.map((words) => html`<li>${words}</li>`)}</ul>
</section>
<section class="ln-section" id="film" aria-labelledby="ln-film-title">
<h2 id="ln-film-title">See it in ${String(FILM.seconds)} seconds</h2>
<p class="ln-intro">A short film about the idea behind Seam.</p>
<video class="ln-video" controls preload="metadata" playsinline width="1920" height="1080" poster="${FILM.poster}"><source src="${FILM.video}" type="video/mp4">Your browser does not play this video. <a href="${FILM.video}">Download it</a>.</video>
</section>
<section class="ln-section" id="aws" aria-labelledby="ln-aws-title">
<h2 id="ln-aws-title">Built on AWS</h2>
<p class="ln-intro">Seam runs on AWS Amplify Gen 3.</p>
<ul class="ln-grid ln-grid-5 ln-plain">${AWS.map(card)}</ul>
</section>
<section class="ln-section" aria-labelledby="ln-next-title">
<h2 id="ln-next-title">Coming next</h2>
<p class="ln-intro">These two stages are not built yet.</p>
<ul class="ln-grid ln-grid-2 ln-later">${NEXT.map((item) => card({ ...item, tag: "Coming next" }))}</ul>
</section>
<section class="ln-end" aria-labelledby="ln-end-title">
<h2 id="ln-end-title">See it on a real repository</h2>
<p>Open the demo to look around with made-up data, or sign in with ${f.host} and connect one of your own repositories.</p>
${doors}
</section>
</main>
<footer class="ln-foot"><a href="/terms">Terms</a><a href="/privacy">Privacy</a><span>Seam runs on AWS Amplify.</span></footer>
</body>
</html>
`;
}

// The page's own stylesheet, served at /static/landing.css (views.staticFile). The tokens are those of
// control/static/seam.css: light by default, dark when the system is dark.
export const LANDING_CSS = `/* Seam's landing page. Colours: control/static/seam.css, the light block and the dark block. */
:root {
  color-scheme: light dark;
  --ln-page: #f7f6f2; /* --sx-bg */
  --ln-panel: #ffffff; /* --sx-panel */
  --ln-sunken: #f0eee8; /* --sx-sunken */
  --ln-rule: #e3e0d8; /* --sx-rule */
  --ln-line: #c4c0b4; /* --sx-line */
  --ln-text: #1a2138; /* --sx-text */
  --ln-head: #0e1530; /* --sx-head */
  --ln-muted: #555c70; /* --sx-muted */
  --ln-accent: #0a6c90; /* --sx-accent */
  --ln-accent-soft: #e4f3f9; /* --sx-accent-soft */
  --ln-primary: #13204a; /* --sx-primary */
  --ln-primary-hover: #22346b; /* --sx-primary-hover */
  --ln-on-primary: #ffffff; /* --sx-on-primary */
  --ln-good: #1b6e3f; /* --sx-good */
  --ln-warn: #865300; /* --sx-warn */
  --ln-warn-soft: #fbefd6; /* --sx-warn-soft */
  --ln-bad: #a8311a; /* --sx-bad */
  --ln-bad-soft: #fbe6df; /* --sx-bad-soft */
  --ln-shadow: rgba(20, 28, 50, 0.12);
  --ln-top: #0f1730; /* --sx-top, the same in both themes */
  --ln-top-text: #eef1f8; /* --sx-top-text */
  --ln-top-muted: #a9b1c7; /* --sx-top-muted */
  --ln-top-line: #26325a; /* --sx-top-line */
  --ln-cta: #26c6f9; /* the dark theme's --sx-primary */
  --ln-on-cta: #061022;
  --ln-focus-top: #8fe0ff; /* the dark theme's --sx-focus */
}
@media (prefers-color-scheme: dark) {
  :root {
    --ln-page: #060a15; /* --sx-canvas */
    --ln-panel: #111a33;
    --ln-sunken: #0d1429;
    --ln-rule: #1f2b52;
    --ln-line: #3b4a78;
    --ln-text: #e3e8f3;
    --ln-head: #f3ecdc;
    --ln-muted: #a1aac0;
    --ln-accent: #5ad3fa;
    --ln-accent-soft: #0f2a40;
    --ln-primary: #26c6f9;
    --ln-primary-hover: #5ad3fa;
    --ln-on-primary: #061022;
    --ln-good: #5ad99a;
    --ln-warn: #f5bd4f;
    --ln-warn-soft: #2f240c;
    --ln-bad: #ff8f75;
    --ln-bad-soft: #36180f;
    --ln-shadow: rgba(0, 0, 0, 0.35);
    --ln-top: #080c19;
    --ln-top-muted: #9aa3b9;
  }
}
* { box-sizing: border-box; }
html { background: var(--ln-page); scrollbar-color: var(--ln-line) var(--ln-page); }
body.ln { margin: 0; color: var(--ln-text); background: var(--ln-page); font: 16px/1.6 "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.ln h1, .ln h2, .ln h3 { font-family: "Space Grotesk", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ln-head); letter-spacing: -0.01em; line-height: 1.15; }
.ln :where(p) { margin: 0; }
.ln a { color: var(--ln-accent); text-underline-offset: 3px; }
.ln ::selection { background: var(--ln-accent); color: var(--ln-page); }
.ln h1, .ln h2, .ln h3 { text-wrap: balance; }
.ln :where(p, li) { text-wrap: pretty; }
.ln-skip { position: absolute; left: 16px; top: -64px; z-index: 3; padding: 10px 16px; border-radius: 8px; background: var(--ln-cta); color: var(--ln-on-cta); font-weight: 600; }
.ln-skip:focus { top: 8px; }
.ln :focus-visible { outline: 3px solid var(--ln-accent); outline-offset: 2px; border-radius: 4px; }
.ln-top :focus-visible { outline-color: var(--ln-focus-top); }
.ln-top { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 16px; padding: 12px clamp(16px, 4vw, 48px); background: var(--ln-top); border-bottom: 1px solid var(--ln-top-line); }
.ln-brand { display: inline-flex; align-items: center; gap: 10px; text-decoration: none; margin-right: auto; }
.ln-brand img { border-radius: 9px; }
.ln-word { color: var(--ln-top-text); font-weight: 600; font-size: 22px; letter-spacing: -0.02em; }
.ln-links { display: flex; gap: 20px; }
.ln-links a { color: var(--ln-top-text); text-decoration: none; font-size: 15px; padding: 10px 0; }
.ln-links a:hover { text-decoration: underline; }
.ln-doors { display: flex; flex-wrap: wrap; gap: 10px; }
.ln-btn { display: inline-flex; align-items: center; min-height: 44px; padding: 10px 18px; border-radius: 8px; font-weight: 600; text-decoration: none; border: 1px solid transparent; }
.ln-btn-primary { background: var(--ln-primary); color: var(--ln-on-primary) !important; }
.ln-btn-primary:hover { background: var(--ln-primary-hover); }
.ln-btn-quiet { border-color: var(--ln-line); color: var(--ln-head) !important; background: transparent; }
.ln-btn-quiet:hover { border-color: var(--ln-accent); }
.ln-top .ln-btn-primary { background: var(--ln-cta); color: var(--ln-on-cta) !important; }
.ln-top .ln-btn-primary:hover { background: var(--ln-focus-top); }
.ln-top .ln-btn-quiet { border-color: var(--ln-top-line); color: var(--ln-top-text) !important; }
.ln-top .ln-btn-quiet:hover { border-color: var(--ln-focus-top); }
main { max-width: 1120px; margin: 0 auto; padding: 0 clamp(16px, 4vw, 48px); }
.ln-hero > * { min-width: 0; }
.ln-hero { display: grid; gap: 40px; align-items: center; padding: clamp(40px, 7vw, 88px) 0 clamp(32px, 5vw, 56px); }
.ln-hero h1 { margin: 0 0 20px; font-size: clamp(36px, 6vw, 62px); }
.ln-lead { font-size: clamp(18px, 2vw, 21px); max-width: 620px; }
.ln-who { margin: 14px 0 28px; max-width: 620px; color: var(--ln-muted); }
.ln-note { margin-top: 14px; color: var(--ln-muted); font-size: 14px; }
.ln-shot { margin: 0; background: var(--ln-panel); border: 1px solid var(--ln-rule); border-radius: 14px; box-shadow: 0 18px 48px var(--ln-shadow); overflow: hidden; }
.ln-shot-bar { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; padding: 14px 20px; background: var(--ln-top); color: var(--ln-top-text); }
.ln-shot-name { font-weight: 600; }
.ln-shot-repo { font-size: 13px; color: var(--ln-top-muted); overflow-wrap: anywhere; }
.ln-shot-sum { padding: 18px 20px 0; font-size: 18px; font-weight: 600; color: var(--ln-head); }
.ln-shot-sub { padding: 2px 20px 8px; font-size: 14px; color: var(--ln-muted); }
.ln-rows { list-style: none; margin: 0; padding: 0; }
.ln-row { display: flex; gap: 14px; padding: 14px 20px; border-top: 1px solid var(--ln-rule); font-size: 14px; }
.ln-rank { flex: none; width: 1.2em; color: var(--ln-muted); font-weight: 600; }
.ln-row-body { min-width: 0; display: grid; gap: 4px; }
.ln-row-title { font-weight: 600; color: var(--ln-head); overflow-wrap: anywhere; }
.ln-row code { padding: 1px 6px; background: var(--ln-sunken); border: 1px solid var(--ln-rule); border-radius: 6px; font-size: 13px; }
.ln-row-fix { color: var(--ln-muted); }
.ln-sev { display: inline-block; margin-left: 4px; padding: 0 9px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.ln-sev-critical, .ln-sev-high { color: var(--ln-bad); background: var(--ln-bad-soft); }
.ln-shot figcaption { padding: 12px 20px; border-top: 1px solid var(--ln-rule); background: var(--ln-sunken); color: var(--ln-muted); font-size: 13px; }
.ln-section { padding: clamp(32px, 5vw, 56px) 0; border-top: 1px solid var(--ln-rule); scroll-margin-top: 72px; }
.ln-section h2, .ln-end h2 { margin: 0 0 12px; font-size: clamp(26px, 3.4vw, 36px); }
.ln-intro { margin: 0 0 24px; max-width: 640px; color: var(--ln-muted); }
.ln-grid { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; grid-template-columns: 1fr; }
.ln-card { position: relative; display: block; padding: 22px 22px 24px; background: var(--ln-panel); border: 1px solid var(--ln-rule); border-radius: 14px; }
.ln-card h3 { margin: 0 0 8px; font-size: 20px; }
.ln-card p { font-size: 15px; }
.ln-card .ln-tag { display: inline-block; margin: 0 0 10px; padding: 2px 10px; border-radius: 999px; font-size: 13px; font-weight: 600; color: var(--ln-muted); border: 1px solid var(--ln-line); }
.ln-card .ln-tag.is-live { color: var(--ln-good); border-color: var(--ln-good); }
.ln-plain .ln-card { padding: 16px 0 0; background: none; border: 0; border-top: 1px solid var(--ln-line); border-radius: 0; }
.ln-later .ln-card { background: none; border-style: dashed; border-color: var(--ln-line); }
.ln-steps .ln-card { padding: 0; background: none; border: 0; border-radius: 0; }
.ln-steps .ln-card h3 { margin-top: 16px; }
.ln-card .ln-step-num { display: grid; place-items: center; width: 40px; height: 40px; position: relative; z-index: 1; border: 2px solid var(--ln-accent); border-radius: 50%; background: var(--ln-page); font-family: "Space Grotesk", "Inter", system-ui, sans-serif; font-size: 18px; font-weight: 600; color: var(--ln-accent); line-height: 1; }
.ln-aside { margin-top: 20px; color: var(--ln-muted); }
.ln-list { margin: 0; padding: 0; list-style: none; display: grid; gap: 10px; }
.ln-list li { position: relative; padding: 14px 18px 14px 48px; background: var(--ln-panel); border: 1px solid var(--ln-rule); border-radius: 10px; }
.ln-list li::before { content: ""; position: absolute; left: 18px; top: 50%; width: 16px; height: 16px; margin-top: -8px; border-radius: 50%; background: var(--ln-good); }
.ln-list li::after { content: ""; position: absolute; left: 22px; top: 50%; width: 8px; height: 2px; margin-top: -1px; background: var(--ln-panel); }
.ln-video { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; background: #000; border: 1px solid var(--ln-rule); border-radius: 14px; box-shadow: 0 18px 48px var(--ln-shadow); }
.ln-end { margin: clamp(32px, 5vw, 56px) 0 clamp(48px, 7vw, 88px); padding: clamp(36px, 6vw, 64px) clamp(20px, 4vw, 48px); text-align: center; background: var(--ln-accent-soft); border: 1px solid var(--ln-rule); border-radius: 14px; }
.ln-end p { max-width: 640px; margin: 0 auto 24px; }
.ln-end .ln-doors { justify-content: center; }
.ln-foot { display: flex; flex-wrap: wrap; gap: 20px; justify-content: center; padding: 28px 16px 40px; border-top: 1px solid var(--ln-rule); color: var(--ln-muted); font-size: 14px; }
.ln-foot a { padding: 10px 4px; color: var(--ln-muted); }
@media (min-width: 640px) { .ln-steps .ln-card:not(:last-child)::after { content: ""; position: absolute; top: 19px; left: 52px; right: -16px; height: 2px; background: var(--ln-rule); }
  .ln-list { grid-template-columns: repeat(2, 1fr); } .ln-grid-2, .ln-grid-4 { grid-template-columns: repeat(2, 1fr); } .ln-grid-3 { grid-template-columns: repeat(3, 1fr); } .ln-grid-5 { grid-template-columns: repeat(2, 1fr); } }
@media (min-width: 960px) { .ln-hero { grid-template-columns: 1.05fr 1fr; } .ln-grid-4 { grid-template-columns: repeat(4, 1fr); } .ln-grid-5 { grid-template-columns: repeat(3, 1fr); } }
@media (max-width: 860px) { .ln-links { display: none; } }
@media (max-width: 560px) { .ln-top { flex-wrap: wrap; } .ln-doors .ln-btn { padding: 8px 14px; } }
@media (max-width: 440px) { .ln-word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; } }
@media (prefers-reduced-motion: no-preference) {
  html { scroll-behavior: smooth; }
  .ln-btn { transition: background-color 120ms ease, border-color 120ms ease; }
  .ln-shot { animation: ln-rise 600ms cubic-bezier(0.16, 1, 0.3, 1); }
  .ln-row { animation: ln-rise 600ms cubic-bezier(0.16, 1, 0.3, 1) backwards; }
  .ln-row:nth-child(1) { animation-delay: 150ms; }
  .ln-row:nth-child(2) { animation-delay: 250ms; }
  .ln-row:nth-child(3) { animation-delay: 350ms; }
}
@keyframes ln-rise { from { opacity: 0; transform: translateY(12px); } }
`;
