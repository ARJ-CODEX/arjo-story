/* Round-2 review regression tests. Copyright (c) A.R.J.
   Evidence level E1: real functions extracted from app.js/core.js and
   executed against mocked Image/storage/modal objects. Real phone
   (Capacitor backButton, SAF) and real Windows remain NOT TESTED.
   Locks in: image cache holding a full 60-photo design, preload
   dedupe with listener-safe waiters, FORMATS own-key checks, draft
   saves re-reading the stored list on confirm, one Back path for
   Capacitor, and the total design byte cap. */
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

/* ---------- B3: FORMATS own keys only ---------- */

test("prototype names are not formats anywhere in core", () => {
  for (const bad of ["toString", "constructor", "__proto__",
                     "hasOwnProperty", "valueOf", "story2", "", null, 42]) {
    assert.equal(Core.hasFormat(bad), false, String(bad));
    const d = Core.sanitizeDesign({ format: bad, background: {}, layers: [] });
    assert.equal(d.format, "story", "sanitize falls back: " + String(bad));
    assert.equal(Core.blankDesign(bad).format, "story");
    assert.equal(Core.exportFileName({ name: "x", format: bad }, "png"),
      "x-1080x1920.png", "no undefined dimensions: " + String(bad));
    assert.equal(Core.safeZone(bad).width, 1080);
    if (bad !== undefined) {
      assert.equal(Core.validateImport(
        { format: bad, background: {}, layers: [] }), null,
        "import rejects: " + String(bad));
    }
  }
  for (const good of ["story", "square", "portrait", "wide"]) {
    assert.equal(Core.hasFormat(good), true);
    assert.equal(Core.sanitizeDesign(
      { format: good, background: {}, layers: [] }).format, good);
    assert.ok(Core.validateImport({ format: good, background: {}, layers: [] }));
  }
  assert.equal(Core.filterCss("toString"), "none");
  assert.equal(Core.filterCss("constructor"), "none");
  assert.match(Core.filterCss("vivid"), /saturate/);
});

/* ---------- B6: total design byte cap ---------- */

const imgOf = (len) => "data:image/jpeg;base64," +
  "A".repeat(len - "data:image/jpeg;base64,".length);

test("sanitize caps total design bytes and keeps smaller later layers", () => {
  const big = imgOf(2000000);
  const report = {};
  const design = Core.sanitizeDesign({
    format: "story", name: "Big",
    background: { kind: "photo", image: big },
    layers: [
      ...Array.from({ length: 60 }, () => ({ type: "photo", image: big })),
      { type: "text", text: "still here" },
    ],
  }, report);
  assert.ok(Core.estimateBytes(design) <= Core.MAX_DESIGN_BYTES,
    "estimate " + Core.estimateBytes(design) + " within cap");
  assert.ok(report.droppedForSize > 50, "excess photos reported dropped");
  assert.ok(design.layers.some((l) => l.type === "text"),
    "text after dropped photos is kept");
  const json = JSON.stringify(design, null, 2);
  assert.ok(json.length < 8 * 1024 * 1024,
    "exported draft file stays under the 8 MB import limit");
  const back = Core.validateImport(JSON.parse(json));
  assert.ok(back, "own export re-imports");
  assert.ok(!back.warnings.some((w) => /design limit/.test(w)),
    "re-import needs no size repair");
});

test("design cap boundary: exactly at the cap fits, one byte over drops", () => {
  const bg = imgOf(5999999);
  const layerLen = Core.MAX_DESIGN_BYTES - 1024 - 1 - bg.length - 512;
  const atCap = Core.sanitizeDesign({
    format: "story", name: "x",
    background: { kind: "photo", image: bg },
    layers: [{ type: "photo", image: imgOf(layerLen) }],
  });
  assert.equal(atCap.layers.length, 1, "exactly at cap is kept");
  assert.equal(Core.estimateBytes(atCap), Core.MAX_DESIGN_BYTES);
  const report = {};
  const over = Core.sanitizeDesign({
    format: "story", name: "x",
    background: { kind: "photo", image: bg },
    layers: [{ type: "photo", image: imgOf(layerLen + 1) },
             { type: "photo", image: imgOf(1000) }],
  }, report);
  assert.equal(report.droppedForSize, 1);
  assert.equal(over.layers.length, 1, "smaller later photo still fits");
  assert.equal(over.layers[0].image.length, 1000);
});

