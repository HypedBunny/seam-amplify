// The pages of the two stages after the check-up, written as control/templates/safetynet.html and
// plan.html (with _plan_quote.html and _plan_statement.html) render them, markup and spaces alike.
// Each line here is the line of the template, its tags turned into values; every value is text.

import { html } from "./html.js";
import { base, csrf, dateText, icon, inviteLink, plural, setupUpdate, stages } from "./pages.js";

const owner = (f) => f.role === "owner";
const when = (one, format) => dateText(one.made, format, one.madeText);
const yes = (value) => Boolean(value) && Number(value) !== 0; // Django's truth of a value: 0 and "" are false
const answerForm = (f, item, cls = "sx-btn sx-btn-small") =>
  html`<form method="post" action="/systems/${f.system.id}/needs/${item.id}">${csrf(f)}<input type="hidden" name="back" value="stage"><div class="sx-actions">${item.choices.map((choice) => html`<button class="${cls}" type="submit" name="choice" value="${choice}">${choice}</button>`)}</div></form>`;

const stageDoes = (c) => html`
  <div class="sx-section sx-plain"><h2>What this stage does</h2><p>${c.stage.does}</p><p class="sx-muted">${c.stage.asks}</p></div>
</div>`;

// --- The Safety net.

function netNeeds(f, c, net) {
  if (!net.needs) return "";
  const asked = net.asked.length;
  const form = net.openJourneys.length
    ? owner(f)
      ? html`<form method="post" action="/systems/${f.system.id}/safety-net/journeys">${csrf(f)}
    <p class="sx-small">A key journey is something people do in your system that must keep working. Seam checks every journey after each change; these ${net.markCount} come first.</p>
    ${c.problem ? html`<p class="sx-note">${c.problem}</p>` : ""}
    <ul class="sx-stack-s">${net.openJourneys.map((journey) => html`<li><label><input type="checkbox" name="journey" value="${journey.item.id}"> ${journey.name}</label> <span class="sx-small sx-muted">${journey.kept} test case${plural(journey.kept)}</span></li>`)}</ul>
    <div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit">Mark these ${net.markCount} as key journeys</button></div>
  </form>`
      : html`<p class="sx-small sx-muted">Only the owner can mark the key journeys.</p>`
    : "";
  const rules = net.asked.map(
    (rule) => html`<div class="sx-q"><p>${rule.text}</p><p class="sx-small sx-muted">${rule.guess ? "Seam is not sure that the code does this. " : ""}${rule.touchWords.length ? html`It touches ${rule.touchWords.join(" and ")}.` : ""}</p>
    ${
      owner(f)
        ? html`${answerForm(f, rule.item)}
    `
        : html`<p class="sx-small sx-muted">Only the owner can answer this.</p>`
    }</div>`,
  );
  return html`<div class="sx-needs">
  <span class="sx-needs-tag">Needs you</span>
  <h2>${net.openJourneys.length ? html`Mark your ${net.markCount} key journeys${asked ? html`, then answer ${asked} question${plural(asked)} about your business rules` : ""} — about 3 minutes.` : "Is each of these rules of your business right?"}</h2>
  ${form}
  ${rules}
  ${yes(net.moreAsked) ? html`<p class="sx-small sx-muted">${net.moreAsked} more rule${plural(net.moreAsked)} after these: three at a time.</p>` : ""}
  <p class="sx-small sx-muted">Seam relays each answer to its job and marks it "relayed" in the record. A rule in code may be a bug: only you know which are right.</p>
</div>`;
}

const PLACES = {
  flaky: (c, net) => html`gave different results: failed in ${c.runs_failed} of ${net.runs} runs`,
  failing: () => "failed in every run: it does not describe your system today",
  broken: () => "a step could not be done",
};

