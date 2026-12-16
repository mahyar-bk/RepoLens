<div align="center">

# RepoLens

**Explore a codebase through its imports.**  
**از روی وابستگی‌ها، ساختار پروژه را بشناسید.**

[![Live demo](https://img.shields.io/badge/Explore_the_demo-51edce?style=for-the-badge&logo=github&logoColor=09151b)](https://mahyar-bk.github.io/RepoLens/)
[![Download](https://img.shields.io/badge/Download_ZIP-202c40?style=for-the-badge&logo=github&logoColor=white)](https://github.com/mahyar-bk/RepoLens/archive/refs/heads/main.zip)

[English](README.md) · [فارسی](README.fa.md)

[![RepoLens showing six modules and 77 files in the Orbit API demo](preview.png)](https://mahyar-bk.github.io/RepoLens/)

</div>

Where does a request enter this project? Which files depend on the helper you’re about to change? RepoLens turns a public GitHub repository or a local folder into an interactive map you can inspect in your browser.

## Take a guided tour

1. [Launch the demo](https://mahyar-bk.github.io/RepoLens/) and select the purple **routes** hub. Pick a dot to inspect a file.
2. Press **Ctrl + K**, type `logger`, and choose `src/utils/logger.ts`. Check **Used by** before changing a shared utility.
3. Follow **Import path from entry** to see a shortest chain of resolved imports. Select a symbol to jump to its source.
4. Choose **Open repo** and paste `sindresorhus/is`, a public GitHub URL, or choose **Open local folder**.

The bundled Orbit API is a synthetic example with 77 files and 158 internal links. It runs through the same analyzer as your code.

## Explore Android

**[Open the live HamArz map](https://mahyar-bk.github.io/RepoLens/?example=hamarz)** · [Source project](https://github.com/mahyar-bk/HamArz)

[![Android launcher, layouts and resources in the HamArz map](android-preview.png)](https://mahyar-bk.github.io/RepoLens/?example=hamarz)

Choose **Open repo → Explore HamArz** to load the public default branch. Click the **Android project** card or the chip icon in the toolbar to see launcher activities, receivers, services, providers, declared permissions, SDK levels, Gradle libraries and detected Compose functions.

- Start at `SpScreen.java`. Follow **Dependencies → MainActivity.java → activity_main.xml** to see how a generated View Binding class connects code to a layout.
- Inspect `PriceWidgetProvider.java` and follow its manifest metadata to `price_widget_info.xml` and `widget_price.xml`.
- Search for resource IDs, types or asset filenames. Binary resources are matched by path only. Their contents are not downloaded.
- The [tested revision](https://github.com/mahyar-bk/HamArz/tree/55c83a89241bfdcb35f7665db8bbaf1fd5082d64) produced 45 analyzed files, 78 directed links, 4 components and 5 layouts.

## Read the map

| Visual | Meaning |
| --- | --- |
| Central cube | Suggested entry file based on filename and connections |
| Colored hubs | Folder groups. Select a hub to explore it |
| Small dots and spokes | Files and the folders they belong to |
| Curved connections | Resolved internal dependencies. Inspect a file for direction |
| Heatmap | Estimated complexity. Green 1–3, orange 4–11, red 12+ |

Complexity starts at one and increases with detected branches. Each hub shows the highest file score in its group. The language bar measures file counts.

Drag to pan, scroll to zoom, press **0** to fit or **Esc** to go back. Switch to **List** to rank files by lines, imports, consumers or complexity. **Export** saves the current map as SVG or all resolved dependencies in the analyzed subset as JSON.

## Run locally

Download the ZIP above, extract it and open `index.html` in a recent Chrome or Edge browser. The demo and local import work offline. No install, account, API key or build step is required.

```sh
git clone https://github.com/mahyar-bk/RepoLens.git
cd RepoLens
node --test test.cjs languages.test.cjs
node portable.cjs RepoLens.html
```

For the optional integration test, set the environment variable `HAMARZ_DIR` to a local checkout of the tested revision before running the tests.

The last two commands are optional. Use Node.js 22+ for tests and a portable single-file build. For GitHub Pages, serve the repository root from `main`.

## Coverage and limits

- **JavaScript and TypeScript** use Babel for static imports, re-exports, literal dynamic imports, `require` calls and common symbol declarations.
- **Java, Kotlin and Kotlin Script** resolve project types, imports and same-package symbols. Android also indexes manifests, layouts, navigation tags, View Binding, XML values, resource references, Gradle modules and version catalogs. Variant matches can include multiple files. Source inspection does not run Gradle, merge manifests, process annotations or evaluate runtime navigation.
- **C and C++** follow local headers. **Rust** resolves common module paths. **Go** maps module imports to package files using `go.mod`.
- **C#, PHP and Swift** use declarations and referenced names, plus namespace imports or literal includes where applicable. **Dart and Flutter** resolve relative directives and local package paths using `pubspec.yaml`.
- **XML and Protobuf** expose named elements or message declarations and basic file links. These adapters use static heuristics and can miss dynamic references or match ambiguous names.
- **Python, CSS, SCSS and HTML** use pattern matching. JSON files can be dependency targets. Custom aliases, generated paths and external packages may be unresolved. An import chain describes source relationships, not runtime execution.
- **Up to 300 eligible files**, each up to 220,000 bytes. Generated and dependency directories such as `dist`, `vendor` and `node_modules` are skipped. Dense maps can hide some unselected connections.
- **Privacy** · Local source stays in browser memory. Imported code is never executed. Public imports contact GitHub’s API and raw content host directly, so rate limits apply. Review filenames and symbol names before sharing exports. For private repositories, use a local checkout.

## Contributing

The analyzer is split across `analyze.js`, `languages.js` and `android.js`, SVG layout in `graph.js`, views in `app.js` and interactions in `events.js`. For a resolver issue, include a minimal file tree, the import statement, and the expected and actual links. Please remove private code and credentials from examples.

Bundled [Babel parser](vendor/parser-LICENSE.txt), [Lucide icons](vendor/lucide-static-LICENSE.txt) and [Inter](vendor/inter-LICENSE.txt) include their respective notices.
