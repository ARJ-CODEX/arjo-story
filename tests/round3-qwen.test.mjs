/* Round-3 review regression tests. Copyright (c) A.R.J.
   Evidence level E1: real core functions plus real app.js/desktop
   code extracted and executed against mocked Image/canvas/fs objects.
   Real phone touch, real photo decode memory, and a real packaged
   Windows build remain NOT TESTED.
   Locks in: 44 CSS px handle hit targets, the total decoded-photo
   budget with a pre-decode dimension guard, and Windows packaging
   that resolves assets inside the asar. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appJs = fs.readFileSync(path.join(root, "app.js"), "utf8");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "core.js"));

function slice(startNeedle, endNeedle) {
  const start = appJs.indexOf(startNeedle);
  const end = appJs.indexOf(endNeedle, start);
  assert.ok(start >= 0 && end > start, "extract " + startNeedle);
  return appJs.slice(start, end);
}

/* ---------- M1: handle hit area is a 44 CSS px touch target ---------- */

test("resize/rotate hit diameter is at least 44 CSS px at phone sizes", () => {
  for (const format of Object.values(Core.FORMATS)) {
    for (const displayWidth of [240, 280, 320, 360, 414, 768, 1240]) {
      const radius = Core.handleHitRadius(format.width, displayWidth);
      const diameterCss = 2 * radius * displayWidth / format.width;
      assert.ok(diameterCss >= Core.HANDLE_TOUCH_MIN_PX,
        format.id + " at " + displayWidth + "px display: hit diameter " +
        diameterCss.toFixed(1) + " CSS px");
      /* A tap 21 CSS px from the handle center must still hit. */
      const offsetDesign = 21 * format.width / displayWidth;
      assert.ok(offsetDesign < radius,
        format.id + " offset tap hits at " + displayWidth + "px display");
    }
  }
  /* Neighbor: on a large display the previous generous radius is
     kept, never shrunk, and a missing display size falls back to it. */
  assert.equal(Core.handleHitRadius(1080, 1240), Math.max(46, 1080 * 0.055));
  assert.equal(Core.handleHitRadius(1920, 0), Math.max(46, 1920 * 0.055));
  assert.equal(Core.handleHitRadius(1080, NaN), Math.max(46, 1080 * 0.055));
  /* Both handles use the computed radius; the drawn circle stays 30. */
  assert.match(appJs, /Core\.handleHitRadius\(f\.width,\s*\n?\s*canvas\.getBoundingClientRect\(\)\.width\)/);
  assert.equal((appJs.match(/< handleR\)/g) || []).length, 2,
    "resize and rotate both hit-test against handleR");
  assert.match(appJs, /c\.arc\(sb\.w \/ 2 \+ 14, sb\.h \/ 2 \+ 14, 30,/);
  assert.match(appJs, /c\.arc\(0, -sb\.h \/ 2 - 104, 30,/);
});

/* ---------- M2: decoded-photo budget and dimension guard ---------- */

test("decode plan bounds 61 full-size photos to the total budget", () => {
  const dims = Array.from({ length: 61 }, () => ({ width: 1440, height: 1440 }));
  const plan = Core.decodePlan(dims);
  const total = plan.reduce((sum, t) => sum + t.width * t.height, 0);
  assert.ok(total <= Core.MAX_TOTAL_DECODE_PIXELS,
    "61 photos planned at " + total + " px, budget " +
    Core.MAX_TOTAL_DECODE_PIXELS);
  assert.ok(plan.every((t) => t.width > 400 && t.width === t.height),
    "every photo stays usable and square, none dropped");
  /* Neighbor: a design under the budget is not downscaled at all. */
  assert.deepEqual(Core.decodePlan([{ width: 1440, height: 1080 },
                                   { width: 800, height: 600 }]),
    [{ width: 1440, height: 1080 }, { width: 800, height: 600 }]);
  /* Per-photo caps apply even to a single huge photo. */
  const [huge] = Core.decodePlan([{ width: 8000, height: 8000 }]);
  assert.ok(huge.width <= Core.MAX_PHOTO_SIDE);
  assert.ok(huge.width * huge.height <= Core.MAX_PHOTO_PIXELS);
  const [wide] = Core.decodePlan([{ width: 4000, height: 1000 }]);
  assert.ok(wide.width <= Core.MAX_PHOTO_SIDE && wide.width === wide.height * 4);
  assert.deepEqual(Core.decodePlan([{ width: 0, height: 10 }, null, {}]),
    [{ width: 0, height: 0 }, { width: 0, height: 0 }, { width: 0, height: 0 }]);
  assert.deepEqual(Core.decodePlan(null), []);
});

function pngBytes(width, height) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "ascii");
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}
const pngDataUrl = (w, h) =>
  "data:image/png;base64," + pngBytes(w, h).toString("base64");

