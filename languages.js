// Static source adapters. Keep text offsets intact for jumping to declarations.
const adapters = {
  java: "Java",
  kt: "Kotlin",
  kts: "Kotlin Script",
  gradle: "Gradle",
  xml: "XML",
  c: "C",
  h: "C",
  cc: "C++",
  cpp: "C++",
  cxx: "C++",
  hpp: "C++",
  hxx: "C++",
  hh: "C++",
  ipp: "C++",
  inl: "C++",
  rs: "Rust",
  go: "Go",
  cs: "C#",
  php: "PHP",
  phtml: "PHP",
  dart: "Dart",
  swift: "Swift",
  proto: "Protobuf",
};
function languageOf(path) {
  const name = path.split("/").pop();
  if (
    name === "go.mod" ||
    name === "pubspec.yaml" ||
    name === "libs.versions.toml"
  )
    return "Project config";
  if (/\b(?:settings|build)\.gradle\.kts$/.test(name)) return "Gradle Kotlin";
  if (name.endsWith(".C") || name.endsWith(".H")) return "C++";
  if (!name.includes(".")) return;
  const ext = name.split(".").pop().toLowerCase();
  return Object.hasOwn(adapters, ext) ? adapters[ext] : undefined;
}
function cleanSource(code, strings) {
  return code.replace(
    /"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60[^\x60]*\x60|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g,
    (s) => (s.startsWith("/") || strings ? s.replace(/[^\n]/g, " ") : s),
  );
}
function inspectNative(f) {
  const lang = f.language;
  f.text =
    lang === "XML"
      ? f.code.replace(/<!--[\s\S]*?-->/g, (s) => s.replace(/[^\n]/g, " "))
      : cleanSource(f.code, false);
  f.mask = lang === "XML" ? f.text : cleanSource(f.text, true);
  f.pkg = (
    f.mask.match(
      lang === "PHP"
        ? /\bnamespace\s+([\w\\]+)/
        : /\b(?:package|namespace)\s+([\w.]+)/,
    )?.[1] || ""
  ).replaceAll("\\", ".");
  if (
    lang === "XML" &&
    !/(?:^|\/)res\//.test(f.path) &&
    f.name !== "AndroidManifest.xml"
  ) {
    let line = 0;
    for (const row of f.text.split("\n")) {
      line++;
      for (const m of row.matchAll(/\b(?:id|name)\s*=\s*["']([^"']+)/g))
        f.symbols.push({ name: m[1], line });
      for (const m of row.matchAll(
        /\b(?:href|src|schemaLocation)\s*=\s*["']([^"'#]+\.xml)/g,
      ))
        f.refs.push("./" + m[1]);
    }
  }
  if (lang === "Protobuf")
    f.pkg = f.text.match(/java_package\s*=\s*"([\w.]+)/)?.[1] || f.pkg;
  f.types = [];
  if (["XML", "Project config"].includes(lang)) return;
  f.complexity += (
    f.mask.match(
      /\b(?:if|for|while|catch|case|when|match|guard|except)\b|&&|\|\|/g,
    ) || []
  ).length;
  const typed =
    /\b(?:class|interface|record|struct|trait|protocol|enum|object|union|message|service|typealias|type)\s+([A-Za-z_]\w*)/g;
  const fn =
    /\b(?:fun|func|fn|function)\s+(?:\([^)]*\)\s*|<[^>]+>\s*)?(?:\w+\.)?([A-Za-z_]\w*)\s*(?:<[^>]+>)?\s*\(/g;
  const method =
    /(?:^|[;{}])\s*(?:[\w.$<>?,:[\]*&]+\s+)+(\w+)\s*\([^;{}]*\)\s*(?:throws\s+[\w., ]+)?(?:const\s*)?(?:\{|=>|;)/g;
  const regular = ["C", "C++", "C#", "Java", "Dart"].includes(lang);
  let line = 0;
  for (const row of f.mask.split("\n")) {
    line++;
    for (const m of row.matchAll(typed)) {
      if (m[1] === "class" || m[1] === "struct") continue;
      f.types.push(m[1]);
      f.symbols.push({ name: m[1], line });
    }
    for (const re of regular ? [fn, method] : [fn])
      for (const m of row.matchAll(re)) {
        if (
          /^(?:if|for|switch|while|catch|return|new|when)$/.test(m[1]) ||
          /\b(?:return|new|throw)\s/.test(m[0])
        )
          continue;
        if (f.symbols.at(-1)?.line !== line || f.symbols.at(-1)?.name !== m[1])
          f.symbols.push({ name: m[1], line });
      }
  }
}
function connect(from, to, reason) {
  if (!to || to === from) return;
  if (!from.deps.includes(to.id)) {
    from.deps.push(to.id);
    to.users.push(from.id);
  }
  const reasons = ((from.reasons ??= {})[to.id] ??= []);
  if (reason && !reasons.includes(reason)) reasons.push(reason);
}
function resolveRelative(path, ref) {
  const parts = ref.startsWith("/") ? [] : path.split("/").slice(0, -1);
  for (const p of ref.split("/"))
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  return parts.join("/");
}
function addTo(index, key, value) {
  if (!index.has(key)) index.set(key, new Set());
  index.get(key).add(value);
}
function linkLanguages(files, paths) {
  const types = new Map(),
    goDirs = new Map(),
    config = [];
  const family = (f) =>
    ["Java", "Kotlin", "Kotlin Script", "Protobuf"].includes(f.language)
      ? "JVM"
      : f.language;
  const qualify = (pkg, name) => (pkg ? pkg + "." + name : name);
  for (const f of files) {
    if (f.language === "Project config") config.push(f);
    if (f.language === "Go")
      addTo(goDirs, f.path.split("/").slice(0, -1).join("/"), f);
    if (!f.types) continue;
    const names = [...f.types];
    if (["Kotlin", "Kotlin Script", "Swift"].includes(f.language))
      names.push(...f.symbols.map((s) => s.name));
    for (const name of names)
      addTo(types, family(f) + ":" + qualify(f.pkg, name), f);
  }
  const lookup = (f, name) => types.get(family(f) + ":" + name);
  const unique = (ref, lang) => {
    const found = files.filter(
      (g) =>
        (!lang || g.language === lang) &&
        (g.path === ref || g.path.endsWith("/" + ref)),
    );
    return found.length === 1 ? found[0] : null;
  };
  for (const f of files) {
    if (!f.text) continue;
    const { text, mask, path, language: lang } = f;
    const rel = (r) => paths.get(resolveRelative(path, r));
    const link = (target, reason) => connect(f, target, reason);
    if (["JVM", "Swift", "C#", "PHP", "Go"].includes(family(f))) {
      const scopes = new Set([f.pkg]);
      const tokens = new Set(mask.match(/\b[a-zA-Z_]\w*\b/g) || []);
      const imports =
        lang === "PHP"
          ? /\buse\s+([\w\\]+)(?:\s+as\s+\w+)?\s*;/g
          : lang === "C#"
            ? /\busing\s+(?:static\s+)?(?:\w+\s*=\s*)?([\w.]+)\s*;/g
            : /\bimport\s+(?:static\s+)?([\w.]+(?:\*)?)/g;
      if (lang !== "Go")
        for (const m of mask.matchAll(imports)) {
          const key = m[1].replaceAll("\\", ".");
          if (key.endsWith(".*") || lang === "C#")
            scopes.add(key.replace(/\.\*$/, ""));
          let name = key;
          while (name) {
            const found = lookup(f, name);
            if (found) {
              for (const dest of found) link(dest, "Import");
              break;
            }
            name = name.includes(".")
              ? name.slice(0, name.lastIndexOf("."))
              : "";
          }
        }
      for (const token of tokens)
        for (const scope of scopes) {
          const found = lookup(f, qualify(scope, token));
          if (found?.size === 1) {
            const dest = [...found][0];
            if (
              lang !== "Go" ||
              dest.path.split("/").slice(0, -1).join("/") ===
                path.split("/").slice(0, -1).join("/")
            )
              link(dest, "Symbol · " + token);
          }
        }
      for (const m of mask.matchAll(/\b(?:\w+\.)+[A-Z]\w*/g))
        for (const d of lookup(f, m[0]) || []) link(d, "Qualified type");
    }
    if (lang === "C" || lang === "C++") {
      for (const m of text.matchAll(/^\s*#\s*include\s*["<]([^">]+)[">]/gm))
        link(rel(m[1]) || unique(m[1]), "Include");
    }
    if (lang === "PHP") {
      for (const m of text.matchAll(
        /\b(?:require|include)(?:_once)?\s*\(?\s*(?:__DIR__\s*\.\s*)?["']([^"']+)/g,
      ))
        link(rel(m[1].replace(/^\//, "")), "Include");
    }
    if (lang === "Dart") {
      for (const m of text.matchAll(
        /\b(?:import|export|part(?:\s+of)?)\s+["']([^"']+)/g,
      )) {
        const spec = m[1],
          pkg = spec.match(/^package:([^/]+)\/(.+)/);
        if (!pkg) link(rel(spec), "Dart directive");
        else
          for (const meta of config)
            if (
              meta.name === "pubspec.yaml" &&
              meta.code.match(/^name:\s*['"]?([\w-]+)/m)?.[1] === pkg[1]
            )
              link(
                paths.get(resolveRelative(meta.path, "lib/" + pkg[2])),
                "Package import",
              );
      }
    }
    if (lang === "Go") {
      for (const block of text.matchAll(/\bimport\s+(\([^)]*\)|[^\n;]+)/g))
        for (const m of block[1].matchAll(/["\x60]([^"\x60]+)["\x60]/g)) {
          for (const meta of config) {
            const mod =
              meta.name === "go.mod" &&
              meta.code.match(/^module\s+(\S+)/m)?.[1];
            if (!mod || !(m[1] === mod || m[1].startsWith(mod + "/"))) continue;
            const dir = resolveRelative(
              meta.path,
              m[1].slice(mod.length).replace(/^\//, ""),
            );
            for (const d of goDirs.get(dir) || [])
              if (!d.name.endsWith("_test.go")) link(d, "Go package");
          }
        }
    }
    if (lang === "Rust") {
      const stem = f.name.slice(0, -3),
        base = ["lib", "main", "mod"].includes(stem) ? "" : stem + "/";
      const root = path.includes("/src/")
        ? path.slice(0, path.lastIndexOf("/src/") + 5)
        : path.startsWith("src/")
          ? "src/"
          : "";
      for (const m of mask.matchAll(/\b(mod|use)\s+([\w:]+)/g)) {
        const parts = m[2].split("::");
        let prefix = base;
        if (parts[0] === "crate") {
          prefix = "/" + root;
          parts.shift();
        } else if (parts[0] === "self") parts.shift();
        else
          while (parts[0] === "super") {
            prefix = prefix === base && base ? "" : prefix + "../";
            parts.shift();
          }
        while (parts.length) {
          const p = prefix + parts.join("/");
          const dest = rel(p + ".rs") || rel(p + "/mod.rs");
          if (dest) {
            link(dest, "Rust " + m[1]);
            break;
          }
          parts.pop();
        }
      }
    }
    if (lang === "Protobuf")
      for (const m of text.matchAll(/\bimport\s+(?:public\s+)?"([^"]+)"/g))
        link(rel(m[1]) || unique(m[1], "Protobuf"), "Proto import");
  }
  return types;
}
