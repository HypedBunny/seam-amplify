// The made-up AI provider of "Ask for a change" (SEAM-JOBS-1, slice 3): its hosted agents as the
// provider's API skill's files say the real one behaves (shared/managed-agents-*.md, curl/managed-agents.md):
// one environment and one versioned agent; sessions that clone a repository with the token given,
// run, and go idle with a stop reason (end_turn, budget_reached) or end in a session.error; an
// interrupt that makes a running session idle with end_turn; the session's usage.list_cost in
// cents as an integer string; the files of /mnt/session/outputs/ listed by scope_id. Every call is
// counted, the key and the headers are checked, and nothing reaches a model or the network.
//
// `next` says how the next session behaves:
//   "finish"   writes the result `result` and ends (end_turn) after `ticks` looks
//   "cap"      pauses at its budget (budget_reached)
//   "never"    runs until it is interrupted
//   "refuse"   ends with a refusal
//   "empty"    ends with no result file
//   "clone"    cannot clone the repository: a session.error, no result
// `mode`: "" answers; "busy" answers 529; "key" answers 401 and "echo" answers 400, both with the key in their words (for custody).

import { MODEL, REPOSITORY_APP } from "../src/facts.js";
import { readSettings } from "../src/settings.js";
import { connect, makeApp, runScans, setUp, testRepository } from "./madeuphost.mjs";

const AI = MODEL.agents;
export const AI_KEY = ["made", "up", "ai", "key", "0123456789"].join("-"); // a key the tests give the Worker; never a real one

// The test repository connected and scanned, on a Seam with the AI key (or without it: `key: ""`),
// the made-up provider beside the made-up host. `press` asks for a change as the owner; `alarm`
// runs what the alarm runs for change jobs, a minute later each time.
export async function changeReady({ key = AI_KEY, check = true } = {}) {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  testRepository(w);
  await connect(w);
  await runScans(w);
  const agents = madeUpAgents();
  w.p.context.settings = { ...w.p.context.settings, ...(key ? { SEAM_AI_KEY: key } : {}), ...(check ? CHECK_ON : {}) };
  const nova = madeUpNova();
  w.p.context.converse = nova.converse; // SEAM-GUARD-1: the safety check of a request (guard.js), by the made-up Nova
  const other = w.p.context.fetch;
  w.p.context.fetch = (address, init) => (address.startsWith(AI.address) ? agents.fetch(address, init) : other(address, init));
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  const { stepChange, forgetChange } = await import("../src/jobs.js");
  const ctx = () => ({ storage: w.p.storage, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, memory: w.p.context.memory, now: w.p.state.now });
  return {
    w,
    agents,
    nova,
    system,
    ctx,
    press: (request = "Add a SECURITY.md that says how to report a problem", consent = "yes", who = w.ada) => who.post(`/systems/${system.id}/change`, consent ? { request, consent } : { request }),
    home: async (who = w.ada) => (await who.get(`/systems/${system.id}/`)).text,
    settings: async (who = w.ada) => (await who.get(`/systems/${system.id}/settings`)).text, // Limits and cost are on Settings
    page: async (who = w.ada) => (await who.get(`/systems/${system.id}/`)).text, // Home: the cards
    ask: async (who = w.ada) => (await who.get(`/systems/${system.id}/change`)).text, // the tab of Ask Seam: the box and the person's requests
    history: async (who = w.ada) => (await who.get(`/systems/${system.id}/history`)).text,
    job: () => w.p.storage.one("SELECT * FROM job WHERE kind = 'change' ORDER BY id DESC LIMIT 1"),
    async alarm(minutes = 1, parts = {}) {
      w.p.state.now += minutes * 60 * 1000;
      await stepChange(ctx(), parts);
      await forgetChange(ctx());
    },
  };
}

