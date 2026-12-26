/* ARJO Story core tests. Copyright (c) A.R.J. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Core = require("../core.js");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

test("formats have exact export dimensions", () => {
  assert.deepEqual([Core.FORMATS.story.width, Core.FORMATS.story.height], [1080, 1920]);
  assert.deepEqual([Core.FORMATS.square.width, Core.FORMATS.square.height], [1080, 1080]);
  assert.deepEqual([Core.FORMATS.portrait.width, Core.FORMATS.portrait.height], [1080, 1350]);
  assert.deepEqual([Core.FORMATS.wide.width, Core.FORMATS.wide.height], [1920, 1080]);
});

test("blank design is valid and editable", () => {
  const d = Core.blankDesign("story");
  assert.equal(d.format, "story");
  assert.ok(d.layers.length >= 3);
  assert.equal(Core.sanitizeDesign(d).layers.length, d.layers.length);
});

test("every template applies cleanly in every format", () => {
  for (const t of Core.TEMPLATES) {
    for (const f of Object.keys(Core.FORMATS)) {
      const d = Core.applyTemplate(t.id, f);
      assert.ok(d, t.id);
      assert.equal(d.format, f);
      assert.ok(d.layers.length >= 3, t.id + " layers");
      assert.ok(d.layers.every((l) => l.id && l.type));
    }
  }
  assert.equal(Core.applyTemplate("nope"), null);
  assert.ok(Core.TEMPLATES.length >= 8);
});

test("hostile designs are sanitized", () => {
  const evil = {
    name: "<script>alert(1)</script>".repeat(20),
    format: "story; DROP",
    background: { kind: "photo", image: "javascript:alert(1)", color: "red;}", gradient: "x", dim: 99 },
    filter: "url(evil)", effect: "<b>",
    layers: [
      { type: "text", text: "<img src=x onerror=alert(1)>", x: 99, y: -99, size: 1e9, font: "evil", color: "expression(x)", align: "evil", outline: 999, opacity: 42 },
      { type: "photo", image: "data:text/html;base64,PHNjcmlwdD4=" },
      { type: "shape", shape: "evil", color: "#ZZZZZZ" },
      { type: "script", text: "x" },
      null, "string", 42, []
    ]
  };
  const d = Core.sanitizeDesign(evil);
  assert.equal(d.format, "story");
  assert.equal(d.background.kind, "gradient");
  assert.equal(d.background.image, null);
  assert.equal(d.filter, "none");
  assert.equal(d.effect, "none");
  assert.ok(d.name.length <= 80);
  assert.equal(d.layers.length, 2);
  const text = d.layers[0];
  assert.ok(text.x <= 1.5 && text.y >= -0.5 && text.size <= 1600 && text.opacity <= 1);
  assert.equal(text.font, "sans");
  assert.equal(text.color, "#fff8ec");
  assert.equal(d.layers[1].shape, "star");
  assert.equal(Core.sanitizeDesign(null), null);
  assert.equal(Core.sanitizeDesign("x"), null);
  assert.equal(Core.sanitizeDesign([1, 2]), null);
});

test("layer count and text length are capped", () => {
  const many = { layers: Array.from({ length: 500 }, () => Core.textLayer("x".repeat(5000))) };
  const d = Core.sanitizeDesign(many);
  assert.equal(d.layers.length, Core.MAX_LAYERS);
  assert.ok(d.layers[0].text.length <= 500);
});

test("image validation accepts only bounded raster data URLs", () => {
  assert.ok(Core.safeImage("data:image/png;base64,iVBORw0KGgo="));
  assert.ok(Core.safeImage("data:image/jpeg;base64,/9j/4AAQ"));
  assert.equal(Core.safeImage("data:image/svg+xml;base64,PHN2Zz4="), null);
  assert.equal(Core.safeImage("https://example.invalid/x.png"), null);
  assert.equal(Core.safeImage("data:image/png;base64," + "A".repeat(7000000)), null);
  assert.equal(Core.safeImage(null), null);
});

test("history undo and redo behave and cap", () => {
  const h = Core.createHistory(3);
  const a = Core.blankDesign("story");
  h.push(a);
  const b = Core.clone(a); b.name = "B";
  h.push(b);
  const c = Core.clone(a); c.name = "C";
  assert.equal(h.undo(c).name, "B");
  assert.equal(h.redo(b).name, "C");
  for (let i = 0; i < 10; i++) h.push(a);
  assert.ok(h.sizes().past <= 3);
  assert.equal(Core.createHistory().undo(a), null);
});

test("draft list sanitization drops hostile entries", () => {
  const drafts = Core.sanitizeDraftList([
    { id: "ok-1", name: "Good", updatedAt: 1700000000000, design: Core.blankDesign("square") },
    { id: "bad id!", name: 42, updatedAt: "x", design: null },
    "junk", null,
    ...Array.from({ length: 100 }, () => ({ design: Core.blankDesign("story") }))
  ]);
  assert.ok(drafts.length <= Core.MAX_DRAFTS);
  assert.equal(drafts[0].name, "Good");
  assert.deepEqual(Core.sanitizeDraftList("nope"), []);
});

test("export file names are safe and exact", () => {
  const d = Core.blankDesign("portrait");
  d.name = "My Sale!! ../../etc";
  assert.equal(Core.exportFileName(d, "png"), "my-sale-etc-1080x1350.png");
  assert.ok(Core.exportFileName(Core.blankDesign("wide"), "jpg").endsWith("-1920x1080.jpg"));
  assert.ok(Core.exportFileName(null, "png").includes("1080x1920"));
});

test("filters, safe zone, and fonts are complete", () => {
  for (const f of Core.FILTERS) assert.ok(Core.filterCss(f));
  assert.equal(Core.filterCss("evil"), "none");
  const zone = Core.safeZone("story");
  assert.ok(zone.top >= 0.14 && zone.bottom >= 0.2 && zone.side >= 0.06);
  assert.ok(Core.FONTS.length >= 8);
  assert.ok(Core.FONTS.every((f) => !/https?:|url\(/.test(f.stack)));
  assert.ok(Core.SHAPES.length >= 12);
  assert.ok(Core.GRADIENTS.length >= 8);
});

test("license keys validate format and checksum", () => {
  const body = "ABCD1234";
  const key = "ARJO-ABCD-1234-" + Core.licenseChecksum(body);
  assert.equal(Core.validateLicenseKey(key).valid, true);
  assert.equal(Core.validateLicenseKey(key.toLowerCase()).valid, true);
  assert.equal(Core.validateLicenseKey("ARJO-ABCD-1234-XXXX").valid, false);
  assert.equal(Core.validateLicenseKey("hello").valid, false);
  assert.equal(Core.validateLicenseKey(null).valid, false);
  assert.ok(Core.ENTITLEMENTS.free.includes("no-watermark"));
});

test("stress: sanitize and clone large designs repeatedly", () => {
  const start = Date.now();
  for (let i = 0; i < 300; i++) {
    const d = Core.applyTemplate(Core.TEMPLATES[i % Core.TEMPLATES.length].id, "story");
    d.layers = d.layers.concat(Array.from({ length: 40 }, (_, j) => Core.shapeLayer(Core.SHAPES[j % 12])));
    const clean = Core.sanitizeDesign(JSON.parse(JSON.stringify(d)));
    assert.ok(clean.layers.length <= Core.MAX_LAYERS);
  }
  assert.ok(Date.now() - start < 10000, "stress within budget");
});

test("repository content rules: English brand, license, no third-party names", () => {
  const files = ["index.html", "app.js", "core.js", "guide.js", "style.css", "README.md",
    "GUIDE.md", "CHANGELOG.md", "LESSONS.md", "docs/RESEARCH.md", "LICENSE",
    "manifest.webmanifest", "mobile/README.md"];
  const banned = ["can" + "va", "un" + "fold", "mo" + "jo", "insto" + "ries", "cap" + "cut",
    "in" + "shot", "vs" + "co", "insta" + "gram", "tik" + "tok", "snap" + "chat",
    "whats" + "app", "face" + "book", "you" + "tube", "pinte" + "rest"];
  for (const f of files) {
    const text = read(f).toLowerCase();
    for (const word of banned) assert.ok(!new RegExp("\\b" + word + "\\b").test(text), `${f} must not mention ${word}`);
    assert.ok(!text.includes("for" + "ge"), `${f} must be ARJO only`);
  }
  assert.ok(read("LICENSE").includes("A.R.J Proprietary License"));
  assert.ok(read("index.html").includes("ARJO Story"));
  assert.ok(read("index.html").includes("Content-Security-Policy"));
  assert.ok(!read("app.js").includes("innerHTML"), "no innerHTML injection surface");
  assert.ok(!read("app.js").includes("eval("), "no eval");
});

test("manifest and icons are accurate", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.name, "ARJO Story");
  assert.equal(manifest.display, "standalone");
  for (const icon of manifest.icons) {
    const buf = fs.readFileSync(path.join(root, icon.src));
    assert.equal(buf.readUInt32BE(16), Number(icon.sizes.split("x")[0]), icon.src + " width");
    assert.equal(buf.readUInt32BE(20), Number(icon.sizes.split("x")[1]), icon.src + " height");
  }
  for (const [file, size] of [["icon-1024.png", 1024], ["apple-touch-icon.png", 180], ["icon-192.png", 192]]) {
    const buf = fs.readFileSync(path.join(root, file));
    assert.equal(buf.readUInt32BE(16), size, file);
  }
  const ico = fs.readFileSync(path.join(root, "favicon.ico"));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.ok(ico.readUInt16LE(4) >= 5, "ICO has multiple sizes");
  const svg = read("icon.svg");
  assert.ok(!/#fff|#ffffff|white/i.test(svg), "icon has no white");
  assert.ok(read("index.html").includes(svg.trim().slice(0, 120)), "embedded icon matches icon.svg");
  const sw = read("sw.js");
  assert.ok(sw.includes("allSettled"), "service worker tolerates missing assets");
});

test("desktop and mobile shells are hardened", () => {
  const main = read("desktop/main.js");
  for (const needle of ["contextIsolation: true", "nodeIntegration: false", "sandbox: true",
    "requestSingleInstanceLock", "setWindowOpenHandler", "setPermissionRequestHandler"]) {
    assert.ok(main.includes(needle), needle);
  }
  const cap = JSON.parse(read("mobile/capacitor.config.json"));
  assert.equal(cap.appName, "ARJO Story");
  assert.equal(cap.server.cleartext, false);
  assert.equal(cap.android.allowMixedContent, false);
});

test("animation and performance rules", () => {
  const css = read("style.css");
  const app = read("app.js");
  assert.ok(css.includes("prefers-reduced-motion"), "reduced motion respected");
  assert.ok((css.match(/@keyframes/g) || []).length >= 7, "rich keyframe animation");
  assert.ok(css.includes("animation:riseIn"), "panel content entrance animation");
  assert.ok(css.includes(":active{transform:scale"), "press feedback on controls");
  assert.ok(!/transition:[^;]*(width|height|top|left|margin|padding)/.test(css),
    "no layout-property transitions (transform/opacity only)");
  assert.ok(app.includes("requestAnimationFrame"), "canvas draws are rAF-batched");
  assert.ok(app.includes("reducedMotion"), "JS respects reduced motion for canvas pop");
  assert.ok(app.includes("bgCache"), "background rendering is cached");
  assert.ok(app.includes("transientSnapshot"), "gestures do not serialize per input event");
});

test("strict import validation rejects non-designs and reports repairs", () => {
  assert.equal(Core.validateImport({}), null);
  assert.equal(Core.validateImport({ foo: 1 }), null);
  assert.equal(Core.validateImport(null), null);
  assert.equal(Core.validateImport("design"), null);
  assert.equal(Core.validateImport({ layers: [], background: {}, format: "evil" }), null);
  assert.equal(Core.validateImport({ layers: [], background: {}, version: 99 }), null);
  assert.equal(Core.validateImport({ layers: "x", background: {} }), null);
  const good = Core.validateImport(Core.blankDesign("wide"));
  assert.ok(good && good.design.format === "wide" && good.warnings.length === 0);
  const wrapped = Core.validateImport({ design: Core.blankDesign("square") });
  assert.ok(wrapped && wrapped.design.format === "square");
  const hostile = Core.validateImport({
    version: 1, format: "story",
    background: { kind: "photo", image: "javascript:alert(1)" },
    layers: [{ type: "script" }, Core.textLayer("Hi"), { type: "photo", image: "data:text/html;base64,x" }]
  });
  assert.ok(hostile);
  assert.equal(hostile.design.layers.length, 1);
  assert.ok(hostile.warnings.length >= 2, hostile.warnings.join(";"));
  const many = Core.validateImport({
    version: 1, format: "story", background: { kind: "color", color: "#d90429" },
    layers: Array.from({ length: 500 }, () => Core.shapeLayer("star"))
  });
  assert.equal(many.design.layers.length, Core.MAX_LAYERS);
  assert.ok(many.warnings.some((w) => w.includes("60")));
});

test("history is byte-budgeted for photo-heavy designs", () => {
  const bigPhoto = "data:image/jpeg;base64," + "A".repeat(700000);
  const design = Core.blankDesign("story");
  design.layers.push(Core.photoLayer(bigPhoto, { aspect: 1 }));
  assert.ok(Core.estimateBytes(design) > 650000);
  const h = Core.createHistory(50);
  for (let i = 0; i < 50; i++) { design.name = "Design " + i; h.push(design); }
  const sizes = h.sizes();
  assert.ok(sizes.past >= 1 && sizes.past < 50, "past trimmed by bytes: " + sizes.past);
  assert.ok(h.undo(design), "undo still works after trimming");
});

test("stress: many drafts, layers, hostile imports, long session", () => {
  const start = Date.now();
  // 40 drafts at the cap, each with many layers
  const drafts = Array.from({ length: 80 }, (_, i) => {
    const d = Core.applyTemplate(Core.TEMPLATES[i % Core.TEMPLATES.length].id, "story");
    d.layers = d.layers.concat(Array.from({ length: 50 }, (_, j) => Core.shapeLayer(Core.SHAPES[j % 12])));
    return { id: "draft-" + i, name: "Draft " + i, updatedAt: Date.now() - i * 1000, design: d };
  });
  const cleanDrafts = Core.sanitizeDraftList(drafts);
  assert.equal(cleanDrafts.length, Core.MAX_DRAFTS);
  const draftsJson = JSON.stringify(cleanDrafts);
  assert.equal(Core.sanitizeDraftList(JSON.parse(draftsJson)).length, Core.MAX_DRAFTS);

  // Hostile import fuzz: never throws, never returns an unsafe design
  const junk = [undefined, null, 0, "", [], [null], { layers: [null, 42, "x", [], {}], background: [] },
    { layers: [{ type: "text", text: "x".repeat(100000), size: Infinity, x: NaN }], background: { kind: "photo", image: "data:image/png;base64," + "A".repeat(7000000) } },
    { layers: Array.from({ length: 10000 }, () => ({ type: "shape", shape: "star" })), background: {} }];
  for (const item of junk) {
    const result = Core.validateImport(item);
    if (result) {
      assert.ok(result.design.layers.length <= Core.MAX_LAYERS);
      assert.ok(!JSON.stringify(result.design).includes("javascript:"));
    }
  }

  // Long session: 3000 edit/undo/redo cycles stay bounded
  const h = Core.createHistory(50);
  let design = Core.blankDesign("story");
  for (let i = 0; i < 3000; i++) {
    h.push(design);
    design = Core.clone(design);
    design.name = "Session " + i;
    design.layers[0].rotation = (i % 360) - 180;
    design = Core.sanitizeDesign(design);
    if (i % 500 === 499) { const prev = h.undo(design); assert.ok(prev); assert.ok(h.redo(prev)); }
  }
  assert.ok(h.sizes().past <= 50);
  assert.ok(Date.now() - start < 15000, "stress within budget: " + (Date.now() - start) + "ms");
});

test("date and filename edge cases", () => {
  const drafts = Core.sanitizeDraftList([
    { name: "Future", updatedAt: 99999999999999, design: Core.blankDesign("story") },
    { name: "Negative", updatedAt: -5000, design: Core.blankDesign("story") },
    { name: "Text date", updatedAt: "yesterday", design: Core.blankDesign("story") }
  ]);
  assert.ok(drafts[0].updatedAt <= 4102444800000);
  assert.equal(drafts[1].updatedAt, 0);
  assert.equal(drafts[2].updatedAt, 0);
  const d = Core.blankDesign("story");
  d.name = "★★★";
  assert.equal(Core.exportFileName(d, "png"), "arjo-story-1080x1920.png");
  d.name = "";
  assert.ok(Core.exportFileName(d, "jpg").endsWith("-1080x1920.jpg"));
});

test("packaging and storage-safety wiring", () => {
  const sw = read("sw.js");
  assert.ok(sw.includes("arjo-story-v10"), "cache version bumped");
  assert.ok(sw.includes('event.request.mode === "navigate"'), "offline navigation fallback");
  for (const asset of ["index.html", "style.css", "core.js", "guide.js", "app.js",
    "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png",
    "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico"]) {
    assert.ok(fs.existsSync(path.join(root, asset)), asset + " exists for SW cache");
    assert.ok(sw.includes(asset), asset + " in SW cache list");
  }
  assert.ok(read("mobile/scripts/stage-web.mjs").includes('"sw.js"'), "Android staging includes sw.js");
  assert.ok(read("desktop/package.json").includes("../sw.js"), "Windows packaging includes sw.js");
  const app = read("app.js");
  for (const needle of ["validateImport", "Import this draft?", "Automatic backup",
    "Replace saved draft?", "Draft limit reached", "Not saved — storage full",
    "preloadDesignImages", "preserveCorrupt", "drawCover(c, img, pb.w, pb.h, -pb.w / 2, -pb.h / 2)"]) {
    assert.ok(app.includes(needle), needle);
  }
  assert.ok(!app.includes("Backgr."), "menu label is not truncated");
  assert.ok(read("guide.js").includes("Importing a draft file"), "in-app guide covers import preview");
  assert.ok(read("GUIDE.md").includes("automatic backup"), "GUIDE.md covers auto-backup");
  assert.ok(read("README.md").includes("not eligible"), "README distribution note is consistent with proprietary license");
  for (const needle of ['"storage"', "Saved in another tab", "Keep both and remove oldest"]) {
    assert.ok(app.includes(needle), needle);
  }
  const css = read("style.css");
  assert.ok(!/font-size:1[01](\.\d+)?px/.test(css), "no tiny fonts");
  assert.ok(css.includes('input[type="range"]{width:100%;accent-color:var(--red);height:44px}'), "44px range touch target");
  assert.ok(fs.existsSync(path.join(root, ".github/workflows/ci.yml")), "CI workflow present");
  assert.ok((app.match(/scheduleAutosave\(\)/g) || []).length >= 4, "name typing autosaves");
});
