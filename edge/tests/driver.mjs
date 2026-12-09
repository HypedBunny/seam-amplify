// The JavaScript control plane in one Node process, for the tests that compare it with Django
// (edge/tests/same.py) and for the acceptance test that runs the real runner against it.
//
//     node edge/tests/driver.mjs            # JSON lines on standard input and output
//     node edge/tests/driver.mjs --http     # also an HTTP server on 127.0.0.1, its port on the first line
//
// It holds `handle` with Node's SQLite in memory, a clock and random bytes that the test sets,
// a made-up identity provider and a made-up CI's keys (both given by the test, never reached
// over the network). Each line in is one JSON object with `op`; each line out answers it.

import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { makeHandle } from "../src/handle.js";
import { openNode } from "../src/storage-node.js";
import { forget } from "../src/tokens.js";
import { JAVASCRIPT_ONLY, ROUTES } from "../src/routes.js";
import * as facts from "../src/facts.js";
import * as py from "../src/py.js";
import { clientAddress, counted, headerValue, iriToUri, urlScheme } from "../src/web.js";
import { render as renderSettings } from "../src/seamfile.js";
import { parse as pyjsonParse } from "../src/pyjson.js";
import { dollars, formatFixed2 } from "../src/result.js";

let handle = makeHandle();
let state;

// A random source that the test can steer: the next codes (for pairing codes, invitation codes and
// a sign-in's state) are the ones the request names, the rest comes from a seeded generator.
function seeded(seed) {
  let x = seed >>> 0 || 1;
  return (length) => {
    const out = new Uint8Array(length);
    for (let at = 0; at < length; at++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      out[at] = x & 255;
    }
    return out;
  };
}

function reset(op) {
  state?.storage.close();
  state = {
    storage: openNode(),
    memory: {},
    settings: op.settings ?? {},
    tuning: { SEAM_MAX_DOCUMENT_BYTES: null, ...(op.tuning ?? {}) }, // Django has no bound on a publish's bytes: lifted here, so that both take the same
    people: op.people ?? {},
    jwks: op.jwks ?? { keys: [] },
    keysAddress: op.keysAddress ?? "",
    now: Date.now(),
    codes: [],
    prng: seeded(op.seed ?? 7),
    peer: "127.0.0.1",
    fetched: 0,
    realKeys: op.realKeys === true,
  };
  handle = makeHandle();
}

const signIn = {
  begin(settings, stateText) {
    return `https://signin.example.com/authorize?state=${stateText}`;
  },
  async finish(settings, fetcher, code) {
    if (!Object.hasOwn(state.people, code)) throw new Error("the made-up provider does not know this code");
    return state.people[code];
  },
};

async function fakeFetch(address, init) {
  if (state.realKeys && address === state.keysAddress) return fetch(address, init); // the made-up CI on this machine, over HTTP
  if (address === state.keysAddress) {
    state.fetched++;
    return new Response(JSON.stringify(state.jwks), { status: 200, headers: { "content-type": "application/json" } });
  }
  throw new TypeError("fetch failed: no network in the tests");
}

function context() {
  return {
    storage: state.storage,
    settings: state.settings,
    tuning: state.tuning,
    clock: () => state.now,
    random: (length, purpose) => {
      if (purpose === "code" && state.codes.length) return Uint8Array.from(Buffer.from(state.codes.shift(), "base64"));
      return state.prng(length);
    },
    fetch: fakeFetch,
    memory: state.memory,
    signIn,
    peer: state.peer,
  };
}

async function request(op) {
  state.now = op.now ?? Date.now();
  state.codes = [...(op.codes ?? [])];
  state.peer = op.peer ?? "127.0.0.1";
  const init = { method: op.method, headers: op.headers ?? [] };
  if (op.body !== undefined && op.body !== null) init.body = Buffer.from(op.body, "base64");
  const started = process.cpuUsage();
  const wall = performance.now();
  const response = await handle(new Request(op.url, init), context());
  const body = Buffer.from(await response.arrayBuffer());
  const used = process.cpuUsage(started);
  const headers = [];
  for (const [name, value] of response.headers) if (name !== "set-cookie") headers.push([name, value]);
  for (const line of response.headers.getSetCookie()) headers.push(["set-cookie", line]);
  return { status: response.status, headers, body: body.toString("base64"), cpuMs: (used.user + used.system) / 1000, wallMs: performance.now() - wall };
}

