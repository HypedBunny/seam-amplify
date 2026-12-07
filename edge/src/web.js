// Answers, cookies and addresses, as the Django control plane writes and reads them.

import { page } from "./html.js";
import { pyLen, pyStrip, quote } from "./py.js";
import { dumps } from "./pyjson.js";

export const HTML = "text/html; charset=utf-8";
export const PLAIN = "text/plain";
export const JSON_TYPE = "application/json";

// A header value that no header can hold (a line feed or a carriage return): Django's
// BadHeaderError, a fault of the code, answered as a server error.
export class BadHeader extends Error {}

// A header's value as Django's ResponseHeaders keeps it: a line feed or a carriage return is
// refused; a value past Latin-1 is written as one MIME word of its UTF-8 (email.header.Header
// with "utf-8": base64 or quoted-printable, whichever is shorter, quoted-printable on a tie).
export function headerValue(value) {
  const text = String(value);
  if (text.includes("\n") || text.includes("\r")) throw new BadHeader("a header value cannot hold a line break");
  if (![...text].some((char) => char.codePointAt(0) > 0xff)) return text;
  const bytes = new TextEncoder().encode(text);
  const base64 = Math.ceil(bytes.length / 3) * 4;
  let qp = "";
  for (const byte of bytes) {
    const char = String.fromCharCode(byte);
    qp += /[-!*+/A-Za-z0-9]/.test(char) ? char : byte === 0x20 ? "_" : "=" + byte.toString(16).toUpperCase().padStart(2, "0");
  }
  if (base64 < qp.length) return `=?utf-8?b?${btoa(String.fromCharCode(...bytes))}?=`;
  return `=?utf-8?q?${qp}?=`;
}

// One answer: a status, headers in order (names as Django writes them), a body, and cookies.
export class Answer {
  constructor(status, body = "", type = HTML) {
    this.status = status;
    this.headers = new Map([["Content-Type", type]]);
    this.body = body;
    this.cookies = [];
  }
  set(name, value) {
    for (const key of this.headers.keys()) {
      if (key.toLowerCase() === name.toLowerCase()) {
        this.headers.delete(key);
        break;
      }
    }
    this.headers.set(name, headerValue(value));
    return this;
  }
  has(name) {
    return [...this.headers.keys()].some((key) => key.toLowerCase() === name.toLowerCase());
  }
}

export const text = (status, words) => new Answer(status, words, PLAIN);
export const json = (status, value) => new Answer(status, dumps(value), JSON_TYPE);
export const rendered = (fragment, status = 200) => new Answer(status, page(fragment), HTML);

// A redirect that Django refuses (DisallowedRedirect, a SuspiciousOperation): answered 400.
export class DisallowedRedirect extends Error {}

// django.utils.encoding.iri_to_uri: urllib's quote with RFC 3986's reserved characters, "~" and
// "%" kept as they are; every other character is written as the %XX of its UTF-8 bytes.
export const IRI_SAFE = "/#%[]=:;$&()+,!?*@'~";
export const iriToUri = (iri) => quote(iri, IRI_SAFE);

const MAX_REDIRECT = 16384; // django.http.response.MAX_URL_REDIRECT_LENGTH
const ALLOWED_SCHEMES = new Set(["http", "https", "ftp"]);
const SCHEME_CHARS = /^[A-Za-z0-9+.-]$/;

// ipaddress.ip_address(text), with no stripping: 4, 6, or 0 when it is no address.
function ipVersion(text) {
  if (parseV4(text) !== null) return 4;
  let address = text;
  const at = text.indexOf("%");
  if (at >= 0) {
    const scope = text.slice(at + 1);
    if (scope === "" || scope.includes("%")) return 0;
    address = text.slice(0, at);
  }
  return parseV6(address) !== null ? 6 : 0;
}