function netRecorded(f, c, net) {
  const started = net.started;
  const startLine = started.ok
    ? html`<p class="sx-row-top"><span class="sx-status ${net.assisted ? "sx-warn" : "sx-good"}">${net.assisted ? html`${icon("warn")}Started with help` : html`${icon("good")}Started by itself`}</span><span>In Seam's work box, with made-up data and made-up settings. No real data, and no key found in your code, was used.</span></p>
      ${net.assisted ? html`<p class="sx-small">A person had to give the start these things. Seam reports a start with help apart from one that needed none:</p><ul class="sx-stack-s sx-small">${started.assisted.map((given) => html`<li>${given}</li>`)}</ul>` : ""}
      `
    : html`<p class="sx-row-top"><span class="sx-status sx-bad">${icon("bad")}Did not start</span><span>${started.failed}</span></p>
      <p class="sx-small sx-muted">Nothing reached your live system. Someone technical should look at the job's log; the next step is a start with help.</p>`;
  const { cases, mutation } = net;
  const tests = started.ok
    ? html`<div class="sx-section sx-plain">
      <h2>The three tests of the safety net</h2>
      <ol class="sx-rows">
        <li><div class="sx-row-top"><span class="sx-status ${net.stable ? "sx-good" : "sx-bad"}">${net.stable ? html`${icon("good")}Stable` : html`${icon("bad")}Not stable`}</span><span class="sx-ev">${icon("checked")}Checked</span></div>
          <p>${cases.kept} of ${cases.proposed} test case${plural(cases.proposed)} gave the same result in all ${net.runs} runs, each in a different order.${yes(cases.flaky) ? html` ${cases.flaky} gave different results and ${plural(cases.flaky, "was,were")} set aside, with the runs that showed it.` : ""}</p></li>
        <li><div class="sx-row-top"><span class="sx-status ${net.strong ? "sx-good" : "sx-bad"}">${net.strong ? html`${icon("good")}Strong` : html`${icon("bad")}Not strong enough`}</span><span class="sx-ev">${icon("checked")}Checked</span></div>
          <p>Seam made ${mutation.sampled} small changes to lines of your code that the tests ran, one at a time. Of the ${mutation.scored} it could score, the tests noticed ${mutation.noticed}. They must notice at least half${yes(mutation.unscored) ? html`; ${mutation.unscored} could not be scored because the work box failed, not your code, and ${plural(mutation.unscored, "is,are")} not counted` : ""}.</p>
          ${net.aimed ? html`<p>That was under half, so Seam asked for test cases aimed at the changes they missed: ${net.aimed.proposed} new, ${net.aimed.kept} of them gave the same result in every run.${yes(net.aimed.sampled) ? html` Then Seam made ${net.aimed.sampled} other small changes, to lines it had not changed before; of the ${net.aimed.scored} it could score, the tests noticed ${net.aimed.noticed}. This second count decides.` : html` No new case held, so the first count stands.`}</p>` : ""}</li>
        <li><div class="sx-row-top"><span class="sx-status ${net.covering ? "sx-good" : "sx-bad"}">${net.covering ? html`${icon("good")}Covering` : html`${icon("bad")}Not covering`}</span><span class="sx-ev">${icon("checked")}Checked</span></div>
          <p>${net.covering ? "Seam watched your system run each journey." : html`For at least one journey, Seam did not see your system's own code run.`}</p></li>
      </ol>
    </div>
    <div class="sx-section sx-plain">
      <div class="sx-section-head"><h2>Your journeys</h2><span class="sx-small sx-muted">${net.marked ? html`${net.marked} marked as key` : "none marked yet"}</span></div>
      <ol class="sx-rows">${net.journeys.map(
        (journey) => html`<li><div class="sx-row-top">${journey.key ? html`<span class="sx-status sx-info">${icon("good")}Key journey</span>` : ""}<span class="sx-status ${journey.ran ? "sx-good" : "sx-warn"}">${journey.ran ? html`${icon("good")}Seen running` : html`${icon("warn")}Not seen running`}</span></div>
        <p class="sx-risk">${journey.name}</p>
        <details class="sx-detail"><summary>${icon("open")}Technical detail</summary><div class="sx-detail-body">${journey.kept} of ${journey.cases} test case${plural(journey.cases)} kept; ${journey.lines} line${plural(journey.lines)} of your code ran.</div></details></li>`,
      )}
      </ol>
    </div>
    ${net.setAside.length ? html`<div class="sx-section sx-plain"><h2>Test cases set aside</h2><ol class="sx-rows">${net.setAside.map((one) => html`<li><p>${one.title}</p><p class="sx-small sx-muted">${one.journey} · ${Object.hasOwn(PLACES, one.place) ? PLACES[one.place](one, net) : "it checks nothing"}</p></li>`)}</ol></div>` : ""}
    `
    : "";
  const rules = net.rules.length
    ? html`<div class="sx-section sx-plain">
      <div class="sx-section-head"><h2>Business rules found in your code</h2><span class="sx-small sx-muted">${net.rules.length} rule${plural(net.rules.length)}</span></div>
      <ol class="sx-rows">${net.rules.map(
        (rule) => html`<li><div class="sx-row-top">${rule.guess ? html`<span class="sx-ev sx-ev-guess">Guess — please confirm</span>` : html`<span class="sx-ev">${icon("checked")}Read</span>`}${rule.answer ? html`<span class="sx-small sx-muted">You said: ${rule.answer}</span>` : ""}</div>
        <p>${rule.text}</p>
        <details class="sx-detail"><summary>${icon("open")}Technical detail</summary><div class="sx-detail-body">${rule.where}, line ${rule.line}. Read by AI; a tool checked the quote${rule.guess ? "; a second reading could not confirm it" : "; a second reading agreed"}.${rule.touchWords.length ? html` Touches ${rule.touchWords.join(", ")}.` : ""}</div></details></li>`,
      )}
      </ol>
      <p class="sx-small sx-muted">Seam asks you only about rules it is unsure of, or that touch money, tax or who may see or do what.</p>
    </div>`
    : "";
  return html`
${netNeeds(f, c, net)}
<div class="sx-head">
  <p class="sx-eyebrow">Safety net · recorded ${when(net, "j M Y")} at ${when(net, "H:i")} UTC</p>
  <h1>${!started.ok ? "Your system did not start, so nothing could be recorded." : net.stable && net.strong && net.covering ? html`Today's behaviour is recorded: ${cases.kept} test case${plural(cases.kept)} that every change is checked against.` : "The safety net is not strong enough yet."}</h1>
  <p class="sx-lead">Before anything is changed, Seam starts a copy of your system with made-up data, records how it behaves, and proves that the record would notice a change.</p>
</div>
<div class="sx-cols">
  <div class="sx-stack">
    <div class="sx-section">
      <h2>How Seam started your system</h2>
      ${startLine}
    </div>
    ${net.stopped ? html`<p class="sx-row-top"><span class="sx-status sx-bad">${icon("bad")}Stopped</span><span>${net.stopped} What was done before is kept. Nothing reached your live system.</span></p>` : ""}
    ${tests}
    ${rules}
  </div>
  <aside class="sx-stack">
    <div class="sx-aside">
      <h3>What the safety net did</h3>
      <dl class="sx-kv">
        <dt>Data</dt><dd>Made up from the structure of your tables. No row of your real data was read.</dd>
        <dt>Tests</dt><dd>${cases.proposed} proposed by AI as data, in four kinds of step; no test code was written${yes(cases.dropped) ? html`; ${cases.dropped} dropped as not in that form` : ""}</dd>
        <dt>Runs</dt><dd>${net.runs}, in shuffled order</dd>
        <dt>Cost</dt><dd>${net.spent} of AI, of up to ${net.limit}, paid to your AI provider</dd>
      </dl>
      <details class="sx-detail"><summary>${icon("open")}Technical detail</summary><div class="sx-detail-body">${started.steps.join(" · ")}${net.models.length ? html` · ${net.models.join(", ")}` : ""} · not passed in ${net.flakeRate.not_passed} of ${net.flakeRate.of} runs of the kept and set-aside cases</div></details>
    </div>
  </aside>
</div>
`;
}

// safetynet.html, {% elif steps %}: the price card, without its button (step 3 has it).
const netPriceCard = (price) => html`<div class="sx-cols">
  <div class="sx-quote">
    <div class="sx-row-split"><h2>The price of the safety net</h2><span class="sx-status sx-info">${icon("wait")}Estimate</span></div>
    <dl class="sx-quote-lines">
      <div><dt>AI cost</dt><dd>${price.low} to ${price.high} <span>· paid to your AI provider</span></dd></div>
      <div><dt>Limit</dt><dd>Seam stops and asks if it reaches ${price.limit}.</dd></div>
      <div><dt>Seam's fee</dt><dd>Not set yet <span>· nothing is charged by Seam today</span></dd></div>
      <div><dt>Your time</dt><dd>About 10 minutes <span>marking journeys and answering rules</span></dd></div>
    </dl>
    <p class="sx-note">A first estimate, and it can be wide: it covers up to ${price.counts.most_tables} tables. The limit is what is guaranteed.${price.pricesVerified ? "" : html` The AI prices are those of ${price.pricesAsOf} and have not yet been checked against your provider's own list.`}</p>
    <p class="sx-small sx-muted">You pay the AI provider directly, at their price; Seam never sees or marks up that bill.</p>
  </div>
  <aside class="sx-stack"><div class="sx-aside"><h3>What is sent to the AI provider</h3><p class="sx-small">The structure of your tables (no rows), and the code of ${price.counts.pages} page${plural(price.counts.pages)} and their handlers, masked as in the check-up.</p></div></aside>
</div>`;

// _net_steps.html: each step, with its one button or link where the host allows it.
function stepRecipe(f, step) {
  const action = step.link ? (owner(f) ? html`<div class="sx-actions"><a class="sx-btn sx-btn-primary" href="${step.link}" rel="noopener noreferrer">Add the file on ${f.host}</a></div>` : html`<p class="sx-small sx-muted">The owner of this system adds the file.</p>`) : "";
  const notes = step.notes.length
    ? html`<p class="sx-small">${step.link ? html`Seam could not tell everything. Someone technical should check these first. What they change makes it a start with help, and Seam says so:` : html`What Seam needs:`}</p>
  <ul class="sx-stack-s sx-small">${step.notes.map((note) => html`<li>${note}</li>`)}</ul>`
    : "";
  const file = step.text ? html`<details class="sx-detail"><summary>${icon("open")}The file, ${step.path}</summary><pre class="sx-detail-body">${step.text}</pre></details>` : "";
  return html`${action}
  ${notes}
  ${file}
  `;
}

function stepHosts(f, step) {
  let change = "";
  if (!step.done) {
    if (owner(f) && step.link) {
      change = step.file
        ? html`<p class="sx-small">Open ${step.path} on ${f.host}, replace its text with this, and press Commit.</p>
  <pre id="net-hosts">${step.text}</pre><div class="sx-actions"><a class="sx-btn sx-btn-primary" href="${step.link}" rel="noopener noreferrer">Open ${step.path} on ${f.host}</a><button class="sx-btn sx-btn-small" type="button" data-copy="net-hosts">Copy the new text</button></div>
  `
        : html`<p class="sx-small">It opens on ${f.host}, already filled in: press Commit.</p><div class="sx-actions"><a class="sx-btn sx-btn-primary" href="${step.link}" rel="noopener noreferrer">Add ${step.path} on ${f.host}</a></div>`;
      change = html`${change}
  `;
    } else if (!step.link) change = html`<p class="sx-small sx-muted">Someone technical adds them to allow in ${step.path}.</p>`;
    else change = html`<p class="sx-small sx-muted">The owner of this system changes the file.</p>`;
  }
  return html`<p class="sx-small">The addresses: ${step.hosts.join(", ")}.</p>
  ${change}
  `;
}

function stepStart(f, c, step) {
  const price = step.quote;
  if (step.state === "waiting") return html`<p class="sx-small sx-muted">The price appears here at Seam's next start after step 1. Nothing is spent before you press Start.</p>
  `;
  if (step.state === "hosts") return html`<p class="sx-small sx-muted">After step 2: the copy of your system cannot start without its packages.</p>
  `;
  if (step.state === "budget") return html`<p class="sx-note">The monthly budget in your repository leaves ${price.budgetLeft}, which does not cover the limit of ${price.limit}. Nothing will start.</p>
  `;
  if (step.state === "started")
    return html`<p class="sx-calm"><span class="sx-status sx-wait">${icon("wait")}Started</span><span>${c.progress.step && !c.stopped ? c.progress.step : html`Seam's job runs it at its next start.`}</span></p>
  <p class="sx-small sx-muted">Seam starts within 4 hours. To start now, <a href="${c.startLink}" rel="noopener noreferrer">press Run on ${f.host}</a>.</p>
  `;
  if (price.item && owner(f))
    return html`<form method="post" action="/systems/${f.system.id}/needs/${price.item.id}">${csrf(f)}<input type="hidden" name="back" value="stage"><div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit" name="choice" value="Start">Start — up to ${price.limit}</button><a class="sx-btn sx-btn-quiet" href="/systems/${f.system.id}/">Not now</a></div></form>
  <p class="sx-small sx-muted">Seam relays your start to its job and marks it "relayed" in the record. The job holds the limit itself; Seam cannot raise it.</p>
  `;
  if (price.item) return html`<p class="sx-small sx-muted">Only the owner can start this.</p>`;
  return "";
}

function netStepsBlock(f, c) {
  const items = c.steps.map((step) => {
    let part = "";
    if (step.kind === "recipe" && !step.done) part = stepRecipe(f, step);
    else if (step.kind === "hosts") part = stepHosts(f, step);
    else if (step.kind === "start") part = stepStart(f, c, step);
    return html`<li><div class="sx-row-top"><span class="sx-status ${step.done ? "sx-good" : "sx-info"}">${step.done ? html`${icon("good")}Done` : html`Step ${step.number}`}</span><span class="sx-risk">${step.title}</span></div>
  <p>${step.plain}</p>
  ${part}</li>`;
  });
  return html`
<div class="sx-head">
  <p class="sx-eyebrow">Safety net · <span class="sx-status sx-idle">${icon("idle")}Not started</span></p>
  <h1>Your safety net, in ${c.steps.length} steps.</h1>
  <p class="sx-lead">Before anything in your system is changed, Seam records how it behaves today, on a copy with made-up data, so that every change is checked against that record.</p>
</div>
<ol class="sx-rows">${items}</ol>
${c.netQuote ? netPriceCard(c.netQuote) : ""}
`;
}

// _stopped.html: a later stage whose job stopped, in the job's words, and what comes next.
const stoppedBlock = (c) =>
  c.stopped ? html`<div class="sx-q"><p class="sx-row-top"><span class="sx-status sx-bad">${icon("bad")}Stopped</span><span>${c.stopped.words}</span></p><p class="sx-small sx-muted">${c.stopped.after}</p></div>` : "";

export function safetyNet(f, c) {
  const block = c.net
    ? netRecorded(f, c, c.net)
    : c.steps.length
      ? netStepsBlock(f, c)
      : html`
  <div class="sx-head"><p class="sx-eyebrow">Safety net · <span class="sx-status sx-idle">${icon("idle")}Not started</span></p><h1>The safety net has not started.</h1><p class="sx-lead">It comes after the check-up. Its price appears here before anything is spent.</p></div>
`;
  return base(f, c, {
    title: html`Safety net · ${f.system.name} · Seam`,
    body: html`${stages(f, c)}
<div class="sx-body">
${setupUpdate(f, c)}${stoppedBlock(c)}${block}${stageDoes(c)}`,
  });
}

// --- The Plan.

const builtOn = (part) => (part.built_on ? html`Built on ${part.built_on}` : "Built on something Seam could not tell");
const testRows = (f, part) =>
  part.tests.map(
    (test) => html`<li><p>${test.question} <b>${test.pointWords}</b>${test.relayed ? html` <span class="sx-small sx-muted">your answer, relayed</span>` : ""}</p><p class="sx-small">${test.words} <span class="sx-muted">${test.source}</span></p>
    ${test.open && owner(f) ? answerForm(f, test.open) : ""}</li>`,
  );

function planStatement(f, plan) {
  const said = plan.statement;
  const host = f.host;
  return html`<dl class="sx-quote-lines">
  <div><dt>AI cost</dt><dd>Likely ${said.aiLikely} · high ${said.aiHigh} <span>· paid to your AI provider; a first estimate, which can be wide</span></dd></div>
  <div><dt>Your reviewer's time</dt><dd>${said.reviewLikely} to ${said.reviewHigh} <span>· at your reviewer's rate, which is not set in Seam; a partner's price: not set yet</span></dd></div>
  <div><dt>Seam's fee</dt><dd>Not set yet <span>· nothing is charged by Seam today</span></dd></div>
  <div><dt>${host} minutes</dt><dd>About ${said.ciLikely} to ${said.ciHigh} <span>· for the checks of ${said.steps} step${plural(said.steps)}</span></dd></div>
  <div><dt>${host}'s paid plan</dt><dd>${said.githostMaybe ? html`Not known to Seam <span>· a private repository may need it so that changes can be protected; its price is ${host}'s own</span>` : html`Not needed <span>· for a repository everyone can read</span>`}</dd></div>
  <div><dt>Hosting after go live</dt><dd>${said.hostingLikely} to ${said.hostingHigh} a month <span>· billed by your cloud provider; an estimate written by AI</span></dd></div>
  <div><dt>Each month in Upkeep</dt><dd>AI about ${said.upkeepLikely}, at most ${said.upkeepHigh} <span>· your monthly budget; Seam's monthly fee: not set yet</span></dd></div>
  <div><dt>Time</dt><dd>${said.weeksLikely} to ${said.weeksHigh} weeks${said.stop ? html` <span>· first safe place to stop: after step ${said.stop.step}, in ${said.stop.part}</span>` : ""}</dd></div>
  ${yes(said.afterRungs) ? html`<div><dt>After this plan</dt><dd>${said.afterRungs} more rung${plural(said.afterRungs)} to a supported version <span>· about ${said.afterLikely} to ${said.afterHigh} of AI, each a plan of its own</span></dd></div>` : ""}
  ${
    said.developer.length
      ? html`<div><dt>Rebuilt by a developer</dt><dd>${said.developer.join(", ")} <span>· from the rebuild plan, by a developer you choose; not paid through Seam${said.quote ? html`; your contractor's quote: ${said.quote}` : html`; no contractor's quote entered`}</span></dd></div>
  `
      : said.quote
        ? html`<div><dt>A contractor's quote</dt><dd>${said.quote} <span>· entered by you, beside Seam's figures</span></dd></div>`
        : ""
  }
  <div><dt>Plan budget</dt><dd>${plan.planBudget} <span>· no step over ${plan.stepLimit}</span></dd></div>
</dl>
`;
}

