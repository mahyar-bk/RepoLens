// Produce a single offline HTML file without npm or a development server.
const fs = require("node:fs");
const read = (name) => fs.readFileSync(__dirname + "/" + name, "utf8");
const css = read("style.css").replace(
  /url\(["']?vendor\/inter\.woff2["']?\)/,
  "url(data:font/woff2;base64," +
    fs.readFileSync(__dirname + "/vendor/inter.woff2").toString("base64") +
    ")",
);
const licenses = ["parser", "inter", "lucide-static"]
  .map((n) => read("vendor/" + n + "-LICENSE.txt"))
  .join("\n")
  .replaceAll("--", "—");
const html = read("index.html")
  .replace(/<link rel="stylesheet"[^>]*>/, () => "<style>" + css + "</style>")
  .replace(
    /<script src="([^"]+)"><\/script>/g,
    (_, name) =>
      "<script>" +
      read(name).replace(/<\/script/gi, "<\\/script") +
      "</script>",
  );
fs.writeFileSync(
  process.argv[2] || "RepoLens.html",
  html + "\n<!--\n" + licenses + "\n-->",
);
