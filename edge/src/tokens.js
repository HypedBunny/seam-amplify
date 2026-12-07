// The checks of a job's CI identity token: control/api/tokens.py, with PyJWT's rules as Seam calls
// it (RS256 only, a key the issuer lists, this issuer, this one audience, not expired, and never
// used before). Each refusal says what Django's says. The signature is checked with Web Crypto;
// the issuer's keys are imported once when they are read, and kept for an hour in the object's
// memory, as Django keeps them in its process.

import { digitsValue, pyStrip } from "./py.js";
import { decodeBytes, isDict, isInt, isStr, JsonError, parse, PyFloat } from "./pyjson.js";

export class TokenRefused extends Error {}
export class KeysUnavailable extends Error {}
export class RateLimited extends Error {}

export const KEEP_MS = 3600 * 1000; // the issuer's keys are kept an hour
export const RETRY_MS = 60 * 1000; // and read again at most once a minute for a key they do not list
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const LOCAL = ["127.0.0.1", "localhost", "[::1]"];
const BASE64URL = /^[A-Za-z0-9_-]*$/;
const encoder = new TextEncoder();

// PyJWS._decode_base64url_segment: the strict reading of one part of a token.
function segment(text) {
  let stripped = text;
  let padding = 0;
  while (stripped.endsWith("=")) {
    stripped = stripped.slice(0, -1);
    padding++;
    if (padding > 2) return null;
  }
  if (padding && text.length % 4 !== 0) return null;
  if (stripped.length % 4 === 1 || !BASE64URL.test(stripped)) return null;
  const binary = atob(stripped.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (stripped.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const again = btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return again === stripped ? bytes : null;
}

function jsonOf(bytes) {
  try {
    return parse(decodeBytes(bytes)).value;
  } catch (error) {
    if (error instanceof JsonError) return undefined;
    throw error;
  }
}

// PyJWS._load: the parts of a token, or null where PyJWT raises DecodeError.
export function load(token) {
  const raw = encoder.encode(token);
  const last = token.lastIndexOf(".");
  if (last < 0) return null;
  const signingInput = token.slice(0, last);
  const first = signingInput.indexOf(".");
  if (first < 0) return null;
  const header = segment(signingInput.slice(0, first));
  if (header === null) return null;
  const headerValue = jsonOf(header);
  if (!isDict(headerValue)) return null;
  let payload;
  if (headerValue.b64 === false) {
    if (signingInput.slice(first + 1) !== "") return null;
    payload = new Uint8Array(0);
  } else {
    payload = segment(signingInput.slice(first + 1));
    if (payload === null) return null;
  }
  const signature = segment(token.slice(last + 1));
  if (signature === null) return null;
  return { header: headerValue, payload, signature, signingInput: encoder.encode(signingInput), raw };
}

// get_unverified_header: _load and _validate_headers.
function unverifiedHeader(token) {
  const parts = load(token);
  if (parts === null) return null;
  const header = parts.header;
  if (Object.hasOwn(header, "kid") && !isStr(header.kid)) return null;
  if (Object.hasOwn(header, "crit")) {
    const crit = header.crit;
    if (!Array.isArray(crit) || crit.length === 0) return null;
    for (const ext of crit) if (!isStr(ext) || ext !== "b64" || !Object.hasOwn(header, ext)) return null;
  }
  return parts;
}

// Python's int() of a claim's value, as PyJWT takes it: an int, a float (cut toward zero) or a
// text of digits. Null where int() raises.
function pyInt(value) {
  if (isInt(value)) return Number(value);
  if (value instanceof PyFloat) return Number.isFinite(value.value) ? Math.trunc(value.value) : null;
  if (typeof value === "number") return Math.trunc(value);
  if (typeof value === "boolean") return value ? 1 : 0;
  if (isStr(value)) {
    // int(text): spaces around, a sign, digits of any script, one "_" between two digits.
    const plain = pyStrip(value);
    const sign = plain.startsWith("-") ? -1 : 1;
    const body = /^[+-]/.test(plain) ? plain.slice(1) : plain;
    const groups = body.split("_");
    if (groups.some((group) => group === "")) return null;
    const digits = groups.join("");
    const number = digitsValue(digits);
    return digits !== "" && Number.isFinite(number) ? sign * number : null;
  }
  return null;
}

// The issuer's keys: read over HTTPS (or from this machine in a test), no redirect, at most 512 KiB.
export async function fetchKeys(fetcher, address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    throw new KeysUnavailable("the issuer's keys are read over HTTPS only");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOCAL.includes(url.hostname))) throw new KeysUnavailable("the issuer's keys are read over HTTPS only");
  try {
    const reply = await fetcher(address, { redirect: "manual", signal: AbortSignal.timeout(10000), headers: { "User-Agent": "seam-control-plane" } });
    if (reply.status !== 200) throw new KeysUnavailable(`the issuer's keys could not be read (HTTPError)`);
    const bytes = new Uint8Array(await reply.arrayBuffer()).subarray(0, 512 * 1024);
    const listed = parse(decodeBytes(bytes)).value;
    const keys = new Map();
    for (const one of listed.keys) {
      if (one.kty === "RSA" && isStr(one.kid) && (one.use ?? "sig") === "sig") {
        keys.set(one.kid, await crypto.subtle.importKey("jwk", { kty: "RSA", n: one.n, e: one.e }, RSA, false, ["verify"]));
      }
    }
    return keys;
  } catch (error) {
    if (error instanceof KeysUnavailable) throw error;
    throw new KeysUnavailable(`the issuer's keys could not be read (${error.name})`);
  }
}

