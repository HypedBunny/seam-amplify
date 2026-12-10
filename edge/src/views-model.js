// The model page of a system, "Is this your system?" (SEAM-LEARN-1, slice 3, tasks 3.4; design D7). The owner and the reviewer read it; the
// owner confirms it or corrects it. Behind SEAM_LEARN=1 and for a system of Seam's application only (as repos.js). The page is built
// here from the rows (system_repository, repo_graph, system_model) and drawn in pages-model.js.
//
// The routes: GET /systems/<id>/model (owner and reviewer), POST .../model/confirm and POST .../model/correct (the owner only). "Try again"
// after Seam stopped asking is the same press as a correction, with no words.

import { isDemo } from "./demo.js";
import { homeOf } from "./fixes.js";
import { SERVICE_KINDS, SERVICES, serviceKind, serviceWords } from "./link.js";
import { CORRECTION_MOST, FAILED, graphsOf, claimModel, contactOf, metaOf, OFF, performModel } from "./understand.js";
import { note, OWNER, systemRepositories } from "./model.js";
import * as pages from "./pages-model.js";
import { pyStrip } from "./py.js";
import { learnOn } from "./repos.js";
import { MEMBERS, OWNER_ONLY } from "./roles.js";
import { outsideOf, staleGraphs, sync, updating } from "./update.js";
import { notAllowed, notFound, redirect } from "./web.js";
import { appContext } from "./views.js"; // views.js imports this file: used at call time only

const SAID = "model_said";
const methods = (allowed, run) => (req) => (allowed.includes(req.method) ? run(req) : notAllowed(allowed));
const back = (system) => `/systems/${system.id}/model`;
export const SAID_KIND = "said_kind"; // "error" when Seam did not do what was asked, "info" otherwise: the caller says (views.js `tell`)
const say = (req, words, kind = "info") => {
  req.session.set(SAID, words);
  req.session.set(SAID_KIND, kind);
};

const STEP_WORDS = { fetch: "Fetching the code.", layers: "Drawing the picture.", condense: "Making the picture short.", done: "Read." };

// What the page says of one repository's graph, in a founder's words.
function stageOf(row) {
  if (row === null) return "Waiting for its turn.";
  const counts = JSON.parse(row.counts || "{}");
  const cursor = JSON.parse(row.cursor || "{}");
  if (row.step === "parse") return `Reading its files: ${cursor.next ?? 0} of ${cursor.total ?? "?"}.`;
  if (row.step === "failed") return cursor.error ?? "Seam could not read it.";
  if (row.step === "done") return `Read: ${counts.parsed ?? 0} files, ${counts.parts ?? 0} parts${counts.broken + counts.failed ? `, ${counts.broken + counts.failed} files that did not parse` : ""}.`;
  return STEP_WORDS[row.step] ?? "Waiting for its turn.";
}

// Where a link's end sits on the map: the part that holds it, from the condensed links of its repository.
function partOfNode(graph, id) {
  const parts = new Set(graph.nodes.filter((one) => one.kind === "part").map((one) => one.id));
  for (const one of graph.links) {
    if (one.target === id && parts.has(one.source)) return one.source;
    if (one.source === id && parts.has(one.target)) return one.target;
  }
  return "";
}

const KIND_WORDS = { route: "calls the API of", api_description: "uses a client made from the API description of", database: "shares a database with", package: "uses a package that is made in" };

// The outside services that the graphs show, grouped by kind (the table of graph.js), each with the ids of the parts that use it. Only what a graph holds: a
// service that is not a node of a graph is never listed, whatever the stored links say.
function connectsOf(loaded) {
  const found = new Map();
  for (const { graph } of loaded) {
    const short = graph.graph.repo;
    const nodes = new Map(graph.nodes.map((one) => [one.id, one]));
    for (const node of graph.nodes.filter((one) => one.kind === "service")) {
      const { kind, name } = serviceKind(node.label);
      const one = found.get(name) ?? { name, kind, repos: [], parts: [] };
      if (!one.repos.includes(short)) one.repos.push(short);
      for (const link of graph.links) {
        const from = link.target === node.id && link.relation === "uses_service" ? nodes.get(link.source) : undefined;
        if (from?.kind === "part" && !one.parts.includes(from.id)) one.parts.push(from.id);
      }
      found.set(name, one);
    }
  }
  return SERVICE_KINDS.map(([kind, label]) => ({ kind, label, items: [...found.values()].filter((one) => one.kind === kind).sort((x, y) => (x.name.toLowerCase() < y.name.toLowerCase() ? -1 : 1)) })).filter((one) => one.items.length > 0);
}

