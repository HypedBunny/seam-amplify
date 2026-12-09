// tree-sitter in Node (SEAM-LEARN-1, slice 2, design D1): `web-tree-sitter` loaded once, each grammar
// loaded once (the WASM files of edge/grammars/, whose sums edge/tests/learn.test.js checks), and one
// call to parse a file by its extension. Nothing here throws on a bad file: a file that cannot be read
// gives `null`, and a file with a syntax error still gives the tree of what the parser could read, with
// `broken` set, so that the caller counts it and goes on.
//
// The grammar files are named by literal paths on purpose: the deploy tool of Amplify packs the files
// that the server loads, and it sees a file read with `fs` only when the path is a literal joined onto
// `import.meta.url` (its README, "Dependency tracing"). Do not build these paths in a loop.

import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// The library is loaded from its CommonJS build by a literal path. The deploy tool's dependency trace (nft) cannot
// read the library's ES module build (it fails the build: "Failed to parse ... as script"), and it picks that build
// for any import or require by name. A literal path to the `.cjs` file is traced as a file, and a literal path to the
// library's own `web-tree-sitter.wasm` packs that file too. Checked with the deploy tool itself (STATUS.md, SEAM-LEARN-1 slice 2).
const require = createRequire(import.meta.url);
const LIBRARY = fileURLToPath(new URL("../../node_modules/web-tree-sitter/web-tree-sitter.cjs", import.meta.url));
const LIBRARY_WASM = fileURLToPath(new URL("../../node_modules/web-tree-sitter/web-tree-sitter.wasm", import.meta.url)); // named here so that the trace packs it; the library finds it by a path that the trace cannot see

const GRAMMAR_FILES = {
  python: new URL("../grammars/tree-sitter-python.wasm", import.meta.url),
  javascript: new URL("../grammars/tree-sitter-javascript.wasm", import.meta.url),
  typescript: new URL("../grammars/tree-sitter-typescript.wasm", import.meta.url),
  tsx: new URL("../grammars/tree-sitter-tsx.wasm", import.meta.url),
  php: new URL("../grammars/tree-sitter-php.wasm", import.meta.url),
};

// The language of a file, by its extension; null for any other file.
export const LANGUAGES = Object.freeze({
  ".py": "python",
  ".js": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".jsx": "javascript",
  ".ts": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".tsx": "tsx",
  ".php": "php",
});
export const languageOf = (path) => LANGUAGES[path.slice(path.lastIndexOf(".")).toLowerCase()] ?? null;

let library = null; // the promise of { Parser, Language, parser }
const grammars = new Map(); // language name -> promise of a Language

function load() {
  library ??= (async () => {
    const { Parser, Language } = require(LIBRARY);
    await Parser.init({ locateFile: () => LIBRARY_WASM });
    return { Parser, Language, parser: new Parser() };
  })();
  return library;
}

// Forget what was loaded: for tests that count loads.
export function reset() {
  library = null;
  grammars.clear();
}
export const loaded = () => ({ library: library !== null, grammars: [...grammars.keys()].sort() });

async function grammar(name) {
  const { Language } = await load();
  if (!grammars.has(name)) grammars.set(name, readFile(GRAMMAR_FILES[name]).then((bytes) => Language.load(bytes)));
  return grammars.get(name);
}

// Parse `source` (a string) as the file `path`, call `use(rootNode)` while the tree is alive, and free the tree.
// Returns { value, broken } or null (no grammar for the extension, or the parser failed). `use` may throw: then null.
export async function parseFile(path, source, use) {
  const name = languageOf(path);
  if (name === null) return null;
  let tree = null;
  try {
    const { parser } = await load();
    parser.setLanguage(await grammar(name));
    tree = parser.parse(source);
    if (tree === null) return null;
    return { value: use(tree.rootNode), broken: tree.rootNode.hasError };
  } catch {
    return null;
  } finally {
    tree?.delete();
  }
}
