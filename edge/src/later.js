// What the pages show of the documents of the two stages after the check-up: the Safety net (M5)
// and the Plan (M6), as control/systems/result.py reads them (read_net_quote, read_net,
// read_plan_quote, read_plan). Plain values only; the pages escape them.

import { editPage, newFilePage } from "./facts.js";
import { strptime } from "./py.js";
import { dollars } from "./result.js";

const open = (item) => item !== undefined && item !== null && !item.answer;
const answered = (item) => item !== undefined && item !== null && Boolean(item.answer);

// --- The Safety net.

export const TOUCH_WORDS = { money: "money", tax: "tax", access: "who may see or do what" };

const NO_HOSTS = { needed: [], missing: [], file: false, text: "" }; // a document from a runner released before SEAM-NET

// recipe.PATH: the start recipe a person commits, at the top of the repository.
export const RECIPE_PATH = "seam-recipe.json";

// result.read_net_recipe: Seam's proposal for its page, with the Git host's new-file page filled in.
export function readNetRecipe(body, repository, branch) {
  return { made: strptime(body.made), madeText: body.made, found: body.found, text: body.text, notes: body.notes, link: body.text ? newFilePage(repository, branch, RECIPE_PATH, body.text) : "", path: RECIPE_PATH, hosts: body.hosts ?? NO_HOSTS };
}

export function readNetQuote(body, items) {
  const item = items.get(body.item);
  return {
    made: strptime(body.made),
    madeText: body.made,
    low: dollars(body.low),
    high: dollars(body.high),
    limit: dollars(body.limit),
    enough: body.enough,
    budgetLeft: dollars(body.budget_left),
    counts: body.counts,
    pricesAsOf: body.prices_as_of,
    pricesVerified: body.prices_verified,
    item: open(item) ? item : null,
    started: answered(item),
    hosts: body.hosts ?? NO_HOSTS,
  };
}

const SETTINGS_PATH = "seam.yml";

// result.net_steps: the steps from "the full check-up is done" to "the safety net ran", in a founder's words.
export function netSteps(proposal, quote, running, repository, branch) {
  const steps = [
    {
      kind: "recipe",
      title: "Add the file that tells Seam how to start your system",
      plain: !proposal || proposal.text ? "Seam wrote it for you from what the check-up found: how to start a copy of your system with made-up data, and the pages to test. It opens already filled in: press Commit." : "Seam cannot write it for this kind of system yet.",
      done: quote !== null,
      link: proposal ? proposal.link : "",
      text: proposal ? proposal.text : "",
      notes: proposal ? proposal.notes : [],
      path: proposal ? proposal.path : RECIPE_PATH,
    },
  ];
  const hosts = (quote ?? proposal ?? {}).hosts ?? NO_HOSTS;
  if (hosts.needed.length) {
    let link = "";
    if (hosts.missing.length && hosts.text) link = hosts.file ? editPage(repository, branch, SETTINGS_PATH) : newFilePage(repository, branch, SETTINGS_PATH, hosts.text);
    steps.push({
      kind: "hosts",
      title: "Let the copy of your system fetch the packages it is built from",
      plain: "Your system uses packages that other people wrote. Seam's work box reaches the internet only through a door that you control: the list called allow in seam.yml. These addresses let the packages in, and nothing else.",
      done: !hosts.missing.length,
      hosts: hosts.needed,
      missing: hosts.missing,
      file: hosts.file,
      text: hosts.text,
      link,
      path: SETTINGS_PATH,
    });
  }
  let state;
  if (quote === null) state = "waiting";
  else if (hosts.missing.length) state = "hosts";
  else if (!quote.enough) state = "budget";
  else if (quote.started || running) state = "started";
  else state = "start";
  steps.push({
    kind: "start",
    title: "Start the safety net",
    plain: "Seam starts the copy in its work box, plays its tests 30 times, and checks that they notice a change. It uses AI: you pay your AI provider directly, and Seam stops at the limit.",
    done: false,
    state,
    quote,
  });
  steps.forEach((step, at) => {
    step.number = at + 1;
  });
  return steps;
}

export function readNet(body, items) {
  let marked = 0;
  const journeys = body.journeys.map((one) => {
    const item = items.get(one.item) ?? null;
    const key = item !== null && item.answer === "Key journey";
    if (key) marked++;
    return { ...one, item, key, answered: answered(item) };
  });
  const openJourneys = journeys.filter((one) => one.item !== null && !one.answered);
  const rules = [];
  const asked = [];
  for (const one of body.rules) {
    const item = one.item ? (items.get(one.item) ?? null) : null;
    const rule = { ...one, touchWords: one.touches.map((kind) => TOUCH_WORDS[kind]), guess: one.mark === "Guess", item, answer: item !== null ? item.answer : "" };
    rules.push(rule);
    if (item !== null && !item.answer) asked.push(rule);
  }
  const { mutation, cases } = body;
  return {
    made: strptime(body.made),
    madeText: body.made,
    started: body.started,
    assisted: body.started.assisted.length > 0,
    journeys,
    openJourneys,
    markCount: Math.min(3, journeys.length),
    marked,
    cases,
    setAside: body.set_aside,
    runs: body.runs,
    flakeRate: body.flake_rate,
    stable: body.checks.stable === "pass",
    covering: body.checks.covering === "pass",
    strong: body.aimed && Number(body.aimed.sampled) !== 0 ? body.aimed.met : mutation.met, // an aimed round is judged on its fresh sample
    mutation,
    aimed: body.aimed,
    stopped: body.stopped,
    rules,
    asked: asked.slice(0, 3), // three at a time
    moreAsked: Math.max(0, asked.length - 3),
    spent: dollars(body.cost.spent),
    limit: dollars(body.cost.limit),
    models: body.models,
    needs: openJourneys.length > 0 || asked.length > 0,
  };
}

