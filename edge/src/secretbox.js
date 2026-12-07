// A secret kept in the database, sealed: AES-256-GCM under a key derived from SEAM_SECRET_KEY by
// HKDF-SHA-256 (the runtime's own WebCrypto, in the Worker and under Node alike). A copy of the
// database without the Worker's secret gives nothing: neither the secret nor a way to check a
// guess of it. Each seal has its own random 12 bytes; `bound` (the row's own name for the secret,
// such as the client's id) is authenticated with it, so a sealed value moved to another row does
// not open. The one thing kept this way is the repository application's client secret
// (hostapp.js). Changing SEAM_SECRET_KEY makes it unreadable: the operator sets the application up
// again (hosting/README.md says so).

const encoder = new TextEncoder();
const VERSION = "v1";
const INFO = "seam: a secret kept in the database, v1";

const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
function fromBase64(text) {
  const letters = atob(text);
  const bytes = new Uint8Array(letters.length);
  for (let at = 0; at < letters.length; at++) bytes[at] = letters.charCodeAt(at);
  return bytes;
}

// The key of one SEAM_SECRET_KEY, derived once and kept in the request-to-request memory.
async function boxKey(memory, secretKey) {
  memory.boxKeys ??= new Map();
  let key = memory.boxKeys.get(secretKey);
  if (key === undefined) {
    const base = await crypto.subtle.importKey("raw", encoder.encode(secretKey), "HKDF", false, ["deriveKey"]);
    key = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: encoder.encode("seam"), info: encoder.encode(INFO) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    memory.boxKeys.clear(); // one key at a time: a changed secret key leaves no old one behind
    memory.boxKeys.set(secretKey, key);
  }
  return key;
}

// "v1.<the 12 random bytes>.<the sealed text>", each in base64.
export async function seal(memory, secretKey, text, bound, random) {
  const iv = random(12, "seal");
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(bound) }, await boxKey(memory, secretKey), encoder.encode(text));
  return `${VERSION}.${toBase64(iv)}.${toBase64(new Uint8Array(sealed))}`;
}

// The text, or null when it does not open: another key, another row, or a value that was changed.
export async function open(memory, secretKey, box, bound) {
  const parts = typeof box === "string" ? box.split(".") : [];
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(parts[1]), additionalData: encoder.encode(bound) }, await boxKey(memory, secretKey), fromBase64(parts[2]));
    return new TextDecoder("utf-8", { fatal: true }).decode(plain);
  } catch {
    return null;
  }
}