test("photo headers are read without decoding; oversized is refused", () => {
  assert.deepEqual(Core.photoDimensions(pngDataUrl(1440, 1080)),
    { width: 1440, height: 1080 });
  assert.equal(Core.photoTooLargeToDecode(
    Core.photoDimensions(pngDataUrl(20000, 20000))), true,
    "crafted huge PNG is over the hard guard");
  assert.equal(Core.photoTooLargeToDecode({ width: 8192, height: 4096 }),
    false, "exactly at the guard still decodes");
  assert.equal(Core.photoTooLargeToDecode({ width: 8193, height: 10 }), true);
  assert.equal(Core.photoTooLargeToDecode(null), false);
  assert.equal(Core.photoTooLargeToDecode({ width: 1440, height: 1440 }), false);

  /* JPEG: APP0 segment, then SOF0 carrying height then width. */
  const jpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    Buffer.alloc(14),
    Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x38, 0x05, 0xa0]),
    Buffer.alloc(10),
  ]);
  assert.deepEqual(Core.photoDimensionsFromBytes(jpeg),
    { width: 1440, height: 1080 });

  /* WebP VP8X, VP8L, and lossy VP8 headers. */
  const riff = (chunk, payload) => Buffer.concat([
    Buffer.from("RIFF", "ascii"), Buffer.from([0, 0, 0, 0]),
    Buffer.from("WEBP" + chunk, "ascii"), Buffer.from([0, 0, 0, 0]),
    payload,
  ]);
  const vp8x = Buffer.alloc(10);
  vp8x.writeUIntLE(1919, 4, 3);
  vp8x.writeUIntLE(1079, 7, 3);
  assert.deepEqual(Core.photoDimensionsFromBytes(riff("VP8X", vp8x)),
    { width: 1920, height: 1080 });
  const bits = (639 | (479 << 14)) >>> 0;
  const vp8l = Buffer.alloc(5);
  vp8l[0] = 0x2f;
  vp8l.writeUInt32LE(bits, 1);
  assert.deepEqual(Core.photoDimensionsFromBytes(
    riff("VP8L", Buffer.concat([vp8l, Buffer.alloc(5)]))),
    { width: 640, height: 480 });
  const vp8 = Buffer.alloc(10);
  vp8.set([0x9d, 0x01, 0x2a], 3);
  vp8.writeUInt16LE(1280, 6);
  vp8.writeUInt16LE(720, 8);
  assert.deepEqual(Core.photoDimensionsFromBytes(riff("VP8 ", vp8)),
    { width: 1280, height: 720 });

  /* Garbage and truncated headers fall back instead of guessing. */
  assert.equal(Core.photoDimensionsFromBytes(Buffer.alloc(64)), null);
  assert.equal(Core.photoDimensionsFromBytes(pngBytes(10, 10).subarray(0, 10)),
    null);
  assert.equal(Core.photoDimensions("data:photo-1"), null);
  assert.equal(Core.photoDimensions(null), null);
});