function planNeeds(f, c, plan) {
  if (plan.approved && !plan.requote && c.reviewers.length && plan.budget.enough) return "";
  const system = f.system;
  const host = f.host;
  const parts = plan.parts.length;
  const heading = plan.requote
    ? html`<h2>The plan now costs more than Seam said: up to ${plan.requote.now}, was ${plan.requote.was}.</h2>
  `
    : !plan.approved
      ? html`<h2>Approve the plan for all ${parts} part${plural(parts)}.</h2>`
      : "";
  let approval;
  if (plan.approval && owner(f))
    approval = html`<form method="post" action="/systems/${system.id}/needs/${plan.approval.id}">${csrf(f)}<input type="hidden" name="back" value="stage"><div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit" name="choice" value="Approve">Approve plan and budget: up to ${plan.planBudget}</button></div></form>
    <p class="sx-small sx-muted">Seam relays your approval to its job and marks it "relayed" in the record. It approves this plan only: a changed plan asks again.</p>
  `;
  else if (plan.approval)
    approval = html`<p class="sx-small sx-muted">Only the owner can approve the plan.</p>
  `;
  else if (plan.approved) approval = html`<p class="sx-calm"><span class="sx-status sx-good">${icon("good")}Approved</span><span>Relayed to Seam's job, and marked so in the record.</span></p>`;
  else approval = "";
  const budget = plan.budget;
  const change = budget.enough
    ? ""
    : html`<div class="sx-q"><p><b>The budget is set in your repository, not in Seam.</b> Seam holds no permission on ${host}, so you commit the change yourself: it sets the plan budget to ${plan.planBudget} and the step limit to ${plan.stepLimit}${budget.file ? html` (now $${budget.now_plan} and $${budget.now_step})` : ""}. Seam's job reads them from this file at every start, and from nowhere else.</p>
    <p><a class="sx-btn sx-btn-small" href="${c.settingsLink}" rel="noopener noreferrer">${budget.file ? html`Change ${c.settingsPath} on ${host}` : html`Add ${c.settingsPath} on ${host}`}</a></p>
    <details class="sx-detail"><summary>${icon("open")}The whole file, to copy</summary><pre class="sx-detail-body">${c.settingsText}</pre></details>
    ${
      budget.file
        ? html`<p class="sx-small">Before you commit, look at the change on ${host}: of the values, only <b>plan_budget_usd</b> and <b>step_limit_usd</b> should differ from your file as it is now. If your file has comments, or its keys in another order or layout, pasting this replaces them, and those lines show as changed too; no other value should change.</p>
    `
        : html`<p class="sx-small">This adds the file. Before you commit, check on ${host} that plan_budget_usd is ${budget.plan} and step_limit_usd is ${budget.step}.</p>`
    }</div>`;
  const reviewer = c.reviewers.length
    ? ""
    : html`<div class="sx-q"><p><b>Changes cannot start without a named reviewer.</b> A reviewer is the technical person who reads each change on ${host} and approves it there. Their time is in the statement above.</p>
    ${
      owner(f)
        ? html`<div class="sx-actions"><form method="post" action="/systems/${system.id}/settings/invite">${csrf(f)}<input type="hidden" name="back" value="plan"><button class="sx-btn sx-btn-small" type="submit">Invite your own reviewer</button></form><form method="post" action="/systems/${system.id}/plan/stop">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-quiet" type="submit">Stop with the plan</button></form></div>
    ${c.shownInvite ? inviteLink(c) : ""}`
        : ""
    }
    <p class="sx-small sx-muted">A list of partner reviewers is not in this first build of Seam.</p></div>`;
  return html`<div class="sx-needs">
  <span class="sx-needs-tag">Needs you</span>
  ${heading}
  <ul class="sx-stack-s">${plan.parts.map((part) => html`<li>${part.name}: <b>${part.chosen}</b>${part.ownerChose ? html` <span class="sx-small sx-muted">your choice, relayed${part.chosen !== part.recommend ? html`; Seam recommends ${part.recommend}` : ""}</span>` : ""}</li>`)}</ul>
  ${planStatement(f, plan)}
  <p class="sx-note">The budget ${plan.planBudget} is the high figure, not the expected bill: you pay the AI provider only for what is used, about ${plan.statement.aiLikely}. Seam stops and asks if it reaches ${plan.planBudget}, no step may cost more than ${plan.stepLimit}, and you can stop after any step.</p>
  ${approval}
  ${change}
  ${reviewer}
</div>`;
}

