const mediaPath =
  /(?:^|\/)res\/(?:mipmap|drawable|raw|font)(?:-[^/]+)?\/[^/]+\.(?:png|webp|jpg|gif|jpeg|ttf|otf|mp3|wav)$/i;
function priority(path) {
  if (
    /(?:AndroidManifest\.xml|\.gradle(?:\.kts)?|go\.mod|pubspec\.yaml)$/.test(
      path,
    )
  )
    return -2;
  if (/\/(?:test|androidTest)\//.test(path)) return 3;
  if (/(?:^|\/)(?:src\/main\/(?:java|kotlin)|lib)\//.test(path)) return -1;
  return 0;
}
let controller;
const limit = 300;
function openRepo() {
  modal(
    "Open repository",
    '<form><p>Public GitHub repository</p><input required id="url" placeholder="github.com/owner/repository"><button class="primary wide">Analyze repository</button></form><p>Or choose a local project. Files stay in this browser.</p><button class="box wide" data-act="local">' +
      icon("folder-open") +
      'Open local folder</button><button class="box wide" data-act="demo">' +
      icon("box") +
      "Explore demo</button><button class='box wide' data-act='hamarz'>Explore HamArz · Android on GitHub</button><p>Up to 300 files · 220 KB per file</p><p>Android · Java · Kotlin · XML · Gradle · C/C++ · C# · Rust · Go · PHP · Dart &amp; Flutter · Swift · JS/TS · Python · CSS · HTML · JSON</p>",
  );
  $("form").onsubmit = (e) => {
    e.preventDefault();
    github($("#url").value);
  };
}
function busy() {
  controller?.abort();
  controller = new AbortController();
  modal(
    "Analyzing repository",
    '<p id="status">Reading file tree…</p><button class="box wide" data-act="close">Cancel</button>',
  );
  return controller.signal;
}
function error(msg) {
  modal(
    "Could not load repository",
    "<p>" +
      esc(msg) +
      '</p><button class="box wide" data-act="open">Try again</button>',
  );
}
async function github(input) {
  const match = input
    .trim()
    .replace(/\/$/, "")
    .replace(/\.git$/, "")
    .match(/^(?:https?:\/\/)?(?:github\.com\/)?([\w-]+\/[\w.-]+)$/i);
  if (!match || /\/\.+$/.test(match[1]))
    return error("Use a repository URL or owner/repository.");
  const name = match[1],
    signal = busy();
  async function read(url, json = true) {
    const res = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      credentials: "omit",
    });
    if (!res.ok)
      throw Error(
        res.status === 403 || res.status === 429
          ? "GitHub rate limit or access restriction. Try a local folder."
          : "GitHub returned " +
              res.status +
              ". Check the public repository URL.",
      );
    return json ? res.json() : res.text();
  }
  try {
    const api = "https://api.github.com/repos/" + name;
    const info = await read(api);
    const tree = await read(
      api +
        "/git/trees/" +
        encodeURIComponent(info.default_branch) +
        "?recursive=1",
    );
    const paths = tree.tree
      .filter((f) => f.type === "blob" && eligible(f.path, f.size))
      .sort(
        (a, b) =>
          priority(a.path) - priority(b.path) ||
          a.path.split("/").length - b.path.split("/").length,
      );
    const sources = [],
      count = Math.min(limit, paths.length);
    let i = 0,
      done = 0,
      skipped = 0;
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        while (i < count && !signal.aborted) {
          const j = i++,
            path = paths[j].path;
          try {
            const code = await read(
              "https://raw.githubusercontent.com/" +
                name +
                "/" +
                tree.sha +
                "/" +
                path.split("/").map(encodeURIComponent).join("/"),
              false,
            );
            sources[j] = { path, code };
          } catch {
            skipped++;
          }
          if (!signal.aborted)
            $("#status").textContent =
              "Reading files · " + ++done + " / " + count;
        }
      }),
    );
    if (!signal.aborted && count && skipped === count)
      throw Error(
        "GitHub listed the files, but all downloads failed. Check access to raw.githubusercontent.com or open a local folder.",
      );
    if (!signal.aborted)
      load(sources.filter(Boolean), {
        name,
        branch: info.default_branch,
        assetPaths: tree.tree
          .filter((x) => x.type === "blob" && mediaPath.test(x.path))
          .map((x) => x.path),
        note: [
          tree.truncated || paths.length > count
            ? "Partial repository · first 300 eligible files."
            : "",
          skipped ? skipped + " downloads failed." : "",
        ]
          .join(" ")
          .trim(),
      });
  } catch (e) {
    if (!signal.aborted) error(e.message);
  }
}
$("#folder").onchange = async (e) => {
  const files = Array.from(e.target.files);
  e.target.value = "";
  if (!files.length) return;
  const signal = busy();
  try {
    const name = files[0].webkitRelativePath.split("/")[0];
    const paths = files
      .filter((f) =>
        eligible(f.webkitRelativePath.slice(name.length + 1), f.size),
      )
      .sort(
        (a, b) =>
          priority(a.webkitRelativePath) - priority(b.webkitRelativePath),
      );
    const sources = await Promise.all(
      paths.slice(0, limit).map(async (f) => ({
        path: f.webkitRelativePath.slice(name.length + 1),
        code: await f.text(),
      })),
    );
    if (!signal.aborted)
      load(sources, {
        local: true,
        assetPaths: files
          .map((f) => f.webkitRelativePath.slice(name.length + 1))
          .filter((p) => mediaPath.test(p)),
        name,
        branch: "Local",
        note:
          paths.length > limit
            ? "Showing the first 300 of " + paths.length + " supported files."
            : "",
      });
  } catch (e) {
    if (!signal.aborted) error(e.message);
  }
};
function sample() {
  load(demo(), { name: "orbit / orbit-api", demo: true, branch: "main" });
}
function stats() {
  const top = db.files
    .slice()
    .sort((a, b) => b.complexity - a.complexity)
    .slice(0, 8);
  modal(
    "Code insights",
    '<div class="metrics">' +
      metric(
        db.files.reduce((n, f) => n + f.lines, 0),
        "Lines",
      ) +
      metric(
        db.files.reduce((n, f) => n + f.symbols.length, 0),
        "Symbols",
      ) +
      metric(db.files.filter((f) => !f.degree()).length, "Isolated files") +
      "</div><br><h3>Highest estimated complexity</h3>" +
      top
        .map(
          (f) =>
            '<button class="item" data-act="file" data-id="' +
            f.id +
            '"><span class="truncate">' +
            esc(f.path) +
            '</span><span class="end">' +
            f.complexity +
            "</span></button>",
        )
        .join(""),
  );
}
function act(action, id) {
  switch (action) {
    case "hamarz":
      return github("mahyar-bk/HamArz");
    case "android":
      return androidInfo();
    case "open":
      return openRepo();
    case "demo":
      return sample();
    case "local":
      return $("#folder").click();
    case "search":
      return search();
    case "stats":
      return stats();
    case "options":
      return options();
    case "help":
      return modal(
        "Explore the map",
        "<p>Large circles represent folders. Small dots represent files. The central file is a suggested entry point. Curves connect folders to their files and show resolved internal dependencies.</p><p>Click a folder to zoom in or select a file to highlight its links. Open a symbol to jump to its source. Use the wheel to zoom and drag to pan.</p><p>Ctrl K · search files and symbols<br>Esc · close or go back<br>0 · fit map</p><p>Static analysis does not execute code. Dynamic paths, custom aliases and Python packages may be unresolved.</p>",
      );
    case "export":
      return modal(
        "Export",
        '<button class="box wide" data-act="svg">' +
          icon("download") +
          'Current map · SVG</button><button class="box wide" data-act="json">' +
          icon("brackets") +
          "All dependencies · JSON</button>",
      );
    case "svg":
    case "json":
      return save(action);
    case "source":
      return source(+id);
    case "close":
      return dialog.close();
    case "show":
    case "hide":
      return document.body.classList.toggle("collapsed", action === "hide");
    case "full":
      return document.body.classList.toggle("focus");
    case "plus":
      return magnify(1.25);
    case "minus":
      return magnify(0.8);
    case "reset":
      return reset();
    case "heat":
      heat = !heat;
      break;
    case "map":
    case "table":
      view = action;
      break;
    case "sort":
      sort = id;
      break;
    case "home":
    case "browse":
      focus = selected = null;
      view = action === "home" ? "map" : "table";
      reset();
      break;
    case "back":
      if (selected !== null) selected = null;
      else {
        focus = null;
        reset();
      }
      break;
    case "group":
      if (focus === +id) return act("home");
      focus = +id;
      selected = null;
      view = "map";
      reset();
      if (innerWidth <= 980) document.body.classList.add("collapsed");
      break;
    case "file":
      dialog.close();
      selected = +id;
      document.body.classList.remove("collapsed", "focus");
      if (focus !== null && db.files[selected].group !== focus) {
        focus = null;
        reset();
      }
      break;
    default:
      return;
  }
  render();
}
dialog.onclose = () => {
  controller?.abort();
  dialog.onchange = null;
};
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
document.onclick = (e) => {
  if (map.contains(e.target) && moved) return;
  const b = e.target.closest("[data-act]");
  if (b) act(b.dataset.act, b.dataset.id);
  else if (map.contains(e.target) && selected !== null) act("back");
};
document.onkeydown = (e) => {
  if (dialog.open) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search();
  }
  if (e.key === "Escape") {
    if (document.body.classList.contains("focus")) act("full");
    else if (
      innerWidth <= 980 &&
      !document.body.classList.contains("collapsed")
    )
      act("hide");
    else act("back");
  }
  if (e.key === "0") reset();
};
document
  .querySelectorAll("[data-i]")
  .forEach((i) => (i.outerHTML = icon(i.dataset.i)));
sample();
if (new URLSearchParams(location.search).get("example") === "hamarz")
  act("hamarz");