test("sixty small photo layers plus background all fit and re-import", () => {
  const layers = Array.from({ length: 60 }, (_, i) => ({
    type: "photo", image: imgOf(100000) + "", id: "photo-" + i,
  }));
  /* Distinct sources, same size class. */
  layers.forEach((l, i) => {
    l.image = "data:image/jpeg;base64," + String(i).padStart(4, "0") +
      "A".repeat(100000);
  });
  const design = Core.sanitizeDesign({
    format: "story", name: "Sixty",
    background: { kind: "photo", image: imgOf(100000) },
    layers,
  });
  assert.equal(design.layers.length, 60, "all 60 photo layers kept");
  assert.ok(Core.estimateBytes(design) <= Core.MAX_DESIGN_BYTES);
  const result = Core.validateImport(
    JSON.parse(JSON.stringify(design, null, 2)));
  assert.ok(result);
  assert.equal(result.photos, 61);
  assert.deepEqual(result.warnings, []);
});

test("import preview warns when photos are removed for the size cap", () => {
  const big = imgOf(2000000);
  const result = Core.validateImport({
    format: "story", background: { kind: "photo", image: big },
    layers: Array.from({ length: 10 }, () => ({ type: "photo", image: big })),
  });
  assert.ok(result.warnings.some((w) => /7 MB design limit/.test(w)),
    result.warnings.join("; "));
  assert.ok(!result.warnings.some((w) => /invalid layer/.test(w)),
    "size drops are not mislabeled invalid");
});

/* ---------- B1 + B2: cache size, preload dedupe/listeners ---------- */

class FakeImage {
  constructor() {
    this.complete = false;
    this.naturalWidth = 0;
    this.listeners = { load: new Set(), error: new Set() };
    FakeImage.instances.push(this);
  }
  addEventListener(kind, fn) { this.listeners[kind].add(fn); }
  removeEventListener(kind, fn) { this.listeners[kind].delete(fn); }
  fire(kind) {
    if (kind === "load") { this.complete = true; this.naturalWidth = 100; }
    if (kind === "error") { this.complete = true; this.naturalWidth = 0; }
    [...this.listeners[kind]].forEach((fn) => fn());
  }
}
FakeImage.instances = [];

function makeImageEnv(design) {
  FakeImage.instances = [];
  let draws = 0;
  const code =
    "var imageCache = new Map(); var bgCache = { key: 'x' };\n" +
    slice("  var IMAGE_CACHE_MAX", "  function drawCover") +
    slice("  function preloadDesignImages() {",
          "  function renderExportCanvas() {") +
    "\nreturn { getImage, preloadDesignImages, imageCache," +
    " setDesign: (d) => { design = d; } };";
  const factory = new Function("Core", "Image", "design", "draw", code);
  const api = factory(Core, FakeImage, design, () => { draws++; });
  return { api, draws: () => draws };
}

const photoDesign = (srcs, bgSrc) => ({
  background: bgSrc
    ? { kind: "photo", image: bgSrc } : { kind: "gradient", image: null },
  layers: srcs.map((image) => ({ type: "photo", image })),
});

test("cache holds background plus all 60 photo layers for export", async () => {
  const srcs = Array.from({ length: 60 }, (_, i) => "data:photo-" + i);
  const env = makeImageEnv(photoDesign(srcs, "data:bg"));
  /* Fill the cache with a previous design first: eviction must drop
     those, never photos of the design being exported. */
  for (let i = 0; i < 61; i++) env.api.getImage("data:old-" + i);
  const pending = env.api.preloadDesignImages();
  FakeImage.instances.forEach((img) => img.fire("load"));
  await pending;
  assert.equal(env.api.imageCache.size, 61);
  for (const src of ["data:bg", ...srcs]) {
    assert.ok(env.api.imageCache.has(src), src + " still cached");
    assert.ok(env.api.getImage(src), src + " drawable for export");
  }
  /* Neighbor: cache stays bounded when more designs pass through. */
  for (let i = 0; i < 70; i++) env.api.getImage("data:next-" + i);
  assert.equal(env.api.imageCache.size, 61, "cache never grows past cap");
  assert.ok(env.api.imageCache.has("data:next-69"), "newest kept");
  assert.ok(!env.api.imageCache.has("data:next-0"), "oldest evicted");
});

