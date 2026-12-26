/* Android 15 edge-to-edge safe-area regression tests. Copyright (c) A.R.J.
   Evidence level E1: source-level assertions on the native shell and
   version consistency. Real Android 15 device rendering remains
   NOT TESTED.
   Android 15 enforces edge-to-edge for targetSdk 35, so without inset
   padding the WebView draws under the status/navigation bars and the
   display cutout, hiding the top bar and bottom menu. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const mainActivity = read("android/src/com/arj/arjostory/MainActivity.java");
const manifest = read("android/AndroidManifest.xml");

test("Android 15 shell pads the WebView by the safe-area insets", () => {
  assert.match(manifest, /targetSdkVersion="35"/,
    "targetSdk 35 is what triggers edge-to-edge enforcement");
  assert.match(mainActivity, /Build\.VERSION\.SDK_INT >= 35/,
    "inset handling is gated to Android 15+; older Android fits the window");
  assert.match(mainActivity, /setOnApplyWindowInsetsListener/);
  assert.match(mainActivity, /WindowInsets\.Type\.systemBars\(\)/);
  assert.match(mainActivity, /WindowInsets\.Type\.displayCutout\(\)/);
  assert.match(mainActivity, /WindowInsets\.Type\.ime\(\)/,
    "keyboard inset included: adjustResize no longer resizes edge-to-edge");
  assert.match(mainActivity,
    /v\.setPadding\(safe\.left, safe\.top, safe\.right, safe\.bottom\)/,
    "all four sides padded, not just top/bottom");
  assert.match(mainActivity, /WindowInsets\.CONSUMED/,
    "insets consumed so nothing double-applies them");
  assert.match(mainActivity, /requestApplyInsets\(\)/,
    "insets requested after the content view is set");
  const listenerAt = mainActivity.indexOf("setOnApplyWindowInsetsListener");
  const contentAt = mainActivity.indexOf("setContentView(web)");
  assert.ok(listenerAt >= 0 && contentAt > listenerAt,
    "listener installed before setContentView so the first insets apply");
});

test("page opts into the full viewport the insets then trim", () => {
  assert.match(read("index.html"), /viewport-fit=cover/);
});

test("version 1.0.5 is consistent everywhere", () => {
  for (const f of ["package.json", "mobile/package.json", "desktop/package.json"]) {
    assert.equal(JSON.parse(read(f)).version, "1.0.5", f);
  }
  for (const f of ["package-lock.json", "mobile/package-lock.json",
                   "desktop/package-lock.json"]) {
    const lock = JSON.parse(read(f));
    assert.equal(lock.version, "1.0.5", f);
    assert.equal(lock.packages[""].version, "1.0.5", f);
  }
  assert.match(manifest, /versionCode="10005"/);
  assert.match(manifest, /versionName="1\.0\.5"/);
  for (const f of ["README.md", "GUIDE.md", "guide.js"]) {
    assert.ok(read(f).includes("1.0.5"), f);
    assert.ok(read(f).includes("ARJO-Story-1.0.5-android.apk"), f);
    assert.ok(!read(f).includes("1.0.4"), f + " has no stale version");
  }
  assert.match(read("CHANGELOG.md"), /## \[1\.0\.5\] - 2026-12-26/);
});
