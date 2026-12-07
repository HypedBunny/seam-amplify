// Seam's application on the Git host (runner/githost/repositories.py), acting as itself: its key,
// the short token it signs, and the installation token of one job (SEAM-APP (1)). JavaScript only.
// The host's pages are cited by their number in repositories.py ("page D1"): this folder may not
// name the host.
//
// The key the host made with the application comes back from the manifest's conversion as PKCS#1
// in PEM (page D1, "registering an application from a manifest": the answer's `pem`).
// WebCrypto imports PKCS#8 only, so the key is wrapped into PKCS#8 here, once, when it is kept:
// the PKCS#1 bytes go unchanged into the PrivateKeyInfo that names rsaEncryption. It is kept sealed
// (secretbox.js, bound to the application's number), opened only to sign, and never shown, logged
// or sent anywhere but into the signature.
//
// The application's token (page D2, "generating a JSON web token for an application"): RS256;
// `iat` 60 seconds in the past for clock drift; `exp` at most 10 minutes ahead (Seam: 9); `iss` the
// client's id, which the page recommends.
//
// The installation token of one job (page D4, "create an installation access token for an app";
// page D3): POST with `repositories` (the one repository's name) and `permissions` (the least the
// job needs). It cannot be given more than the installation has; it lasts an hour; Seam uses it for
// one job and drops it: it is never stored. 404 means the installation is gone, 403 that it is
// suspended or the application may not: either way Seam's access was taken away, and Seam stops.

import { REPOSITORY_APP } from "./facts.js";
import { askHost, HostError } from "./hostapp.js";
import { open, seal } from "./secretbox.js";

const AGENT = "seam-control-plane";
const TOKEN = /^[\x21-\x7e]{1,4096}$/; // an installation token: one header's worth of plain letters (the host's new tokens are longer than 40)
const RSA = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
export const APP_TOKEN_SECONDS = 9 * 60;
export const DRIFT_SECONDS = 60;

export class AccessGone extends HostError {} // the installation is gone or suspended: the system says so and stops

// --- PEM, DER, PKCS#1 into PKCS#8.

const PEM = /^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----\r?\n([A-Za-z0-9+/=\r\n]{100,8000})\r?\n-----END \1-----\r?\n?$/;

export function pemBody(pem) {
  const found = typeof pem === "string" ? PEM.exec(pem) : null;
  if (found === null) throw new HostError("the host's key is not a private key that Seam reads");
  let letters;
  try {
    letters = atob(found[2].replace(/[\r\n]/g, ""));
  } catch {
    throw new HostError("the host's key is not a private key that Seam reads");
  }
  const der = new Uint8Array(letters.length);
  for (let at = 0; at < letters.length; at++) der[at] = letters.charCodeAt(at);
  return { kind: found[1] === "RSA PRIVATE KEY" ? "pkcs1" : "pkcs8", der };
}

function length(n) {
  if (n < 0x80) return [n];
  const bytes = [];
  for (let rest = n; rest > 0; rest = Math.floor(rest / 256)) bytes.unshift(rest % 256);
  return [0x80 | bytes.length, ...bytes];
}

