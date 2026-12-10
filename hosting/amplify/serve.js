// Seam's control plane as a Node.js HTTP server, for AWS Amplify Gen 3 (its Node.js adapter runs
// server.mjs). This file decides everything and opens nothing, so that Node's tests can drive it on
// SQLite; server.mjs gives it the platform's Postgres.
//
// It does what the Worker's front (hosting/front/src/front.js) and the Durable Object
// (edge/src/durable.js) did, one for one:
//   - every header by which a client could claim an address or a protocol is dropped, and the two
//     that the control plane believes are set from what the platform's CDN saw;
//   - only the values of PLANE_ENV reach the control plane;
//   - one request does its local work at a time across the whole app (the lock below), and lets go
//     of its turn while it waits for an outbound call, as the Durable Object did between awaits;
//   - the alarm's steps run when one is due: on any request (a change's page reloads once a minute
//     while its job runs, as the alarm stepped it), and on `POST /internal/tick` from the schedule.

import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { ALARM_STEPS, alarmSteps, OLDER, randomBytes } from "../../edge/src/durable.js";
import { handle as edgeHandle } from "../../edge/src/handle.js";
import { changeDue, endLate, forgetChange, lockDue, stepChange } from "../../edge/src/jobs.js";
import { runLearn } from "../../edge/src/learn.js";
import { runHosting } from "../../edge/src/hosting-run.js";
import { readSettings } from "../../edge/src/settings.js";
import { resolve, ROUTES } from "../../edge/src/routes.js";
import { migrate } from "../../edge/src/storage.js";

// The values the control plane is given, and nothing else (as hosting/front/src/front.js).
export const PLANE_ENV = [
  "SEAM_SECRET_KEY",
  "SEAM_SIGNIN_CLIENT_SECRET",
  "SEAM_ORIGIN",
  "SEAM_ALLOWED_ACCOUNTS",
  "SEAM_SIGNIN_CLIENT_ID",
  "SEAM_RUNNER_IMAGE",
  "SEAM_JOBS_REPOSITORY",
  "SEAM_AI_KEY",
  "SEAM_DEMO",
  "SEAM_LANDING",
  "SEAM_OPEN_SIGN_IN",
  "SEAM_CONTACT_OPT_IN",
  "SEAM_LEARN",
  "SEAM_HOSTING_ROLE",
  "TURNSTILE_SITE_KEY",
  "TURNSTILE_SECRET",
  "TURNSTILE_HOSTNAMES",
  "BEDROCK_REGION",
  "BEDROCK_MODEL_ID",
  "LEARN_BEDROCK_REGION",
  "LEARN_BEDROCK_MODEL_ID",
];

// The schedule's tick runs the alarm's steps and, after them, Learn (SEAM-LEARN-1): it needs node:zlib and web-tree-sitter,
// which the old Worker front (edge/src/durable.js) must not load, so only this server adds it.
export const TICK_STEPS = [...ALARM_STEPS, runLearn, runHosting]; // SEAM-HOST-1: the hosting beta, after Learn
export const TICK_PATH = "/internal/tick";
export const TICK_HEADER = "seam-tick";

// Every header by which a client could claim another address or protocol (as the front's DROPPED),
// and the platform's own: they are dropped, and the server sets the two the control plane believes.
const DROPPED = new Set(["forwarded", "x-real-ip", "true-client-ip", "x-client-ip", "x-cluster-client-ip", "x-amzn-trace-id", "lambda-web-request-id", "lambda-web-endpoint-name"]);
const DROPPED_PREFIXES = ["x-forwarded-", "cloudfront-", "x-amz-cf-"];

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6 = /^[0-9a-f:]{2,39}$/i;

// The address in CloudFront-Viewer-Address (`<address>:<port>`, set by the CDN, never by the
// client), or "" for anything else.
export function viewerAddress(value) {
  const text = (value ?? "").trim().replace(/^\[|\](?=:\d+$)/g, "");
  const at = text.lastIndexOf(":");
  if (at < 0 || !/^\d+$/.test(text.slice(at + 1))) return "";
  const address = text.slice(0, at);
  if (IPV4.test(address) || (IPV6.test(address) && address.includes(":"))) return address;
  return "";
}

export function forwardedHeaders(incoming) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming)) {
    const lower = name.toLowerCase();
    if (DROPPED.has(lower) || DROPPED_PREFIXES.some((p) => lower.startsWith(p)) || lower === "host" || lower === "connection" || lower === "te") continue;
    for (const one of Array.isArray(value) ? value : [value]) headers.append(name, one);
  }
  headers.set("X-Forwarded-Proto", "https"); // the platform serves HTTPS only
  const address = viewerAddress(incoming["cloudfront-viewer-address"]);
  if (address) headers.set("X-Forwarded-For", address);
  return headers;
}