// --- The Plan.

export const TEST_WORDS = {
  successor: "Is there a supported newer version of what this part is built on?",
  risks: "Are the risks in a few places, or everywhere?",
  costs: "Is upgrading clearly cheaper?",
  behaviour: "Do you want this part to work differently?",
  hire: "Can you hire for and run this technology?",
};
const POINT_WORDS = { upgrade: "upgrade", rebuild: "rebuild", none: "does not point to rebuild" };
const SOURCES = {
  successor: "From the tools' facts and the public support dates.",
  risks: "From the check-up's risks, read by AI and checked against your code.",
  costs: "Seam's own first estimate, from the size of the part.",
  behaviour: "Your answer.",
  hire: "Your answer.",
};
const RISK_WORDS = { careful: "Needs extra care", data: "Touches data", ordinary: "" };
const CARD_WORDS = {
  Upgrade: "Bring it up to date, one version at a time.",
  Rebuild: "Build it again beside the old one, and switch over in one rehearsed move.",
  "Leave as is": "It is supported today, and Seam found nothing to fix.",
  Retire: "You said it is not used any more: take it out.",
};

// result.hours: the reviewer's time for a person: "under an hour", "1 hour", "7 hours".
export function hours(minutes) {
  const value = Number(minutes);
  if (value < 60) return value ? "under an hour" : "no time";
  const count = Math.floor((value + 30) / 60);
  return `${count} hour${count === 1 ? "" : "s"}`;
}

function tests(list, items) {
  return list.map((test) => {
    const item = test.item ? (items.get(test.item) ?? null) : null;
    return { ...test, question: TEST_WORDS[test.test], pointWords: POINT_WORDS[test.points], source: SOURCES[test.test], open: open(item) ? item : null, rebuild: test.points === "rebuild" };
  });
}

const netWords = (value) => (!value.recorded ? { recorded: false } : { ...value, strong: value.met });
const openTests = (parts) => parts.reduce((sum, part) => sum + part.tests.filter((test) => test.open !== null).length, 0);

export function readPlanQuote(body, items) {
  const item = items.get(body.item);
  const parts = body.parts.map((part) => ({ ...part, tests: tests(part.tests, items) }));
  return {
    made: strptime(body.made),
    madeText: body.made,
    low: dollars(body.low),
    high: dollars(body.high),
    limit: dollars(body.limit),
    enough: body.enough,
    budgetLeft: dollars(body.budget_left),
    calls: body.calls,
    planned: body.planned,
    pricesAsOf: body.prices_as_of,
    pricesVerified: body.prices_verified,
    parts,
    questions: openTests(parts),
    item: open(item) ? item : null,
    started: answered(item),
    net: netWords(body.net),
  };
}

function card(one, part) {
  const steps = one.steps.map((step) => ({ ...step, capWords: dollars(step.cap), likelyWords: dollars(step.likely), riskWords: RISK_WORDS[step.risk] }));
  return {
    ...one,
    steps,
    does: CARD_WORDS[one.outcome],
    recommended: one.outcome === part.recommend,
    selected: one.outcome === part.chosen,
    aiLikely: dollars(one.ai.likely),
    aiHigh: dollars(one.ai.high),
    reviewLikely: hours(one.review.likely),
    reviewHigh: hours(one.review.high),
    careful: one.steps.filter((step) => step.risk === "careful").length,
  };
}

export function readPlan(body, items) {
  const parts = body.parts.map((part) => {
    const item = items.get(part.item);
    return { ...part, tests: tests(part.tests, items), cards: part.cards.map((one) => card(one, part)), choose: open(item) ? item : null, choseNow: answered(item), ownerChose: part.chosen_by === "owner" };
  });
  const said = body.statement;
  const approval = items.get(body.approval.item);
  return {
    made: strptime(body.made),
    madeText: body.made,
    parts,
    statement: {
      aiLikely: dollars(said.ai.likely),
      aiHigh: dollars(said.ai.high),
      ciLikely: said.ci.likely,
      ciHigh: said.ci.high,
      reviewLikely: hours(said.review.likely),
      reviewHigh: hours(said.review.high),
      hostingLikely: dollars(said.hosting.likely),
      hostingHigh: dollars(said.hosting.high),
      upkeepLikely: dollars(said.upkeep.likely),
      upkeepHigh: dollars(said.upkeep.high),
      weeksLikely: said.weeks.likely,
      weeksHigh: said.weeks.high,
      githostMaybe: said.githost === "maybe",
      stop: said.stop,
      steps: said.steps,
      developer: said.developer,
      afterRungs: said.after.rungs,
      afterLikely: dollars(said.after.likely),
      afterHigh: dollars(said.after.high),
      quote: said.quote ? dollars(Number(said.quote.usd) * 1_000_000) : "",
      quoteBy: said.quote ? said.quote.by : "",
    },
    budget: body.budget,
    planBudget: `$${body.budget.plan}`,
    stepLimit: `$${body.budget.step}`,
    approval: open(approval) ? approval : null,
    approved: body.approval.approved || answered(approval),
    requote: body.requote ? { was: dollars(body.requote.was), now: dollars(body.requote.now) } : null,
    reviewer: body.reviewer,
    stopped: body.stopped,
    net: netWords(body.net),
    unsure: body.unsure,
    secondWaits: body.second_note === "waits",
    cut: body.cut,
    spent: dollars(body.cost.spent),
    models: body.models,
    openQuestions: openTests(parts),
  };
}
