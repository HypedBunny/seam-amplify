// The whole control plane is one function: handle(request, context) answers a Response.
//
// `context` gives everything that reaches outside: `storage` (storage.js), `settings` (the
// Worker's values and secrets, as control/settings.py reads them from the environment), `clock`
// (milliseconds), `random(length, purpose)` (bytes), `fetch` (for the Git host's sign-in and its
// identity keys), and `memory` (an object kept from one request to the next, for the issuer's
// keys). A test may add `signIn` (a made-up identity provider, as Django's tests set SEAM_SIGNIN),
// `peer` (the caller's address when no front sets one) and `tuning` (settings.js, DEFAULTS).
//
// A request passes the steps of Django's middleware, in its order: the client's address, HTTPS,
// no uploads, the session, the host, the address's route (and the slash Django adds), the form
// token, the rule, and the view; and on the way out the session's cookie, the form token's
// cookie, and the strict headers on every answer.
//
// Every write of a request is made in one synchronous stretch, after everything that waits (the
// body, a digest, the token's signature, the issuer's keys, the sign-in's call to the Git host):
// the Durable Object runs nothing beside a request between two awaits, so the stretch is what
// Django's row locks and transactions give, and each view's writes are one transaction.

import { prepareCall } from "./api.js";
import { fixCall } from "./jobs.js";
import { HOST, HOST_WEB, signIn as realSignIn } from "./facts.js";
import { administers, current as currentApp, ownedInstallations } from "./hostapp.js";
import { Fields, parseQs, pyStrip, quote, TooManyFields } from "./py.js";
import { defaultVerify } from "./tokens.js";
import * as record from "./record.js";
import { enforce, NotFoundError, RULES, SESSION_RETURN } from "./roles.js";
import { resolve, ROUTES } from "./routes.js";
import { CSRF_AGE, CSRF_COOKIE, FormToken, fromThisSite, KEY_LETTERS, keyDigest, randomString, Session, SESSION_COOKIE } from "./session.js";
import { allowed, NotSetUp, readSettings } from "./settings.js";
import { shellOf } from "./shell-data.js";
import { appReady, NotFound } from "./views.js";
import { Answer, badRequest, clientAddress, cookieLine, DisallowedRedirect, notFound, parseCookies, PLAIN, redirect, rendered, serverError, text } from "./web.js";
import { migrate } from "./storage.js";

// Nothing loads from anywhere but this site. No inline script and no inline style runs.
export const CONTENT_POLICY =
  "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
export const HEADERS = {
  "Content-Security-Policy": CONTENT_POLICY,
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Cache-Control": "no-store", // the pages show a list of open risks: no shared or disk cache keeps them
};
const FORM_MOST = 2 * 1024 * 1024 + 4096; // DATA_UPLOAD_MAX_MEMORY_SIZE
const FIELDS_MOST = 50; // DATA_UPLOAD_MAX_NUMBER_FIELDS
const READ_MOST = 2 * 1024 * 1024 + 8192; // a body is read no further than the largest that any address takes, and one byte more

class TooBig extends Error {}

// The policy of the one page whose form is posted to the Git host (the operator's page of the
// repository application: the manifest goes from the browser to the host's own page). Only the
// host's web address may be added, and only to form-action; everything else stays as it is.
export function formPolicy(to) {
  if (to !== HOST_WEB) throw new Error("a form may go to this site and to the Git host's own pages, and nowhere else");
  return CONTENT_POLICY.replace("form-action 'self';", `form-action 'self' ${HOST_WEB};`);
}

// security.Headers and SecurityMiddleware: what every answer carries.
export function strictHeaders(answer, secure, settings, { policy = true } = {}) {
  if (policy) for (const [name, value] of Object.entries(HEADERS)) if (name !== "Cache-Control" || !answer.has(name)) answer.set(name, value); // an answer may say how long it is kept (the font); no other does
  if (policy && answer.formsTo !== undefined) answer.set("Content-Security-Policy", formPolicy(answer.formsTo));
  // SEAM-AMPLIFY-1: the landing page plays its film from this site; no other page may play media.
  if (policy && answer.media === true) answer.set("Content-Security-Policy", CONTENT_POLICY.replace("img-src 'self';", "img-src 'self'; media-src 'self';"));
  if (policy && answer.tourSaves === true) answer.set("Content-Security-Policy", CONTENT_POLICY.replace("connect-src 'none';", "connect-src 'self';"));
  // SEAM-AMPLIFY-1: the sign-in page with Turnstile loads its script and its frame from Cloudflare, and nothing else does.
  // Its form posts here, and the answer sends the browser on to the Git host's sign-in: Chrome checks form-action on
  // that redirect too, so the host's web address is in it (without it Chrome stops the sign-in with no word).
  if (policy && answer.turnstile === true) answer.set("Content-Security-Policy", formPolicy(HOST_WEB).replace("script-src 'self';", "script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com;"));
  if (secure && !answer.has("Strict-Transport-Security") && !settings.debug) answer.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (!answer.has("X-Content-Type-Options")) answer.set("X-Content-Type-Options", "nosniff");
  if (!answer.has("Referrer-Policy")) answer.set("Referrer-Policy", "same-origin");
  if (!answer.has("Cross-Origin-Opener-Policy")) answer.set("Cross-Origin-Opener-Policy", "same-origin");
  return answer;
}