// The scheme of urllib.parse.urlsplit(url) (Python 3.12), lower case, or "". It throws where
// urlsplit raises ValueError: a bracket without its pair in the network location, a bracketed
// host that is not an IPv6 address or an IPvFuture, or a location that NFKC turns into a delimiter.
export function urlScheme(url) {
  let rest = url.replace(/^[\x00-\x20]+/, "").replace(/[\t\r\n]/g, "");
  let scheme = "";
  const colon = rest.indexOf(":");
  if (colon > 0 && /^[A-Za-z]$/.test(rest[0]) && [...rest.slice(0, colon)].every((char) => SCHEME_CHARS.test(char))) {
    scheme = rest.slice(0, colon).toLowerCase();
    rest = rest.slice(colon + 1);
  }
  if (rest.startsWith("//")) {
    let end = rest.length;
    for (const delimiter of "/?#") {
      const found = rest.indexOf(delimiter, 2);
      if (found >= 0) end = Math.min(end, found);
    }
    const netloc = rest.slice(2, end);
    if (netloc.includes("[") !== netloc.includes("]")) throw new Error("Invalid IPv6 URL");
    if (netloc.includes("[")) {
      const hostAndPort = netloc.slice(netloc.lastIndexOf("@") + 1);
      const open = hostAndPort.indexOf("[");
      let hostname;
      if (open >= 0) {
        if (open > 0) throw new Error("Invalid IPv6 URL");
        const inside = hostAndPort.slice(open + 1);
        const close = inside.indexOf("]");
        hostname = close >= 0 ? inside.slice(0, close) : inside;
        const port = close >= 0 ? inside.slice(close + 1) : "";
        if (port && !port.startsWith(":")) throw new Error("Invalid IPv6 URL");
      } else {
        hostname = hostAndPort.split(":")[0];
      }
      if (hostname.startsWith("v")) {
        if (!/^v[a-fA-F0-9]+\.[^\n]+$/.test(hostname)) throw new Error("IPvFuture address is invalid");
      } else {
        const version = ipVersion(hostname);
        if (version === 0) throw new Error("does not appear to be an IPv4 or IPv6 address");
        if (version === 4) throw new Error("An IPv4 address cannot be in brackets");
      }
    }
    if (![...netloc].every((char) => char.codePointAt(0) < 128)) {
      const plain = netloc.replace(/[@:#?]/g, "");
      const normal = plain.normalize("NFKC");
      if (plain !== normal && [..."/?#@:"].some((char) => normal.includes(char))) throw new Error("netloc contains invalid characters under NFKC normalization");
    }
  }
  return scheme;
}

// HttpResponseRedirect: the address written as iri_to_uri writes it, in this one place, so that
// no caller can forget; then Django's two refusals of an address, too long or of another scheme.
export function redirect(location, status = 302) {
  const answer = new Answer(status, "", HTML).set("Location", iriToUri(location));
  if (pyLen(location) > MAX_REDIRECT) throw new DisallowedRedirect(`Unsafe redirect exceeding ${MAX_REDIRECT} characters`);
  const scheme = urlScheme(location);
  if (scheme && !ALLOWED_SCHEMES.has(scheme)) throw new DisallowedRedirect(`Unsafe redirect to URL with protocol '${scheme}'`);
  return answer;
}

// require_http_methods: 405 with the methods it takes.
export function notAllowed(methods) {
  return new Answer(405, "", HTML).set("Allow", methods.join(", "));
}

const ERROR_PAGE = (title, details) => `
<!doctype html>
<html lang="en">
<head>
  <title>${title}</title>
</head>
<body>
  <h1>${title}</h1><p>${details}</p>
</body>
</html>
`;
export const notFound = () => new Answer(404, ERROR_PAGE("Not Found", "The requested resource was not found on this server."));
export const serverError = () => new Answer(500, ERROR_PAGE("Server Error (500)", ""));
export const badRequest = () => new Answer(400, ERROR_PAGE("Bad Request (400)", ""));

// django.http.cookie.parse_cookie: chunks split at ";" and the first "=", the last of a name wins.
export function parseCookies(header) {
  const found = new Map();
  for (const chunk of (header ?? "").split(";")) {
    const at = chunk.indexOf("=");
    const key = (at < 0 ? "" : chunk.slice(0, at)).trim();
    let value = (at < 0 ? chunk : chunk.slice(at + 1)).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    if (key || value) found.set(key, value);
  }
  return found;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function httpDate(ms) {
  const when = new Date(Math.floor(ms / 1000) * 1000);
  const two = (number) => String(number).padStart(2, "0");
  return `${DAYS[when.getUTCDay()]}, ${two(when.getUTCDate())} ${MONTHS[when.getUTCMonth()]} ${when.getUTCFullYear()} ${two(when.getUTCHours())}:${two(when.getUTCMinutes())}:${two(when.getUTCSeconds())} GMT`;
}

// A Set-Cookie line, with the attributes the control plane always gives: the name's __Host-
// prefix holds the cookie to this host, over HTTPS, for every path.
export function cookieLine(name, value, { maxAge, now, httpOnly = true, sameSite = "Lax" }) {
  const parts = [`${name}=${value}`];
  if (maxAge === 0) parts.push("expires=Thu, 01 Jan 1970 00:00:00 GMT", "Max-Age=0");
  else parts.push(`expires=${httpDate(now + maxAge * 1000)}`, `Max-Age=${maxAge}`);
  if (httpOnly) parts.push("HttpOnly");
  parts.push("Path=/", `SameSite=${sameSite}`, "Secure");
  return parts.join("; ");
}

// --- Addresses: Python's ipaddress, for what the control plane reads of one.

const IPV4 = /^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/;

function parseV4(text) {
  if (!IPV4.test(text)) return null;
  const parts = text.split(".").map(Number);
  if (parts.some((part) => part > 255)) return null;
  return parts;
}

// An IPv6 address as eight numbers, or null: ipaddress.IPv6Address._ip_int_from_string.
const HEXTET = /^[0-9a-fA-F]{1,4}$/;
function parseV6(text) {
  if (text === "" || text.includes("%")) return null; // a scope: never an address the front sets
  const parts = text.split(":");
  if (parts.length < 3) return null;
  if (parts[parts.length - 1].includes(".")) {
    const v4 = parseV4(parts.pop());
    if (v4 === null) return null;
    parts.push(((v4[0] << 8) | v4[1]).toString(16), ((v4[2] << 8) | v4[3]).toString(16));
  }
  if (parts.length > 9) return null;
  let skip = -1;
  for (let at = 1; at < parts.length - 1; at++) {
    if (parts[at] === "") {
      if (skip >= 0) return null;
      skip = at;
    }
  }
  let high;
  let low;
  let skipped;
  if (skip >= 0) {
    high = skip;
    low = parts.length - skip - 1;
    if (parts[0] === "" && --high !== 0) return null;
    if (parts[parts.length - 1] === "" && --low !== 0) return null;
    skipped = 8 - (high + low);
    if (skipped < 1) return null;
  } else {
    if (parts.length !== 8) return null;
    [high, low, skipped] = [8, 0, 0];
  }
  const head = parts.slice(0, high);
  const tail = low ? parts.slice(parts.length - low) : [];
  if (![...head, ...tail].every((part) => HEXTET.test(part))) return null;
  return [...head.map((part) => parseInt(part, 16)), ...Array(skipped).fill(0), ...tail.map((part) => parseInt(part, 16))];
}

// str(IPv6Address): the longest run of two or more zero groups as "::", the first of equal runs.
function formatV6(numbers) {
  let best = -1;
  let bestLength = 1;
  for (let at = 0; at < 8; ) {
    if (numbers[at] !== 0) {
      at++;
      continue;
    }
    let end = at;
    while (end < 8 && numbers[end] === 0) end++;
    if (end - at > bestLength) {
      best = at;
      bestLength = end - at;
    }
    at = end;
  }
  const hex = numbers.map((number) => number.toString(16));
  if (best < 0) return hex.join(":");
  const left = hex.slice(0, best).join(":");
  const right = hex.slice(best + bestLength).join(":");
  return `${left}::${right}`;
}

// ipaddress.ip_address(text.strip()): the address in Python's own form, or null.
export function ipAddress(text) {
  const plain = pyStrip(text);
  const v4 = parseV4(plain);
  if (v4 !== null) return { version: 4, numbers: v4, text: v4.join(".") };
  const v6 = parseV6(plain);
  if (v6 !== null) return { version: 6, numbers: v6, text: formatV6(v6) };
  return null;
}

// security.client_address: the one address that the front set, or "".
export function clientAddress(forwarded) {
  if (forwarded.includes(",")) return "";
  const address = ipAddress(forwarded);
  return address === null ? "" : address.text;
}

// tokens.counted: an IPv4 address itself (also when written as IPv6), an IPv6 address by its /64.
export function counted(text) {
  const address = ipAddress(text);
  if (address === null) return "";
  if (address.version === 4) return address.text;
  const n = address.numbers;
  if (n.slice(0, 5).every((number) => number === 0) && n[5] === 0xffff) return [n[6] >> 8, n[6] & 255, n[7] >> 8, n[7] & 255].join(".");
  return `${formatV6([...n.slice(0, 4), 0, 0, 0, 0])}/64`;
}
