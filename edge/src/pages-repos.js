// The two pages of "Add another repository" (SEAM-LEARN-1, repos.js): the list of the repositories that
// may join the system, and the question "Which branch is live in production?". The repository's list on
// Settings is in pages.js. Every name here came from the host: it is shown as text, through html.js.

import { html } from "./html.js";
import { base, csrf, icon, speak } from "./pages.js";
import { urlencode } from "./py.js";

export function addList(f, c) {
  const system = f.system;
  return base(f, c, {
    title: html`Add another repository · ${system.name} · Seam`,
    body: html`<div class="sx-body">
  <div class="sx-head"><h1>Add another repository</h1><p class="sx-lead">A system holds at most ${c.most} repositories. Seam lists the repositories that ${f.host} gives to Seam, that you administer, and that are in no other system.</p></div>
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  ${c.candidates.length ? html`<ol class="sx-panel sx-rows">${c.candidates.map((name) => html`<li><div class="sx-row-split"><span class="sx-row-top"><span>${name}</span></span><a class="sx-btn sx-btn-small" href="/systems/${system.id}/settings/repositories/add?${urlencode([["repository", name]])}">Choose</a></div></li>`)}</ol>` : html`<p class="sx-note">No repository can join this system now. A repository that is in another system must leave it first: press Remove Seam on that system.</p>`}
  <p><a href="/systems/${system.id}/settings">Back to Settings</a></p>
</div>`,
  });
}

// The question, with Seam's own answer chosen and its reason beside it.
export function branchQuestion(f, c) {
  const system = f.system;
  const choice = c.choice;
  const names = c.branches.length ? c.branches : [choice.branch];
  return base(f, c, {
    title: html`Which branch is live · ${system.name} · Seam`,
    body: html`<div class="sx-body">
  <div class="sx-head"><h1>Which branch is live in production?</h1><p class="sx-lead">Seam reads this branch of ${c.repository}. Seam suggests <b>${choice.branch}</b>: ${choice.reason}.${choice.staging && html` Seam also found a staging branch: ${choice.staging}.`}</p></div>
  <form method="post" action="/systems/${system.id}/settings/repositories/add" class="sx-form">${csrf(f)}<input type="hidden" name="repository" value="${c.repository}">
    <fieldset><legend>The live branch</legend>${names.map((name) => html`<p><label><input type="radio" name="branch" value="${name}"${name === choice.branch && html` checked`}> ${name}</label></p>`)}</fieldset>
    <button class="sx-btn sx-btn-primary" type="submit">Add this repository</button>
    <button class="sx-btn" type="submit" name="unsure" value="yes">Not sure</button>
  </form>
  <details class="sx-detail"><summary>${icon("open")}Details</summary><div class="sx-wi-more"><p class="sx-small sx-muted">Not sure means: Seam uses its suggestion when a deploy file names the live branch, and main otherwise. You can change the branch later, in Settings.</p></div></details>
  <p><a href="/systems/${system.id}/settings/repositories/add">Back to the list</a></p>
</div>`,
  });
}

// The question after a later connection (SEAM-RECONNECT, views.js connectedWhere): where do the new repositories belong? Every name came from the host: shown as text, through html.js.
export function connectWhere(f, c) {
  const many = c.repositories.length > 1;
  return base(f, c, {
    title: html`Where do these repositories belong? · Seam`,
    body: html`<main class="sx-body fx">
  ${speak("plus", "Where do these repositories belong?", html`You gave Seam ${many ? "these repositories" : "this repository"} on ${f.host}. ${many ? "They are" : "It is"} in no system yet.`)}
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  <section class="fx-grp" aria-labelledby="where-h"><h2 class="fx-h" id="where-h">Seam asks you</h2><form method="post" action="/systems/connected/where" class="fx-card is-ask" aria-labelledby="where-q">${csrf(f)}
    <h3 class="fx-q" id="where-q">Which system ${many ? "do they" : "does it"} join?</h3>
    <ul class="fx-plain">${c.repositories.map((one) => html`<li>${one.repository}</li>`)}</ul>
    <fieldset class="fx-pick"><legend class="sx-vh">Where they belong</legend>
      ${c.rooms.map((room) => html`<p><label><input type="radio" name="where" value="${room.id}"${room.id === c.pick && html` checked`}> ${room.name} <span class="sx-small sx-muted">(${room.held.join(", ")})</span></label></p>`)}
      <p><label><input type="radio" name="where" value="new"${c.pick === "new" && html` checked`}> A new system</label></p>
    </fieldset>
    <div class="fx-acts"><button class="sx-btn sx-btn-primary" type="submit">Continue</button><a class="sx-btn sx-btn-quiet" href="/systems/">Back to Your systems</a></div>
  </form></section>
</main>`,
  });
}