async function answer(op) {
  switch (op.op) {
    case "reset":
      reset(op);
      return { ok: true };
    case "settings":
      if (op.settings) state.settings = { ...state.settings, ...op.settings };
      if (op.tuning !== undefined) state.tuning = op.tuning === null ? { SEAM_MAX_DOCUMENT_BYTES: null } : { ...(state.tuning ?? {}), ...op.tuning };
      if (op.keysAddress !== undefined) state.keysAddress = op.keysAddress;
      return { ok: true };
    case "forget":
      forget(state.memory);
      return { ok: true };
    case "request":
      return await request(op);
    case "sql":
      return { rows: JSON.parse(JSON.stringify(state.storage.all(op.query, ...(op.params ?? [])), (key, value) => (typeof value === "bigint" ? Number(value) : value))) };
    case "run":
      state.storage.run(op.query, ...(op.params ?? []));
      return { ok: true };
    case "fetched":
      return { fetched: state.fetched };
    case "facts":
      // The plain functions, for the tests that hold them to Python's: [name, ...arguments] each.
      return {
        results: op.calls.map(([name, ...args]) => {
          try {
            const value = FACTS[name](...args);
            return { value: value instanceof Date ? value.toISOString() : value };
          } catch (error) {
            return { error: error.message };
          }
        }),
      };
    case "routes":
      return { routes: ROUTES.map((one) => ({ name: one.name, pattern: one.pattern, rule: one.view.rule?.name ?? null })), javascriptOnly: JAVASCRIPT_ONLY };
    default:
      throw new Error(`no such op: ${op.op}`);
  }
}

const FACTS = {
  parseRepository: facts.parseRepository,
  parseBranch: facts.parseBranch,
  validName: facts.validName,
  newFilePage: (...args) => facts.newFilePage(...args),
  filePage: facts.filePage,
  startPage: facts.startPage,
  editPage: facts.editPage,
  settingsPage: facts.settingsPage,
  actionsPage: facts.actionsPage,
  subject: facts.subject,
  renderSetup: facts.renderSetup,
  jobIdentity: facts.jobIdentity,
  begin: (id, state, back) => facts.signIn.begin({ [facts.SIGNIN.clientId]: id }, state, back),
  pyLen: py.pyLen,
  isPrintable: py.isPrintable,
  pyStrip: py.pyStrip,
  quote: py.quote,
  quotePlus: py.quotePlus,
  strptime: py.strptime,
  clientAddress,
  counted,
  headerValue,
  iriToUri,
  urlScheme,
  renderSettings: (text) => {
    const [values, plan, step] = pyjsonParse(text).value; // read as Python reads it: an integer is not a number with a fraction
    return renderSettings(values, plan, step);
  },
  dollars,
  formatFixed2,
};

reset({});

if (process.argv.includes("--http")) {
  // The control plane over HTTP for a real runner: the request's own clock, and the caller's address.
  const server = createServer(async (incoming, outgoing) => {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const headers = [];
    for (let at = 0; at < incoming.rawHeaders.length; at += 2) headers.push([incoming.rawHeaders[at], incoming.rawHeaders[at + 1]]);
    const origin = state.settings.SEAM_ORIGIN;
    const reply = await request({ method: incoming.method, url: origin + incoming.url, headers, body: chunks.length ? Buffer.concat(chunks).toString("base64") : undefined, now: Date.now(), peer: "127.0.0.1" });
    const lines = {};
    for (const [name, value] of reply.headers) (lines[name] ??= []).push(value);
    outgoing.writeHead(reply.status, lines);
    outgoing.end(Buffer.from(reply.body, "base64"));
  });
  server.listen(0, "127.0.0.1", () => process.stdout.write(JSON.stringify({ port: server.address().port }) + "\n"));
}

const lines = createInterface({ input: process.stdin });
let queue = Promise.resolve();
lines.on("line", (line) => {
  queue = queue.then(async () => {
    let reply;
    try {
      reply = await answer(JSON.parse(line));
    } catch (error) {
      reply = { error: `${error.name}: ${error.message}`, stack: error.stack };
    }
    process.stdout.write(JSON.stringify(reply) + "\n");
  });
});
lines.on("close", () => queue.then(() => process.exit(0)));