function planCard(f, c, plan, part, one) {
  const stops = new Set(one.stops.map(Number));
  return html`<div class="sx-quote">
    <div class="sx-row-split"><h3>${one.outcome}</h3>${one.recommended ? html`<span class="sx-status sx-info">Recommended</span>` : ""}${one.selected ? html`<span class="sx-status sx-good">${icon("good")}Selected</span>` : ""}</div>
    <p class="sx-small">${one.does}</p>
    ${
      one.steps.length
        ? html`<dl class="sx-quote-lines">
      <div><dt>AI cost</dt><dd>${one.aiLikely} to ${one.aiHigh}</dd></div>
      <div><dt>Your reviewer's time</dt><dd>${one.reviewLikely} to ${one.reviewHigh}</dd></div>
      <div><dt>Steps</dt><dd>${one.steps.length}${one.careful ? html`, ${one.careful} needing extra care` : ""}</dd></div>
      <div><dt>Time</dt><dd>${one.weeks.likely} to ${one.weeks.high} weeks</dd></div>
    </dl>`
        : ""
    }
    ${one.outcome === "Upgrade" && one.rung ? html`<p class="sx-small">This plan climbs one rung, to ${one.rung}.${one.after.length ? html` The rungs that remain after it: ${one.after.join(", ")}.` : ""}</p>` : ""}
    ${!one.from_seam ? html`<p class="sx-note"><b>Not yet from Seam.</b> Today Seam gives you a rebuild plan you can hand to any developer${part.rebuild_plan ? html`: it is in your repository, on the branch ${plan.budget.settings.record_branch}, at plan/rebuild/${part.id}.txt` : ""}. The figures above are for when Seam can rebuild a part itself.${one.stack ? html` Target: ${one.stack}` : ""}</p>` : ""}
    ${
      one.steps.length
        ? html`<details class="sx-detail"><summary>${icon("open")}The steps</summary><ol class="sx-detail-body sx-stack-s">${one.steps.map(
            (step) =>
              html`<li>${step.goal} <span class="sx-small sx-muted">At most ${step.capWords}, usually ${step.likelyWords}${step.riskWords ? html` · ${step.riskWords}` : ""}${stops.has(Number(step.n)) ? " · a safe place to stop" : ""}</span>${step.checks.map((check) => html`<br><span class="sx-small">Check: ${check}</span>`)}</li>`,
          )}</ol></details>`
        : ""
    }
  </div>`;
}