// The tools that an open item of Home is about, as name -> number of items. The bridge from a building block to a tool is the table of
// graph.js (the SDK's name to the service's name); an item whose building block is in no row touches no tool.
function touched(req, system) {
  const home = homeOf(appContext(req, system));
  const count = new Map();
  for (const { card } of [...home.asks, ...home.working, ...home.suggests]) {
    if (!card) continue;
    const blocks = card.entries.map((entry) => (entry.single ? entry.package : entry)?.name).filter(Boolean);
    const names = new Set(blocks.flatMap((name) => SERVICES.filter(([pattern]) => pattern.test(name)).map(([, service]) => serviceKind(service).name)));
    for (const name of names) count.set(name, (count.get(name) ?? 0) + 1);
  }
  return count;
}

export function modelContext(req, system) {
  const { storage } = req;
  const row = storage.one("SELECT * FROM system_model WHERE system_id = ?", system.id);
  const meta = row ? metaOf(row) : {};
  const repositories = systemRepositories(storage, system);
  const graphRows = new Map(storage.all("SELECT * FROM repo_graph WHERE system_id = ? ORDER BY id", system.id).map((one) => [one.system_repository_id, one]));
  const loaded = graphsOf(storage, system.id);
  const byRepo = new Map(loaded.map((one) => [one.repository, one.graph]));
  const answer = row ? JSON.parse(row.parts || "[]") : [];
  const said = new Map(answer.map((one) => [one.id, one]));
  const labels = new Map();
  const repos = repositories.map((one) => {
    const graph = byRepo.get(one.repository) ?? null;
    const short = one.repository.slice(one.repository.indexOf("/") + 1);
    for (const node of graph?.nodes ?? []) labels.set(node.id, `${node.label} (${short})`);
    const parts = (graph?.nodes ?? []).filter((node) => node.kind === "part").map((node) => ({ id: node.id, label: node.label, files: node.file_count, tests: node.test_count, name: said.get(node.id)?.name ?? "", job: said.get(node.id)?.job ?? "", sources: said.get(node.id)?.sources ?? [] }));
    return { repository: one.repository, short, branch: one.branch, stage: stageOf(graphRows.get(one.id) ?? null), done: graph !== null, parts, graph };
  });
  const nameOf = (id) => (id ? (said.get(id)?.name || repos.flatMap((repo) => repo.parts).find((part) => part.id === id)?.label || "") : "");
  const links = (meta.links ?? []).map((one) => {
    const from = repos.find((repo) => repo.short === one.from.repo);
    const to = repos.find((repo) => repo.short === one.to.repo);
    const [fromPart, toPart] = [from?.graph ? partOfNode(from.graph, one.from.id) : "", to?.graph ? partOfNode(to.graph, one.to.id) : ""];
    return { ...one, words: `${one.from.repo} ${KIND_WORDS[one.kind] ?? "is linked to"} ${one.to.repo}`, fromPart, toPart, fromName: nameOf(fromPart), toName: nameOf(toPart) };
  });
  const connects = connectsOf(loaded);
  // Which part uses which: the links "depends_on" that the condensed graph keeps between two parts of a repository (one for each ordered pair).
  const uses = loaded.flatMap(({ graph }) => {
    const parts = new Set(graph.nodes.filter((one) => one.kind === "part").map((one) => one.id));
    return graph.links.filter((one) => one.relation === "depends_on" && parts.has(one.source) && parts.has(one.target)).map((one) => ({ from: one.source, to: one.target }));
  });
  const open = connects.length > 0 ? touched(req, system) : new Map();
  const tools = connects.flatMap((group) => group.items.map((one) => ({ ...one, ...serviceWords(one), open: open.get(one.name) ?? 0 })));
  const person = row?.confirmed_by ? storage.one("SELECT login FROM person WHERE id = ?", row.confirmed_by) : null;
  return {
    place: "model",
    row,
    state: row ? row.state : repos.every((one) => one.done) ? "linking" : "reading",
    repos: repos.map(({ graph, ...rest }) => rest),
    links,
    uses,
    connects,
    tools,
    homeHref: isDemo(req.person) ? "/demo" : `/systems/${system.id}/`,
    shared: meta.settings ?? [],
    questions: [...JSON.parse(row?.questions || "[]").map((text) => ({ text, from: "Amazon Nova" })), ...(meta.questions ?? []).map((one) => ({ text: one.text, from: "Seam" }))],
    flows: JSON.parse(row?.flows || "[]"),
    labels: Object.fromEntries(labels),
    dropped: meta.dropped ?? 0,
    stopped: Boolean(meta.stopped),
    off: !req.settings.learnModel,
    modelName: req.settings.learnModel?.name ?? "",
    changes: meta.changes ?? [], // slice 4: what an update changed in the shape of the system, to check
    outside: outsideOf(storage, system), // slice 4: the daily look found changes made outside Seam
    updating: updating(storage, system.id),
    save: req.role === OWNER && !isDemo(req.person) && staleGraphs(storage, system).length > 0, // slice 4: "Save graph to repository"
    said: req.session.pop(SAID, ""),
    saidKind: req.session.pop(SAID_KIND, "info"),
    owner: req.role === OWNER && !isDemo(req.person),
    confirmedBy: person?.login ?? "",
    demo: isDemo(req.person),
    offWords: OFF,
  };
}

