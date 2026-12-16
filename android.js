// Android project model. Never run Gradle or inflate untrusted XML.
function moduleRoot(path) {
  const m = path.match(/^(.*?)(?:src\/[^/]+\/|res\/|AndroidManifest\.xml$)/);
  return m ? m[1] : path.slice(0, path.lastIndexOf("/") + 1);
}
function androidGroup(f) {
  if (/\/(?:androidTest|test|testFixtures)\//.test(f.path)) return "Tests";
  if (f.name === "AndroidManifest.xml") return "Components";
  if (f.language.startsWith("Gradle") || f.language === "Project config")
    return "Build";
  const res = f.path.match(/(?:^|\/)res\/(\w+)/)?.[1];
  if (res)
    return (
      {
        layout: "Layouts",
        drawable: "Drawables",
        mipmap: "Drawables",
        values: "Resources",
        navigation: "Resources",
      }[res] || "Resources"
    );
  if (f.component) return "Components";
  if (f.language === "Protobuf") return "Source";
  if (f.pkg) return "Source";
  return "Source";
}
function analyzeAndroid(files, paths, types, assetPaths) {
  const manifests = files.filter((f) => f.name === "AndroidManifest.xml");
  if (!manifests.length) return null;
  const resources = new Map(),
    assets = new Map(),
    bindings = new Map(),
    namespaces = new Map();
  const components = [],
    permissions = new Set(),
    sdk = [],
    modules = [],
    libraries = new Set();
  const composables = [];
  let launcher;
  const attr = (s, key) =>
    s.match(
      new RegExp(
        "(?:^|\\s)(?:android:)?" + key + '\\s*=\\s*["\\x27]([^"\\x27]+)',
      ),
    )?.[1];
  const resourcePath =
    /(?:^|\/)res\/(\w+)(?:-[^/]+)?\/([^/]+?)(?:\.9)?\.[^.]+$/;
  for (const path of assetPaths) {
    const m = path.match(resourcePath);
    if (m) addTo(assets, m[1] + "/" + m[2], path);
  }
  for (const f of files) {
    f.root = moduleRoot(f.path);
    if (/^build\.gradle(?:\.kts)?$/.test(f.name)) {
      const ns = f.text.match(
        /\b(?:namespace|applicationId)\s*(?:=|\()?\s*["']([\w.]+)/,
      )?.[1];
      if (ns) namespaces.set(f.root, ns);
      const versions = [
        ...f.text.matchAll(
          /\b(min|target|compile)Sdk(?:Version)?\s*(?:=|\()?\s*(\d+)/g,
        ),
      ].map((m) => m[1] + " " + m[2]);
      if (versions.length) sdk.push(versions.join(" · "));
      modules.push(f);
      for (const m of f.text.matchAll(
        /\b(?:api|implementation|compileOnly|runtimeOnly|kapt|ksp)\s*(?:\(\s*)?(?:["']([\w.-]+:[\w.-]+)(?::[^"']*)?["']|(libs\.[\w.]+))/g,
      ))
        libraries.add(m[1] || m[2]);
    }
    if (f.language !== "XML") continue;
    const m = f.path.match(resourcePath);
    if (!m) continue;
    if (m[1] !== "values") addTo(resources, m[1] + "/" + m[2], f);
    if (m[1] === "layout")
      addTo(
        bindings,
        m[2]
          .split("_")
          .map((s) => s.slice(0, 1).toUpperCase() + s.slice(1))
          .join("") + "Binding",
        f,
      );
    let line = 1,
      previous = 0;
    for (const match of f.text.matchAll(/<([\w.-]+)\b[^>]*>/g)) {
      line += f.text.slice(previous, match.index).split("\n").length - 1;
      previous = match.index;
      const tag = match[1],
        name = attr(match[0], "name"),
        id = attr(match[0], "id")?.match(/^@\+id\/(\w+)/)?.[1];
      if (id) {
        addTo(resources, "id/" + id, f);
        f.symbols.push({ name: "id/" + id, line });
      }
      if (
        m[1] === "values" &&
        name &&
        (tag !== "item" || attr(match[0], "type"))
      ) {
        const kind = (attr(match[0], "type") || tag).replace(
          /^(?:integer|string)-array$/,
          "array",
        );
        const key = kind + "/" + name;
        addTo(resources, key, f);
        addTo(resources, key.replaceAll(".", "_"), f);
        f.symbols.push({ name: key, line });
      }
    }
  }
  const local = (set, root) => {
    const list = [...(set || [])],
      own = list.filter(
        (x) => (typeof x === "string" ? moduleRoot(x) : x.root) === root,
      );
    return own.length ? own : list;
  };
  function resource(f, key, reason) {
    for (const d of local(resources.get(key), f.root))
      connect(f, d, reason || key);
    for (const path of local(assets.get(key), f.root)) {
      f.assets ??= [];
      if (!f.assets.includes(path)) f.assets.push(path);
    }
  }
  function lookup(f, name) {
    if (!name) return;
    const ns = namespaces.get(f.root) || "";
    const full = name.startsWith(".")
      ? ns + name
      : name.includes(".")
        ? name
        : ns + "." + name;
    let found = local(types.get("JVM:" + full), f.root);
    if (!found.length && !ns)
      found = files.filter(
        (d) =>
          d.types?.includes(name.split(".").pop()) &&
          ["Java", "Kotlin"].includes(d.language),
      );
    if (found.length === 1) return found[0];
  }
  for (const manifest of manifests) {
    const pkg = attr(
      manifest.text.match(/<manifest\b[^>]*>/)?.[0] || "",
      "package",
    );
    if (pkg && !namespaces.has(manifest.root))
      namespaces.set(manifest.root, pkg);
    for (const m of manifest.text.matchAll(
      /<uses-permission(?:-sdk-\d+)?\b[^>]*>/g,
    )) {
      const value = attr(m[0], "name");
      if (value) permissions.add(value);
    }
    for (const m of manifest.text.matchAll(
      /<(application|activity-alias|activity|receiver|service|provider)\s+([^>]*?)\s*(\/?)>/g,
    )) {
      const tag = m[1],
        name = attr(m[0], "targetActivity") || attr(m[0], "name");
      if (!name) continue;
      const rest = manifest.text.slice(m.index + m[0].length);
      const body = m[3] ? "" : rest.split("</" + tag + ">")[0];
      const launch =
        tag.startsWith("activity") &&
        /android\.intent\.action\.MAIN/.test(body) &&
        /android\.intent\.category\.(?:LEANBACK_)?LAUNCHER/.test(body);
      const dest = lookup(manifest, name);
      components.push({
        tag,
        name,
        launch,
        id: dest?.id,
        exported: attr(m[0], "exported"),
      });
      manifest.symbols.push({
        name: tag + " " + name,
        line: manifest.text.slice(0, m.index).split("\n").length,
      });
      if (!dest) continue;
      if (launch && !launcher) launcher = dest;
      dest.component = launch ? "Launcher" : tag;
      connect(manifest, dest, launch ? "Launcher" : tag);
      if (tag !== "application")
        for (const ref of body.matchAll(/@(\w+\/[\w.]+)/g))
          resource(dest, ref[1], "Manifest metadata");
    }
  }
  for (const f of files) {
    if (f.language === "XML") {
      for (const m of f.text.matchAll(/[@?](\w+\/[\w.]+)/g)) resource(f, m[1]);
      for (const m of f.text.matchAll(
        /<(?:fragment|activity|dialog|view|variable|import)\b[^>]*>/g,
      ))
        connect(
          f,
          lookup(
            f,
            attr(m[0], "name") || attr(m[0], "class") || attr(m[0], "type"),
          ),
          "XML class",
        );
      for (const m of f.text.matchAll(/<([\w]+(?:\.[\w]+)+)\b/g))
        connect(f, lookup(f, m[1]), "Custom view");
      for (const m of f.text.matchAll(/<style\b[^>]*>/g)) {
        const parent = attr(m[0], "parent");
        if (parent) resource(f, "style/" + parent);
      }
    } else if (["Java", "Kotlin", "Kotlin Script"].includes(f.language)) {
      if (f.language === "Kotlin")
        for (const m of f.mask.matchAll(
          /@Composable\s+(?:(?:private|internal|public|inline|override)\s+)*fun\s+(\w+)/g,
        ))
          composables.push({ id: f.id, name: m[1] });
      for (const m of f.mask.matchAll(/(?<!android\.)\bR\.(\w+)\.(\w+)/g))
        resource(f, m[1] + "/" + m[2], "R." + m[1] + "." + m[2]);
      for (const name of new Set(f.mask.match(/\b[A-Z]\w*Binding\b/g) || []))
        for (const layout of local(bindings.get(name), f.root))
          connect(f, layout, "View Binding · " + name);
      for (const m of f.mask.matchAll(/\b(\w+)(?:\.class\b|::class\b)/g)) {
        const dest =
          lookup(f, m[1]) ||
          files.find((d) => f.deps.includes(d.id) && d.types?.includes(m[1]));
        if (dest?.component) connect(f, dest, "Component reference");
      }
    } else if (f.language.startsWith("Gradle")) {
      if (f.text.includes("libs."))
        connect(
          f,
          files.find((d) => d.name === "libs.versions.toml"),
          "Version catalog",
        );
      for (const m of f.text.matchAll(/["']:(?:[\w-]+:)*[\w-]+["']/g)) {
        const root = m[0].slice(2, -1).replaceAll(":", "/") + "/";
        connect(
          f,
          modules.find((d) => d.root === root),
          "Gradle module",
        );
      }
      if (modules.includes(f))
        for (const d of manifests)
          if (d.root === f.root) connect(f, d, "Manifest");
    }
  }
  return {
    launcher,
    components,
    composables,
    libraries: [...libraries],
    permissions: [...permissions],
    sdk,
    namespaces: [...namespaces.values()],
    manifests,
    assets: new Set(files.flatMap((f) => f.assets || [])).size,
  };
}
