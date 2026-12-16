const test = require("node:test"),
  assert = require("node:assert/strict");
const fs = require("node:fs"),
  vm = require("node:vm");
const ctx = vm.createContext({});
for (const f of [
  "vendor/parser.js",
  "languages.js",
  "android.js",
  "analyze.js",
])
  vm.runInContext(fs.readFileSync(__dirname + "/" + f, "utf8"), ctx);
function project(dict, assets = []) {
  const sources = Object.entries(dict).map(([path, code]) => {
    assert.ok(ctx.eligible(path, code.length), path);
    return { path, code };
  });
  const db = ctx.analyze(sources, assets);
  for (const f of db.files) {
    assert(!f.failed, f.path);
    for (const id of f.deps) assert(db.files[id].users.includes(f.id));
  }
  return db;
}
for (const [lang, path, code, dep, body, symbol, config = {}] of [
  [
    "Java",
    "src/App.java",
    "package demo; import demo.util.View; class App { public void run() {} }",
    "src/util/View.java",
    "package demo.util; public class View {}",
    "run",
  ],
  [
    "Kotlin",
    "ui/Main.kt",
    "package demo\n@Composable fun Screen() { Tile() }",
    "ui/Tile.kt",
    "package demo\n@Composable fun Tile() {}",
    "Screen",
  ],
  [
    "Kotlin Script",
    "tools/run.kts",
    "import demo.Task\nfun start() = Task()",
    "src/Task.kt",
    "package demo\nclass Task",
    "start",
  ],
  [
    "C",
    "src/main.c",
    '#include "api.h"\nint main(void) {return 1;}',
    "include/api.h",
    "int init(void);",
    "main",
  ],
  [
    "C++",
    "app/main.cpp",
    "#include <core/Store.hpp>\nint main() { Store s; }",
    "include/core/Store.hpp",
    "class Store {};",
    "main",
  ],
  [
    "Rust",
    "src/main.rs",
    "mod ui;\nfn main() {}",
    "src/ui/mod.rs",
    "pub fn open() {}",
    "main",
  ],
  [
    "Rust",
    "src/ui/screen.rs",
    "use crate::store::get;\nfn show() {}",
    "src/store.rs",
    "pub fn get() {}",
    "show",
  ],
  [
    "Go",
    "cmd/app.go",
    'package main\nimport (\n "example.org/m/net"\n)\nfunc main(){net.Run()}',
    "net/handler.go",
    "package net\nfunc Run(){}",
    "main",
    { "go.mod": "module example.org/m" },
  ],
  [
    "C#",
    "Main.cs",
    "using Demo.Data;\nclass App { Store s; }",
    "Store.cs",
    "namespace Demo.Data; public class Store {}",
    "App",
  ],
  [
    "PHP",
    "index.php",
    "<?php use Demo\\DB; function run() { return new DB; }",
    "DB.php",
    "<?php namespace Demo; class DB {}",
    "run",
  ],
  [
    "Dart",
    "lib/main.dart",
    "import 'package:shop/widgets/card.dart';\nvoid main() { runApp(Card()); }",
    "lib/widgets/card.dart",
    "class Card extends StatelessWidget {}",
    "main",
    { "pubspec.yaml": "name: shop\n" },
  ],
  [
    "Dart",
    "lib/widget.dart",
    "part 'widget.g.dart';\nclass Widget {}",
    "lib/widget.g.dart",
    "part of 'widget.dart';",
    "Widget",
  ],
  [
    "Swift",
    "App.swift",
    "import SwiftUI\nstruct App { let model = Store() }",
    "Store.swift",
    "final class Store {}",
    "App",
  ],
]) {
  test(lang + " · " + path, () => {
    const db = project({ [path]: code, [dep]: body, ...config });
    const file = db.files[0];
    assert.equal(file.language, lang);
    assert.ok(file.deps.includes(1), path + " → " + dep);
    assert.ok(
      file.symbols.some((s) => s.name === symbol),
      symbol,
    );
  });
}
test("No type edges for comments or quoted names", () => {
  const db = project({
    "Demo.kt": 'package app\n// Ignore()\nval note="Ignore"\n/* Ignore */',
    "Ignore.kt": "package app\nclass Ignore",
  });
  assert.equal(db.edges, 0);
});
test("Android launcher, receiver metadata, Kotlin navigation, include, variants and Gradle modules", () => {
  const db = project(
    {
      "settings.gradle.kts": 'include(":app",":core")',
      "app/build.gradle.kts":
        'android { namespace = "org.demo" }\nimplementation(project(":core"))',
      "core/build.gradle": 'android { namespace "org.core" }',
      "app/src/main/AndroidManifest.xml":
        '<manifest><uses-permission android:name="android.permission.INTERNET"/><application><activity android:name=".Welcome"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity><activity android:name=".Home"/><receiver android:name=".Widget"><meta-data android:resource="@xml/widget_info"/></receiver></application></manifest>',
      "app/src/main/kotlin/Welcome.kt":
        "package org.demo\nclass Welcome { fun open() = Intent(this, Home::class.java) }",
      "app/src/main/java/Home.java":
        "package org.demo; class Home { ActivityHomeBinding ui; }",
      "app/src/main/kotlin/Widget.kt": "package org.demo\nclass Widget",
      "app/src/main/res/layout/activity_home.xml":
        '<include layout="@layout/card"/>',
      "app/src/main/res/layout/card.xml":
        '<TextView android:text="@string/title" android:background="@drawable/star"/>',
      "app/src/main/res/values/strings.xml":
        '<resources><string name="title">Hello</string></resources>',
      "app/src/main/res/values-fa/strings.xml":
        '<resources><string name="title">سلام</string></resources>',
      "app/src/main/res/xml/widget_info.xml":
        '<appwidget-provider android:initialLayout="@layout/card"/>',
      "core/src/main/res/layout/card.xml": "<View/>",
      "app/src/main/res/navigation/graph.xml":
        '<navigation><fragment android:name="org.demo.Home"/></navigation>',
    },
    ["app/src/main/res/drawable-xhdpi/star.png"],
  );
  assert.equal(db.entry.name, "Welcome.kt");
  assert.equal(db.android.components.length, 3);
  assert.equal(db.android.assets, 1);
  assert.equal(db.android.permissions.length, 1);
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [1, 3],
    [3, 4],
    [4, 5],
    [5, 7],
    [7, 8],
    [8, 9],
    [8, 10],
    [6, 11],
    [11, 8],
    [13, 5],
  ])
    assert.ok(db.files[a].deps.includes(b), a + " -> " + b);
  assert.ok(!db.files[7].deps.includes(12));
});
test("Flutter platform folders retain the Dart entry point", () => {
  const db = project({
    "lib/main.dart": "void main() {}",
    "pubspec.yaml": "name: test",
    "android/app/src/main/AndroidManifest.xml": "<manifest/>",
    "ios/Runner/AppDelegate.swift": "class AppDelegate {}",
  });
  assert.equal(db.entry.name, "main.dart");
});

