// SEAM-AMPLIFY-1: Seam's landing page (SEAM_LANDING=1): what Seam is, the short film, and the way in.
// Two doors at the top right: the demo (/demo) and "Try it yourself now" (/try, the sign-in page that
// was the front page). Each stage is marked as it is today: live, or coming next. Without
// SEAM_LANDING the front page is the sign-in page, as before.
//
// Its look is the product's dark theme: every colour below is a token of control/static/seam.css
// (the block `:root[data-theme="dark"] .seam-ui`, lines 75 to 109), the type stacks are seam.css's,
// and the mark is the product's own seam-mark.png. The page loads no font file, as the product does.

import { html } from "./html.js";

// The film: served by hosting/amplify/serve.js from the top-level media/ folder (the CDN keeps it).
// The ad (r8, voice and music, the owner's choice of 2026-12-03): its captions are in the picture.
// media/seam-ad.mp4 is its web encode (7.3 MB, not 18.5): ffmpeg -c:v libx264 -preset slow -crf 23
// -pix_fmt yuv420p -profile:v high -movflags +faststart -c:a copy; SSIM 0.992 against the original, the
// sound unchanged. The smaller file keeps every deploy's upload short and the page quick to start.
export const FILM = Object.freeze({ video: "/media/seam-ad.mp4", poster: "/media/seam-ad-poster.jpg", seconds: 41 });

const STAGES = [
  {
    title: "Check",
    live: true,
    words: "Connect a repository. Seam reads what your system is built from and checks it against the public advisory databases and the support dates of each part. It says what it found in plain words, most urgent first. Free and read-only.",
  },
  {
    title: "Fix and change",
    live: true,
    words: "Press Fix this, and Seam opens a pull request that moves one part to a safe version. Or ask for a change in your own words: an AI agent makes it in a sandbox, and Seam opens the pull request and says what it cost.",
  },
  {
    title: "Learn the application",
    live: false,
    words: "Seam builds a safety net of tests around how your system really works, then plans the work in steps that a person approves.",
  },
  {
    title: "Look after it",
    live: false,
    words: "Seam keeps the pipelines, the environments and the infrastructure in order, and takes the system through its upgrades, as pull requests you review.",
  },
];

const PROMISES = [
  "Seam never merges. A person reviews every pull request and merges it.",
  "Seam never writes to your main branch.",
  "Seam reads only the repositories you pick, and keeps none of your code.",
  "You see what each change cost before and after.",
];