// SEAM-GUARD-1: the made-up Nova that checks a request. By default it allows. `words` is what it says; `fail` makes the call throw.
export const CHECK_ON = { BEDROCK_REGION: "eu-west-1", BEDROCK_MODEL_ID: "eu.amazon.nova-lite-v1:0" };
export const ALLOW = JSON.stringify({ verdict: "allow", category: "none", reason: "An ordinary change." });
export function madeUpNova() {
  const nova = {
    calls: [],
    words: ALLOW,
    fail: false,
    async converse(input) {
      nova.calls.push(input);
      if (nova.fail) throw new Error("made-up failure");
      return { output: { message: { role: "assistant", content: [{ text: nova.words }] } }, usage: { inputTokens: 400, outputTokens: 40 }, stopReason: "end_turn" };
    },
  };
  return nova;
}

export function madeUpAgents(key = AI_KEY) {
  const agents = {
    calls: [],
    mode: "",
    next: "finish",
    ticks: 1,
    cost: "42", // cents, as the provider says it
    result: { summary: "I added SECURITY.md. I assumed reports go to the repository's issues. I did not change any code.", files: [{ path: "SECURITY.md", content: "# Security\n\nReport a problem by opening an issue.\n" }] },
    environments: [],
    agentsMade: [],
    sessions: {},
    files: {},
    made: 0,
    answer(value, status = 200) {
      return new Response(value === null ? null : typeof value === "string" ? value : JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
    },
    async fetch(address, init = {}) {
      const url = new URL(address);
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(init.body) : null;
      agents.calls.push({ path: url.pathname + url.search, method, body, headers: { ...init.headers } });
      if (agents.mode === "busy") return agents.answer({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, 529);
      if (init.headers?.["x-api-key"] !== key || agents.mode === "key") return agents.answer({ type: "error", error: { type: "authentication_error", message: `invalid x-api-key ${init.headers?.["x-api-key"]}` } }, 401);
      if (agents.mode === "echo") return agents.answer({ type: "error", error: { type: "invalid_request_error", message: `the request with x-api-key ${init.headers?.["x-api-key"]} is not valid` } }, 400);
      if (init.headers?.[AI.headers.version[0]] !== AI.headers.version[1] || init.headers?.[AI.headers.beta[0]] !== AI.headers.beta[1]) return agents.answer({ type: "error", error: { type: "invalid_request_error", message: "missing headers" } }, 400);
      const path = url.pathname;
      if (path === "/v1/environments" && method === "POST") {
        agents.environments.push(body);
        return agents.answer({ id: `env_${agents.environments.length}`, ...body });
      }
      if (path.startsWith("/v1/environments/") && method === "POST") return agents.answer({ id: path.split("/")[3], ...body });
      if (path === "/v1/agents" && method === "POST") {
        agents.agentsMade.push({ ...body, version: 1 });
        return agents.answer({ id: `agent_${agents.agentsMade.length}`, version: 1, ...body });
      }
      if (path.startsWith("/v1/agents/") && method === "POST") {
        const one = agents.agentsMade[Number(path.split("_")[1]) - 1];
        if (body.version !== one.version) return agents.answer({ type: "error", error: { type: "conflict_error", message: "version" } }, 409);
        Object.assign(one, body, { version: one.version + 1 });
        return agents.answer({ id: path.split("/")[3], version: one.version });
      }
      if (path === "/v1/sessions" && method === "POST") {
        const budget = body.budget?.max_list_cost;
        if (body.budget?.type !== "limit" || budget?.currency !== "USD" || !/^[1-9][0-9]*$/.test(budget?.amount ?? "")) return agents.answer({ type: "error", error: { type: "invalid_request_error", message: "budget" } }, 400);
        const repo = body.resources?.[0];
        if (repo?.type !== REPOSITORY_APP.agentResource || !repo.url?.startsWith("https://") || repo.url.endsWith(".git")) return agents.answer({ type: "error", error: { type: "invalid_request_error", message: "url" } }, 400);
        const id = `sesn_${++agents.made}`;
        agents.sessions[id] = { id, behaviour: agents.next, ticks: agents.ticks, looks: 0, status: "running", stop: null, events: [], cost: agents.cost, body, interrupted: false, deleted: false };
        return agents.answer({ id, status: "running" });
      }
      const session = agents.sessions[path.split("/")[3]];
      if (path.startsWith("/v1/sessions/") && (!session || session.deleted)) return agents.answer({ type: "error", error: { type: "not_found_error", message: "no session" } }, 404);
      if (/^\/v1\/sessions\/[^/]+$/.test(path) && method === "GET") {
        agents.advance(session);
        return agents.answer({ type: "session", id: session.id, status: session.status, usage: { list_cost: { amount: session.cost, currency: "USD" } } });
      }
      if (/^\/v1\/sessions\/[^/]+\/events$/.test(path) && method === "POST") {
        if (body.events?.[0]?.type === "user.interrupt" && session.status === "running") {
          session.interrupted = true;
          agents.idle(session, "end_turn"); // an interrupted turn ends with end_turn (managed-agents-events.md, Interrupt)
        }
        return agents.answer({ data: [] });
      }
      if (/^\/v1\/sessions\/[^/]+\/events$/.test(path) && method === "GET") return agents.answer({ data: url.searchParams.get("order") === "desc" ? [...session.events].reverse() : session.events });
      if (/^\/v1\/sessions\/[^/]+$/.test(path) && method === "DELETE") {
        if (session.status === "running") return agents.answer({ type: "error", error: { type: "invalid_request_error", message: "cannot delete while running" } }, 400);
        session.deleted = true;
        return agents.answer({ id: session.id, type: "session_deleted" });
      }
      if (path === "/v1/files" && method === "GET") return agents.answer({ data: Object.values(agents.files).filter((one) => one.scope === url.searchParams.get("scope_id")).map(({ id, filename, size_bytes }) => ({ id, filename, size_bytes })) });
      const file = agents.files[path.split("/")[3]];
      if (path.startsWith("/v1/files/") && !file) return agents.answer({ type: "error", error: { type: "not_found_error", message: "no file" } }, 404);
      if (path.endsWith("/content") && method === "GET") return new Response(file.text, { status: 200 });
      if (path.startsWith("/v1/files/") && method === "DELETE") {
        delete agents.files[file.id];
        return agents.answer({ id: file.id, type: "file_deleted" });
      }
      return agents.answer({ type: "error", error: { type: "not_found_error", message: "Not Found" } }, 404);
    },
    idle(session, stop) {
      session.status = "idle";
      session.events.push({ type: "session.usage", usage: { list_cost: { amount: session.cost, currency: "USD" } } }, { type: "session.status_idle", stop_reason: { type: stop } });
    },
    // A session moves on as it is looked at: after `ticks` looks it ends as its behaviour says.
    advance(session) {
      if (session.status !== "running" || ++session.looks < session.ticks || session.behaviour === "never") return;
      const b = session.behaviour;
      if (b === "cap") return agents.idle(session, "budget_reached");
      if (b === "refuse") return agents.idle(session, "refusal");
      if (b === "clone") {
        session.events.push({ type: "session.error", error: { type: "resource_error", message: "could not clone the repository: authentication failed" } });
        return agents.idle(session, "end_turn");
      }
      if (b !== "empty") {
        const id = `file_${Object.keys(agents.files).length + 1}`;
        const text = typeof agents.result === "string" ? agents.result : JSON.stringify(agents.result);
        agents.files[id] = { id, filename: AI.result.split("/").pop(), size_bytes: text.length, scope: session.id, text };
      }
      session.events.push({ type: "agent.message", content: [{ type: "text", text: "Done." }] });
      agents.idle(session, "end_turn");
    },
  };
  return agents;
}

// SEAM-TOAST: the toast of a page (pages.js `toast`): its opening tag and its words, or "" when the page has none.
export const toastOf = (page) => {
  const at = page.indexOf('<div id="sx-toast"');
  return at < 0 ? "" : page.slice(at, page.indexOf("</p>", at));
};