test("preload dedupes a reused photo and never clobbers listeners", async () => {
  const src = "data:same-photo";
  const env = makeImageEnv(photoDesign([src, src, src], src));
  const first = env.api.preloadDesignImages();
  const second = env.api.preloadDesignImages(); /* export + share race */
  assert.equal(FakeImage.instances.length, 1,
    "one distinct source creates one image");
  assert.equal(env.api.getImage(src), null, "still loading");
  FakeImage.instances[0].fire("load");
  await Promise.all([first, second]); /* neither waits for the timeout */
  assert.ok(env.draws() >= 1, "draw listener survived preload waiters");
  assert.ok(env.api.getImage(src), "loaded photo drawable");
  await env.api.preloadDesignImages(); /* cached: resolves at once */
});

test("preload error rejects, clears cache, and broken entries retry", async () => {
  const env = makeImageEnv(photoDesign(["data:broken"], null));
  const pending = env.api.preloadDesignImages();
  FakeImage.instances[0].fire("error");
  await assert.rejects(pending, /load/);
  assert.equal(env.api.imageCache.has("data:broken"), false);

  /* A complete-but-broken entry left in cache must not hang preload
     until the timeout: it is replaced and the real error surfaces. */
  const env2 = makeImageEnv(photoDesign(["data:stale"], null));
  env2.api.getImage("data:stale");
  const stale = FakeImage.instances[0];
  stale.complete = true; stale.naturalWidth = 0; /* no event fired */
  const retry = env2.api.preloadDesignImages();
  assert.equal(FakeImage.instances.length, 2, "fresh image created");
  FakeImage.instances[1].fire("error");
  await assert.rejects(retry, /load/);
});

/* ---------- B4: draft list re-read/merge on confirm ---------- */

function makeDraftEnv(initialDrafts, design) {
  let stored = JSON.parse(JSON.stringify(initialDrafts));
  const modals = [];
  const code =
    "var dirty = true, restoredUnsaved = false, panel = 'drafts';\n" +
    "var LS_DRAFTS = 'drafts';\n" +
    slice("  function writeDrafts(", "  function downloadBlob(") +
    slice("  function restoreDeletedDraft(", "  function panelDrafts(") +
    "\nreturn { saveDraft, restoreDeletedDraft," +
    " isDirty: () => dirty };";
  const factory = new Function(
    "Core", "design", "loadDrafts", "store", "showModal", "toast",
    "refreshMeta", "renderPanel", code);
  const api = factory(
    Core, design,
    () => JSON.parse(JSON.stringify(stored)),
    (key, value) => { stored = JSON.parse(value); return true; },
    (opts) => modals.push(opts),
    () => {}, () => {}, () => {});
  return {
    api, modals,
    stored: () => stored,
    setStored: (d) => { stored = JSON.parse(JSON.stringify(d)); },
    click(label) {
      const modal = modals[modals.length - 1];
      assert.ok(modal, "a modal is open");
      const btn = modal.buttons.find((b) => b.label === label);
      assert.ok(btn, "button " + label + " in " +
        modal.buttons.map((b) => b.label).join(","));
      if (btn.fn) btn.fn();
    },
  };
}

const draft = (id, name, marker) => ({
  id, name, updatedAt: 1,
  design: { ...Core.blankDesign("story"), name, marker },
});
const currentDesign = () => {
  const d = Core.blankDesign("story");
  d.name = "Design";
  return d;
};

test("replace confirm merges drafts added in another tab meanwhile", () => {
  const env = makeDraftEnv(
    [draft("a", "Design", "old"), draft("b", "Other")], currentDesign());
  let done = null;
  env.api.saveDraft(false, (saved) => { done = saved; });
  assert.equal(env.modals.length, 1, "replace dialog opened");
  env.setStored([draft("a", "Design", "old"), draft("b", "Other"),
                 draft("c", "From other tab")]);
  env.click("Replace draft");
  assert.equal(done, true);
  assert.deepEqual(env.stored().map((d) => d.id), ["a", "b", "c"],
    "other tab's draft survives the replace");
  assert.equal(env.stored()[0].design.marker, undefined,
    "target draft really replaced with the current design");
});

test("keep both re-reads: a freed slot means no oldest is removed", () => {
  const many = [draft("a", "Design", "old"),
    ...Array.from({ length: 39 }, (_, i) => draft("d" + i, "Draft " + i))];
  const env = makeDraftEnv(many, currentDesign());
  env.api.saveDraft(false, () => {});
  env.setStored(many.slice(0, 39)); /* other tab deleted the oldest */
  env.click("Keep both");
  assert.equal(env.modals.length, 1, "no cap dialog when a slot freed");
  assert.equal(env.stored().length, 40);
  assert.equal(env.stored()[0].name, "Design copy");
  assert.ok(env.stored().some((d) => d.id === "d37"),
    "the now-oldest draft was not removed");
});

