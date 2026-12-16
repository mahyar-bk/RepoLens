const supported = /\.(?:[cm]?[jt]sx?|html|py|css|scss|json)$/i;
function eligible(path, size) {
  return (
    (supported.test(path) || !!languageOf(path)) &&
    !/(^|\/)(?:\.git|\.next|node_modules|\.gradle|\.idea|\.dart_tool|target|obj|Pods|coverage|vendor|dist|build|\.venv|__pycache__|package-lock\.json|.*\.min\.js)(\/|$)/.test(
      path,
    ) &&
    size <= 220000
  );
}
function parseFile(path, code) {
  const ext = path.split(".").pop().toLowerCase();
  const language =
    languageOf(path) ||
    (ext === "html"
      ? "HTML"
      : ext === "py"
        ? "Python"
        : ext === "json"
          ? "JSON"
          : ext.endsWith("css")
            ? "CSS"
            : ext.includes("t")
              ? "TypeScript"
              : "JavaScript");
  const f = {
    path,
    code,
    language,
    refs: [],
    symbols: [],
    deps: [],
    users: [],
    lines: code.trimEnd().split("\n").length,
    complexity: 1,
  };
  if (languageOf(path)) inspectNative(f);
  else if (language === "HTML") {
    for (const m of code.matchAll(
      /<(?:script|link)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']+)/gi,
    ))
      f.refs.push(m[1].split(/[?#]/)[0]);
  } else if (language === "Python") {
    for (const m of code.matchAll(
      /^\s*(?:from\s+([\w.]+)\s+import\s+(\w+)|import\s+([\w.]+))/gm,
    )) {
      const p = m[1] || m[3],
        dots = p.match(/^\.+/)?.[0].length || 0;
      const name =
        (dots ? "../".repeat(dots - 1) : "/") +
        p.slice(dots).replaceAll(".", "/");
      f.refs.push(name || ".");
      if (m[2]) f.refs.push((name ? name + "/" : "") + m[2]);
    }
    for (const m of code.matchAll(/^[ \t]*(?:async )?(?:def|class) (\w+)/gm))
      f.symbols.push({
        name: m[1],
        line: code.slice(0, m.index).split("\n").length,
      });
    f.complexity +=
      code.match(/\b(?:if|elif|for|while|and|or|except)\b/g)?.length || 0;
  } else if (language === "CSS") {
    for (const m of code.matchAll(/@(?:import|use)\s+["']([^"']+)/g))
      f.refs.push(m[1]);
  } else if (language !== "JSON") {
    try {
      const ast = BabelParser.parse(code, {
        sourceType: "unambiguous",
        plugins: [
          "decorators-legacy",
          ...(language === "TypeScript" ? ["typescript"] : []),
          ...(/tsx?$/.test(ext) && !ext.endsWith("x") ? [] : ["jsx"]),
        ],
      });
      const stack = [ast.program];
      while (stack.length) {
        const n = stack.pop();
        if (n.source?.type === "StringLiteral") f.refs.push(n.source.value);
        if (
          n.type === "CallExpression" &&
          (n.callee.type === "Import" || n.callee.name === "require") &&
          n.arguments[0]?.type === "StringLiteral"
        )
          f.refs.push(n.arguments[0].value);
        if (
          /^(IfStatement|WhileStatement|DoWhileStatement|For.*Statement|CatchClause|SwitchCase|ConditionalExpression|LogicalExpression)$/.test(
            n.type,
          )
        )
          f.complexity++;
        const name = /^(FunctionDeclaration|ClassDeclaration)$/.test(n.type)
          ? n.id?.name
          : /Method$/.test(n.type)
            ? n.key?.name
            : /FunctionExpression$/.test(n.init?.type)
              ? n.id?.name
              : null;
        if (name) f.symbols.push({ name, line: n.loc.start.line });
        for (const child of Object.values(n)) {
          if (Array.isArray(child)) {
            for (const item of child) if (item?.type) stack.push(item);
          } else if (child?.type) stack.push(child);
        }
      }
      f.symbols.sort((a, b) => a.line - b.line);
    } catch {
      f.failed = true;
    }
  }
  return f;
}
// Breadth-first traversal preserves a shortest resolved import path even with cycles.
function importPath(graph, target) {
  const parent = new Map([[graph.entry.id, null]]);
  const queue = [graph.entry.id];
  for (const id of queue) {
    if (id === target) {
      const result = [];
      for (let cur = id; cur !== null; cur = parent.get(cur))
        result.unshift(graph.files[cur]);
      return result;
    }
    for (const dep of graph.files[id].deps) {
      if (!parent.has(dep)) {
        parent.set(dep, id);
        queue.push(dep);
      }
    }
  }
  return [];
}
function analyze(sources, assetPaths = []) {
  const files = sources.map(({ path, code }, id) => ({
    ...parseFile(path, code),
    id,
    name: path.split("/").pop(),
  }));
  const paths = new Map(files.map((f) => [f.path, f]));
  for (const f of files) {
    for (const ref of new Set(f.refs)) {
      if (
        !ref.startsWith(".") &&
        !ref.startsWith("@/") &&
        !["Python", "CSS", "HTML"].includes(f.language)
      )
        continue;
      const parts = ref.startsWith("/")
        ? []
        : ref.startsWith("@/")
          ? ["src"]
          : f.path.split("/").slice(0, -1);
      for (const p of ref.replace(/^@\//, "").split("/"))
        if (p === "..") parts.pop();
        else if (p && p !== ".") parts.push(p);
      const base = parts.join("/"),
        candidates = [
          base,
          base.replace(/\.m?jsx?$/, ".ts"),
          base.replace(/\.jsx?$/, ".tsx"),
        ];
      for (const ext of [
        "ts",
        "tsx",
        "js",
        "jsx",
        "mjs",
        "cjs",
        "mts",
        "cts",
        "py",
        "json",
        "css",
        "scss",
      ])
        candidates.push(base + "." + ext, base + "/index." + ext);
      candidates.push(base + "/__init__.py");
      const dest = candidates.map((p) => paths.get(p)).find(Boolean);
      if (dest && dest !== f && !f.deps.includes(dest.id)) {
        f.deps.push(dest.id);
        dest.users.push(f.id);
      }
    }
    f.degree = () => f.deps.length + f.users.length;
  }
  const types = linkLanguages(files, paths);
  const android = analyzeAndroid(files, paths, types, assetPaths);
  for (const f of files) {
    delete f.mask;
    delete f.text;
  }
  const rank = (f) =>
    f.deps.length * 2 +
    Math.min(3, f.users.length) +
    (/^(server|app|main|index|program)\.(?:[jt]sx?|html|py|dart|go|rs|c|cpp|swift|java|kt|php|cs)$/i.test(
      f.name,
    )
      ? 25
      : 0);
  const flutterMain = paths.has("pubspec.yaml") && paths.get("lib/main.dart");
  const entry =
    flutterMain ||
    android?.launcher ||
    android?.manifests[0] ||
    files.slice().sort((a, b) => rank(b) - rank(a))[0];
  const groups = new Map();
  for (const f of files) {
    if (f === entry) continue;
    const parts = f.path.split("/");
    parts.pop();
    if (parts[0] === "src") parts.shift();
    const key = flutterMain
      ? parts[0] === "lib"
        ? parts[1] || "lib"
        : parts[0] || "root"
      : android
        ? androidGroup(f)
        : parts[0] || "root";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }
  const modules = Array.from(groups, ([name, items]) => ({ name, items }));
  if (android && !flutterMain) {
    const order = [
      "Components",
      "Source",
      "Layouts",
      "Drawables",
      "Resources",
      "Build",
      "Tests",
    ];
    modules.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  }
  if (modules.length > 10) {
    modules.sort((a, b) => b.items.length - a.items.length);
    modules.push({
      name: "Other folders",
      items: modules.splice(9).flatMap((m) => m.items),
    });
  }
  modules.forEach((g, i) => {
    g.items.forEach((f) => (f.group = i));
    g.id = i;
  });
  return {
    files,
    android,
    entry,
    modules,
    edges: files.reduce((s, f) => s + f.deps.length, 0),
  };
}
// Synthetic fixture. The same parser and resolver run on demo and imported sources.
function demo() {
  const groups = {
    routes:
      "auth users posts teams billing search health comments settings media sessions admin",
    controllers:
      "auth users posts teams billing search health comments settings media sessions admin events profile",
    services:
      "auth users posts teams billing search health comments settings media sessions admin events profile mail cache tokens audit",
    models:
      "user post team plan asset session event role comment invoice profile token",
    utils:
      "dates strings logger errors validate crypto pagination format query urls files",
    middleware:
      "auth cors errors rateLimit logger session cache headers validate",
  };
  const sources = [],
    names = Object.keys(groups);
  const paths = names.map((g) =>
    groups[g]
      .split(" ")
      .map((name, i) => g + "/" + name + (i % 5 === 3 ? ".js" : ".ts")),
  );
  function add(path, refs, checks = 0) {
    const name = path.split("/").pop().split(".")[0];
    const imports = refs
      .map(
        (p, i) =>
          "import fn" +
          i +
          " from '" +
          (path.includes("/") ? "../" : "./") +
          p.slice(0, -3) +
          "'",
      )
      .join("\n");
    sources.push({
      path: "src/" + path,
      code:
        imports +
        "\n\nexport default function " +
        name +
        "(request) {\n  if (!request) return null\n" +
        Array.from(
          { length: checks },
          (_, j) => "  if (request.field" + j + " === null) return null\n",
        ).join("") +
        refs
          .map((_, i) => "  const result" + i + " = fn" + i + "(request)")
          .join("\n") +
        "\n  return request\n}\n",
    });
  }
  add(
    "server.ts",
    paths.map((p) => p[0]),
  );
  paths.forEach((set, i) =>
    set.forEach((p, j) => {
      const refs =
        i < 3
          ? [paths[i + 1][j % paths[i + 1].length]]
          : i === 4
            ? []
            : [paths[4][j % 5]];
      if (j && j % 3 !== 0) refs.push(set[0]);
      if (i !== 4 && j % 2 === 0) refs.push(paths[4][2]);
      if (i === 0 && j % 2 === 1) refs.push(paths[5][0]);
      add(p, [...new Set(refs)], (i + j) % 11 === 0 ? 11 : j % 4 === 0 ? 4 : 0);
    }),
  );
  return sources;
}
