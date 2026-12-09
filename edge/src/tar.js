// A gzip tar archive read with Node's standard library only (SEAM-LEARN-1, slice 2): `zlib` for the gzip
// and a small reader of the tar format that the Git host's archive uses. Nothing is written to disk and
// nothing is run: each file's bytes are a view into the one buffer.
//
// The reader knows: the plain header (ustar, with its `prefix` field for long paths), the host's global
// header (`g`, skipped), a pax header of one file (`x`: `path` and `size`), the GNU long name (`L`), and
// a size in base 256. It gives regular files only: a folder, a link or a device is skipped. The first
// folder of every path (the host puts the repository and the commit there) is cut off. A path that
// leaves the repository (`..`, or one that starts with `/`) is skipped and counted.

import { gunzipSync } from "node:zlib";

export class ArchiveError extends Error {}

// The tar stream inside the gzip, or an ArchiveError when it is not gzip or holds more than `most` bytes.
export function gunzip(bytes, most) {
  try {
    return gunzipSync(bytes, { maxOutputLength: most });
  } catch (error) {
    if (error?.code === "ERR_BUFFER_TOO_LARGE") throw new ArchiveError(`the archive holds more than ${most / (1024 * 1024)} MB unpacked`);
    throw new ArchiveError("the archive is not a gzip file that Seam can read");
  }
}

const text = (block, from, to) => {
  const end = block.indexOf(0, from);
  return block.toString("utf8", from, end >= 0 && end < to ? end : to);
};

function sizeOf(block) {
  if (block[124] & 0x80) {
    let n = 0; // base 256, for a file past 8 GB: far past any limit, so it is refused by the caller
    for (let at = 125; at < 136; at++) n = n * 256 + block[at];
    return n;
  }
  const n = Number.parseInt(text(block, 124, 136).trim() || "0", 8);
  if (!Number.isFinite(n) || n < 0) throw new ArchiveError("the archive has a header that Seam cannot read");
  return n;
}

function checksumOk(block) {
  let sum = 0;
  for (let at = 0; at < 512; at++) sum += at >= 148 && at < 156 ? 32 : block[at];
  return sum === Number.parseInt(text(block, 148, 156).trim() || "-1", 8);
}

// "27 path=a/b\n" records of a pax header.
function paxOf(data) {
  const out = {};
  let at = 0;
  while (at < data.length) {
    const space = data.indexOf(32, at);
    if (space < 0) break;
    const length = Number.parseInt(data.toString("utf8", at, space), 10);
    if (!(length > space - at + 1) || at + length > data.length) break;
    const record = data.toString("utf8", space + 1, at + length - 1);
    const equals = record.indexOf("=");
    if (equals > 0) out[record.slice(0, equals)] = record.slice(equals + 1);
    at += length;
  }
  return out;
}

// The files of a tar stream: [{ path, data }] in the archive's order, and how many entries were skipped.
export function untar(tar) {
  const files = [];
  let skipped = 0;
  let at = 0;
  let next = {}; // what a `x` or `L` header says of the entry after it
  while (at + 512 <= tar.length) {
    const block = tar.subarray(at, at + 512);
    if (block.every((byte) => byte === 0)) break;
    if (!checksumOk(block)) throw new ArchiveError("the archive has a header with a wrong checksum");
    const type = String.fromCharCode(block[156] || 48);
    const size = next.size !== undefined && type !== "x" && type !== "g" ? Number(next.size) : sizeOf(block);
    const start = at + 512;
    if (!Number.isSafeInteger(size) || start + size > tar.length) throw new ArchiveError("the archive ends inside a file");
    const data = tar.subarray(start, start + size);
    at = start + Math.ceil(size / 512) * 512;
    if (type === "g") continue;
    if (type === "x") {
      next = { ...next, ...paxOf(data) };
      continue;
    }
    if (type === "L") {
      next = { ...next, path: text(data, 0, data.length) };
      continue;
    }
    const prefix = text(block, 345, 500);
    const name = text(block, 0, 100);
    const full = next.path ?? (prefix && block.toString("latin1", 257, 262) === "ustar" ? `${prefix}/${name}` : name);
    next = {};
    if (type !== "0" && type !== "7") continue; // a folder, a link, a device
    const parts = full.split("/");
    parts.shift(); // the repository's own folder
    const path = parts.join("/");
    if (path === "" || full.startsWith("/") || parts.includes("..") || parts.includes("")) {
      skipped++;
      continue;
    }
    files.push({ path, data });
  }
  if (at < tar.length && tar.subarray(at).some((byte) => byte !== 0) && !(at + 512 <= tar.length && tar.subarray(at, at + 512).every((byte) => byte === 0))) throw new ArchiveError("the archive ends inside a header");
  return { files, skipped };
}
