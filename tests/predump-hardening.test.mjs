/* Pre-dump hardening regression tests. Copyright (c) A.R.J.
   Evidence level E1 (static/unit) unless noted. Locks in the
   2026-12-22 pre-dump matrix fixes: committed lockfiles with
   lockfile-respecting CI installs, .gitignore coverage, every asset
   index.html loads being present in each package list, the in-repo
   Android SAF save bridge, and the redo-stack byte budget. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "core.js"));

test("lockfiles committed beside every manifest and match it", () => {
  for (const dir of [".", "mobile", "desktop"]) {
    const pkg = JSON.parse(read(path.join(dir, "package.json")));
    const lock = JSON.parse(read(path.join(dir, "package-lock.json")));
    assert.equal(lock.name, pkg.name, dir + " lock name");
    assert.equal(lock.version, pkg.version, dir + " lock version");
    assert.equal(lock.packages[""].version, pkg.version, dir + " lock root");
    for (const dep of Object.keys(pkg.dependencies || {})) {
      assert.ok(lock.packages["node_modules/" + dep],
        dir + " lock resolves " + dep);
    }
  }
});

test("workflows install from the lockfile, never floating", () => {
  for (const wf of ["ci.yml", "android.yml", "windows.yml"]) {
    const text = read(path.join(".github/workflows", wf));
    assert.doesNotMatch(text, /run:\s*npm install\b/, wf + " floating install");
  }
  assert.match(read(".github/workflows/android.yml"), /run: npm ci/);
  assert.match(read(".github/workflows/windows.yml"), /run: npm ci/);
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /run: npm ci/);
  assert.match(ci, /cache-dependency-path: package-lock\.json/);
  assert.match(ci, /test:browser/, "browser suite wired into CI");
  assert.match(ci, /test:stress/, "stress suite wired into CI");
});

test(".gitignore covers build output and secrets, not lockfiles", () => {
  const lines = read(".gitignore").split(/\r?\n/).map((l) => l.trim());
  for (const need of ["node_modules/", "mobile/www/", "mobile/android/",
    "desktop/dist/", "android/build/", "*.keystore", "*.jks", ".env"]) {
    assert.ok(lines.includes(need), ".gitignore missing " + need);
  }
  assert.ok(!lines.some((l) => /package-lock/.test(l)),
    "lockfiles must stay committed");
});

test("every asset index.html loads ships in stage, desktop and SW lists", () => {
  const html = read("index.html");
  const assets = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)]
    .map((m) => m[1]).filter((a) => !a.startsWith("http"));
  assert.ok(assets.includes("locale-en.js"), "index loads locale-en.js");
  const stage = read("mobile/scripts/stage-web.mjs");
  const desktop = JSON.parse(read("desktop/package.json")).build.files
    .map((f) => f.replace("../", ""));
  const sw = read("sw.js");
  for (const asset of assets) {
    assert.ok(stage.includes('"' + asset + '"'), "stage list missing " + asset);
    assert.ok(desktop.includes(asset), "desktop files missing " + asset);
    if (asset.endsWith(".js") || asset.endsWith(".css") || asset === "index.html") {
      assert.ok(sw.includes('"' + asset + '"'), "SW assets missing " + asset);
    }
  }
});

test("Capacitor export plugins are declared dependencies", () => {
  const pkg = JSON.parse(read("mobile/package.json"));
  assert.ok(pkg.dependencies["@capacitor/filesystem"]);
  assert.ok(pkg.dependencies["@capacitor/share"]);
  const app = read("app.js");
  assert.doesNotMatch(app, /Share\.share\(\{[^}]*url\s*:/,
    "Share.share({url: file://...}) is forbidden; files:[uri] only");
  assert.match(app, /files: \[written\.uri\]/);
});

test("Android shell carries the SAF save bridge and honest manifest", () => {
  const java = read("android/src/com/arj/arjostory/MainActivity.java");
  assert.match(java, /ACTION_CREATE_DOCUMENT/);
  assert.match(java, /saveBase64/);
  assert.match(java, /__arjoStorySaved/);
  assert.match(java, /"ArjoNativeSave"/);
  assert.match(java, /setDownloadListener/);
  assert.match(java, /enableOnBackInvokedCallback|OnBackInvokedCallback/);
  const manifest = read("android/AndroidManifest.xml");
  assert.match(manifest, /package="com\.arj\.arjostory"/);
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.doesNotMatch(manifest, /INTERNET|READ_EXTERNAL|WRITE_EXTERNAL/,
    "no broad permissions: SAF needs none");
  assert.match(manifest, /ic_launcher_round/);
  for (const density of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
    for (const kind of ["ic_launcher.png", "ic_launcher_round.png"]) {
      assert.ok(fs.existsSync(path.join(root,
        "android/res/mipmap-" + density, kind)), density + " " + kind);
    }
  }
});

test("launcher artwork is inset so launcher masks cannot crop it", () => {
  const buf = fs.readFileSync(path.join(root,
    "android/res/mipmap-xxxhdpi/ic_launcher.png"));
  const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
  const idat = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString();
    if (type === "IDAT") idat.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4, stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a),
          pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 255;
    }
  }
  let minX = width, maxX = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (out[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
  }
  assert.ok(maxX >= 0, "launcher icon has artwork");
  assert.ok(maxX - minX + 1 <= Math.round(width * 0.78),
    `artwork ${maxX - minX + 1}/${width} exceeds ~75% inset`);
});

test("history redo stack is byte-budgeted and interim edits clear redo", () => {
  const big = (name) => ({ name, background: {},
    layers: [{ image: "x".repeat(700000) }] });
  const history = Core.createHistory(50);
  let current = big("d0");
  for (let i = 1; i <= 50; i++) {
    history.push(current);
    current = big("d" + i);
  }
  let undos = 0;
  for (;;) {
    const prev = history.undo(current);
    if (!prev) break;
    current = prev;
    undos++;
  }
  assert.ok(undos > 0 && undos <= 50);
  const sizes = history.sizes();
  assert.ok(sizes.futureBytes <= 24 * 1024 * 1024 + 800000,
    "redo bytes capped: " + sizes.futureBytes);
  assert.ok(history.canRedo());
  const redone = history.redo(current);
  assert.ok(redone && typeof redone.name === "string", "redo still works");
  history.push(current); /* interim edit after undo */
  assert.equal(history.canRedo(), false, "new edit clears the redo stack");
});

test("license toasts follow the real storage result", () => {
  const app = read("app.js");
  assert.match(app, /if \(!store\(LS_LICENSE,/,
    "activation must not toast success when storing failed");
  assert.match(app, /could not be removed from this device/);
});

test("modal traps Tab focus and restores it on close", () => {
  const app = read("app.js");
  assert.match(app, /modalLastFocus/);
  assert.match(app, /e\.key !== "Tab"/);
});