test("cap consent covers only the named oldest; a change re-asks", () => {
  const many = [draft("a", "Design", "old"),
    ...Array.from({ length: 39 }, (_, i) => draft("d" + i, "Draft " + i))];
  const env = makeDraftEnv(many, currentDesign());
  let done = null;
  env.api.saveDraft(false, (saved) => { done = saved; });
  env.click("Keep both");
  assert.match(env.modals[1].body, /Draft 38/, "names the oldest");
  /* Another tab deletes that oldest and adds a new draft: the new
     oldest (Draft 37) was never consented to. */
  env.setStored([draft("new", "Other tab"), ...many.slice(0, 39)]);
  env.click("Keep both and remove oldest");
  assert.equal(done, null, "nothing saved yet");
  assert.equal(env.modals.length, 3, "asked again");
  assert.match(env.modals[2].body, /Draft 37/, "names the new oldest");
  assert.ok(env.stored().some((d) => d.id === "d37"),
    "new oldest untouched before consent");
  env.click("Keep both and remove oldest");
  assert.equal(done, true);
  assert.equal(env.stored().length, 40);
  assert.ok(!env.stored().some((d) => d.id === "d37"),
    "consented oldest removed");
  assert.ok(env.stored().some((d) => d.id === "new"),
    "other tab's draft preserved");
  assert.ok(env.stored().some((d) => d.id === "a"),
    "original draft kept by Keep both");
});

test("new save at cap merges a shrunken list without dropping", () => {
  const many = Array.from({ length: 40 },
    (_, i) => draft("d" + i, "Draft " + i));
  const env = makeDraftEnv(many, currentDesign());
  env.api.saveDraft(false, () => {});
  assert.match(env.modals[0].body, /Draft 39/);
  env.setStored(many.slice(0, 38)); /* two deleted in another tab */
  env.click("Save and remove oldest");
  assert.equal(env.stored().length, 39, "saved without removing any");
  assert.ok(env.stored().some((d) => d.id === "d37"));
  assert.equal(env.stored()[0].name, "Design");
});

test("replace whose target vanished asks before removing the oldest", () => {
  const many = [draft("a", "Design", "old"),
    ...Array.from({ length: 39 }, (_, i) => draft("d" + i, "Draft " + i))];
  const env = makeDraftEnv(many, currentDesign());
  env.api.saveDraft(false, () => {});
  env.setStored([draft("new", "Other tab"), ...many.slice(1)]);
  env.click("Replace draft");
  assert.equal(env.modals.length, 2, "cap dialog instead of silent drop");
  assert.match(env.modals[1].body, /Draft 38/);
  env.click("Save and remove oldest");
  assert.equal(env.stored().length, 40);
  assert.ok(!env.stored().some((d) => d.id === "d38"));
  assert.ok(env.stored().some((d) => d.id === "new"));
});

test("draft save neighbors: cancel writes nothing, plain save works", () => {
  const env = makeDraftEnv([draft("a", "Design", "old")], currentDesign());
  let done = null;
  env.api.saveDraft(false, (saved) => { done = saved; });
  env.click("Cancel");
  assert.equal(done, false);
  assert.equal(env.stored()[0].design.marker, "old", "unchanged");

  const env2 = makeDraftEnv([], currentDesign());
  env2.api.saveDraft(false, (saved) => { done = saved; });
  assert.equal(done, true);
  assert.equal(env2.stored().length, 1);
  assert.equal(env2.api.isDirty(), false);
});

test("undo restore re-reads and asks at the cap instead of slicing", () => {
  const removed = draft("gone", "Deleted");
  const env = makeDraftEnv([draft("x", "Other tab")], currentDesign());
  env.api.restoreDeletedDraft(removed, 0, null);
  assert.deepEqual(env.stored().map((d) => d.id), ["gone", "x"],
    "restored without dropping the other tab's draft");

  const many = Array.from({ length: 40 },
    (_, i) => draft("d" + i, "Draft " + i));
  const env2 = makeDraftEnv(many, currentDesign());
  env2.api.restoreDeletedDraft(removed, 0, null);
  assert.equal(env2.modals.length, 1, "asks at the cap");
  assert.match(env2.modals[0].body, /Draft 39/);
  assert.equal(env2.stored().length, 40, "nothing dropped before consent");
  env2.click("Restore and remove oldest");
  assert.equal(env2.stored().length, 40);
  assert.ok(env2.stored().some((d) => d.id === "gone"));
  assert.ok(!env2.stored().some((d) => d.id === "d39"));
});

