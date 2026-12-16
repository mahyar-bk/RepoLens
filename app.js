const $ = (s) => document.querySelector(s);
const map = $("#map"),
  panel = $("aside"),
  dialog = $("dialog");
let db,
  repo,
  focus = null,
  selected = null,
  view = "map",
  heat = false,
  connections = true,
  labels = false,
  motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let zoom = 1,
  pan = [0, 0],
  bounds = [0, 0, 900, 630],
  sort = "degree";
const btn = (a, i, t = "", cls = "", id = "") =>
  '<button class="' +
  cls +
  '" data-act="' +
  a +
  '" data-id="' +
  id +
  '" title="' +
  t +
  '">' +
  (i ? icon(i, cls === "rail" ? 20 : 17) : "") +
  "</button>";

const metric = (n, label) =>
  "<div><b>" +
  n.toLocaleString("en-US") +
  "</b><small>" +
  label +
  "</small></div>";
const title = (t, action = "hide") =>
  '<div class="row spread"><h2>' +
  esc(t) +
  "</h2>" +
  btn(action, action === "hide" ? "panel" : "close", "Close", "square") +
  "</div>";
const dot = (c) => '<span class="dot" style="background:' + c + '"></span>';
const heading = (t) => "<section><h3>" + t + "</h3>";
const tile = (i, c) =>
  '<span class="tile" style="color:' + c + '">' + icon(i, 16) + "</span>";
const fileRow = (f, full = false) =>
  '<button class="item" data-act="file" data-id="' +
  f.id +
  '">' +
  (full ? tile("file", tint(f)) : icon("file", 16)) +
  '<span class="truncate">' +
  esc(full ? f.path : f.name) +
  '</span><span class="end">' +
  f.degree() +
  "</span></button>";