export const modelPage = {
  rule: MEMBERS, // the page: the owner and the reviewer; a press: the owner only (the two views below)
  run: methods(["GET"], (req) => (learnOn(req) ? req.page(pages.model, modelContext(req, req.system)) : notFound())),
};

export const modelConfirm = {
  rule: OWNER_ONLY,
  run: methods(["POST"], (req) => {
    if (!learnOn(req)) return notFound();
    const { storage, system } = req;
    const row = storage.one("SELECT * FROM system_model WHERE system_id = ?", system.id);
    if (row === null || row.state !== "ready") {
      say(req, "There is no picture to confirm now. Look at the page again.", "error");
      return redirect(back(system));
    }
    storage.run("UPDATE system_model SET state = 'confirmed', confirmed = ?, confirmed_by = ?, model = ? WHERE id = ? AND state = 'ready'", req.now, req.person.id, JSON.stringify({ ...metaOf(row), changes: [] }), row.id); // the changes of an update are checked now
    note(storage, system.id, req.person.login, "Confirmed the picture of this system.", req.now);
    return redirect(back(system));
  }),
};

// Sync (slice 4, D7): the owner brings in the changes made outside Seam. Refused while an update runs.
export const modelSync = {
  rule: OWNER_ONLY,
  run: methods(["POST"], (req) => {
    if (!learnOn(req)) return notFound();
    const done = sync(req.storage, req.system);
    if (done.said) say(req, done.said, "error");
    else {
      note(req.storage, req.system.id, req.person.login, "Pressed Sync: Seam brings in the changes made outside Seam.", req.now);
      say(req, "Seam is reading the changes now. The page shows how far it is.");
    }
    return redirect(back(req.system));
  }),
};

// "Save graph to repository" (slice 4, D11b): the owner asks for a pull request that brings the repository's copy of the graph up to date. The tick makes it.
export const modelSave = {
  rule: OWNER_ONLY,
  run: methods(["POST"], (req) => {
    if (!learnOn(req)) return notFound();
    const stale = staleGraphs(req.storage, req.system);
    for (const one of stale) req.storage.run("UPDATE repo_graph SET saved = ? WHERE id = ?", JSON.stringify({ ...one.saved, want: true }), one.row.id);
    say(req, stale.length === 0 ? "Your repository holds the picture as it is." : "Seam will save the picture to your repository within minutes. It shows in the full log.");
    return redirect(back(req.system));
  }),
};

// A correction: Nova is asked again over the same graphs, with the owner's words, and the call counts against the monthly limit. With the
// ask step stopped, an empty press is "Try again".
export const modelCorrect = {
  rule: OWNER_ONLY,
  run: methods(["POST"], (req) => {
    if (!learnOn(req)) return notFound();
    const { storage, system } = req;
    const row = storage.one("SELECT * FROM system_model WHERE system_id = ?", system.id);
    const learn = req.settings.learnModel;
    if (row === null) {
      say(req, "Seam has not put the parts of this system together yet.", "error");
      return redirect(back(system));
    }
    if (!learn || typeof req.converseLearn !== "function") {
      say(req, OFF, "error");
      return redirect(back(system));
    }
    const words = pyStrip(req.form().get("correction", ""));
    const retry = row.state === "learning";
    if (!retry && (words === "" || words.length > CORRECTION_MOST)) {
      say(req, `Write what is wrong or missing, in at most ${CORRECTION_MOST} characters. Seam asked nothing.`, "error");
      return redirect(back(system));
    }
    if (retry && words !== "") {
      say(req, "Seam has no picture of this system yet, so there is nothing to correct. Press Try again.", "error");
      return redirect(back(system));
    }
    const claimed = claimModel(storage, learn, system.id, req.now, contactOf(storage));
    if (claimed.said) {
      say(req, claimed.said, "error");
      return redirect(back(system));
    }
    const { session } = req;
    const ctx = { storage, now: req.now, converse: req.converseLearn };
    req.afterwards = async () => {
      const worked = await performModel(ctx, learn, system.id, claimed, words);
      if (worked) note(storage, system.id, req.person.login, retry ? "Asked Amazon Nova for the picture of this system again." : "Corrected the picture of this system, and Amazon Nova drew it again.", req.now);
      session.set(SAID, worked ? (retry ? "Seam has a picture of this system now. Check it." : "Seam asked Amazon Nova again with your words. Check the new picture.") : `${FAILED} The picture is as it was.`);
      session.set(SAID_KIND, worked ? "info" : "error");
      return redirect(back(system));
    };
    return redirect(back(system));
  }),
};

