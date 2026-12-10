// SEAM-AMPLIFY-1: Seam's landing page (SEAM_LANDING=1): what Seam is, the short film, and the way in.
// Two doors at the top right: the demo (/demo) and "Try it yourself now" (/try, the sign-in page that
// was the front page). Each stage is marked as it is today: live, being built, or coming next. Without
// SEAM_LANDING the front page is the sign-in page, as before.
//
// Its look is the product's: the page loads seam.css (the tokens, the typeface, the buttons) and its own
// landing.css, and it draws the platform's four stages with the same parts as the product's left column
// (shell.js STAGES), so that the site and the product read as one thing. The page loads no other font.

import { HOST, MERGE_PLAIN } from "./facts.js";
import { html } from "./html.js";
import { LIGHT } from "./pages.js";
import { stagesOf, STATE } from "./shell.js";

// The film: served by hosting/amplify/serve.js from the top-level media/ folder (the CDN keeps it).
// The ad (r8, voice and music, the owner's choice of 2026-12-03): its captions are in the picture.
// media/seam-ad.mp4 is its web encode (7.3 MB, not 18.5): ffmpeg -c:v libx264 -preset slow -crf 23
// -pix_fmt yuv420p -profile:v high -movflags +faststart -c:a copy; SSIM 0.992 against the original, the
// sound unchanged. The smaller file keeps every deploy's upload short and the page quick to start.
export const FILM = Object.freeze({ video: "/media/seam-ad.mp4", poster: "/media/seam-ad-poster.jpg", seconds: 41 });