// Django's path_info: the percent-decoded path, with a byte that is not part of UTF-8 written back as %XX.
export function decodePath(pathname) {
  if (!pathname.includes("%")) return pathname;
  const bytes = [];
  for (let at = 0; at < pathname.length; at++) {
    if (pathname[at] === "%" && /^[0-9A-Fa-f]{2}$/.test(pathname.slice(at + 1, at + 3))) {
      bytes.push(parseInt(pathname.slice(at + 1, at + 3), 16));
      at += 2;
    } else {
      for (const byte of new TextEncoder().encode(pathname[at])) bytes.push(byte);
    }
  }
  let out = "";
  const strict = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  for (let at = 0; at < bytes.length; ) {
    const lead = bytes[at];
    const size = lead < 0x80 ? 1 : lead >= 0xc2 && lead < 0xe0 ? 2 : lead >= 0xe0 && lead < 0xf0 ? 3 : lead >= 0xf0 && lead < 0xf5 ? 4 : 0;
    if (size > 0 && at + size <= bytes.length) {
      try {
        out += strict.decode(new Uint8Array(bytes.slice(at, at + size)));
        at += size;
        continue;
      } catch {
        // not a whole character: written back below
      }
    }
    out += "%" + lead.toString(16).toUpperCase().padStart(2, "0");
    at++;
  }
  return out;
}

// request.get_full_path(): the path quoted as Django quotes it, and the query.
function fullPath(path, search, slash = false) {
  let out = quote(path, "/:@&+$,-_.!~*'()") + (slash ? "/" : "");
  if (out.startsWith("//")) out = "/%2F" + out.slice(2); // escape_leading_slashes
  return out + (search ? search : "");
}

async function readBody(request) {
  if (request.body === null) return new Uint8Array(0);
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > READ_MOST) return { tooBig: true };
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.length;
    if (length > READ_MOST) {
      await reader.cancel();
      return { tooBig: true };
    }
  }
  const body = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.length;
  }
  return body;
}

function latin1(bytes) {
  let out = "";
  for (let at = 0; at < bytes.length; at += 8192) out += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return out;
}

// The answer as the runtime sends it. Every value passed Answer.set (web.js), as Django's headers
// pass ResponseHeaders; one that a header still cannot hold (a NUL, which Django lets through)
// is a fault of the code: it is answered as a server error, never an exception that escapes.
export function toResponse(answer, method) {
  let headers;
  try {
    headers = new Headers();
    for (const [name, value] of answer.headers) headers.set(name, value);
    for (const line of answer.cookies) headers.append("Set-Cookie", line);
  } catch (error) {
    console.error(`Seam: an answer's header could not be written: ${error?.name}`);
    const failed = strictHeaders(serverError(), true, { debug: false });
    headers = new Headers();
    for (const [name, value] of failed.headers) headers.set(name, value);
    return new Response(method === "HEAD" ? null : failed.body, { status: 500, headers });
  }
  const body = method === "HEAD" || answer.body === "" ? null : answer.body;
  return new Response(body, { status: answer.status, headers });
}

// SEAM-ONBOARD-1: the step the person's tour is at, or null: signed out, done, skipped, or the old way (no application with its key).
const tourAt = (req) => (req.person === null || ["done", "skipped"].includes(req.person.tour) || !appReady(currentApp(req.storage)) ? null : Number(req.person.tour) || 0);

