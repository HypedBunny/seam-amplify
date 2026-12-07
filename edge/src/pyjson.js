// JSON as Python's `json` module reads and writes it, because the Django control plane decides by
// what Python reads: an integer and a number with a fraction are not the same type (`1` passes
// where an integer must be, `1.0` does not), an integer has no size limit (but no more than 4300
// digits), NaN and Infinity are read, a body may come in UTF-16 or UTF-32, and nesting deeper than
// Python's own limit is refused.
//
// Values: a dict is a plain object, a list an array, a text a string, true/false/null as they are.
// An integer is a number when it is safe (Number.isSafeInteger) and a BigInt when it is not. A
// number with a fraction or an exponent (Python's float) is a PyFloat. `isInt` tells the two apart.
//
// The fast way: the runner sends JSON in the record's canonical form, which JSON.parse reads
// exactly. When the text is that form (JSON.stringify of what JSON.parse read gives the text back,
// byte for byte), JSON.parse's answer is the answer, and no JavaScript walks the text. Anything
// else is read by `parseExact`, slowly and exactly.

export class PyFloat {
  constructor(value) {
    this.value = value;
  }
}

export class JsonError extends Error {}

// Python's json refuses a list or a dict nested deeper than its C stack allows. Through Django's
// test client that is 9,944 levels inside a call's object (edge/tests/test_same_runner.py finds it
// again); the JavaScript takes the same number, so that both refuse the same bodies.
export const MAX_DEPTH = 9944;
const MAX_INT_DIGITS = 4300; // sys.get_int_max_str_digits()

export function isInt(value) {
  // A number of 1e21 or more is one JSON.parse read from an exponent: Python's float.
  return (typeof value === "number" && Number.isInteger(value) && Math.abs(value) < 1e21) || typeof value === "bigint";
}
export function isDict(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof PyFloat);
}
export function isStr(value) {
  return typeof value === "string";
}
export function isBool(value) {
  return typeof value === "boolean";
}

// The keys of a dict, as a set compares them in Python.
export function sameKeys(value, fields) {
  if (!isDict(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== fields.length) return false;
  for (const field of fields) if (!Object.hasOwn(value, field)) return false;
  return true;
}

// json.loads(bytes): the encoding is found as Python finds it (json.detect_encoding).
const fatal = (label, takeMark = false) => new TextDecoder(label, { fatal: true, ignoreBOM: !takeMark });
function utf32(bytes, little) {
  if (bytes.length % 4 !== 0) throw new JsonError("not UTF-32");
  let out = "";
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at < bytes.length; at += 4) {
    const point = view.getUint32(at, little);
    if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) throw new JsonError("not UTF-32");
    out += String.fromCodePoint(point);
  }
  return out;
}
export function decodeBytes(bytes) {
  const b = bytes;
  const starts = (...prefix) => prefix.every((byte, at) => b[at] === byte);
  try {
    if (starts(0, 0, 0xfe, 0xff)) return utf32(b.subarray(4), false);
    if (starts(0xff, 0xfe, 0, 0)) return utf32(b.subarray(4), true);
    if (starts(0xfe, 0xff)) return fatal("utf-16be").decode(b.subarray(2));
    if (starts(0xff, 0xfe)) return fatal("utf-16le").decode(b.subarray(2));
    if (starts(0xef, 0xbb, 0xbf)) return fatal("utf-8", true).decode(b); // one mark taken off, as "utf-8-sig" does
    if (b.length >= 4) {
      if (!b[0]) return b[1] ? fatal("utf-16be").decode(b) : utf32(b, false);
      if (!b[1]) return b[2] || b[3] ? fatal("utf-16le").decode(b) : utf32(b, true);
    } else if (b.length === 2) {
      if (!b[0]) return fatal("utf-16be").decode(b);
      if (!b[1]) return fatal("utf-16le").decode(b);
    }
    return fatal("utf-8").decode(b);
  } catch (error) {
    if (error instanceof JsonError) throw error;
    throw new JsonError("not text in the encoding it seems to be");
  }
}