// The platform removes a path's last slash before the server sees it (measured 2026-12-07: `/hdr/`
// came in as `/hdr`), and Seam's addresses end in one. So the slash is put back here, by the same rule
// as the control plane's APPEND_SLASH (edge/src/handle.js): only when the path matches no route as it
// is, and matches one with the slash. Without this, every such page sends the browser to itself.
export function withSlash(url, routes = ROUTES) {
  const path = url.pathname;
  if (path.endsWith("/") || resolve(routes, path.slice(1)) !== null || resolve(routes, path.slice(1) + "/") === null) return url;
  const out = new URL(url);
  out.pathname = path + "/";
  return out;
}

export function planeValues(env) {
  const values = {};
  for (const name of PLANE_ENV) if (typeof env[name] === "string" && env[name] !== "") values[name] = env[name];
  return values;
}

const PLAIN = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'" };
export const BUSY = "Seam is busy with another request. Try again in a moment.";

// One request's local work at a time, across the whole app: a queue in this process (it never blocks
// the thread), then the database's lock (`take`/`give`), which only the holder of the queue waits for.
// ponytail: one global lock, held during local work only. Ceiling: one request's local work at a
// time; upgrade path: one lock per system.
export class Turn {
  constructor(take = () => {}, give = () => {}) {
    this.take = take;
    this.give = give;
    this.tail = Promise.resolve();
  }
  async enter() {
    let leave;
    const mine = new Promise((resolve) => (leave = resolve));
    const before = this.tail;
    this.tail = before.then(() => mine);
    await before;
    try {
      this.take();
    } catch (error) {
      leave();
      throw error;
    }
    return () => {
      try {
        this.give();
      } finally {
        leave();
      }
    };
  }
}

function equalSecret(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string" || expected.length < 32) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// The landing page's film (edge/src/pages-landing.js FILM), from the top-level media/ folder. It reads no
// data, so it takes no turn. Amplify's CDN keeps a response with `s-maxage` and no cookie (aws-amplify
// skill, isr-cache.md "What the Edge Caches"), so only the first request at each edge reaches this
// server. A Range request gets 206, so a player can seek.
export const MEDIA = Object.freeze({
  "/media/seam-ad.mp4": { file: "seam-ad.mp4", type: "video/mp4" }, // the ad, r8 with music
  "/media/seam-ad-poster.jpg": { file: "seam-ad-poster.jpg", type: "image/jpeg" }, // its end card, at 40.5 s
});
const mediaBytes = new WeakMap(); // reader -> (file -> bytes): a cache belongs to its reader
const fromDisk = (file) => readFileSync(new URL(`../../media/${file}`, import.meta.url)); // the top-level media/ folder
export function media(method, path, range, read = fromDisk) {
  const item = MEDIA[path];
  if (item === undefined || !["GET", "HEAD"].includes(method)) return new Response("Not found.", { status: 404, headers: PLAIN });
  if (!mediaBytes.has(read)) mediaBytes.set(read, new Map());
  const kept = mediaBytes.get(read);
  if (!kept.has(item.file)) kept.set(item.file, read(item.file));
  const bytes = kept.get(item.file);
  const headers = {
    "Content-Type": item.type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400, s-maxage=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  let start = 0;
  let end = bytes.length - 1;
  let status = 200;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m === null || (m[1] === "" && m[2] === "")) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${bytes.length}` } });
    if (m[1] === "") start = Math.max(0, bytes.length - Number(m[2]));
    else {
      start = Number(m[1]);
      if (m[2] !== "") end = Math.min(Number(m[2]), bytes.length - 1);
    }
    if (start > end || start >= bytes.length) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${bytes.length}` } });
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${bytes.length}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  return new Response(method === "HEAD" ? null : bytes.subarray(start, end + 1), { status, headers });
}

// Bedrock's Converse, for "Explain this finding" (edge/src/explain.js) and, with the region of the second integration, for Learn (edge/src/understand.js), through the Amplify Gen 3 Bedrock
// integration: the deployment's role may call the one model the integration pins (aws-amplify skill,
// integration-aws.md). The SDK finds that role's credentials itself. Loaded on the first press only.
export function bedrockConverse(env = process.env) {
  let client = null;
  return async (input) => {
    const sdk = await import("@aws-sdk/client-bedrock-runtime");
    client ??= new sdk.BedrockRuntimeClient({ region: env.BEDROCK_REGION });
    return client.send(new sdk.ConverseCommand(input), { abortSignal: AbortSignal.timeout(30_000) });
  };
}

