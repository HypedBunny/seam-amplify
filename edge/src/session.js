// Sessions and the form token, as Django's do them for this control plane.
//
// A session is a row of the table `session`: a random key, its data as JSON, and when it ends
// (fourteen days after it last changed). The browser holds only the key, in the cookie
// __Host-session: HttpOnly, Secure, SameSite=Lax, for this host and every path. A session is
// written only when its data changed, and its cookie is then set again; a session that is empty
// at the end of a request is deleted with its cookie. Signing in gives a new key.
//
// The form token is Django's: a random secret in its own cookie (__Host-csrftoken), and in each
// form the secret under a fresh mask. Every request that may change something and is not one of
// the runner's calls must carry it, and must come from this site's own address (Origin, or
// without one a Referer of this address over HTTPS). Anything else is refused before any rule or
// view runs: "This request did not come from a Seam page."

export const SESSION_COOKIE = "__Host-session";
export const CSRF_COOKIE = "__Host-csrftoken";
export const SESSION_AGE = 60 * 60 * 24 * 14; // seconds, as SESSION_COOKIE_AGE
export const CSRF_AGE = 60 * 60 * 24 * 7 * 52; // seconds, as CSRF_COOKIE_AGE
const KEY_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
const CSRF_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const SECRET_LENGTH = 32;
const TOKEN_LENGTH = 64;

// `length` characters of `chars`, each drawn evenly from the random source.
export function randomString(random, length, chars, purpose) {
  const limit = 256 - (256 % chars.length);
  let out = "";
  while (out.length < length) {
    for (const byte of random(length * 2, purpose)) {
      if (byte < limit) out += chars[byte % chars.length];
      if (out.length === length) break;
    }
  }
  return out;
}

export const KEY_LETTERS = KEY_CHARS;

// The table holds no key a browser could show: only each key's HMAC-SHA-256 under SEAM_SECRET_KEY,
// so that a copy of the database (a backup, a point in time) signs nobody in. Both digests a
// request can need, its cookie's and one for a new key, are worked out before the request's
// synchronous stretch (`keys`: { digest, fresh: { key, digest } }).
export class Session {
  constructor(storage, key, now, keys) {
    this.storage = storage;
    this.now = now;
    this.cookieKey = key; // as the request's cookie gave it
    this.key = typeof key === "string" && key.length >= 8 ? key : null; // as Django's _validate_session_key
    this.digest = this.key === null ? null : keys.digest;
    this.fresh = keys.fresh; // one new key, for the one time a request may need one
    this.data = null; // read at the first use
    this.accessed = false;
    this.modified = false;
  }

  load() {
    this.accessed = true;
    if (this.data !== null) return this.data;
    const row = this.digest === null ? null : this.storage.one("SELECT data FROM session WHERE key = ? AND expires > ?", this.digest, this.now);
    if (row === null) {
      this.key = this.digest = null; // a key that names nothing is dropped, as Django drops it
      this.data = {};
    } else {
      this.data = JSON.parse(row.data);
    }
    return this.data;
  }

  get(name, fallback = null) {
    const data = this.load();
    return Object.hasOwn(data, name) ? data[name] : fallback;
  }

  set(name, value) {
    this.load()[name] = value;
    this.modified = true;
  }

  pop(name, fallback = null) {
    const data = this.load();
    if (!Object.hasOwn(data, name)) return fallback;
    const value = data[name];
    delete data[name];
    this.modified = true;
    return value;
  }

  // Everything goes: the row now, the cookie at the end of the request.
  flush() {
    this.load();
    if (this.digest !== null) this.storage.run("DELETE FROM session WHERE key = ?", this.digest);
    this.data = {};
    this.key = this.digest = null;
    this.modified = true;
  }

  // A new key for the same data: the session of before the sign-in is not the signed-in one.
  cycle() {
    const data = this.load();
    const old = this.digest;
    this.takeFresh();
    this.storage.run("INSERT INTO session (key, data, expires) VALUES (?, ?, ?)", this.digest, JSON.stringify(data), this.now + SESSION_AGE * 1000);
    if (old !== null) this.storage.run("DELETE FROM session WHERE key = ?", old);
    this.modified = true;
  }

  takeFresh() {
    if (this.fresh === null) throw new Error("a request asked for a second new session key");
    if (this.storage.one("SELECT 1 AS found FROM session WHERE key = ?", this.fresh.digest) !== null) throw new Error("a new session key is taken already");
    ({ key: this.key, digest: this.digest } = this.fresh);
    this.fresh = null;
  }