class FakeImage {
  constructor() {
    this.complete = false;
    this.naturalWidth = 0;
    this.naturalHeight = 0;
    this.listeners = { load: new Set(), error: new Set() };
    FakeImage.instances.push(this);
  }
  addEventListener(kind, fn) { this.listeners[kind].add(fn); }
  removeEventListener(kind, fn) { this.listeners[kind].delete(fn); }
  fireLoad(width, height) {
    this.complete = true;
    this.naturalWidth = width;
    this.naturalHeight = height;
    [...this.listeners.load].forEach((fn) => fn());
  }
}
FakeImage.instances = [];

function makeImageEnv(design) {
  FakeImage.instances = [];
  const toasts = [];
  const fakeDocument = {
    createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({ drawImage() {} }),
    }),
  };
  const code =
    "var imageCache = new Map(); var bgCache = { key: 'x' };\n" +
    slice("  var IMAGE_CACHE_MAX", "  function drawCover") +
    slice("  function preloadDesignImages() {",
          "  function renderExportCanvas() {") +
    "\nreturn { getImage, preloadDesignImages, imageCache };";
  const factory = new Function(
    "Core", "Image", "design", "draw", "document", "toast", code);
  const api = factory(Core, FakeImage, design, () => {}, fakeDocument,
    (msg) => toasts.push(msg));
  return { api, toasts };
}

const photoDesign = (srcs, bgSrc) => ({
  background: bgSrc
    ? { kind: "photo", image: bgSrc } : { kind: "gradient", image: null },
  layers: srcs.map((image) => ({ type: "photo", image })),
});

test("61 decoded photos are retained downscaled within the budget", async () => {
  const srcs = Array.from({ length: 60 }, (_, i) => "data:photo-" + i);
  const env = makeImageEnv(photoDesign(srcs, "data:bg"));
  const pending = env.api.preloadDesignImages();
  assert.equal(FakeImage.instances.length, 61);
  FakeImage.instances.forEach((img) => img.fireLoad(1440, 1440));
  await pending;
  assert.equal(env.api.imageCache.size, 61, "no photo evicted");
  let total = 0;
  for (const src of ["data:bg", ...srcs]) {
    const drawable = env.api.getImage(src);
    assert.ok(drawable, src + " still drawable for export");
    const w = drawable.naturalWidth || drawable.width;
    const h = drawable.naturalHeight || drawable.height;
    assert.ok(w > 400 && h > 400, src + " kept at a usable size");
    total += w * h;
  }
  assert.ok(total <= Core.MAX_TOTAL_DECODE_PIXELS,
    "retained decoded total " + total + " within budget " +
    Core.MAX_TOTAL_DECODE_PIXELS);
});

test("oversized photo is never decoded and export preload rejects", async () => {
  const huge = pngDataUrl(20000, 20000);
  const env = makeImageEnv(photoDesign([huge], null));
  assert.equal(env.api.getImage(huge), null);
  assert.equal(FakeImage.instances.length, 0, "no decode was started");
  assert.equal(env.toasts.length, 1, "refusal is reported once, honestly");
  assert.match(env.toasts[0], /too large to open safely/);
  await assert.rejects(env.api.preloadDesignImages(), /decode-budget/);
  assert.equal(FakeImage.instances.length, 0, "preload also refuses");
  assert.equal(env.toasts.length, 1, "still one toast, not a storm");

  /* Neighbor: an ordinary photo decodes and is kept full-size. */
  const normal = pngDataUrl(800, 600);
  const env2 = makeImageEnv(photoDesign([normal], null));
  assert.equal(env2.api.getImage(normal), null, "loading first");
  FakeImage.instances[0].fireLoad(800, 600);
  const drawable = env2.api.getImage(normal);
  assert.equal(drawable, FakeImage.instances[0],
    "under-budget photo is not downscaled");
  await env2.api.preloadDesignImages();
  assert.equal(env2.toasts.length, 0);
});