// tokens.Keys: kept in `memory`, which lives as long as the Durable Object. While one fetch is
// under way, the old keys serve; for a new address there are none, and the call is told to try again.
export async function keyFor(memory, fetcher, address, kid, now) {
  const kept = (memory.keys ??= { keys: new Map(), address: null, fetched: -Infinity, fetching: false });
  const age = now - kept.fetched;
  const stale = address !== kept.address || age > KEEP_MS || (!kept.keys.has(kid) && age > RETRY_MS);
  if (stale && kept.fetching) {
    if (address !== kept.address) throw new KeysUnavailable("the issuer's keys are being read; try again");
    return kept.keys.get(kid) ?? null;
  }
  if (!stale) return kept.keys.get(kid) ?? null;
  kept.fetching = true;
  try {
    const keys = await fetchKeys(fetcher, address);
    Object.assign(kept, { keys, address, fetched: now });
    return keys.get(kid) ?? null;
  } finally {
    kept.fetching = false;
  }
}

export function forget(memory) {
  if (memory.keys) memory.keys.address = null;
}

// PyJWT's checks of the claims, in its order, each alone (a break test takes one out). Each throws
// TokenRefused with Seam's words for what PyJWT raises.
const doesNotCheck = () => new TokenRefused("the token does not check");
export const CLAIM_RULES = [
  function required(claims) {
    for (const name of ["exp", "iat", "iss", "aud", "jti"]) if (claims[name] === null || claims[name] === undefined) throw doesNotCheck();
  },
  function issuedAt(claims, settings, seconds) {
    if (!Object.hasOwn(claims, "iat")) return;
    const iat = pyInt(claims.iat);
    if (iat === null || iat > seconds + settings.SEAM_TOKEN_LEEWAY) throw doesNotCheck();
  },
  function notBefore(claims, settings, seconds) {
    if (!Object.hasOwn(claims, "nbf")) return;
    const nbf = pyInt(claims.nbf);
    if (nbf === null || nbf > seconds + settings.SEAM_TOKEN_LEEWAY) throw doesNotCheck();
  },
  function expiry(claims, settings, seconds) {
    const exp = pyInt(claims.exp);
    if (exp === null) throw doesNotCheck();
    if (exp <= seconds - settings.SEAM_TOKEN_LEEWAY) throw new TokenRefused("the token has expired");
  },
  function issuer(claims, settings) {
    if (!isStr(claims.iss) || claims.iss !== settings.SEAM_CI_ISSUER) throw new TokenRefused("the token comes from another issuer");
  },
  function audience(claims, settings) {
    if (!pyTruthy(claims.aud)) throw doesNotCheck(); // MissingRequiredClaimError("aud")
    if (!isStr(claims.aud) || claims.aud !== settings.audience) throw new TokenRefused("the token is made out to another audience"); // one audience, and it is this control plane
  },
  function subject(claims) {
    if (Object.hasOwn(claims, "sub") && !isStr(claims.sub)) throw doesNotCheck();
  },
  function number(claims) {
    if (Object.hasOwn(claims, "jti") && !isStr(claims.jti)) throw doesNotCheck();
  },
];

// The parts of tokens.check before its writes: the signature and the claims. Returns the claims,
// or throws TokenRefused with Python's words, or KeysUnavailable.
export async function checkToken(token, { settings, memory, fetcher, now, verify = defaultVerify, rules = CLAIM_RULES }) {
  const parts = unverifiedHeader(token);
  if (parts === null) throw new TokenRefused("this is not an identity token");
  const header = parts.header;
  const kid = header.kid;
  if (!["RS256"].includes(header.alg) || !isStr(kid)) throw new TokenRefused("the token is signed in a way that Seam does not accept");
  const key = await keyFor(memory, fetcher, settings.SEAM_CI_KEYS, kid, now);
  if (key === null) throw new TokenRefused("the token is signed with a key that the issuer does not list");
  // jwt.decode: the b64 rule, the signature, the payload, the claims; every PyJWTError but three is "does not check".
  if (header.b64 === false) throw doesNotCheck(); // a detached payload: Seam passes none
  if (!(await verify(key, parts.signature, parts.signingInput))) throw doesNotCheck();
  const claims = jsonOf(parts.payload);
  if (!isDict(claims)) throw doesNotCheck();
  for (const rule of rules) rule(claims, settings, now / 1000);
  const jti = claims.jti;
  if (!isStr(jti) || jti.length === 0 || [...jti].length > 200) throw new TokenRefused("the token has no number of its own");
  return claims;
}

function pyTruthy(value) {
  if (value === null || value === undefined || value === false || value === "" || value === 0) return false;
  if (typeof value === "bigint") return value !== 0n;
  if (value instanceof PyFloat) return value.value !== 0;
  if (Array.isArray(value)) return value.length > 0;
  if (isDict(value)) return Object.keys(value).length > 0;
  return true;
}

export function defaultVerify(key, signature, data) {
  return crypto.subtle.verify(RSA, key, signature, data);
}
