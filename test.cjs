const fs = require("node:fs"),
  vm = require("node:vm"),
  test = require("node:test"),
  assert = require("node:assert/strict");
const context = vm.createContext({});
for (const f of [
  "vendor/parser.js",
  "languages.js",
  "android.js",
  "analyze.js",
])
  vm.runInContext(fs.readFileSync(__dirname + "/" + f, "utf8"), context);
const { analyze, demo, importPath } = context;

test("sample is parsed, not a stored graph", () => {
  const db = analyze(demo());
  assert.equal(db.entry.name, "server.ts");
  assert.equal(db.edges, 158);
  assert.equal(db.files.filter((f) => f.failed).length, 0);
});
test("TS symbols, cycles, directory resolution and shortest paths", () => {
  const db = analyze([
    {
      path: "main.ts",
      code: "import './lib';import './a.js'; const start = () => true",
    },
    { path: "lib/index.ts", code: "export * from '../a'" },
    { path: "a.ts", code: "require('./main')" },
  ]);
  assert.equal(db.edges, 4);
  assert.equal(db.entry.symbols[0].name, "start");
  assert.equal(importPath(db, 2).length, 2);
});
test("handles Python, HTML and CSS references", () => {
  const db = analyze([
    { path: "app.py", code: "from .util import foo" },
    { path: "util.py", code: "def foo(): pass" },
    { path: "index.html", code: '<link href="main.css">' },
    { path: "main.css", code: '@import "theme.css"' },
    { path: "theme.css", code: "" },
  ]);
  assert.equal(db.edges, 3);
});
test("syntax errors are isolated", () => {
  const db = analyze([
    { path: "x.ts", code: "function @" },
    { path: "main.js", code: "import './x'" },
  ]);
  assert.equal(db.files[0].failed, true);
  assert.equal(db.edges, 1);
});