export function home(f) {
  const doors = html`<nav class="ln-doors" aria-label="Get started"><a class="ln-btn ln-btn-quiet" href="/demo">Demo</a><a class="ln-btn ln-btn-primary" href="/try">Try it yourself now</a></nav>`;
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Seam: keep it running, make it new</title>
<meta name="description" content="Seam learns your software, keeps it safe and up to date, and makes the changes you ask for, as pull requests you review.">
<link rel="stylesheet" href="/static/landing.css">
<link rel="icon" type="image/png" sizes="32x32" href="/static/icon-32.png">
<link rel="apple-touch-icon" sizes="256x256" href="/static/icon-256.png">
</head>
<body class="ln">
<header class="ln-top"><a class="ln-brand" href="/"><img src="/static/seam-mark.png" width="36" height="36" alt=""><span class="ln-word">seam</span></a>${doors}</header>
<main>
<section class="ln-hero" aria-labelledby="ln-title">
<p class="ln-kicker">For the people who run a business on software</p>
<h1 id="ln-title">Keep it running. Make it new.</h1>
<p class="ln-lead">Seam learns your system, keeps it safe and up to date, and makes the changes you ask for. It starts with a free, read-only check of your code, and grows from there.</p>
</section>
<section class="ln-film" aria-labelledby="ln-film-title">
<h2 id="ln-film-title" class="ln-hidden">Seam in 41 seconds</h2>
<video class="ln-video" controls preload="metadata" playsinline width="1920" height="1080" poster="${FILM.poster}"><source src="${FILM.video}" type="video/mp4">Your browser does not play this video. <a href="${FILM.video}">Download it</a>.</video>
</section>
<section class="ln-stages" aria-labelledby="ln-stages-title">
<h2 id="ln-stages-title">How Seam grows with your system</h2>
<ol class="ln-steps">${STAGES.map(
    (stage, at) => html`<li class="ln-step${stage.live ? " is-live" : ""}"><p class="ln-step-num" aria-hidden="true">${String(at + 1)}</p><h3>${stage.title}</h3><p class="ln-tag">${stage.live ? "Live now" : "Coming next"}</p><p>${stage.words}</p></li>`,
  )}</ol>
</section>
<section class="ln-promises" aria-labelledby="ln-promises-title">
<h2 id="ln-promises-title">You stay in control</h2>
<ul>${PROMISES.map((words) => html`<li>${words}</li>`)}</ul>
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

// The page's own stylesheet, served at /static/landing.css (views.staticFile). The tokens are the
// dark theme of control/static/seam.css; the line of each is named.
export const LANDING_CSS = `/* Seam's landing page. Colours: control/static/seam.css, dark theme, lines 76 to 100. */
:root {
  --ln-canvas: #060a15; /* --sx-canvas, line 76 */
  --ln-bg: #0b1020; /* --sx-bg, line 77 */
  --ln-panel: #111a33; /* --sx-panel, line 78 */
  --ln-rule: #1f2b52; /* --sx-rule, line 80 */
  --ln-line: #3b4a78; /* --sx-line, line 81 */
  --ln-text: #e3e8f3; /* --sx-text, line 82 */
  --ln-head: #f3ecdc; /* --sx-head, line 83 */
  --ln-muted: #a1aac0; /* --sx-muted, line 84 */
  --ln-accent: #5ad3fa; /* --sx-accent, line 85 */
  --ln-accent-soft: #0f2a40; /* --sx-accent-soft, line 86 */
  --ln-primary: #26c6f9; /* --sx-primary, line 88 */
  --ln-on-primary: #061022; /* --sx-on-primary, line 89 */
  --ln-good: #5ad99a; /* --sx-good, line 92 */
  --ln-top: #080c19; /* --sx-top, line 100 */
}
* { box-sizing: border-box; }
html { background: var(--ln-canvas); }
body.ln { margin: 0; color: var(--ln-text); background: var(--ln-canvas); font: 16px/1.6 "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.ln h1, .ln h2, .ln h3 { font-family: "Space Grotesk", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ln-head); letter-spacing: -0.01em; line-height: 1.15; }
.ln a { color: var(--ln-accent); }
.ln :focus-visible { outline: 3px solid var(--ln-accent); outline-offset: 2px; border-radius: 4px; }
.ln-top { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 14px clamp(16px, 4vw, 48px); background: rgba(8, 12, 25, 0.92); border-bottom: 1px solid var(--ln-rule); }
.ln-brand { display: inline-flex; align-items: center; gap: 10px; text-decoration: none; }
.ln-brand img { border-radius: 9px; }
.ln-word { color: var(--ln-head); font-weight: 600; font-size: 22px; letter-spacing: -0.02em; }
.ln-doors { display: flex; flex-wrap: wrap; gap: 10px; }
.ln-btn { display: inline-flex; align-items: center; min-height: 44px; padding: 10px 18px; border-radius: 8px; font-weight: 600; text-decoration: none; border: 1px solid transparent; }
.ln-btn-primary { background: var(--ln-primary); color: var(--ln-on-primary) !important; }
.ln-btn-primary:hover { background: var(--ln-accent); }
.ln-btn-quiet { border-color: var(--ln-line); color: var(--ln-head) !important; background: transparent; }
.ln-btn-quiet:hover { border-color: var(--ln-accent); }
main { max-width: 1120px; margin: 0 auto; padding: 0 clamp(16px, 4vw, 48px); }
.ln-hero { padding: clamp(48px, 9vw, 112px) 0 32px; max-width: 820px; }
.ln-kicker { display: inline-block; margin: 0 0 18px; padding: 4px 12px; border: 1px solid var(--ln-line); border-radius: 999px; color: var(--ln-muted); font-size: 14px; }
.ln-hero h1 { margin: 0 0 20px; font-size: clamp(38px, 6.4vw, 68px); }
.ln-lead { margin: 0; font-size: clamp(18px, 2.2vw, 22px); color: var(--ln-text); max-width: 720px; }
.ln-film { margin: 8px 0 72px; }
.ln-video { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; background: #000; border: 1px solid var(--ln-rule); border-radius: 14px; box-shadow: 0 0 0 6px var(--ln-accent-soft); }
.ln-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ln-stages h2, .ln-promises h2, .ln-end h2 { font-size: clamp(26px, 3.4vw, 36px); margin: 0 0 24px; }
.ln-steps { list-style: none; margin: 0 0 72px; padding: 0; display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); }
.ln-step { position: relative; padding: 22px 22px 24px; background: var(--ln-panel); border: 1px solid var(--ln-rule); border-radius: 14px; }
.ln-step.is-live { border-color: var(--ln-line); }
.ln-step .ln-step-num { margin: 0 0 6px; font-family: "Space Grotesk", "Inter", system-ui, sans-serif; font-size: 34px; font-weight: 600; color: var(--ln-primary); line-height: 1; }
.ln-step h3 { margin: 0 0 8px; font-size: 21px; }
.ln-step p { margin: 0; color: var(--ln-text); font-size: 15px; }
.ln-step .ln-tag { display: inline-block; margin: 0 0 12px; padding: 2px 10px; border-radius: 999px; font-size: 13px; font-weight: 600; color: var(--ln-muted); border: 1px solid var(--ln-line); }
.ln-step.is-live .ln-tag { color: var(--ln-good); border-color: var(--ln-good); }
.ln-promises { margin: 0 0 72px; padding: 28px clamp(20px, 3vw, 36px); background: var(--ln-bg); border: 1px solid var(--ln-rule); border-radius: 14px; }
.ln-promises ul { margin: 0; padding-left: 20px; display: grid; gap: 8px; }
.ln-end { margin: 0 0 80px; text-align: left; }
.ln-end p { max-width: 640px; color: var(--ln-text); margin: 0 0 20px; }
.ln-foot { display: flex; flex-wrap: wrap; gap: 20px; justify-content: center; padding: 28px 16px 40px; border-top: 1px solid var(--ln-rule); color: var(--ln-muted); font-size: 14px; }
.ln-foot a { color: var(--ln-muted); }
@media (max-width: 560px) { .ln-top { flex-wrap: wrap; } .ln-doors .ln-btn { padding: 8px 14px; min-height: 40px; } }
@media (prefers-reduced-motion: no-preference) { .ln-btn { transition: background-color 120ms ease, border-color 120ms ease; } }
`;