export function makeHandle(parts = {}) {
  const routes = parts.routes ?? ROUTES;
  const rules = parts.rules ?? RULES;
  const verify = parts.verify ?? defaultVerify;
  const callParts = { claimRules: parts.claimRules, once: parts.once, jobIdentity: parts.jobIdentity };
  const fixParts = { claimRules: parts.claimRules, ...(parts.once ? { once: parts.once } : {}), ...(parts.fixGuards ? { guards: parts.fixGuards } : {}) };
  const recordRules = parts.recordRules ?? record.RULES;
  const finish = parts.strictHeaders ?? strictHeaders;
  const checkForm = parts.fromThisSite ?? fromThisSite;
  const uploads = parts.refuseUploads ?? true;
  const enforceRule = parts.enforce ?? enforce; // the rule of every view, before the view runs
  const sessionDigest = parts.sessionDigest ?? keyDigest; // what the sessions table keeps of a key
  const allowedAtRequest = parts.allowedAtRequest ?? allowed; // the sign-in list, at every request
  const allowedAtSignIn = parts.allowedAtSignIn ?? allowed; // and when a person signs in
  const owned = parts.ownedInstallations ?? ownedInstallations; // which installations of a way back are the person's own (SEAM-APP)
  const administersIt = parts.administers ?? administers; // whose repository becomes whose system (SEAM-APP)
  const claimIssue = parts.claimIssue ?? null; // the claim of a finding before its issue is filed (views.js: claimFinding)

  return async function handle(request, context) {
    const now = context.clock();
    const url = new URL(request.url);
    let settings;
    try {
      settings = readSettings(context.settings, context.tuning);
    } catch (error) {
      if (!(error instanceof NotSetUp)) throw error;
      console.error(`Seam is not set up: ${error.message}`);
      return toResponse(strictHeaders(text(503, "Seam is not set up yet."), true, { debug: false }), request.method);
    }
    if (context.storage.migrated !== true) {
      migrate(context.storage, now);
      context.storage.migrated = true;
    }
    const method = request.method;
    const headers = request.headers;
    const forwardedProto = headers.get("x-forwarded-proto");
    const secure = settings.behindProxy ? forwardedProto !== null && pyStrip(forwardedProto.split(",")[0]) === "https" : url.protocol === "https:";
    const remote = settings.behindProxy ? clientAddress(headers.get("x-forwarded-for") ?? "") : (context.peer ?? "");
    const path = decodePath(url.pathname);
    const done = (answer, options) => toResponse(finish(answer, secure, settings, options), method);

    // SecurityMiddleware: plain HTTP is sent to HTTPS, before any other step (and so without their headers).
    if (!settings.debug && !secure) {
      let moved;
      try {
        moved = redirect(`https://${url.host}${fullPath(path, url.search)}`, 301);
      } catch (error) {
        // Django: the refusal is answered where SecurityMiddleware raised it, so neither its own
        // headers nor those of any step inside it are added: the bare 400 page.
        if (!(error instanceof DisallowedRedirect)) throw error;
        return toResponse(badRequest(), method);
      }
      return done(moved, { policy: false });
    }
    // NoUploads: a request that could carry a file is refused unread.
    const contentType = pyStrip((headers.get("content-type") ?? "").split(";")[0]).toLowerCase();
    if (uploads && contentType.startsWith("multipart/")) return done(text(415, "Seam takes no file uploads."));

    const cookies = parseCookies(headers.get("cookie"));
    const cookieKey = cookies.has(SESSION_COOKIE) ? cookies.get(SESSION_COOKIE) : null;
    const freshKey = randomString(context.random, 32, KEY_LETTERS, "session");
    const sessionKeys = {
      digest: typeof cookieKey === "string" && cookieKey.length >= 8 ? await sessionDigest(context.memory, settings.secretKey, cookieKey) : null,
      fresh: { key: freshKey, digest: await sessionDigest(context.memory, settings.secretKey, freshKey) },
    };
    const session = new Session(context.storage, cookieKey, now, sessionKeys);
    const token = new FormToken(cookies.has(CSRF_COOKIE) ? cookies.get(CSRF_COOKIE) : null, context.random);
    let body = new Uint8Array(0);
    let bodyTooBig = false;
    if (!["GET", "HEAD"].includes(method)) {
      const read = await readBody(request);
      if (read.tooBig) bodyTooBig = true;
      else body = read;
    }

    let queryFields = null;
    let formFields = null;
    const req = {
      method,
      url,
      path,
      headers,
      settings,
      now,
      secure,
      remote,
      body,
      bodyTooBig,
      storage: context.storage,
      random: context.random,
      fetch: context.fetch,
      converse: context.converse ?? null, // SEAM-AMPLIFY-1: Bedrock's Converse (explain.js), from the Amplify server
      converseLearn: context.converseLearn ?? null, // SEAM-LEARN-1: the same, in the region of Learn's integration (understand.js)
      memory: context.memory,
      signIn: context.signIn ?? realSignIn,
      allowedAtSignIn,
      ownedInstallations: owned,
      administers: administersIt,
      claimIssue,
      wake: context.wake ?? null, // the scan's alarm (durable.js): set to the earliest time a scan is due
      session,
      token,
      args: {},
      person: null,
      system: null,
      role: null,
      query() {
        if (queryFields === null) queryFields = new Fields(parseQs(url.search.slice(1), FIELDS_MOST));
        return queryFields;
      },
      form() {
        if (formFields !== null) return formFields;
        if (method !== "POST" || contentType !== "application/x-www-form-urlencoded") return (formFields = new Fields());
        if (bodyTooBig || body.length > FORM_MOST) throw new TooBig();
        let words;
        try {
          words = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
        } catch {
          words = latin1(body);
        }
        return (formFields = new Fields(parseQs(words, FIELDS_MOST)));
      },
      page(template, values, status = 200) {
        const frame = { host: HOST, person: req.person, system: req.system, role: req.role, csrf: () => token.token(), path, tour: tourAt(req), shell: shellOf(req), canReturn: req.session.get(SESSION_RETURN, null) !== null };
        const answer = rendered(template(frame, values), status);
        // SEAM-AMPLIFY-1: a page that holds the tour saves its steps in the background (seam.js), so it may
        // call this site; no other page may.
        if (frame.tour !== null && typeof answer.body === "string" && answer.body.includes('id="sx-tour"')) answer.tourSaves = true;
        return answer;
      },
    };

    // The rest, on the way out: the cookies, the frame's header, and the strict headers.
    // `inner`: the answer passed the steps inside the host's check (the form token's cookie and the frame's header).
    const out = (answer, { inner = true } = {}) => {
      if (inner && token.needsUpdate) answer.cookies.push(cookieLine(CSRF_COOKIE, token.secret, { maxAge: CSRF_AGE, now }));
      const saved = context.storage.transaction(() => session.save(answer.status));
      if (saved?.delete) answer.cookies.push(cookieLine(SESSION_COOKIE, '""', { maxAge: 0, now }));
      else if (saved) answer.cookies.push(cookieLine(SESSION_COOKIE, saved.value, { maxAge: saved.maxAge, now }));
      if (inner && !answer.has("X-Frame-Options")) answer.set("X-Frame-Options", "DENY");
      return done(answer);
    };

    // CommonMiddleware: the host must be this control plane's.
    const allowedHost = new URL(settings.origin).hostname.toLowerCase();
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (host !== allowedHost && !(settings.debug && ["localhost", "127.0.0.1", "[::1]"].includes(host))) return out(badRequest(), { inner: false });

    const found = resolve(routes, path.slice(1));
    if (found === null) {
      // APPEND_SLASH: an address that is one without its last slash is sent there.
      if (!path.endsWith("/") && resolve(routes, path.slice(1) + "/") !== null) {
        try {
          return out(redirect(fullPath(path, url.search, true), 301), { inner: false });
        } catch (error) {
          if (!(error instanceof DisallowedRedirect)) throw error;
          return out(badRequest(), { inner: false });
        }
      }
      return out(notFound());
    }
    const { route, args } = found;
    req.args = args;
    const view = route.view;

    try {
      if (view.rule === rules.find((one) => one.who === "runner") && view.fixCall !== undefined) {
        // SEAM-JOBS-1, slice 2: the lock-file fix job proves itself with its token and its one-time code.
        return out(await fixCall(req, view.fixCall, { settings, now, memory: context.memory, fetcher: context.fetch, storage: context.storage, verify, ...fixParts }));
      }
      if (view.rule === rules.find((one) => one.who === "runner") && view.call !== undefined) {
        // A job proves itself with its token; a browser's session counts for nothing.
        const rest = await prepareCall(req, view.call, { settings, now, memory: context.memory, fetcher: context.fetch, verify, rules: recordRules, ...callParts });
        return out(rest(context.storage));
      }
      if (!view.csrfExempt && !checkForm({ method, headers, secure, host: url.host, form: () => req.form(), token })) {
        return out(text(403, "This request did not come from a Seam page. Go back and try again."));
      }
      if (view.prepare) await view.prepare(req);
      const answer = context.storage.transaction(() => {
        const refused = enforceRule(req, view, route.name, rules, allowedAtRequest);
        return refused ?? view.run(req);
      });
      // A part that waits after the rule (SEAM-APP (4)): a view whose rule passed may leave one,
      // for a call to the host that only a person the rule lets in may cause. It gives the answer.
      if (typeof req.afterwards === "function") return out(await req.afterwards());
      return out(answer);
    } catch (error) {
      if (error instanceof NotFound || error instanceof NotFoundError) return out(notFound());
      if (error instanceof TooManyFields || error instanceof TooBig || error instanceof DisallowedRedirect) return out(badRequest());
      console.error(`Seam: a request failed: ${error?.name}`);
      return out(serverError());
    }
  };
}

export const handle = makeHandle();
export { PLAIN };