function planPart(f, c, plan, part) {
  const choose =
    part.choose && owner(f)
      ? html`<form method="post" action="/systems/${f.system.id}/needs/${part.choose.id}">${csrf(f)}<input type="hidden" name="back" value="stage"><p class="sx-small">I'd choose differently:</p><div class="sx-actions">${part.choose.choices.map((choice) => html`<button class="sx-btn sx-btn-small" type="submit" name="choice" value="${choice}"${choice === part.chosen ? html` aria-pressed="true"` : ""}>${choice}</button>`)}</div></form>
  `
      : part.choseNow
        ? html`<p class="sx-small sx-muted">Your choice is relayed; Seam reprices at its next start.</p>`
        : "";
  const second = part.second;
  return html`<div class="sx-section sx-plain">
  <div class="sx-section-head"><h2>${part.name}</h2><span class="sx-small sx-muted">${builtOn(part)}</span></div>
  <p><b>Recommended: ${part.recommend}.</b> ${part.why}${part.why ? html` <span class="sx-small sx-muted">Written by AI.</span>` : ""}</p>
  ${part.planned ? "" : html`<p class="sx-note">The AI did not plan this part. A person must plan its steps.</p>`}
  <div class="sx-two">${part.cards.map((one) => planCard(f, c, plan, part, one))}</div>
  ${choose}
  <details class="sx-detail"><summary>${icon("open")}How we decided</summary><ol class="sx-detail-body sx-rows">${testRows(f, part)}
    ${second ? html`<li><p>Second opinion, one lens: ${second.lens}. Could a smaller part do? <b>${second.smaller}</b> <span class="sx-small sx-muted">Written by AI. It decides nothing.</span></p><p class="sx-small">${second.scope}</p>${second.keep.map((one) => html`<p class="sx-small">Keep: ${one}</p>`)}${second.concerns.map((one) => html`<p class="sx-small">Concern: ${one}</p>`)}</li>` : ""}
  </ol></details>
</div>`;
}

