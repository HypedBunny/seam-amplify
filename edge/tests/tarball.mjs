// A gzip tar archive as the made-up host serves it (SEAM-LEARN-1, slice 2), written as the real host writes
// it: a global header, one top folder, a long path in the header's `prefix` field or in a pax header, a link and a folder.
// The host's tar writer (git's) puts a path of 101 to 255 bytes in `prefix` and `name` when a `/` splits it so that the name
// holds at most 100 bytes and the prefix at most 155; a path that cannot be split goes in a pax header.

import { gzipSync } from "node:zlib";

const octal = (n, width) => n.toString(8).padStart(width - 1, "0") + "\0";

function header(name, size, type, { prefix = "", link = "" } = {}) {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100, "utf8");
  block.write("0000644\0", 100);
  block.write("0000000\0", 108);
  block.write("0000000\0", 116);
  block.write(octal(size, 12), 124);
  block.write(octal(0, 12), 136);
  block.write("        ", 148);
  block.write(type, 156);
  block.write(link, 157, 100, "utf8");
  block.write("ustar\0", 257);
  block.write("00", 263);
  block.write(prefix, 345, 155, "utf8");
  const sum = block.reduce((total, byte) => total + byte, 0);
  block.write(octal(sum, 7) + " ", 148);
  return block;
}

const padded = (data) => Buffer.concat([data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
const entry = (name, data, type = "0", options) => Buffer.concat([header(name, data.length, type, options), padded(data)]);
const pax = (record) => {
  const body = ` ${record}\n`;
  let length = body.length + 1;
  while (String(length).length + body.length !== length) length = String(length).length + body.length;
  return Buffer.from(`${length}${body}`);
};

// A gzip tar of `files` ({ path: text | Buffer }) in one top folder, with a global header, a folder, a link and a long path
// (kept in a pax header, as the host does for a path past 100 bytes). `top` is the folder's name.
export function tarball(files, { top = "ada-shop-abc1234" } = {}) {
  const parts = [entry("pax_global_header", pax("comment=0000000000000000000000000000000000000000"), "g"), entry(`${top}/`, Buffer.alloc(0), "5")];
  for (const [path, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const full = `${top}/${path}`;
    const cut = full.lastIndexOf("/", 155);
    if (Buffer.byteLength(full) <= 100) parts.push(entry(full, data));
    else if (cut > 0 && Buffer.byteLength(full) - cut - 1 <= 100) parts.push(entry(full.slice(cut + 1), data, "0", { prefix: full.slice(0, cut) }));
    else {
      parts.push(entry("pax_header", pax(`path=${full}`), "x"));
      parts.push(entry(full.slice(0, 99), data));
    }
  }
  parts.push(entry(`${top}/link-to-main`, Buffer.alloc(0), "2", { link: "app/main.py" }));
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts));
}