export function home(f) {
  const doors = html`<nav class="ln-doors" aria-label="Get started"><a class="sx-btn ln-quiet" href="/demo">Demo</a><a class="sx-btn sx-btn-primary" href="/try">Try it yourself now</a></nav>`;
  const stage = (one) => html`<li class="ln-stage is-${one.state}">${one.name}${STATE[one.state] && html` <span class="ln-tag">${STATE[one.state]}</span>`}</li>`;
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Seam: your software, looked after</title>
<meta name="description" content="Seam finds what is unsafe in your software, prepares the fix, and waits for your yes.">
<link rel="preload" href="/static/schibsted-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/static/seam.css">
<link rel="stylesheet" href="/static/landing.css">
<link rel="icon" type="image/png" sizes="32x32" href="/static/icon-32.png">
<link rel="apple-touch-icon" sizes="256x256" href="/static/icon-256.png">
</head>
<body class="ln">
<div class="seam-ui ln-page">
<a class="sh-skip" href="#ln-main">Skip to the main content</a>
<header class="ln-top"><a class="sx-brand" href="/"><img class="sx-logo" src="/static/seam-mark.png" width="36" height="36" alt=""><span class="sx-word">seam</span></a>${doors}</header>
<main id="ln-main">
<section class="ln-hero" aria-labelledby="ln-title"><div class="ln-hero-in">
<h1 id="ln-title">Your software, looked after.</h1>
<p class="ln-lead">Seam finds what is unsafe, prepares the fix, and waits for your yes.</p>
<div class="ln-doors ln-hero-doors" role="group" aria-label="Get started here"><div class="ln-door"><a class="sx-btn sx-btn-primary" href="/try">Try it yourself now</a><p>Sign in with ${HOST}, then pick the repositories of your system. Seam starts to look at once.</p></div><div class="ln-door"><a class="sx-btn ln-quiet" href="/demo">See the demo</a><p>A made-up bakery. No sign-in.</p></div></div>
<p class="ln-for">Made for the people who run a business on software.</p>
</div></section>
<section class="ln-sign" aria-label="An example of the Seam home screen, with made-up data">
<div class="ln-sign-head"><span>Online shop</span><span>Looked today at 05:38</span></div>
<div class="ln-sign-body fx-sample">
<div class="fx-state"><div class="fx-light you">${LIGHT.you}</div><div><h2>1 thing is waiting for your yes.</h2><p>Seam checked your software today at 05:38. It checks again tomorrow.</p></div></div>
<section class="fx-card is-ask" aria-labelledby="ln-q"><h3 class="fx-q" id="ln-q">Seam fixed 2 urgent security gaps. Can it put the fix live?</h3><p class="fx-plain">Your pages, prices and text do not change.</p><ol class="fx-track" aria-label="How far it is: Ready for you"><li class="did">Found</li><li class="did">Seam is fixing</li><li class="now">Ready for you</li><li class="">Live</li></ol><div class="fx-acts"><span class="sx-btn sx-btn-primary">Yes, put it live</span><span class="sx-btn">Not now</span></div></section>
<section class="fx-card" aria-labelledby="ln-s"><div class="fx-row"><h3 class="fx-t" id="ln-s">Laravel is out of support <span class="fx-urg">Soon</span></h3><p class="fx-s">It no longer gets security fixes, so new weaknesses stay open. Seam can move your system to a version that still gets them.</p><div class="fx-act"><span class="sx-btn">Let Seam do it</span></div></div></section>
</div>
<p class="ln-note">An example with made-up data.</p>
</section>
<section class="ln-sec" aria-labelledby="ln-s1">
<h2 id="ln-s1">Seam does the checking. You make the decision.</h2>
<ol class="ln-route">
<li><h3>Seam checks every day.</h3><p>It looks at your software for known security problems.</p></li>
<li><h3>Seam prepares the fix.</h3><p>Fixes that fit together come in one group.</p></li>
<li><h3>You say yes.</h3><p>${MERGE_PLAIN}</p></li>
</ol>
</section>
<section class="ln-sec" aria-labelledby="ln-s2">
<h2 id="ln-s2">Need a change? Ask in your own words.</h2>
<p class="ln-lead2">Say what you want, as you would to a developer. Seam prepares it. You say yes.</p>
<div class="ln-ask" aria-label="An example of the Ask Seam box"><div class="ln-fake">Add a page that lists our opening hours.</div><span class="sx-btn sx-btn-primary">Ask Seam</span></div>
</section>
<section class="ln-sec" aria-labelledby="ln-stages-title">
<h2 id="ln-stages-title" class="ln-small-h">Where Seam is today</h2>
<ol class="ln-stagebar">${stagesOf(f.shell?.learn).map(stage)}</ol>
</section>
<section class="ln-film" aria-labelledby="ln-film-title">
<h2 id="ln-film-title" class="ln-small-h">Seam in 41 seconds</h2>
<video class="ln-video" controls preload="metadata" playsinline width="1920" height="1080" poster="${FILM.poster}"><source src="${FILM.video}" type="video/mp4">Your browser does not play this video. <a href="${FILM.video}">Download it</a>.</video>
</section>
</main>
<footer class="ln-foot"><a href="/terms">Terms</a><a href="/privacy">Privacy</a><span>Seam runs on AWS Amplify.</span></footer>
</div>
</body>
</html>
`;
}

// The page's own stylesheet, served at /static/landing.css (views.staticFile). The colours, the face and
// the buttons are seam.css's; this file holds only the page's layout.
export const LANDING_CSS = `/* Seam's landing page: its layout. The tokens, the typeface, the buttons and the stage parts are in seam.css. */
html { background: #1b1a47; }
@media (prefers-color-scheme: dark) { html { background: #07081a; } }
body.ln { margin: 0; background: var(--sx-bg); }
.ln-page { min-height: 100vh; background: var(--sx-bg); color: var(--sx-text); }
.ln-page .sh-skip:focus { top: 12px; }
.ln-page .ln-top { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px clamp(16px, 4vw, 48px); background: var(--sx-rail); border-bottom: 1px solid var(--sx-rail-line); }
.ln-page .ln-top .sx-brand { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; color: var(--sx-rail-text); text-decoration: none; }
.ln-page .ln-top .sx-word { color: var(--sx-rail-text); font-size: 22px; }
.ln-page .ln-top .sx-logo { border-radius: 9px; }
.ln-page .ln-doors { display: flex; flex-wrap: wrap; gap: 10px; }
.ln-page .ln-hero .sx-btn, .ln-page .ln-end .sx-btn, .ln-page .ln-top .sx-btn { border-color: var(--sx-rail-text); color: var(--sx-rail-text); }
.ln-page .ln-hero .sx-btn:hover, .ln-page .ln-end .sx-btn:hover, .ln-page .ln-top .sx-btn:hover { background: var(--sx-rail-text); color: var(--sx-rail); }
.ln-page .ln-hero .sx-btn-primary, .ln-page .ln-end .sx-btn-primary, .ln-page .ln-top .sx-btn-primary { border-color: var(--sx-signal); background: var(--sx-signal); color: var(--sx-signal-ink); }
.ln-page .ln-hero .sx-btn-primary:hover, .ln-page .ln-end .sx-btn-primary:hover, .ln-page .ln-top .sx-btn-primary:hover { background: var(--sx-primary-hover); color: var(--sx-signal-ink); }
.ln-page .ln-top .sx-btn { min-height: 44px; }
.ln-page .ln-hero .sx-btn, .ln-page .ln-end .sx-btn { min-height: 48px; padding: 11px 20px; font-size: 16px; }
.ln-page :focus-visible { outline: 3px solid var(--sx-focus); outline-offset: 2px; border-radius: 4px; }
.ln-page .ln-top :focus-visible, .ln-page .ln-hero :focus-visible, .ln-page .ln-end :focus-visible, .ln-page .ln-foot :focus-visible { outline-color: var(--sx-signal); }
.ln-page main { display: block; }
.ln-page .ln-hero { padding: 0 clamp(16px, 4vw, 48px); background: var(--sx-rail); color: var(--sx-rail-text); }
.ln-page .ln-hero-in { max-width: 1024px; margin: 0 auto; padding: clamp(48px, 8vw, 104px) 0 clamp(150px, 17vw, 210px); }
.ln-page .ln-hero h1 { max-width: 12ch; margin: 0 0 22px; color: var(--sx-rail-text); font-size: clamp(42px, 6.4vw, 84px); font-weight: 800; line-height: 1.02; letter-spacing: -0.03em; text-wrap: balance; }
.ln-page .ln-lead { margin: 0 0 30px; max-width: 34em; color: var(--sx-rail-text); font-size: clamp(18px, 2vw, 22px); line-height: 1.5; }
.ln-page .ln-for { margin: 22px 0 0; color: var(--sx-rail-muted); font-size: 15px; }
.ln-page .ln-hero-doors { margin: 0; align-items: flex-start; gap: 20px 28px; }
.ln-page .ln-door { display: grid; gap: 10px; max-width: 280px; }
.ln-page .ln-door p { margin: 0; color: var(--sx-rail-muted); font-size: 15px; line-height: 1.4; }
.ln-page .ln-film { max-width: 1120px; margin: 0 auto; padding: clamp(56px, 8vw, 104px) clamp(16px, 4vw, 48px) 0; }
.ln-page .ln-video { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; background: #000; border: 1.5px solid var(--sx-head); border-radius: 10px; box-shadow: 0 14px 36px var(--sx-shadow); }
.ln-page .ln-sign { position: relative; max-width: 1024px; margin: calc(-1 * clamp(96px, 11vw, 140px)) auto 0; background: var(--sx-panel); border: 1px solid var(--sx-rule); border-radius: 14px; box-shadow: 0 18px 44px var(--sx-shadow); overflow: hidden; }
.ln-page .ln-sign-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; padding: 14px 28px; background: var(--sx-rail); color: var(--sx-rail-text); font-weight: 700; }
.ln-page .ln-sign-head span:last-child { color: var(--sx-rail-muted); font-size: 15px; font-weight: 500; }
.ln-page .ln-sign-body { padding: 28px 28px 8px; }
.ln-page .ln-sign-body h2 { font-size: clamp(24px, 3.6vw, 32px); letter-spacing: -0.02em; }
.ln-page .fx-sample { display: grid; gap: 16px; }
.ln-page .fx-sample .sx-btn { cursor: default; }
.ln-page .ln-note { margin: 0; padding: 0 28px 20px; color: var(--sx-muted); font-size: 14px; }
.ln-page .ln-sign .sx-btn { cursor: default; }
.ln-page .ln-sec { max-width: 1120px; margin: 0 auto; padding: clamp(64px, 9vw, 112px) clamp(16px, 4vw, 48px) 0; }
.ln-page .ln-sec h2 { margin: 0; max-width: 22ch; font-size: clamp(30px, 4vw, 46px); line-height: 1.08; font-weight: 800; letter-spacing: -0.025em; text-wrap: balance; }
.ln-page .ln-sec h2.ln-small-h, .ln-page .ln-film h2 { max-width: none; margin: 0 0 20px; font-size: clamp(22px, 2.6vw, 28px); letter-spacing: -0.015em; }
.ln-page .ln-route { display: grid; max-width: 640px; margin: 44px 0 0; padding: 0; list-style: none; }
.ln-page .ln-route li { position: relative; padding: 0 0 36px 52px; }
.ln-page .ln-route li::before { content: ""; position: absolute; left: 11px; top: 30px; bottom: 0; border-left: 3px solid var(--sx-head); }
.ln-page .ln-route li::after { content: ""; position: absolute; left: 0; top: 4px; width: 26px; height: 26px; box-sizing: border-box; border: 3px solid var(--sx-head); border-radius: 50%; background: var(--sx-head); }
.ln-page .ln-route li:last-child { padding-bottom: 0; }
.ln-page .ln-route li:last-child::before { display: none; }
.ln-page .ln-route h3 { margin: 0; font-size: 24px; line-height: 1.2; font-weight: 800; letter-spacing: -0.015em; }
.ln-page .ln-route p { margin: 6px 0 0; max-width: 36em; color: var(--sx-muted); font-size: 18px; }
.ln-page .ln-lead2 { margin: 16px 0 0; max-width: 34em; font-size: 19px; line-height: 1.5; }
.ln-page .ln-ask { display: grid; gap: 16px; max-width: 640px; margin-top: 32px; padding: 24px; background: var(--sx-panel); border: 1px solid var(--sx-rule); border-radius: 12px; }
.ln-page .ln-fake { min-height: 96px; padding: 14px 16px; border: 1.5px solid var(--sx-line); border-radius: 8px; font-size: 17px; }
.ln-page .ln-ask .sx-btn { justify-self: start; cursor: default; }
.ln-page .ln-stagebar { display: flex; flex-wrap: wrap; gap: 10px 28px; margin: 0; padding: 0; list-style: none; }
.ln-page .ln-stage { font-size: 17px; font-weight: 700; }
.ln-page .ln-stage.is-next { color: var(--sx-muted); }
.ln-page .ln-tag { margin-left: 6px; padding: 3px 12px; border: 1.5px solid var(--sx-line); border-radius: 999px; color: var(--sx-muted); font-size: 14px; font-weight: 700; }
.ln-page .ln-stage.is-building .ln-tag { border-color: var(--sx-warn); background: var(--sx-warn-soft); color: var(--sx-warn); }
.ln-page .ln-foot { display: flex; flex-wrap: wrap; justify-content: center; gap: 20px; margin-top: clamp(64px, 9vw, 112px); padding: 26px 16px 36px; background: var(--sx-rail); border-top: 1px solid var(--sx-rail-line); color: var(--sx-rail-muted); font-size: 14px; }
.ln-page .ln-foot a { display: inline-flex; align-items: center; min-height: 44px; color: var(--sx-rail-muted); }
@media (max-width: 860px) {
}
@media (max-width: 560px) {
  .ln-page .ln-top { flex-wrap: wrap; }
  .ln-page .ln-top .sx-btn { padding: 8px 14px; }
  .ln-page .ln-doors { gap: 8px; }
}
`;