const tlv = (tag, body) => Uint8Array.from([tag, ...length(body.length), ...body]);
// AlgorithmIdentifier { rsaEncryption (1.2.840.113549.1.1.1), NULL }
const RSA_ALGORITHM = Uint8Array.from([0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);

// PrivateKeyInfo ::= SEQUENCE { version INTEGER (0), algorithm AlgorithmIdentifier, privateKey OCTET STRING (the PKCS#1 key) }
export function pkcs1ToPkcs8(der) {
  if (!(der instanceof Uint8Array) || der[0] !== 0x30) throw new HostError("the host's key is not a private key that Seam reads");
  const body = Uint8Array.from([0x02, 0x01, 0x00, ...RSA_ALGORITHM, ...tlv(0x04, der)]);
  return tlv(0x30, body);
}

const toBase64 = (bytes) => {
  let letters = "";
  for (let at = 0; at < bytes.length; at += 8192) letters += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(letters);
};
const fromBase64 = (text) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

// The key as Seam keeps it: PKCS#8, in base64, proven to be an RSA key that WebCrypto signs with.
export async function keptKey(pem) {
  const { kind, der } = pemBody(pem);
  const pkcs8 = kind === "pkcs1" ? pkcs1ToPkcs8(der) : der;
  try {
    await crypto.subtle.importKey("pkcs8", pkcs8, RSA, false, ["sign"]);
  } catch {
    throw new HostError("the host's key is not a private key that Seam reads");
  }
  return toBase64(pkcs8);
}

const KEY_BOUND = (appId) => `the application's key, ${appId}`;
export const sealKey = (memory, secretKey, kept, appId, random) => seal(memory, secretKey, kept, KEY_BOUND(appId), random);

// The application's key, opened for one signature: null when none is kept, or it does not open with this SEAM_SECRET_KEY.
export async function openKey(memory, secretKey, row) {
  if (row === null || !row.key_box) return null;
  const kept = await open(memory, secretKey, row.key_box, KEY_BOUND(row.app_id));
  return kept === null ? null : kept;
}

// --- The application's own token.

const b64url = (bytes) => toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const textBytes = (text) => new TextEncoder().encode(text);

export async function appToken(kept, clientId, nowMs) {
  const key = await crypto.subtle.importKey("pkcs8", fromBase64(kept), RSA, false, ["sign"]);
  const now = Math.floor(nowMs / 1000);
  const input = `${b64url(textBytes(JSON.stringify({ alg: "RS256", typ: "JWT" })))}.${b64url(textBytes(JSON.stringify({ iat: now - DRIFT_SECONDS, exp: now + APP_TOKEN_SECONDS, iss: clientId })))}`;
  const signature = new Uint8Array(await crypto.subtle.sign(RSA, key, textBytes(input)));
  return `${input}.${b64url(signature)}`;
}

// --- The installation token of one job: one repository, the least permissions; used and dropped.

const NAME = /^[A-Za-z0-9._-]{1,100}$/;
const LEVELS = { read: 1, write: 2 };

export async function installationToken(fetcher, { appJwt, installation, repository, permissions, timeout }) {
  const name = repository.slice(repository.indexOf("/") + 1);
  if (!/^[0-9]{1,20}$/.test(String(installation)) || !NAME.test(name)) throw new HostError("Seam has no installation and repository to ask a token for");
  const headers = { Accept: REPOSITORY_APP.accept, Authorization: `Bearer ${appJwt}`, "User-Agent": AGENT, "Content-Type": "application/json", [REPOSITORY_APP.apiVersion[0]]: REPOSITORY_APP.apiVersion[1] };
  let answer;
  try {
    answer = await askHost(fetcher, REPOSITORY_APP.accessTokens(String(installation)), { method: "POST", headers, body: JSON.stringify({ repositories: [name], permissions }) }, { timeout, most: 256 * 1024 });
  } catch (error) {
    if (error instanceof HostError && (error.status === 404 || error.status === 403)) throw new AccessGone("Seam's access to this repository was taken away at the host", error.status);
    if (error instanceof HostError && error.status === 401) throw new HostError("the host did not accept Seam's application: the operator makes it again", 401);
    throw error;
  }
  const token = answer.token;
  if (typeof token !== "string" || !TOKEN.test(token)) throw new HostError("the host's answer gave no token");
  // The token must be no wider than asked: the permissions it says it has, and the one repository.
  const given = answer.permissions ?? {};
  for (const [scope, level] of Object.entries(given)) {
    if (!Object.hasOwn(permissions, scope) || LEVELS[level] > LEVELS[permissions[scope]]) throw new HostError("the host gave a token wider than Seam asked for, so Seam did not use it");
  }
  const repositories = Array.isArray(answer.repositories) ? answer.repositories : [];
  if (repositories.length !== 1 || repositories[0]?.full_name?.toLowerCase() !== repository.toLowerCase()) throw new HostError("the host gave a token for other repositories than the one Seam asked for, so Seam did not use it");
  return token;
}

// The token of one job, from what a request or the scan's alarm holds (storage, memory, settings,
// fetch, now): the application's key opened, a token of nine minutes signed with it, traded for one
// repository's token of the least permissions. The caller uses it and drops it; nothing keeps it.
export async function jobToken(ctx, { installation, repository, permissions }) {
  return installationToken(ctx.fetch, { appJwt: await appJwtOf(ctx), installation, repository, permissions, timeout: ctx.settings.SEAM_HOST_TIMEOUT_MS });
}

// The application's own short token (SEAM-JOBS-1, slice 2: to find its installation of the jobs repository).
export async function appJwtOf(ctx) {
  const row = ctx.storage.one("SELECT * FROM host_app WHERE id = 1");
  const kept = await openKey(ctx.memory, ctx.settings.secretKey, row);
  if (kept === null) throw new HostError("Seam holds no key of its application that opens: the operator makes the application again");
  return appToken(kept, row.client_id, ctx.now);
}

// --- The one rule of Seam's writes to code: a branch of its own prefix, never the default branch.
// No step of this slice pushes anything; the rule is here for the next one, with its break test.

const BRANCH_REST = /^[a-z0-9][a-z0-9._-]{0,60}(?:\/[a-z0-9][a-z0-9._-]{0,60}){0,3}$/;
export function mayPush(branch, defaultBranch) {
  if (typeof branch !== "string" || typeof defaultBranch !== "string") return false;
  if (!branch.startsWith(REPOSITORY_APP.branchPrefix) || branch === defaultBranch) return false;
  const rest = branch.slice(REPOSITORY_APP.branchPrefix.length);
  return BRANCH_REST.test(rest) && !rest.includes("..") && !rest.endsWith(".lock") && !rest.endsWith(".");
}