/* ---------- B5 + B7: one Back path ---------- */

test("Capacitor backButton runs the unified __arjBack handler", () => {
  const block = slice("  try {\n    var capApp", "  /* ---------- init ---------- */");
  function run({ withBack, panelOpen }) {
    const calls = [];
    let listener = null;
    const fakeWindow = {
      Capacitor: { Plugins: { App: {
        addListener: (name, fn) => { listener = fn; calls.push(name); },
        exitApp: () => calls.push("exitApp"),
      } } },
    };
    if (withBack) fakeWindow.__arjBack = () => calls.push("__arjBack");
    const factory = new Function("window", "panelOpen", "closePanel", block);
    factory(fakeWindow, panelOpen, () => calls.push("closePanel"));
    assert.ok(listener, "backButton listener registered");
    listener();
    return calls;
  }
  assert.deepEqual(run({ withBack: true, panelOpen: true }),
    ["backButton", "__arjBack"],
    "panel state does not bypass the unified handler");
  assert.deepEqual(run({ withBack: true, panelOpen: false }),
    ["backButton", "__arjBack"],
    "root Back goes through Stay/Exit, never straight to exitApp");
  assert.deepEqual(run({ withBack: false, panelOpen: true }),
    ["backButton", "closePanel"], "fallback only if handler missing");
  assert.deepEqual(run({ withBack: false, panelOpen: false }),
    ["backButton", "exitApp"]);
  assert.equal((appJs.match(/addListener\("backButton"/g) || []).length, 1,
    "exactly one Capacitor Back registration");
  const backLaw = appJs.slice(appJs.indexOf("window.__arjBack = function"));
  const order = ["if (open)", "arj-guide-backdrop", "modalOpen()",
                 "if (panelOpen)", "showExit()"]
    .map((n) => backLaw.indexOf(n));
  assert.ok(order.every((v, i) => v >= 0 && (i === 0 || v > order[i - 1])),
    "Back order: dialog, guide, modal, panel, Stay/Exit");
});

/* ---------- neighbor: startup notice is not erased ---------- */

test("corruptNotice is declared before loadCurrent can set it", () => {
  const decl = appJs.indexOf("var corruptNotice = null;");
  const call = appJs.indexOf("var restoredDesign = loadCurrent();");
  assert.ok(decl >= 0 && call > decl,
    "notice set during load survives initialization");
  assert.equal((appJs.match(/var corruptNotice/g) || []).length, 1);
  assert.match(appJs, /7 MB design limit/,
    "photo add/duplicate refusals name the limit");
  assert.match(appJs, /projected > Core\.MAX_DESIGN_BYTES/);
});

test("over-limit stored drafts are preserved raw, attempted once", () => {
  const big = imgOf(2000000);
  const rawDrafts = JSON.stringify([{
    id: "big", name: "Big", updatedAt: 1,
    design: { format: "story", name: "Big",
      background: { kind: "photo", image: big },
      layers: Array.from({ length: 10 },
        () => ({ type: "photo", image: big })) },
  }]);
  const data = new Map([["drafts", rawDrafts]]);
  let corruptWrites = 0;
  const code = "var corruptNotice = null;\n" +
    "var LS_DRAFTS = 'drafts', LS_DRAFTS_CORRUPT = 'drafts-corrupt';\n" +
    slice("  function preserveCorrupt(", "  function store(") +
    "\nreturn { loadDrafts, notice: () => corruptNotice };";
  const factory = new Function("Core", "localStorage", code);
  const api = factory(Core, {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { if (k === "drafts-corrupt") corruptWrites++; data.set(k, v); },
  });
  const clean = api.loadDrafts();
  assert.equal(clean.length, 1);
  assert.ok(Core.estimateBytes(clean[0].design) <= Core.MAX_DESIGN_BYTES,
    "returned draft is within the cap");
  assert.equal(data.get("drafts-corrupt"), rawDrafts,
    "original over-limit bytes preserved before any later save");
  api.loadDrafts();
  api.loadDrafts();
  assert.equal(corruptWrites, 1, "same raw copy is not rewritten");
});
