const palette = [
  "#ad81ff",
  "#639fff",
  "#31dec6",
  "#ffab61",
  "#f075b7",
  "#90da69",
  "#ff756b",
  "#ffe371",
  "#97ddff",
  "#cfad8c",
];
const androidIcons = {
  Components: "cpu",
  Source: "code",
  Layouts: "layers",
  Drawables: "box",
  Resources: "folder",
  Build: "wrench",
  Tests: "check",
};
function moduleIcon(g) {
  return (
    (db.android &&
      Object.hasOwn(androidIcons, g.name) &&
      androidIcons[g.name]) ||
    glyphs[g.id]
  );
}
const glyphs = [
  "route",
  "layers",
  "server",
  "database",
  "wrench",
  "shield",
  "cloud",
  "brackets",
  "package",
  "folder",
];
const mint = "#51f5d2";
function icon(name, size = 17, xy = "") {
  return (
    "<svg " +
    xy +
    ' width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    icons[name] +
    "</svg>"
  );
}
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
function tint(f) {
  return heat
    ? f.complexity >= 12
      ? "#ff646f"
      : f.complexity >= 4
        ? "#ffc061"
        : "#51e5c1"
    : palette[f.group] || mint;
}
function point(x, y) {
  return { x: Math.round(x), y: Math.round(y) };
}
function positions() {
  let hubs = [],
    dots = [];
  const slots = portrait
    ? [
        [157, 137],
        [452, 152],
        [511, 425],
        [455, 723],
        [145, 726],
        [103, 424],
      ]
    : [
        [244, 123],
        [565, 100],
        [753, 283],
        [638, 492],
        [302, 510],
        [125, 319],
      ];
  const groups = focus === null ? db.modules : [db.modules[focus]];
  const center = {
    ...point(portrait ? 306 : 444, portrait ? 425 : 297),
    entry: true,
  };
  if (focus === null) center.file = db.entry;
  else center.module = groups[0];
  groups.forEach((g, i) => {
    const a = (i / groups.length) * Math.PI * 2 - 2.36;
    const [x, y] =
      groups.length === 6
        ? slots[i]
        : [
            center.x + (portrait ? 200 : 302) * Math.cos(a),
            center.y + (portrait ? 313 : 203) * Math.sin(a),
          ];
    if (focus === null) hubs.push({ ...point(x, y), module: g });
    const len = g.items.length;
    g.items.forEach((file, k) => {
      const expanded = focus !== null;
      const cap = expanded ? 14 : 12;
      let ring = 0,
        offset = k,
        remaining = len;
      while (offset >= cap * (ring + 1)) {
        offset -= cap * (ring + 1);
        remaining -= cap * (ring + 1);
        ring++;
      }
      const total = Math.min(cap * (ring + 1), remaining);
      const angle =
        ((offset + 0.48 + 0.12 * Math.sin(k * 57 + i) + 0.12 * Math.cos(i)) /
          total) *
          (Math.PI * 2 - 1.08) +
        2.11;
      const dist =
        (expanded ? 168 : 75) +
        ring * (expanded ? 74 : 36) +
        Math.cos(k * 48 + i) * (expanded ? 34 : 14);
      const pos = expanded
        ? point(
            center.x + dist * (portrait ? 1 : 1.52) * Math.cos(angle),
            center.y + dist * (portrait ? 1.6 : 1) * Math.sin(angle),
          )
        : point(x + dist * 1.24 * Math.cos(angle), y + dist * Math.sin(angle));
      dots.push({ ...pos, file, parent: expanded ? center : hubs[i] });
    });
  });
  return { hubs: [...hubs, center], dots };
}
function draw() {
  const { hubs, dots } = positions();
  const all = [...dots, ...hubs];
  const lookup = new Map(all.filter((p) => p.file).map((p) => [p.file.id, p]));
  let defs = "",
    lines = "",
    nodes = "",
    lights = "",
    ambient = "",
    seq = 0;
  const color = (p) =>
    p.file
      ? tint(p.file)
      : heat
        ? tint(
            p.module.items
              .slice()
              .sort((a, b) => b.complexity - a.complexity)[0],
          )
        : palette[p.module.id];
  function curve(p, q, c, width, opacity, bend, animate = false) {
    const id = "l" + seq++;
    lines +=
      '<path id="' +
      id +
      '" d="M' +
      p.x +
      " " +
      p.y +
      " Q" +
      ((p.x + q.x) / 2 + (q.y - p.y) * bend) +
      " " +
      ((p.y + q.y) / 2 - (q.x - p.x) * bend) +
      " " +
      q.x +
      " " +
      q.y +
      '" fill="none" stroke="' +
      c +
      '" stroke-width="' +
      width +
      '" opacity="' +
      opacity +
      '"/>';
    if (animate && motion)
      lights +=
        '<circle r="2.1" fill="' +
        c +
        '"><animateMotion dur="' +
        (4 + (seq % 5)) +
        's" begin="-' +
        (seq % 9) +
        's" repeatCount="indefinite"><mpath href="#' +
        id +
        '"/></animateMotion></circle>';
  }
  const links = new Set();
  for (const p of dots) curve(p, p.parent, color(p), 0.95, 0.49, 0.18);
  for (const p of lookup.values())
    for (const id of p.file.deps) {
      const q = lookup.get(id);
      if (!q) continue;
      const primary = selected === id || selected === p.file.id;
      if (!primary && !connections) continue;
      const a = p.parent || p,
        b = q.parent || q;
      const key = [a.module?.id, b.module?.id].sort().join("-");
      if (a !== b && !links.has(key)) {
        links.add(key);
        curve(
          a,
          b,
          a.entry ? color(b) : color(a),
          1.6,
          a.entry || b.entry ? 0.84 : 0.47,
          0.19,
          true,
        );
      }
      if (primary || seq < 1400)
        curve(
          p,
          q,
          primary ? "#fff" : color(p),
          primary ? 2 : 0.85,
          primary ? 0.92 : focus === null ? 0.18 : 0.44,
          0.12 + (id % 4) * 0.055,
        );
    }
  for (const [idx, p] of all.entries()) {
    const { x, y, file: f, module: g, entry } = p,
      c = color(p);
    const action = g ? "group" : "file",
      id = g ? g.id : f.id;
    const active = g ? false : selected === id;
    const label = g ? g.name : f.name;
    const title = g
      ? label +
        " · " +
        g.items.length +
        (g.items.length === 1 ? " file" : " files")
      : f.path + " · " + f.degree() + " connections";
    nodes +=
      '<g class="node" data-act="' +
      action +
      '" data-id="' +
      id +
      '" transform="translate(' +
      x +
      " " +
      y +
      ')" style="color:' +
      c +
      ';cursor:pointer"><title>' +
      esc(title) +
      "</title>";
    if (g || entry) {
      const r = entry ? 37 : 26,
        grad = "glow" + idx;
      defs +=
        '<radialGradient id="' +
        grad +
        '"><stop stop-color="' +
        c +
        '" stop-opacity=".36"/><stop offset="1" stop-color="' +
        c +
        '" stop-opacity="0"/></radialGradient>';
      ambient +=
        '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="' +
        (entry ? 164 : 145) +
        '" fill="url(#' +
        grad +
        ')" opacity=".52"/>';
      nodes +=
        '<circle r="' +
        (r + 28) +
        '" fill="url(#' +
        grad +
        ')"/><circle r="' +
        (r + 6) +
        '" fill="none" stroke="' +
        c +
        '" opacity=".32"/><circle r="' +
        r +
        '" stroke="' +
        c +
        '" stroke-width="1.8" fill="#0c1421"/><circle r="' +
        r +
        '" fill="' +
        c +
        '" fill-opacity=".16"/>' +
        icon(
          g ? moduleIcon(g) : "box",
          r,
          'x="' + -r / 2 + '" y="' + -r / 2 + '"',
        );
      if (entry)
        nodes +=
          '<circle r="50" stroke="' +
          c +
          '" stroke-dasharray="3 7" opacity=".58" fill="none"/>';
      nodes +=
        caption(label, r + (entry ? 30 : 24), entry ? 19 : 16, "#f5f8ff") +
        caption(
          g
            ? g.items.length + (g.items.length === 1 ? " file" : " files")
            : db.android?.launcher === db.entry
              ? "Launcher activity"
              : db.entry.name === "AndroidManifest.xml"
                ? "Manifest"
                : "Entry point",
          r + (entry ? 49 : 42),
          12,
          entry ? c : "#a4b2c8",
          500,
        );
    } else {
      const r = Math.min(10, 4 + Math.sqrt(f.degree()) * 1.32);
      nodes +=
        '<circle r="13" fill="transparent"/><circle r="' +
        (r + 3) +
        '" stroke="' +
        c +
        '" stroke-opacity=".24" fill="' +
        c +
        '" fill-opacity=".13"/><circle r="' +
        r +
        '" fill="' +
        c +
        '"/>';
      if ((labels || focus !== null || dots.length <= 9) && dots.length <= 45)
        nodes += caption(label, r + 16, 12, "#eef5ff");
    }
    if (active)
      nodes +=
        '<circle r="' +
        (entry ? 45 : 15) +
        '" fill="none" stroke="white" stroke-width="2"/>';
    nodes += "</g>";
  }
  const left = Math.min(0, ...all.map((p) => p.x - 60)),
    top = Math.min(-10, ...all.map((p) => p.y - 36));
  bounds = [
    left,
    top,
    Math.max(portrait ? 620 : 900, ...all.map((p) => p.x + 60)) - left,
    Math.max(portrait ? 872 : 620, ...all.map((p) => p.y + 45)) - top,
  ];
  map.innerHTML =
    "<defs>" + defs + "</defs>" + ambient + lines + lights + nodes;
  transform();
}
function caption(str, y, size, fill, weight = 620) {
  if (portrait) size *= 1.22;
  return (
    '<text text-anchor="middle" y="' +
    y +
    '" font-size="' +
    size +
    '" fill="' +
    fill +
    '" font-weight="' +
    weight +
    '" font-family="Inter,Segoe UI,sans-serif" stroke="#090f19" stroke-width="4" paint-order="stroke">' +
    esc(str.length > 21 ? str.slice(0, 19) + "…" : str) +
    "</text>"
  );
}
