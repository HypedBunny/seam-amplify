// Condensed graphs of made-up repositories, built as the learn steps build them (extract, layers, condense), with no database and no host.
// Used by the tests of Learn's links, of Nova's prompt and of the model page.

import { classify, extractFile } from "../src/extract.js";
import { buildGraph, condense } from "../src/graph.js";

export async function graphOf(repository, files, findings = []) {
  const list = [];
  for (const [path, data] of Object.entries(files)) {
    const how = classify(path);
    if (!how.use) continue;
    const read = await extractFile(path, Buffer.isBuffer(data) ? data.toString("utf8") : data);
    if (read?.facts) list.push({ path, kind: how.use, facts: read.facts });
  }
  return condense(buildGraph({ repository, sha: "abc1234", files: list, findings }));
}
