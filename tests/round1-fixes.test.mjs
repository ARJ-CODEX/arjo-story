/* Round-1 review regression tests. Copyright (c) A.R.J.
   Evidence level E1: real functions extracted from app.js/desktop/main.js
   and executed against mocked storage/dialogs; the live Text/Layers
   control behavior is covered by tests/browser-check.mjs in Chromium,
   and the Android APK build by running android/build.py with a real SDK.
   Real phone/Windows remain NOT TESTED here. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const appJs = read("app.js");

test("sanitize keeps live layer objects so panel controls never detach", () => {
  assert.match(appJs, /function sanitizeInPlace\(\)/);
  assert.match(appJs, /Object\.assign\(live, cleanLayer\)/);
  const endTransient = appJs.slice(appJs.indexOf("function endTransient()"),
    appJs.indexOf("function replaceDesign("));
  assert.match(endTransient, /sanitizeInPlace\(\)/);
  assert.doesNotMatch(endTransient, /design = Core\.sanitizeDesign/,
    "replacing the design detached Text/Layers controls");
  assert.match(endTransient, /refreshPanelAfterTransient\(\)/,
    "displayed control values are rebuilt after a transient edit");
  const afterChange = appJs.slice(appJs.indexOf("function afterChange("),
    appJs.indexOf("function commit("));
  assert.match(afterChange, /sanitizeInPlace\(\)/);
  assert.doesNotMatch(afterChange, /design = Core\.sanitizeDesign/);
});

test("layer order actions refuse a detached layer instead of splicing -1", () => {
  assert.match(appJs, /if \(i >= 0 && i < design\.layers\.length - 1\)/,
    "Bring forward guards indexOf === -1 (splice(-1,1) deletes the last layer)");
  assert.match(appJs, /design\.layers\.indexOf\(layer\) < 0/,
    "duplicate/center/delete refuse a detached layer");
});

function extractPreserveCorrupt(storage) {
  const start = appJs.indexOf("  function preserveCorrupt(key, raw) {");
  const end = appJs.indexOf("  function loadCurrent() {");
  assert.ok(start >= 0 && end > start);
  const factory = new Function("localStorage",
    "var corruptNotice = null;\n" + appJs.slice(start, end) +
    "\nreturn { preserveCorrupt, notice: () => corruptNotice };");
  return factory(storage);
}

test("corrupt-data backup is claimed only after the exact bytes are stored", () => {
  const data = new Map();
  const ok = extractPreserveCorrupt({
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, v),
  });
  ok.preserveCorrupt("k", "{broken");
  assert.equal(data.get("k"), "{broken");
  assert.match(ok.notice(), /A backup copy was kept/);

  const full = extractPreserveCorrupt({
    getItem: () => null,
    setItem: () => { throw new Error("quota"); },
  });
  full.preserveCorrupt("k", "{broken");
  assert.match(full.notice(), /could not be kept/);
  assert.doesNotMatch(full.notice(), /A backup copy was kept/);

  // An older copy under the key is replaced by the current unreadable
  // bytes, not silently kept while claiming this data was backed up.
  const data2 = new Map([["k", "{older"]]);
  const replaced = extractPreserveCorrupt({
    getItem: (k) => (data2.has(k) ? data2.get(k) : null),
    setItem: (k, v) => data2.set(k, v),
  });
  replaced.preserveCorrupt("k", "{newer-broken");
  assert.equal(data2.get("k"), "{newer-broken");
  assert.match(replaced.notice(), /A backup copy was kept/);
});

test("multi-tab backup claim follows the real storage result", () => {
  const handler = appJs.slice(appJs.indexOf('window.addEventListener("storage"'),
    appJs.indexOf('window.addEventListener("beforeunload"'));
  assert.match(handler, /else if \(store\(LS_BACKUP,/,
    "kept-as-backup toast only when the write succeeded");
  assert.match(handler, /could not be kept as a backup because storage is full/);
});

test("Electron save handler: dialog outcome, basename, sender and size guards", async () => {
  const main = read("desktop/main.js");
  const start = main.indexOf("async function handleSaveFile(");
  const end = main.indexOf('ipcMain.handle("arjo-story:save-file"');
  assert.ok(start >= 0 && end > start);
  const code = main.slice(start, end);
  const writes = [];
  let choice = { canceled: false, filePath: "/tmp/chosen.png" };
  const factory = new Function("dialog", "fs", "path", "mainWindow",
    code + "\nreturn handleSaveFile;");
  const handle = factory(
    { showSaveDialog: async () => choice },
    { promises: { writeFile: async (p, b) => writes.push([p, [...b]]) } },
    path, {});
  const event = { senderFrame: { url: "file:///app/index.html" } };

  assert.deepEqual(
    await handle(event, { name: "../evil/design.png",
      bytes: new Uint8Array([1, 2]) }),
    { outcome: "saved" });
  assert.deepEqual(writes, [["/tmp/chosen.png", [1, 2]]],
    "file written to the dialog path with exact bytes");

  choice = { canceled: true, filePath: "" };
  assert.deepEqual(
    await handle(event, { name: "a.png", bytes: new Uint8Array([1]) }),
    { outcome: "cancelled" });
  assert.equal(writes.length, 1, "cancel writes nothing");

  assert.deepEqual(
    await handle({ senderFrame: { url: "https://example.com/index.html" } },
      { name: "a.png", bytes: new Uint8Array([1]) }),
    { outcome: "failed" }, "only the bundled page may save");
  assert.deepEqual(
    await handle(event, { name: "a.png", bytes: [1, 2] }),
    { outcome: "failed" }, "bytes must be a typed array");

  const preload = read("desktop/preload.js");
  assert.match(preload, /saveFile:/);
  assert.match(preload, /arjo-story:save-file/);
  assert.doesNotMatch(preload, /require\("node:fs"\)|require\("node:child_process"\)/);
});

test("Android shell builds from the repository with an honest asset list", () => {
  const build = read("android/build.py");
  const stage = read("mobile/scripts/stage-web.mjs");
  for (const asset of ["index.html", "style.css", "core.js", "guide.js",
      "app.js", "locale-en.js", "manifest.webmanifest", "sw.js"]) {
    assert.ok(build.includes('"' + asset + '"'), "build.py stages " + asset);
    assert.ok(stage.includes('"' + asset + '"'), "stage-web stages " + asset);
  }
  assert.match(build, /rglob\("\*\.class"\)/,
    "every compiled class incl. inner classes is dexed");
  assert.match(build, /ARJO_KEYSTORE/, "signing comes from the environment");
  assert.match(build, /-unsigned\.apk/, "unsigned output is named unsigned");
  assert.doesNotMatch(build, /native-build|native-signing|Path\.home/,
    "no machine-local paths in the repository build");
  const workflow = read(".github/workflows/android.yml");
  assert.match(workflow, /python3 android\/build\.py/);
  assert.doesNotMatch(workflow, /assembleRelease \|\| true/,
    "CI must not mask a failed release build");
  assert.ok(fs.existsSync(path.join(root, "android/README.md")));
});

test("docs scope the released export fix and describe each save path", () => {
  for (const name of ["README.md", "GUIDE.md"]) {
    const text = read(name);
    assert.match(text, /Current version:\*\* 1\.0\.4/, name);
    assert.doesNotMatch(text, /Unreleased/, name);
    assert.match(text, /what changed in this release/, name);
  }
  assert.match(read("README.md"), /python3 android\/build\.py/);
  assert.match(read("GUIDE.md"), /handed to the app you chose/);
  assert.match(read("guide.js"), /handed to the app you chose/);
  assert.doesNotMatch(read("GUIDE.md"), /install the web version/);
});