function reset() {
  zoom = 1;
  pan = [0, 0];
  transform();
}
function transform() {
  const [l, t, w, h] = bounds;
  const pad = map.clientWidth < 600 ? 12 : 48;
  const ratio =
    Math.max(
      w / Math.max(100, map.clientWidth - pad),
      h / Math.max(100, map.clientHeight - 135),
    ) / zoom;
  const W = map.clientWidth * ratio,
    H = map.clientHeight * ratio;
  map.setAttribute(
    "viewBox",
    [
      l + (w - W) / 2 + pan[0],
      t + (h - H) / 2 + pan[1] - ratio * 13,
      W,
      H,
    ].join(" "),
  );
  $("#percent").textContent = Math.round(zoom * 100) + "%";
}
function magnify(factor, x = map.clientWidth / 2, y = map.clientHeight / 2) {
  const r = map.viewBox.baseVal.width / map.clientWidth,
    old = zoom;
  zoom = Math.max(0.25, Math.min(8, zoom * factor));
  pan[0] += (x - map.clientWidth / 2) * r * (1 - old / zoom);
  pan[1] += (y - map.clientHeight / 2 - 13) * r * (1 - old / zoom);
  transform();
}
let portrait = false;
new ResizeObserver(() => {
  const narrow =
    map.clientWidth < 540 && map.clientHeight > map.clientWidth * 1.35;
  if (narrow !== portrait && db) {
    portrait = narrow;
    draw();
  } else transform();
}).observe(map);
map.onwheel = (e) => {
  e.preventDefault();
  magnify(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
};
let drag,
  moved = false;
map.onpointerdown = (e) => {
  moved = false;
  drag = [e.clientX, e.clientY, ...pan];
};
map.onpointermove = (e) => {
  if (!drag || !e.buttons) return;
  const dx = drag[0] - e.clientX,
    dy = drag[1] - e.clientY;
  if (Math.hypot(dx, dy) > 4) moved = true;
  if (moved) {
    map.setPointerCapture(e.pointerId);
    const ratio = map.viewBox.baseVal.width / map.clientWidth;
    pan = [drag[2] + dx * ratio, drag[3] + dy * ratio];
    transform();
  }
};
map.onpointerup = map.onpointercancel = () => (drag = null);
function load(sources, info) {
  if (!sources.length)
    throw Error(
      "No eligible sources. Check file types, excluded folders and the 220 KB file limit.",
    );
  const next = analyze(sources, info.assetPaths);
  db = next;
  repo = info;
  selected = focus = null;
  view = "map";
  heat = false;
  document.body.classList.toggle("collapsed", innerWidth <= 980);
  document.title = info.name + " · RepoLens";
  $("#repo").innerHTML =
    icon(info.local ? "folder" : "git", 19) +
    "<b>" +
    esc(info.name) +
    "</b>" +
    (info.demo ? '<span class="badge">Demo</span>' : "") +
    icon("down", 15);
  reset();
  render();
  dialog.close();
}
function androidInfo() {
  const a = db.android;
  const row = (f, text, label) =>
    '<button class="item" data-act="file" data-id="' +
    f.id +
    '">' +
    tile("file", tint(f)) +
    '<span class="truncate">' +
    esc(text) +
    '</span><span class="end">' +
    esc(label) +
    "</span></button>";
  modal(
    "Android project",
    '<div class="row"><span class="badge">Android</span><strong class="truncate">' +
      esc(a.namespaces.join(", ")) +
      "</strong></div>" +
      a.sdk.map((v) => "<p>SDK · " + esc(v) + "</p>").join("") +
      '<div class="metrics">' +
      metric(a.components.length, "Components") +
      metric(
        db.files.filter(
          (f) => f.path.includes("/layout") && f.language === "XML",
        ).length,
        "Layouts",
      ) +
      metric(a.assets, "Linked assets") +
      "</div><br>" +
      a.manifests.map((f) => row(f, f.name, f.root)).join("") +
      "<br><h3>Manifest components</h3>" +
      a.components
        .map((c) => {
          const tag =
            (c.launch ? "Launcher" : c.tag) +
            (c.exported === "true" ? " · exported" : "");
          return c.id === undefined
            ? "<p>" + esc(c.name) + " · unresolved</p>"
            : row(db.files[c.id], c.name, tag);
        })
        .join("") +
      "<br><h3>Declared permissions</h3>" +
      a.permissions.map((p) => "<p>" + esc(p) + "</p>").join("") +
      (a.composables.length
        ? "<br><h3>Compose functions</h3>" +
          a.composables
            .map((c) => row(db.files[c.id], c.name, db.files[c.id].name))
            .join("")
        : "") +
      (a.libraries.length
        ? "<details><summary>Gradle libraries · " +
          a.libraries.length +
          "</summary>" +
          a.libraries.map((lib) => "<p>" + esc(lib) + "</p>").join("") +
          "</details>"
        : "") +
      "<p>Source manifests only. Build variants and merged manifests may differ.</p>",
  );
}
function dependencyRow(f, other, outgoing) {
  const reasons = outgoing ? f.reasons?.[other.id] : other.reasons?.[f.id];
  if (!reasons) return fileRow(other, true);
  return (
    '<button class="item relation" data-act="file" data-id="' +
    other.id +
    '" title="' +
    esc(other.path + " · " + reasons.join(", ")) +
    '">' +
    tile("file", tint(other)) +
    '<span class="truncate">' +
    esc(other.name) +
    "<small>" +
    esc(reasons.at(-1)) +
    "</small></span>" +
    icon("right", 13) +
    "</button>"
  );
}
function overview() {
  const count = db.files.length;
  const langs = {};
  for (const f of db.files) langs[f.language] = (langs[f.language] || 0) + 1;
  const colors = {
    Java: "#f89842",
    Kotlin: "#b17aff",
    "Kotlin Script": "#ba89ef",
    Gradle: "#68cec2",
    "Gradle Kotlin": "#948bff",
    XML: "#65cbf7",
    C: "#81a7c7",
    "C++": "#669dff",
    "C#": "#a483fa",
    Go: "#4fdae3",
    Rust: "#ffa689",
    PHP: "#939fef",
    Swift: "#fe8466",
    Dart: "#43c6ec",
    Protobuf: "#f3ce61",
    "Project config": "#92abbe",
    HTML: "#f67857",
    TypeScript: "#669dff",
    JavaScript: "#f6d565",
    Python: "#52dac3",
    CSS: "#ab83ff",
    JSON: "#fd9767",
  };
  const list = Object.entries(langs).sort((a, b) => b[1] - a[1]);
  const groups = db.modules
    .map(
      (g) =>
        '<button class="item" data-act="group" data-id="' +
        g.id +
        '">' +
        tile(moduleIcon(g), palette[g.id]) +
        '<span class="truncate">' +
        esc(g.name) +
        '</span><span class="end">' +
        g.items.length +
        (g.items.length === 1 ? " file" : " files") +
        "</span>" +
        icon("right", 13) +
        "</button>",
    )
    .join("");
  const top = db.files
    .slice()
    .sort((a, b) => b.degree() - a.degree())
    .slice(0, 5);
  const failed = db.files.filter((f) => f.failed).length;
  return (
    "<section>" +
    title("Overview") +
    '<div class="metrics">' +
    metric(count, "Files") +
    metric(db.edges, "Dependencies") +
    metric(db.modules.length, "Modules") +
    "</div>" +
    (db.android
      ? '<button class="android-card" data-act="android">' +
        icon("cpu", 20) +
        '<span class="truncate">Android project<small>' +
        esc(db.android.launcher?.name || "View manifest") +
        " · " +
        db.android.components.length +
        " components</small></span>" +
        icon("right", 15) +
        "</button>"
      : "") +
    (repo.note ? "<p>" + esc(repo.note) + "</p>" : "") +
    (failed ? "<p>" + failed + " files with parse errors</p>" : "") +
    "</section>" +
    heading("Languages") +
    '<div class="bar">' +
    list
      .map(
        ([l, n]) =>
          '<div style="background:' + colors[l] + ";flex:" + n + '"></div>',
      )
      .join("") +
    "</div>" +
    list
      .map(
        ([l, n]) =>
          '<div class="line">' +
          dot(colors[l]) +
          l +
          '<span class="end">' +
          ((100 * n) / count).toFixed(1) +
          "%</span></div>",
      )
      .join("") +
    "</section>" +
    heading("Modules") +
    groups +
    "</section>" +
    heading("Most connected") +
    top.map((f) => fileRow(f, true)).join("") +
    "</section>"
  );
}
function details() {
  if (selected === null && focus === null) return overview();
  const f = db.files[selected],
    g = db.modules[focus];
  let html =
    '<section><div class="row">' +
    btn("back", "back", "Go back", "square") +
    "<h2>" +
    (f ? "File details" : "Module") +
    '</h2><div class="spacer"></div>' +
    btn("hide", "panel", "Hide panel", "square") +
    "</div>";
  if (!f)
    return (
      html +
      "<p>" +
      esc(g.name) +
      " · " +
      g.items.length +
      (g.items.length === 1 ? " file" : " files") +
      "</p>" +
      g.items.map((v) => fileRow(v)).join("") +
      "</section>"
    );
  html +=
    "<p>" +
    esc(f.path) +
    '</p><span class="badge">' +
    esc(f.language) +
    (f.component ? " · " + esc(f.component) : "") +
    '</span><div class="metrics">' +
    metric(f.lines, "Lines") +
    metric(f.symbols.length, "Symbols") +
    metric(f.complexity, "Complexity") +
    '</div><br><button class="box" data-act="source">' +
    icon("code") +
    "View source</button>" +
    (f.failed ? "<p>Could not parse this file.</p>" : "") +
    "</section>";
  if (f !== db.entry) {
    const chain = importPath(db, f.id);
    html +=
      heading("Import path from entry") +
      (chain.length
        ? chain
            .map(
              (node, i) =>
                '<button class="item" data-act="file" data-id="' +
                node.id +
                '"><span class="badge">' +
                (i + 1) +
                '</span><span class="truncate">' +
                esc(node.path) +
                "</span></button>",
            )
            .join("")
        : "<p>No resolved path from the suggested entry file.</p>") +
      "</section>";
  }
  for (const [name, ids] of [
    ["Dependencies", f.deps],
    ["Used by", f.users],
  ])
    html +=
      heading(name + " · " + ids.length) +
      ids.map((id) => dependencyRow(f, db.files[id], ids === f.deps)).join("") +
      "</section>";
  if (f.assets?.length)
    html +=
      heading("Resource files · " + f.assets.length) +
      f.assets.map((p) => "<p>" + esc(p) + "</p>").join("") +
      "</section>";
  if (f.symbols.length)
    html +=
      heading("Symbols") +
      f.symbols
        .map(
          (s) =>
            '<button class="item" data-act="source" data-id="' +
            s.line +
            '">' +
            icon("brackets") +
            esc(s.name) +
            '<span class="end">L' +
            s.line +
            "</span></button>",
        )
        .join("") +
      "</section>";
  return html;
}
function render() {
  panel.innerHTML = details();
  panel.scrollTop = 0;
  const files = focus === null ? db.files : db.modules[focus].items;
  $("h1").textContent =
    focus !== null
      ? db.modules[focus].name
      : view === "table"
        ? "File explorer"
        : "Dependency map";
  $("#subtitle").innerHTML =
    (focus === null
      ? esc(repo.branch) + " &nbsp;·&nbsp; "
      : '<button style="display:inline-flex;color:var(--accent)" data-act="home">← All modules</button> &nbsp;·&nbsp; ') +
    files.length +
    " files &nbsp;·&nbsp; " +
    files.reduce((s, f) => s + f.deps.length, 0) +
    " dependencies";
  $("#rail").innerHTML =
    btn("home", "graph", "Dependency map", "rail") +
    btn("browse", "folder", "File explorer", "rail") +
    (db.android ? btn("android", "cpu", "Android project", "rail") : "") +
    btn("stats", "chart", "Code insights", "rail") +
    '<div style="flex:1"></div>' +
    btn("options", "settings", "Preferences", "rail") +
    btn("help", "help", "Help", "rail");
  $(
    '#rail [data-act="' + (view === "table" ? "browse" : "home") + '"]',
  ).classList.add("active");
  for (const a of ["table", "map", "heat"])
    $('[data-act="' + a + '"]').classList.toggle(
      "active",
      a === "heat" ? heat : a === view,
    );
  $("#table").hidden = view !== "table";
  $("#controls").hidden = view === "table";
  map.style.visibility = view === "map" ? "visible" : "hidden";
  draw();
  if (view === "table") {
    $("#table").innerHTML =
      "<table><thead><tr>" +
      ["path", "lines", "deps", "users", "degree", "complexity"]
        .map(
          (k, i) =>
            '<th><button data-act="sort" data-id="' +
            k +
            '">' +
            ["File", "Lines", "Imports", "Used by", "Links", "Complexity"][i] +
            (sort === k ? " ↓" : "") +
            "</button></th>",
        )
        .join("") +
      "</tr></thead><tbody>" +
      sorted(files)
        .map(
          (f) =>
            "<tr><td>" +
            fileRow(f, true) +
            "</td><td>" +
            f.lines +
            "</td><td>" +
            f.deps.length +
            "</td><td>" +
            f.users.length +
            "</td><td>" +
            f.degree() +
            "</td><td>" +
            f.complexity +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table>";
  }
}
function sorted(files) {
  const val = (f) =>
    sort === "degree"
      ? f.degree()
      : Array.isArray(f[sort])
        ? f[sort].length
        : f[sort];
  return files
    .slice()
    .sort((a, b) =>
      sort === "path" ? a.path.localeCompare(b.path) : val(b) - val(a),
    );
}
function modal(name, body) {
  dialog.innerHTML =
    "<section>" +
    title(name, "close") +
    "</section><section>" +
    body +
    "</section>";
  if (!dialog.open) dialog.showModal();
  dialog.querySelector("input")?.focus();
}
function options() {
  modal(
    "Display options",
    [
      ["connections", "Dependency lines", connections],
      ["motion", "Animate connections", motion],
      ["labels", "File names (up to 45 visible files)", labels],
      ["heat", "Complexity heatmap", heat],
    ]
      .map(
        ([k, t, v]) =>
          "<label>" +
          t +
          '<input type="checkbox" id="' +
          k +
          '" ' +
          (v ? "checked" : "") +
          "></label>",
      )
      .join("") +
      '<p>Complexity counts branching constructs per file, starting at 1. Module hubs show the highest score.</p><div class="row">' +
      dot(mint) +
      "1–3 " +
      dot("#ffc061") +
      "4–11 " +
      dot("#ff646f") +
      "12+</div>",
  );
  dialog.onchange = () => {
    connections = $("#connections").checked;
    motion = $("#motion").checked;
    labels = $("#labels").checked;
    heat = $("#heat").checked;
    render();
  };
}
function search() {
  modal(
    "Find a file",
    '<input placeholder="File path or symbol…" id="query"><div id="results"></div>',
  );
  const input = $("#query");
  input.oninput = () => {
    const q = input.value.toLowerCase();
    $("#results").innerHTML =
      db.files
        .filter((f) =>
          [f.path, ...(f.assets || []), ...f.symbols.map((s) => s.name)].some(
            (s) => s.toLowerCase().includes(q),
          ),
        )
        .slice(0, 60)
        .map((f) => fileRow(f, true))
        .join("") || "<p>No results</p>";
  };
  input.oninput();
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      $("#results button")?.click();
    }
  };
}
function source(line) {
  const f = db.files[selected];
  modal(
    f.name,
    "<pre>" +
      f.code
        .split("\n")
        .map(
          (s, i) =>
            "<span>" +
            (line === i + 1 ? "<mark>" : "") +
            String(i + 1).padStart(4) +
            "  " +
            esc(s) +
            (line === i + 1 ? "</mark>" : "") +
            "</span>",
        )
        .join("") +
      "</pre>",
  );
  $("mark")?.scrollIntoView({ block: "center" });
}
function save(type) {
  const graph = map.cloneNode(true);
  graph.setAttribute("viewBox", bounds.join(" "));
  graph.setAttribute("width", bounds[2]);
  graph.setAttribute("height", bounds[3]);
  graph.style.cssText = "background:#080d16";
  graph.querySelectorAll("animateMotion").forEach((n) => n.parentNode.remove());
  const data =
    type === "svg"
      ? new XMLSerializer().serializeToString(graph)
      : JSON.stringify(
          db.files.map((f) => ({
            path: f.path,
            language: f.language,
            lines: f.lines,
            complexity: f.complexity,
            assets: f.assets,
            component: f.component,
            relationships: f.deps.map((id) => ({
              target: db.files[id].path,
              reasons: f.reasons?.[id] || ["Import"],
            })),
            imports: f.deps.map((id) => db.files[id].path),
            symbols: f.symbols,
          })),
          null,
          2,
        );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([data], {
      type: type === "svg" ? "image/svg+xml" : "application/json",
    }),
  );
  a.download = "repolens." + type;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  dialog.close();
}
