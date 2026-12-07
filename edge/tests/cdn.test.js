// SEAM-AMPLIFY-1: libraries a page loads from a CDN are checked like the packages of a lock file: known
// security problems and support dates, as findings whose place is the page. No Fix this for them (Seam
// edits lock files, not pages); a cdnjs library Seam cannot match is said, never guessed.

import assert from "node:assert/strict";
import { test } from "node:test";
import { cdnLibraries, cdnNotes, CDN_PAGES } from "../src/scan.js";
import { connect, makeApp, runScans, setUp } from "./madeuphost.mjs";

const SITE = `<!doctype html><html><head>
<link href="https://cdn.jsdelivr.net/npm/tailwindcss@2.2.19/dist/tailwind.min.css" rel="stylesheet">
<link href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.0.0/css/all.min.css" rel="stylesheet">
<script src="https://cdn.jsdelivr.net/npm/lodash@4.17.11/lodash.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/twitter-bootstrap/3.3.7/js/bootstrap.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/some-widget/1.0.0/widget.js"></script>
<script src="https://cdn.jsdelivr.net/npm/lodash@4.17.11/lodash.min.js"></script>
<link href="https://fonts.googleapis.com/css2?family=Poppins" rel="stylesheet">
</head></html>`;

test("the libraries of a page: jsDelivr and unpkg by their npm name, cdnjs only where its name is matched, each once", () => {
  assert.deepEqual(cdnLibraries(SITE), [
    { name: "tailwindcss", version: "2.2.19", npm: "tailwindcss" },
    { name: "@fortawesome/fontawesome-free", version: "6.0.0", npm: "@fortawesome/fontawesome-free" },
    { name: "lodash", version: "4.17.11", npm: "lodash" },
    { name: "twitter-bootstrap", version: "3.3.7", npm: "bootstrap" },
    { name: "some-widget", version: "1.0.0", npm: "" },
  ]);
  assert.deepEqual(cdnLibraries('<script src="https://unpkg.com/react@16.8.0/umd/react.production.min.js"></script>'), [{ name: "react", version: "16.8.0", npm: "react" }]);
  assert.deepEqual(cdnLibraries('<script src="https://cdn.jsdelivr.net/npm/lodash/lodash.min.js"></script>'), []); // no version: nothing to check
  const notes = cdnNotes("public/index.html", cdnLibraries(SITE));
  assert.equal(notes.length, 2);
  assert.match(notes[0], /^public\/index\.html loads 4 libraries from a CDN \(tailwindcss 2\.2\.19, @fortawesome\/fontawesome-free 6\.0\.0, lodash 4\.17\.11, twitter-bootstrap 3\.3\.7\); Seam checks them like the packages of a lock file\.$/);
  assert.match(notes[1], /cannot match to a package \(some-widget 1\.0\.0\), so check their versions by hand\.$/);
});

async function site(files, sbom = null) {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name === "ada/shop");
  const repo = w.host.repo("ada/shop");
  if (sbom === null) repo.sbom = null;
  Object.assign(repo.files, files);
  await connect(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  await runScans(w);
  const findings = w.p.storage.all("SELECT * FROM finding WHERE system_id = ? AND gone IS NULL ORDER BY rank DESC, key", system.id);
  return { w, system, findings, said: JSON.parse(w.p.storage.one("SELECT said FROM scan WHERE system_id = ?", system.id).said).join(" ") };
}

test("a static site with no lock file: its CDN libraries are checked, known problems and support dates, at their page; break: without the page nothing is found", async () => {
  const { w, system, findings, said } = await site({ "public/index.html": SITE });
  const at = findings.map((one) => [one.title, one.place]);
  assert.ok(at.some(([title, place]) => title === "Prototype Pollution in lodash" && place === "public/index.html"), JSON.stringify(at));
  assert.ok(at.some(([title, place]) => /2\.2 no longer gets security fixes$/i.test(title) && place === "public/index.html"), "Tailwind CSS 2.2 is past its support");
  assert.ok(at.some(([title, place]) => /^Bootstrap 3 no longer gets security fixes$/i.test(title) && place === "public/index.html"), JSON.stringify(at));
  assert.ok(said.includes("Seam checks them like the packages of a lock file."));
  assert.ok(said.includes("some-widget 1.0.0"));
  // Seam edits lock files, not pages: no Fix this for a library of a page
  const home = (await w.ada.get(`/systems/${system.id}/`)).text;
  for (const one of findings) assert.ok(!home.includes(`/findings/${one.id}/fix`), one.title);
  assert.ok(home.includes("Open an issue"));
  const bare = await site({});
  assert.equal(bare.findings.length, 0);
  assert.ok(bare.said.includes("could not check the packages this system is built from"));
});

test("with the host's own list, the pages are read too, and their libraries join the rest; one package in both is one", async () => {
  const { findings } = await site({ "index.html": '<link href="https://unpkg.com/tailwindcss@2.2.19/dist/tailwind.min.css"><script src="https://unpkg.com/lodash@4.17.11/lodash.js"></script>' }, "default");
  const at = findings.map((one) => [one.title, one.place]);
  assert.ok(at.some(([title, place]) => /2\.2 no longer gets security fixes$/i.test(title) && place === "index.html"), JSON.stringify(at));
  // lodash 4.17.11 is in the host's list too: one package, kept once, at its first place
  assert.equal(at.filter(([title]) => title === "Prototype Pollution in lodash").length, 2); // its two problems, not four
});

test("only the pages of CDN_PAGES are read", () => {
  assert.deepEqual([...CDN_PAGES], ["index.html", "public/index.html"]);
});