test("photo import guards dimensions and resizes during decode", () => {
  const importBlock = slice("  function importPhoto(file) {",
    "  /* ---------- panel building helpers ---------- */");
  assert.match(importBlock, /file\.slice\(0, 262144\)/);
  assert.match(importBlock, /Core\.photoDimensionsFromBytes/);
  assert.match(importBlock, /Core\.photoTooLargeToDecode\(dims\)/);
  assert.match(importBlock, /dimensions are too large to open safely/);
  assert.match(importBlock, /opts\.resizeWidth = 1440/);
  assert.match(importBlock, /opts\.resizeHeight = 1440/);
  assert.match(importBlock, /imageOrientation: "from-image"/,
    "orientation handling kept");
});

/* ---------- Windows packaging: assets resolve inside the asar ---------- */

test("desktop build files cover every runtime asset and exist", () => {
  const desktopPkg = JSON.parse(
    fs.readFileSync(path.join(root, "desktop/package.json"), "utf8"));
  assert.equal(desktopPkg.version, "1.0.5");
  assert.equal(JSON.parse(
    fs.readFileSync(path.join(root, "package.json"), "utf8")).version, "1.0.5");
  assert.equal(desktopPkg.build.asar, true, "asar packaging is explicit");
  const files = desktopPkg.build.files;
  for (const entry of files) {
    assert.ok(fs.existsSync(path.resolve(root, "desktop", entry)),
      "build.files entry exists: " + entry);
  }
  const shipped = new Set(files.map((f) => f.replace(/^\.\.\//, "")));

  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const runtime = new Set(
    [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith("http")));
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
  manifest.icons.forEach((icon) => runtime.add(icon.src));
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const swAssets = sw.match(/const ASSETS = \[([^\]]+)\]/)[1]
    .match(/"([^"]+)"/g).map((s) => s.slice(1, -1))
    .filter((a) => a !== "./");
  swAssets.forEach((a) => runtime.add(a));
  runtime.add("sw.js");        /* registered by app.js */
  runtime.add("icon-512.png"); /* BrowserWindow icon in main.js */
  runtime.add(desktopPkg.build.win.icon.replace(/^\.\.\//, ""));
  for (const asset of runtime) {
    assert.ok(shipped.has(asset), "desktop files missing runtime asset " + asset);
    assert.ok(fs.existsSync(path.join(root, asset)), asset + " exists");
  }
  assert.ok(shipped.has("main.js") && shipped.has("preload.js"));
  assert.equal(desktopPkg.main, "main.js");
});

test("appRoot resolves packaged (asar) and development layouts", () => {
  const main = fs.readFileSync(path.join(root, "desktop/main.js"), "utf8");
  const start = main.indexOf("function appRoot() {");
  const end = main.indexOf("\n}\n", start);
  assert.ok(start >= 0 && end > start, "appRoot extracted");
  const code = main.slice(start, end + 2) + "\nreturn appRoot;";
  const fakePath = require("node:path").posix;
  function run(dirname, existing) {
    const factory = new Function("fs", "path", "__dirname", code);
    const appRoot = factory(
      { existsSync: (p) => existing.includes(p) }, fakePath, dirname);
    return appRoot();
  }
  /* Packaged: electron-builder flattened ../ assets beside main.js. */
  assert.equal(
    run("/app/resources/app.asar", ["/app/resources/app.asar/index.html"]),
    "/app/resources/app.asar");
  /* Development: assets sit in the parent folder. */
  assert.equal(
    run("/repo/desktop", ["/repo/index.html"]), "/repo");
  /* Neither: fall back to __dirname instead of escaping the package. */
  assert.equal(run("/app/resources/app.asar", []), "/app/resources/app.asar");

  assert.match(main, /loadFile\(path\.join\(appRoot\(\), "index\.html"\)\)/);
  assert.match(main, /icon: path\.join\(appRoot\(\), "icon-512\.png"\)/);
  assert.match(main, /preload: path\.join\(__dirname, "preload\.js"\)/);
  assert.ok(!/loadFile\(path\.join\(__dirname, "\.\."/.test(main),
    "no unconditional parent-folder load outside the asar");
});