test("XML references and source lines", () => {
  const db = project({
    "base.xml": '<root>\n<include href="theme.xml" name="palette"/>\n</root>',
    "theme.xml": "<theme/>",
  });
  assert.ok(db.files[0].deps.includes(1));
  assert.equal(db.files[0].symbols[0].line, 2);
});
test("Compose and Gradle Kotlin library aliases", () => {
  const db = project({
    "app/src/main/AndroidManifest.xml": "<manifest/>",
    "app/build.gradle.kts": "dependencies { implementation(libs.compose.ui) }",
    "app/src/main/kotlin/Card.kt":
      "package ui\n@Composable private fun Card() {}",
  });
  assert.equal(db.android.composables[0].name, "Card");
  assert.equal(db.android.libraries[0], "libs.compose.ui");
});
// Optional integration test against a separate checkout. No network or execution of the example app.
if (process.env.HAMARZ_DIR)
  test("HamArz Android integration", () => {
    const root = process.env.HAMARZ_DIR,
      path = require("node:path");
    const files = fs
      .readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((x) => x.isFile());
    const sources = {},
      assets = [];
    for (const file of files) {
      const abs = path.join(file.parentPath, file.name);
      const name = path.relative(root, abs).split(path.sep).join("/");
      if (ctx.eligible(name, fs.statSync(abs).size))
        sources[name] = fs.readFileSync(abs, "utf8");
      else if (/\/res\/.*\.(?:png|webp|ttf)$/.test(name)) assets.push(name);
    }
    const db = project(sources, assets);
    assert.equal(db.entry.name, "SpScreen.java");
    assert.equal(db.android.components.length, 4);
    assert.ok(db.android.assets > 0);
    for (const [a, b] of [
      ["AndroidManifest.xml", "SpScreen.java"],
      ["SpScreen.java", "MainActivity.java"],
      ["MainActivity.java", "activity_main.xml"],
      ["RecyclerMainadapter.java", "recycler_main_items.xml"],
      ["PriceWidgetProvider.java", "price_widget_info.xml"],
      ["price_widget_info.xml", "widget_price.xml"],
    ]) {
      const file = db.files.find((f) => f.name === a);
      assert.ok(
        file.deps.some((id) => db.files[id].name === b),
        a + " -> " + b,
      );
    }
  });
