// The few rules of Python that the Django control plane's answers rest on, in JavaScript: the
// length of a text in code points, what is printable, what a digit is, what strip() takes off,
// how a URL part is quoted, and how a query or a form is read. Each is written to give the answer
// Python 3.12 gives, from Python's own tables (unicode.js); edge/tests/ hold them to Python.

import { DIGITS, NOT_PRINTABLE, SPACE } from "./unicode.js";

function charClass(table) {
  const parts = table.split(",").map((one) => {
    const [start, end] = one.split("-").map((hex) => `\\u{${hex}}`);
    return end ? `${start}-${end}` : start;
  });
  return `[${parts.join("")}]`;
}

const NOT_PRINTABLE_CLASS = charClass(NOT_PRINTABLE);
const NOT_PRINTABLE_ONE = new RegExp(NOT_PRINTABLE_CLASS, "u");
export const DIGIT = charClass(DIGITS); // Python's \d, to put inside a pattern with the u flag
const DIGIT_RUNS = DIGITS.split(",").map((one) => one.split("-").map((hex) => parseInt(hex, 16)));
const SPACES = new RegExp(charClass(SPACE), "u");
const LEADING = new RegExp(`^${charClass(SPACE)}+`, "u");
const TRAILING = new RegExp(`${charClass(SPACE)}+$`, "u");
const PAIR = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g;

// len(text): code points, as Python counts them. A lone surrogate counts as one, as in Python.
export function pyLen(text) {
  if (text.length < 2) return text.length;
  const pairs = text.match(PAIR);
  return pairs === null ? text.length : text.length - pairs.length;
}

// text[:limit], in code points.
export function pySlice(text, limit) {
  if (text.length <= limit) return text;
  let units = 0;
  for (let points = 0; points < limit && units < text.length; points++) {
    const code = text.charCodeAt(units);
    units += code >= 0xd800 && code <= 0xdbff && units + 1 < text.length && (text.charCodeAt(units + 1) & 0xfc00) === 0xdc00 ? 2 : 1;
  }
  return text.slice(0, units);
}

// str.isprintable(): every code point printable; the empty text is printable.
export function isPrintable(text) {
  return !NOT_PRINTABLE_ONE.test(text);
}

// str.isspace() of one character, and str.strip().
export function isSpace(char) {
  return SPACES.test(char);
}
export function pyStrip(text) {
  return text.replace(LEADING, "").replace(TRAILING, "");
}

// int() of one decimal digit of any script, or -1.
export function digitValue(char) {
  const point = char.codePointAt(0);
  for (const [start, end = start] of DIGIT_RUNS) {
    if (point >= start && point <= end) return (point - start) % 10;
    if (point < start) break;
  }
  return -1;
}

// int() of a text of decimal digits of any script.
export function digitsValue(text) {
  let value = 0;
  for (const char of text) {
    const digit = digitValue(char);
    if (digit < 0) return NaN;
    value = value * 10 + digit;
  }
  return value;
}

const UNRESERVED = /[A-Za-z0-9_.~-]/;
const encoder = new TextEncoder();

function percent(byte) {
  return "%" + byte.toString(16).toUpperCase().padStart(2, "0");
}

// urllib.parse.quote(text, safe): every byte of the UTF-8 form that is not a letter, a digit, one
// of "_.-~" or a character of `safe`, written as %XX.
export function quote(text, safe = "/") {
  let out = "";
  for (const char of text) {
    if ((char.length === 1 && UNRESERVED.test(char)) || (safe.includes(char) && char.length === 1 && char.charCodeAt(0) < 128)) {
      out += char;
      continue;
    }
    if (char.length === 1 && char.charCodeAt(0) >= 0xd800 && char.charCodeAt(0) <= 0xdfff) throw new TypeError("a lone surrogate has no UTF-8 form"); // Python's UnicodeEncodeError
    for (const byte of encoder.encode(char)) out += percent(byte);
  }
  return out;
}

// urllib.parse.quote_plus(text): as quote with nothing safe, and a space as "+".
export function quotePlus(text) {
  return text.includes(" ") ? text.split(" ").map((part) => quote(part, "")).join("+") : quote(text, "");
}

// urllib.parse.urlencode(pairs), for text values.
export function urlencode(pairs) {
  return pairs.map(([key, value]) => `${quotePlus(key)}=${quotePlus(value)}`).join("&");
}