function planMade(f, c, plan) {
  const net = plan.net;
  const netLine = net.recorded
    ? html`${net.met ? "" : html`<p class="sx-row-top"><span class="sx-status sx-warn">${icon("warn")}The safety net is not strong enough</span><span>Its tests noticed ${net.noticed} of ${net.scored} small changes Seam made; the bar is half. Every step is checked against it, and it can miss a change.</span></p>`}
`
    : html`<p class="sx-row-top"><span class="sx-status sx-warn">${icon("warn")}No safety net yet</span><span>Nothing records today's behaviour, so no step can be checked against it.</span></p>`;
  const stopped = plan.stopped
    ? html`<div class="sx-q"><p class="sx-row-top"><span class="sx-status sx-idle">${icon("idle")}Stopped with the plan</span><span>You have the plan and the rebuild plan in your repository. Seam starts nothing.</span></p>
  ${
    c.goingOn
      ? html`<p class="sx-small sx-muted">You chose to go on. Seam relays it to its job at its next start.</p>
  `
      : owner(f)
        ? html`<form method="post" action="/systems/${f.system.id}/plan/continue">${csrf(f)}<div class="sx-actions"><button class="sx-btn sx-btn-small" type="submit">Go on with the plan</button></div></form>`
        : ""
  }</div>`
    : "";
  return html`
${planNeeds(f, c, plan)}
${stopped}
<div class="sx-head">
  <p class="sx-eyebrow">Plan · made ${when(plan, "j M Y")} at ${when(plan, "H:i")} UTC</p>
  <h1>Part by part: what to do, and what it costs.</h1>
  <p class="sx-lead">Seam's code decides each recommendation from five tests: upgrade, unless at least two point to rebuild. The facts of one test, the risks, were read by AI and checked against your code. You may choose differently; Seam reprices it.</p>
</div>
${netLine}
${plan.parts.map((part) => planPart(f, c, plan, part))}
${plan.secondWaits ? html`<p class="sx-small sx-muted">The second opinion on the rebuild waits for your start: it is one more call, priced below.</p>` : ""}
${plan.unsure.length ? html`<div class="sx-section sx-plain"><h2>What the AI could not judge</h2><ul class="sx-stack-s">${plan.unsure.map((one) => html`<li>${one}</li>`)}</ul></div>` : ""}
<aside class="sx-aside">
  <h3>A contractor's quote</h3>
  <p class="sx-small">If a developer has quoted for this work, put it beside Seam's figures. It is relayed to Seam's job and kept in the record.${plan.statement.quote ? html` Now: ${plan.statement.quote}, from you.` : ""}</p>
  ${owner(f) ? html`<form method="post" action="/systems/${f.system.id}/plan/quote">${csrf(f)}<label>Whole US dollars <input name="usd" inputmode="numeric" maxlength="9"></label> <button class="sx-btn sx-btn-small" type="submit">Put it beside the plan</button></form>` : ""}
  ${c.problem ? html`<p class="sx-note">${c.problem}</p>` : ""}
  <details class="sx-detail"><summary>${icon("open")}Technical detail</summary><div class="sx-detail-body">AI so far for the plan: ${plan.spent}${plan.models.map((model) => html` · ${model}`)}${yes(plan.cut.caps) ? html` · ${plan.cut.caps} cap${plural(plan.cut.caps)} cut to the settings' bounds` : ""}${yes(plan.cut.missing) ? html` · ${plan.cut.missing} part${plural(plan.cut.missing)} not planned by AI` : ""}</div></details>
</aside>
`;
}

function planPrice(f, c, price) {
  const host = f.host;
  let start;
  if (!price.enough)
    start = html`<p class="sx-note">The monthly budget in your repository leaves ${price.budgetLeft}, which does not cover this limit. Nothing will start.</p>
    `;
  else if (price.started || c.running)
    start = html`<p class="sx-calm"><span class="sx-status sx-wait">${icon("wait")}Started</span><span>${c.progress.step && !c.stopped ? c.progress.step : html`Seam's job makes the plan at its next start.`}</span></p>
      <p class="sx-small sx-muted">Seam starts within 4 hours. To start now, <a href="${c.startLink}" rel="noopener noreferrer">press Run on ${host}</a>.</p>
    `;
  else if (price.item && owner(f))
    start = html`<form method="post" action="/systems/${f.system.id}/needs/${price.item.id}">${csrf(f)}<input type="hidden" name="back" value="stage"><div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit" name="choice" value="Start">Start — up to ${price.limit}</button></div></form>
      <p class="sx-small sx-muted">Seam relays your start to its job and marks it "relayed" in the record. The job holds the limit itself; Seam cannot raise it.</p>
    `;
  else if (price.item) start = html`<p class="sx-small sx-muted">Only the owner can start this.</p>`;
  else start = "";
  const parts = c.plan
    ? ""
    : price.parts.map(
        (part) => html`<div class="sx-section sx-plain">
  <div class="sx-section-head"><h2>${part.name}</h2><span class="sx-small sx-muted">${builtOn(part)}</span></div>
  <p><b>Seam's code recommends: ${part.recommend}.</b> ${part.points} of the five tests point to rebuild.</p>
  <ol class="sx-rows">${testRows(f, part)}</ol>
</div>`,
      );
  return html`<div class="sx-head">
  <p class="sx-eyebrow">Plan · ${when(price, "j M Y")}</p>
  <h1>${c.plan ? "A new plan needs AI. Here is the price first." : "The plan uses AI. Here is the price first."}</h1>
  <p class="sx-lead">Seam's code has already worked out the five tests of every part, with no AI. The AI writes the reasons and the steps.</p>
</div>
<div class="sx-cols">
  <div class="sx-quote">
    <div class="sx-row-split"><h2>Plan</h2><span class="sx-status sx-info">${icon("wait")}Estimate</span></div>
    <dl class="sx-quote-lines">
      <div><dt>AI cost</dt><dd>${price.low} to ${price.high} <span>· paid to your AI provider</span></dd></div>
      <div><dt>Limit</dt><dd>Seam stops and asks if it reaches ${price.limit}.</dd></div>
      <div><dt>Seam's fee</dt><dd>Not set yet <span>· nothing is charged by Seam today</span></dd></div>
      <div><dt>Your time</dt><dd>About 10 minutes <span>answering two questions for each part, then choosing</span></dd></div>
    </dl>
    ${price.pricesVerified ? "" : html`<p class="sx-note">The AI prices are those of ${price.pricesAsOf} and have not yet been checked against your provider's own list.</p>`}
    ${price.questions ? html`<p class="sx-small">Answer the questions below first: they decide the recommendation, and an answer given after the start needs one more priced call.</p>` : ""}
    ${start}
  </div>
  <aside class="sx-stack"><div class="sx-aside"><h3>What is sent to the AI provider</h3><p class="sx-small">The check-up's words, the safety net's counts and rules, and Seam's facts about each part. No code.</p></div></aside>
</div>
${parts}
`;
}

export function plan(f, c) {
  return base(f, c, {
    title: html`Plan · ${f.system.name} · Seam`,
    body: html`${stages(f, c)}
<div class="sx-body">
${setupUpdate(f, c)}${stoppedBlock(c)}${c.plan ? planMade(f, c, c.plan) : ""}
${c.planQuote && yes(c.planQuote.calls) ? planPrice(f, c, c.planQuote) : ""}
${
  !c.plan && !c.planQuote
    ? html`
  <div class="sx-head"><p class="sx-eyebrow">Plan · <span class="sx-status sx-idle">${icon("idle")}Not started</span></p><h1>The plan has not started.</h1><p class="sx-lead">It comes after the check-up and the safety net. Its price appears here before anything is spent.</p></div>
`
    : ""
}${stageDoes(c)}`,
  });
}