  // At the end of a request: write what changed, and say what the cookie becomes. Expired rows go too.
  save(status) {
    // SessionBase.is_empty: no key, and nothing read or nothing in it.
    const empty = this.key === null && (this.data === null || Object.keys(this.data).length === 0);
    if (this.cookieKey !== null && this.cookieKey !== undefined && empty) return { delete: true };
    if (!this.modified || empty || status >= 500) return null;
    if (this.key === null) this.takeFresh();
    const expires = this.now + SESSION_AGE * 1000;
    this.storage.run("INSERT INTO session (key, data, expires) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data, expires = excluded.expires", this.digest, JSON.stringify(this.data), expires);
    this.storage.run("DELETE FROM session WHERE expires <= ?", this.now);
    return { value: this.key, maxAge: SESSION_AGE };
  }
}

// HMAC-SHA-256 of a session key under the control plane's own key, in hex. The key is imported
// once and kept in the object's memory.
export async function keyDigest(memory, secret, key) {
  if (memory.sessionKey?.secret !== secret) {
    memory.sessionKey = { secret, key: await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]) };
  }
  const mac = await crypto.subtle.sign("HMAC", memory.sessionKey.key, new TextEncoder().encode(key));
  return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// --- The form token.

const VALID = /^[a-zA-Z0-9]+$/;

function wellFormed(token) {
  return (token.length === SECRET_LENGTH || token.length === TOKEN_LENGTH) && VALID.test(token);
}

function unmask(token) {
  const mask = token.slice(0, SECRET_LENGTH);
  const cipher = token.slice(SECRET_LENGTH);
  let out = "";
  for (let at = 0; at < SECRET_LENGTH; at++) {
    const x = CSRF_CHARS.indexOf(cipher[at]);
    const y = CSRF_CHARS.indexOf(mask[at]);
    out += CSRF_CHARS.at(x - y);
  }
  return out;
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let differ = 0;
  for (let at = 0; at < a.length; at++) differ |= a.charCodeAt(at) ^ b.charCodeAt(at);
  return differ === 0;
}

export class FormToken {
  constructor(cookie, random) {
    this.random = random;
    this.needsUpdate = false;
    this.secret = null;
    this.malformedCookie = false;
    this.cookiePresent = cookie !== undefined && cookie !== null;
    if (this.cookiePresent) {
      if (wellFormed(cookie)) this.secret = cookie.length === TOKEN_LENGTH ? unmask(cookie) : cookie;
      else {
        this.malformedCookie = true; // refused at the check, and replaced in the answer
        this.fresh();
      }
    }
  }

  fresh() {
    this.secret = randomString(this.random, SECRET_LENGTH, CSRF_CHARS, "form");
    this.needsUpdate = true;
  }

  // The value of a form's hidden field: the secret under a new mask. The cookie is set again.
  token() {
    if (this.secret === null) this.fresh();
    this.needsUpdate = true;
    const mask = randomString(this.random, SECRET_LENGTH, CSRF_CHARS, "form");
    let cipher = "";
    for (let at = 0; at < SECRET_LENGTH; at++) cipher += CSRF_CHARS[(CSRF_CHARS.indexOf(this.secret[at]) + CSRF_CHARS.indexOf(mask[at])) % CSRF_CHARS.length];
    return mask + cipher;
  }

  // Whether `given` (the form's field, or else the X-CSRFToken header) carries the secret.
  matches(given) {
    if (this.secret === null || this.malformedCookie || !given || !wellFormed(given)) return false;
    const secret = given.length === TOKEN_LENGTH ? unmask(given) : given;
    return sameText(secret, this.secret);
  }
}

// CsrfViewMiddleware: true when a request that may change something came from this site's page.
export function fromThisSite({ method, headers, secure, host, form, token }) {
  if (["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) return true;
  const origin = headers.get("origin");
  if (origin !== null) {
    if (origin !== `${secure ? "https" : "http"}://${host}`) return false;
  } else if (secure) {
    const referer = headers.get("referer");
    if (referer === null) return false;
    // urlsplit: the scheme up to ":", then "//" and the netloc up to "/", "?" or "#".
    const split = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)/.exec(referer);
    if (split === null || split[2] === "") return false;
    if (split[1].toLowerCase() !== "https" || split[2] !== host.toLowerCase()) return false;
  }
  if (!token.cookiePresent || token.malformedCookie) return false;
  let given = method === "POST" ? form().get("csrfmiddlewaretoken", "") : "";
  if (given === "") given = headers.get("x-csrftoken");
  if (given === null) return false;
  return token.matches(given);
}