// Percent-decoding as Python's unquote(errors="replace") does: the bytes, read as UTF-8, with a
// U+FFFD for each byte that is not part of a whole character.
const lenient = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true });
export function unquote(text) {
  if (!text.includes("%")) return text;
  const bytes = [];
  let out = "";
  const flush = () => {
    if (bytes.length) {
      out += lenient.decode(new Uint8Array(bytes));
      bytes.length = 0;
    }
  };
  for (let at = 0; at < text.length; ) {
    if (text[at] === "%" && /^[0-9A-Fa-f]{2}$/.test(text.slice(at + 1, at + 3))) {
      bytes.push(parseInt(text.slice(at + 1, at + 3), 16));
      at += 3;
      continue;
    }
    flush();
    const point = text.codePointAt(at);
    const char = String.fromCodePoint(point);
    out += char;
    at += char.length;
  }
  flush();
  return out;
}

export class TooManyFields extends Error {}

// urllib.parse.parse_qsl(text, keep_blank_values=True, max_num_fields=most), as Django reads a
// query or a form: split at "&", "+" is a space, percent-decoded. More fields than `most`
// (counted as Python counts them: one more than the separators) is refused.
export function parseQs(text, most) {
  if (most !== undefined && 1 + text.split("&").length - 1 > most) throw new TooManyFields("too many fields");
  const pairs = [];
  for (const field of text.split("&")) {
    if (!field) continue;
    const at = field.indexOf("=");
    const [name, value] = at < 0 ? [field, ""] : [field.slice(0, at), field.slice(at + 1)];
    pairs.push([unquote(name.replaceAll("+", " ")), unquote(value.replaceAll("+", " "))]);
  }
  return pairs;
}

// A read query or form: `get` gives the last value of a name, as Django's QueryDict does.
export class Fields {
  constructor(pairs = []) {
    this.pairs = pairs;
  }
  get(name, fallback = null) {
    for (let at = this.pairs.length - 1; at >= 0; at--) if (this.pairs[at][0] === name) return this.pairs[at][1];
    return fallback;
  }
  has(name) {
    return this.pairs.some(([key]) => key === name);
  }
  // QueryDict.getlist: every value of the name, in order.
  getList(name) {
    return this.pairs.filter(([key]) => key === name).map(([, value]) => value);
  }
}

// Django's `pluralize` filter, for a number.
export function pluralize(count, arg = "s") {
  const bits = (arg.includes(",") ? arg : "," + arg).split(",");
  if (bits.length > 2) return "";
  return Number(count) === 1 ? bits[0] : bits[1];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Django's `date` filter, for the few formats the pages use, in UTC. `when` is a Date.
export function dateFormat(when, format) {
  const two = (number) => String(number).padStart(2, "0");
  const parts = {
    j: () => String(when.getUTCDate()),
    M: () => MONTHS[when.getUTCMonth()],
    Y: () => String(when.getUTCFullYear()).padStart(4, "0"),
    H: () => two(when.getUTCHours()),
    i: () => two(when.getUTCMinutes()),
    l: () => DAYS[when.getUTCDay()],
  };
  let out = "";
  for (const char of format) out += parts[char] ? parts[char]() : char;
  return out;
}

// datetime.strptime(text, "%Y-%m-%dT%H:%M:%SZ") as Python reads it: its digits may be of any
// script where the pattern says \d, and the date must exist. A Date, or null where Python raises.
const D = DIGIT;
const STRPTIME = new RegExp(
  `^(${D}${D}${D}${D})-(1[0-2]|0[1-9]|[1-9])-(3[01]|[12]${D}|0[1-9]|[1-9]| [1-9])T(2[0-3]|[0-1]${D}|${D}):([0-5]${D}|${D}):(6[0-1]|[0-5]${D}|${D})Z$`,
  "iu",
);
export function strptime(text) {
  const found = STRPTIME.exec(text);
  if (found === null) return null;
  const [year, month, day, hour, minute, second] = found.slice(1).map((part) => digitsValue(part.trim()));
  if (year < 1 || second > 59) return null;
  const when = new Date(Date.UTC(2000, month - 1, day, hour, minute, second));
  when.setUTCFullYear(year);
  if (when.getUTCMonth() !== month - 1 || when.getUTCDate() !== day) return null;
  return when;
}
