// What the Node tests share: the control plane on Node's SQLite in memory, a made-up identity
// provider, a made-up CI with a key pair made at run time, and a browser with its cookies.

import { DatabaseSync } from "node:sqlite";
import { SETUP_PATH } from "../src/facts.js"; // read from the facts: this folder names no Git host
import { makeHandle } from "../src/handle.js";
import { openTestStorage } from "./storage.mjs";

export const ORIGIN = "https://seam.example.com";
export const PEOPLE = { "code-of-ada": ["101", "ada"], "code-of-ben": ["102", "ben"], "code-of-cy": ["103", "cy"], "code-of-dee": ["104", "dee"], "code-of-eve": ["105", "eve"] };
export const ISSUER = "https://ci.example.com";
export const KEYS = "https://ci.example.com/keys";
export const SETTINGS = { SEAM_SECRET_KEY: "made-up-" + "k".repeat(40), SEAM_ORIGIN: ORIGIN, SEAM_ALLOWED_ACCOUNTS: "101,102,103,104", SEAM_RUNNER_IMAGE: "registry.example.com/seam/runner@sha256:" + "ab".repeat(32) };

// A stand-in for the Durable Object's storage, on Node's SQLite: the SQL API as the provider's
// pages give it (exec, and a cursor's toArray) and transactionSync. And the base class it is made from.
export function standInStorage() {
  const db = new DatabaseSync(":memory:");
  return {
    sql: {
      exec(query, ...values) {
        const statement = db.prepare(query);
        const rows = statement.columns().length ? statement.all(...values) : (statement.run(...values), []);
        return { toArray: () => rows };
      },
    },
    // The one alarm of the object (the provider's page of alarms): kept here, run by the test itself.
    alarmAt: null,
    async getAlarm() {
      return this.alarmAt;
    },
    async setAlarm(at) {
      this.alarmAt = at;
    },
    async deleteAlarm() {
      this.alarmAt = null;
    },
    transactionSync(fn) {
      db.exec("BEGIN");
      try {
        const result = fn();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

export class StandInBase {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}

const RSA = { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" };

export async function makeIssuer() {
  const pair = await crypto.subtle.generateKey(RSA, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return { pair, jwks: { keys: [{ kty: "RSA", n: jwk.n, e: jwk.e, kid: "made-up-key-1", use: "sig", alg: "RS256" }] }, kid: "made-up-key-1" };
}

const b64 = (bytes) => Buffer.from(bytes).toString("base64url");

export async function sign(issuer, claims, header = { alg: "RS256", kid: issuer.kid }, key = issuer.pair.privateKey) {
  const input = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(claims))}`;
  const signature = await crypto.subtle.sign(RSA, key, new TextEncoder().encode(input));
  return `${input}.${b64(new Uint8Array(signature))}`;
}

let serial = 0;
export function claims(now, more = {}) {
  const repository = more.repository ?? "acme/shop";
  const branch = more.branch ?? "main";
  const ref = `refs/heads/${branch}`;
  const made = {
    iss: ISSUER,
    aud: ORIGIN,
    iat: now,
    nbf: now,
    exp: now + 300,
    jti: `token-${++serial}`,
    sub: `repo:${repository}:ref:${ref}`,
    repository,
    repository_id: "5001",
    ref,
    ref_type: "branch",
    workflow_ref: `${repository}/${SETUP_PATH}@${ref}`,
    run_id: "7001",
    run_attempt: "1",
    ...more,
  };
  delete made.branch;
  for (const [name, value] of Object.entries(made)) if (value === undefined) delete made[name];
  return made;
}

export async function plane({ parts = {}, settings = SETTINGS, tuning = {}, storage = undefined } = {}) {
  storage ??= await openTestStorage();
  const issuer = await makeIssuer();
  const state = { now: Date.UTC(2026, 10, 18, 9, 0, 0), people: PEOPLE, fetched: 0 };
  const context = {
    storage,
    settings,
    tuning: { SEAM_CI_ISSUER: ISSUER, SEAM_CI_KEYS: KEYS, ...tuning },
    clock: () => state.now,
    random: (length) => crypto.getRandomValues(new Uint8Array(length)),
    fetch: async (address) => {
      if (address !== KEYS) throw new TypeError("no network in the tests");
      state.fetched++;
      return new Response(JSON.stringify(issuer.jwks), { status: 200 });
    },
    memory: {},
    signIn: {
      begin: (values, text) => `https://signin.example.com/authorize?state=${text}`,
      async finish(values, fetcher, code) {
        if (!Object.hasOwn(state.people, code)) throw new Error("the made-up provider does not know this code");
        return state.people[code];
      },
    },
    peer: "127.0.0.1",
  };
  const handle = makeHandle(parts);
  const send = (request) => {
    state.now += 1000;
    return handle(request, context);
  };
  return { handle, send, context, state, issuer, storage };
}

// A browser of one person: cookies kept as a browser keeps them, and the form token sent with every form.
export function browser(p) {
  const jar = new Map();
  const go = async (method, path, { form, body, type, headers = {}, token = true, origin = true } = {}) => {
    const sent = new Headers(headers);
    if (jar.size) sent.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
    let data = body;
    if (form !== undefined) {
      const fields = new URLSearchParams(form);
      if (token && jar.has("__Host-csrftoken")) fields.set("csrfmiddlewaretoken", jar.get("__Host-csrftoken"));
      data = fields.toString();
      sent.set("content-type", "application/x-www-form-urlencoded");
    } else if (type) sent.set("content-type", type);
    if (origin && !["GET", "HEAD"].includes(method) && !sent.has("origin")) sent.set("origin", ORIGIN);
    const response = await p.send(new Request(ORIGIN + path, { method, headers: sent, body: data }));
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at);
      if (/Max-Age=0/i.test(line)) jar.delete(name);
      else jar.set(name, pair.slice(at + 1));
    }
    return { status: response.status, headers: response.headers, text: await response.text(), cookies: response.headers.getSetCookie() };
  };
  return { jar, go, get: (path, options) => go("GET", path, options), post: (path, form = {}, options = {}) => go("POST", path, { ...options, form }) };
}

export async function signedIn(p, code = "code-of-ada") {
  const one = browser(p);
  const start = await one.get("/sign-in/start");
  const state = start.headers.get("location").split("state=")[1];
  await one.get(`/sign-in/back?code=${code}&state=${state}`);
  await one.get("/systems/");
  return one;
}

export async function withSystem(p) {
  const owner = await signedIn(p);
  const added = await owner.post("/systems/add", { name: "Shop", repository: "acme/shop", branch: "main" });
  const id = Number(added.headers.get("location").split("/")[2]);
  const pairing = p.storage.one("SELECT pairing FROM system WHERE id = ?", id).pairing;
  return { owner, id, pairing };
}

// One of the runner's calls, with a new token of the made-up CI.
export async function call(p, name, fields, { pairing, token, claimsMore = {} } = {}) {
  const now = Math.floor(p.state.now / 1000) + 1;
  const bearer = token ?? (await sign(p.issuer, claims(now, claimsMore)));
  const body = JSON.stringify({ wire: 2, pairing, ...fields });
  const response = await p.send(new Request(`${ORIGIN}/runner/v1/${name}`, { method: "POST", headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" }, body }));
  return { status: response.status, json: await response.json().catch(() => null) };
}