const WHITESPACE = new Set([" ", "\t", "\n", "\r"]);
const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const ESCAPES = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };

// json.loads(text), exactly. It keeps a list of the open lists and dicts rather than calling
// itself, so that a nesting as deep as Python's limit does not run out of stack.
export function parseExact(text) {
  if (text.startsWith("\ufeff")) throw new JsonError("Unexpected UTF-8 BOM");
  let at = 0;
  const skip = () => {
    while (at < text.length && WHITESPACE.has(text[at])) at++;
  };
  const fail = (why) => {
    throw new JsonError(`${why} at ${at}`);
  };
  const string = () => {
    at++; // the opening quote
    let out = "";
    let from = at;
    for (;;) {
      if (at >= text.length) fail("Unterminated string");
      const code = text.charCodeAt(at);
      if (code === 0x22) {
        out += text.slice(from, at);
        at++;
        return out;
      }
      if (code < 0x20) fail("Invalid control character");
      if (code !== 0x5c) {
        at++;
        continue;
      }
      out += text.slice(from, at);
      const kind = text[at + 1];
      if (kind === "u") {
        const hex = text.slice(at + 2, at + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail("Invalid \\uXXXX escape");
        let point = parseInt(hex, 16);
        at += 6;
        if (point >= 0xd800 && point <= 0xdbff && text[at] === "\\" && text[at + 1] === "u") {
          const low = text.slice(at + 2, at + 6);
          if (/^[0-9a-fA-F]{4}$/.test(low)) {
            const second = parseInt(low, 16);
            if (second >= 0xdc00 && second <= 0xdfff) {
              point = 0x10000 + ((point - 0xd800) << 10) + (second - 0xdc00);
              at += 6;
            }
          }
        }
        out += point > 0xffff ? String.fromCodePoint(point) : String.fromCharCode(point);
      } else if (kind !== undefined && Object.hasOwn(ESCAPES, kind)) {
        out += ESCAPES[kind];
        at += 2;
      } else {
        fail("Invalid \\escape");
      }
      from = at;
    }
  };
  const scalar = () => {
    if (text.startsWith("null", at)) return (at += 4), null;
    if (text.startsWith("true", at)) return (at += 4), true;
    if (text.startsWith("false", at)) return (at += 5), false;
    if (text.startsWith("NaN", at)) return (at += 3), new PyFloat(NaN);
    if (text.startsWith("Infinity", at)) return (at += 8), new PyFloat(Infinity);
    if (text.startsWith("-Infinity", at)) return (at += 9), new PyFloat(-Infinity);
    NUMBER.lastIndex = at;
    const found = NUMBER.exec(text);
    if (found === null) fail("Expecting value");
    at = NUMBER.lastIndex;
    if (found[1] !== undefined || found[2] !== undefined) return new PyFloat(Number(found[0]));
    const digits = found[0].replace("-", "");
    if (digits.length > MAX_INT_DIGITS) fail("Exceeds the limit for integer string conversion");
    const number = Number(found[0]);
    return Number.isSafeInteger(number) ? (Object.is(number, -0) ? 0 : number) : BigInt(found[0]);
  };
  // The open lists and dicts: [container, key of the value being read (for a dict)].
  const open = [];
  let result;
  let done = false;
  // Put a finished value where it belongs, and read on to what comes after it.
  const place = (value) => {
    for (;;) {
      if (open.length === 0) {
        result = value;
        done = true;
        return;
      }
      const top = open[open.length - 1];
      if (Array.isArray(top.container)) top.container.push(value);
      else Object.defineProperty(top.container, top.key, { value, enumerable: true, writable: true, configurable: true });
      skip();
      const closing = Array.isArray(top.container) ? "]" : "}";
      if (text[at] === closing) {
        at++;
        open.pop();
        value = top.container;
        continue;
      }
      if (text[at] !== ",") fail("Expecting ',' delimiter");
      at++;
      skip();
      if (!Array.isArray(top.container)) top.key = key();
      return;
    }
  };
  const key = () => {
    if (text[at] !== '"') fail("Expecting property name enclosed in double quotes");
    const name = string();
    skip();
    if (text[at] !== ":") fail("Expecting ':' delimiter");
    at++;
    skip();
    return name;
  };
  skip();
  while (!done) {
    const char = text[at];
    if (char === "{" || char === "[") {
      if (open.length > MAX_DEPTH) fail("nested too deeply");
      at++;
      skip();
      const container = char === "{" ? {} : [];
      if (text[at] === (char === "{" ? "}" : "]")) {
        at++;
        place(container);
        continue;
      }
      const entry = { container, key: null };
      open.push(entry);
      if (char === "{") entry.key = key();
      continue;
    }
    place(char === '"' ? string() : scalar());
  }
  skip();
  if (at !== text.length) fail("Extra data");
  return result;
}

// json.loads(text), the fast way when it can be, exactly either way. Also says whether the fast way
// took it: then the text is in the form JSON.stringify writes.
export function parse(text) {
  if (!text.startsWith("﻿")) {
    let value;
    try {
      value = JSON.parse(text);
    } catch {
      value = undefined;
    }
    if (value !== undefined && depthWithin(value, 0) && sameText(value, text)) return { value, plain: true };
  }
  return { value: parseExact(text), plain: false };
}

// Whether JSON.stringify writes the value back as the text it was read from.
function sameText(value, text) {
  try {
    return JSON.stringify(value) === text;
  } catch {
    return false; // nested deeper than JSON.stringify's stack
  }
}

// Whether nothing in a value read by JSON.parse is nested deeper than MAX_DEPTH. Only lists and
// dicts are visited, with a list of its own rather than the call stack.
function depthWithin(value, top) {
  if (value === null || typeof value !== "object") return true;
  const waiting = [[value, top]];
  while (waiting.length) {
    const [item, depth] = waiting.pop();
    if (depth > MAX_DEPTH) return false;
    const inners = Array.isArray(item) ? item : Object.values(item);
    for (let at = 0; at < inners.length; at++) {
      const inner = inners[at];
      if (inner !== null && typeof inner === "object") waiting.push([inner, depth + 1]);
    }
  }
  return true;
}

// json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False): the record's
// canonical form. And json.dumps(value) as Django's JsonResponse writes it: ", " and ": ", keys in
// their order, every character past ASCII as \uXXXX.
const SHORT = { '"': '\\"', "\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t", "\b": "\\b", "\f": "\\f" };
function quoteText(text, ascii) {
  let out = '"';
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    const code = text.charCodeAt(at);
    if (SHORT[char]) out += SHORT[char];
    else if (code < 0x20 || (ascii && code > 0x7e)) out += "\\u" + code.toString(16).padStart(4, "0");
    else out += char;
  }
  return out + '"';
}

export function dumps(value, { canonical = false } = {}) {
  const [comma, colon] = canonical ? [",", ":"] : [", ", ": "];
  const ascii = !canonical;
  const write = (item) => {
    if (item === null) return "null";
    if (item === true) return "true";
    if (item === false) return "false";
    if (typeof item === "string") return quoteText(item, ascii);
    if (typeof item === "number") {
      if (!Number.isFinite(item)) throw new JsonError("Out of range float values are not JSON compliant");
      return Number.isInteger(item) ? String(item) : JSON.stringify(item);
    }
    if (typeof item === "bigint") return item.toString();
    if (item instanceof PyFloat) throw new JsonError("a float is not written by this control plane");
    if (Array.isArray(item)) return "[" + item.map(write).join(comma) + "]";
    const keys = Object.keys(item);
    if (canonical) keys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return "{" + keys.map((key) => quoteText(key, ascii) + colon + write(item[key])).join(comma) + "}";
  };
  return write(value);
}

// The canonical form, the fast way when the text was in it already.
export function canonical(value) {
  return dumps(value, { canonical: true });
}