// SEAM-HOST-1: one call to AWS for the hosting beta, `aws("amplify" | "cloudwatch", "<Command>", input)`, with the role of
// this environment (FULL mode, hosting/amplify/hosting-roles.sh). The SDK is loaded on the first call only.
export function awsCall(env = process.env) {
  const clients = {};
  return async (service, command, input) => {
    const sdk = service === "cloudwatch" ? await import("@aws-sdk/client-cloudwatch") : await import("@aws-sdk/client-amplifygen3");
    clients[service] ??= new (service === "cloudwatch" ? sdk.CloudWatchClient : sdk.AmplifyGen3Client)({ region: env.AWS_REGION || "eu-west-1" });
    return clients[service].send(new sdk[`${command}Command`](input), { abortSignal: AbortSignal.timeout(30_000) });
  };
}

// `open` gives { storage, take, give }: the storage of storage.js's interface and the database lock.
export function makeServer({ storage, take = () => {}, give = () => {}, env = process.env, handle = edgeHandle, clock = () => Date.now(), fetcher = (...args) => fetch(...args), converse = bedrockConverse(env), learnConverse = bedrockConverse({ BEDROCK_REGION: env.LEARN_BEDROCK_REGION }), alarm = alarmSteps, aws = awsCall(env) }) {
  const turn = new Turn(take, give);
  const memory = {};
  const settings = Object.freeze({ ...planeValues(env), SEAM_BEHIND_PROXY: "1" });
  const tickSecret = env.SEAM_TICK_SECRET;
  let older = false;
  try {
    migrate(storage, clock()); // on Postgres the baseline holds every migration: nothing runs
    storage.migrated = true;
  } catch (error) {
    if (!/older than the database/.test(error.message)) throw error;
    console.error(`Seam: ${error.message}`);
    older = true;
  }

  // One request's turn, let go while it waits for an outbound call (as the Durable Object between
  // awaits) and taken again after. ponytail: two calls in flight at once share one let-go.
  function turnFetch(state, call = fetcher) {
    return async (...args) => {
      if (state.inflight++ === 0) state.leave();
      try {
        return await call(...args);
      } finally {
        if (--state.inflight === 0) state.leave = await turn.enter();
      }
    };
  }

  // On a request, only the jobs' steps (a late lock job, a change's next step, a deletion at the AI
  // provider): a scan's step makes up to about 30 outbound calls, and no visitor's page waits for it.
  // The schedule's tick runs every step of the alarm, the scans among them.
  const REQUEST_STEPS = [endLate, stepChange, forgetChange];
  function jobDue() {
    const at = [lockDue(storage), changeDue(storage)].filter((x) => x !== null);
    return at.length > 0 && Math.min(...at) <= clock();
  }

  async function steps(state, which = undefined) {
    let ctx;
    try {
      // `away` runs work with the turn let go, as an outbound call does (Learn's archive read and parse: edge/src/learn.js)
      ctx = { storage, settings: readSettings(settings), fetch: turnFetch(state), away: turnFetch(state, (work) => work()), converse: turnFetch(state, learnConverse), aws: turnFetch(state, aws), memory, now: clock(), random: randomBytes };
    } catch {
      return; // not set up: nothing to step
    }
    await alarm(ctx, which ?? TICK_STEPS);
  }

  return async function serve(method, url, incoming, body) {
    if (url.pathname.startsWith("/media/")) return media(method, url.pathname, incoming.range);
    if (older) return new Response(OLDER, { status: 503, headers: PLAIN });
    const state = { inflight: 0, leave: () => {} };
    try {
      state.leave = await turn.enter();
    } catch (error) {
      if (error?.code === "55P03") return new Response(BUSY, { status: 503, headers: { ...PLAIN, "Retry-After": "2" } });
      throw error;
    }
    try {
      if (url.pathname === TICK_PATH) {
        if (method !== "POST" || !equalSecret(incoming[TICK_HEADER], tickSecret)) return new Response("Not allowed.", { status: 403, headers: PLAIN });
        await steps(state);
        return new Response("Done.", { status: 200, headers: PLAIN });
      }
      const request = new Request(withSlash(url), { method, headers: forwardedHeaders(incoming), body: method === "GET" || method === "HEAD" ? undefined : body });
      const answer = await handle(request, { storage, settings, clock, random: randomBytes, fetch: turnFetch(state), converse: turnFetch(state, converse), converseLearn: turnFetch(state, learnConverse), memory, wake: () => {} });
      if (jobDue()) await steps(state, REQUEST_STEPS); // the jobs' due steps, on this request's turn
      return answer;
    } finally {
      state.leave();
    }
  };
}
