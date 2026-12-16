/* ARJO Story heavy stress check. Copyright (c) A.R.J. All rights reserved.
   Run: npm run test:stress — prints timings, exits nonzero on failure. */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Core = require("../core.js");

let failures = 0;
function check(name, cond, detail) {
  console.log((cond ? "PASS" : "FAIL") + " " + name + (detail ? " — " + detail : ""));
  if (!cond) failures++;
}
function timed(name, fn) {
  const start = Date.now();
  const result = fn();
  const ms = Date.now() - start;
  console.log("TIME " + name + ": " + ms + " ms");
  return result;
}

// Many drafts at cap, each at layer cap
const drafts = timed("build+sanitize 80 drafts x ~55 layers", () => {
  const raw = Array.from({ length: 80 }, (_, i) => {
    const d = Core.applyTemplate(Core.TEMPLATES[i % Core.TEMPLATES.length].id, "story");
    d.layers = d.layers.concat(Array.from({ length: 52 }, (_, j) => Core.shapeLayer(Core.SHAPES[j % 12])));
    return { id: "draft-" + i, name: "Draft " + i, updatedAt: Date.now() - i * 1000, design: d };
  });
  return Core.sanitizeDraftList(raw);
});
check("drafts capped at 40", drafts.length === 40);
const draftsBytes = JSON.stringify(drafts).length;
console.log("SIZE 40 drafts JSON: " + draftsBytes + " bytes");
check("40 text/shape drafts fit typical 5 MB storage", draftsBytes < 5 * 1024 * 1024);

// Large photos: stored size vs quota, history memory budget
const photo700k = "data:image/jpeg;base64," + "A".repeat(700000);
const photoDesign = Core.blankDesign("story");
for (let i = 0; i < 10; i++) photoDesign.layers.push(Core.photoLayer(photo700k, { aspect: 1.5 }));
const photoBytes = Core.estimateBytes(photoDesign);
console.log("SIZE design with 10 large photos: ~" + photoBytes + " bytes");
check("10-photo design exceeds typical quota (warning path needed)", photoBytes > 5 * 1024 * 1024);
const history = timed("50 history pushes of 700 KB-photo design", () => {
  const h = Core.createHistory(50);
  const d = Core.blankDesign("story");
  d.layers.push(Core.photoLayer(photo700k, { aspect: 1 }));
  for (let i = 0; i < 50; i++) { d.name = "Photo " + i; h.push(d); }
  return h;
});
const sizes = history.sizes();
console.log("SIZE history past=" + sizes.past + " pastBytes~" + sizes.pastBytes);
check("history byte budget holds", sizes.pastBytes <= 24 * 1024 * 1024 + 800000 && sizes.past < 50);
check("undo works after budget trim", !!history.undo(photoDesign));

// Hostile imports at volume
timed("1000 hostile imports", () => {
  const junk = [{}, { foo: 1 }, null, [], "x",
    { layers: [{ type: "photo", image: "javascript:alert(1)" }], background: { kind: "photo", image: "data:text/html;base64,x" } },
    { layers: Array.from({ length: 5000 }, () => ({ type: "text", text: "<script>".repeat(100), size: 1e12 })), background: {} }];
  for (let i = 0; i < 1000; i++) {
    const result = Core.validateImport(junk[i % junk.length]);
    if (result && JSON.stringify(result.design).includes("javascript:")) throw new Error("unsafe import accepted");
    if (result && result.design.layers.length > Core.MAX_LAYERS) throw new Error("layer cap broken");
  }
});
check("hostile imports never unsafe", true);

// Long session: 10000 edits with undo/redo, bounded state
timed("10000-edit long session", () => {
  const h = Core.createHistory(50);
  let design = Core.blankDesign("story");
  for (let i = 0; i < 10000; i++) {
    h.push(design);
    design = Core.clone(design);
    design.name = "Session " + i;
    design.layers[i % design.layers.length].rotation = (i % 360) - 180;
    design = Core.sanitizeDesign(design);
    if (i % 1000 === 999) { const prev = h.undo(design); if (!prev || !h.redo(prev)) throw new Error("undo/redo broke at " + i); }
  }
  if (h.sizes().past > 50) throw new Error("history unbounded");
});
check("long session bounded", true);

// Boundary values
check("safeImage at limit", !!Core.safeImage("data:image/png;base64," + "A".repeat(5999900)));
check("safeImage over limit rejected", Core.safeImage("data:image/png;base64," + "A".repeat(6100000)) === null);
check("rotation clamp", Core.sanitizeLayer({ type: "shape", shape: "star", rotation: 9999 }).rotation === 360);
check("position clamp", Core.sanitizeLayer({ type: "shape", shape: "star", x: 99, y: -99 }).x === 1.5);

if (typeof process.memoryUsage === "function") {
  const mem = process.memoryUsage();
  console.log("MEMORY rss=" + Math.round(mem.rss / 1048576) + " MB heapUsed=" + Math.round(mem.heapUsed / 1048576) + " MB");
}
console.log(failures ? failures + " stress failures" : "all stress checks passed");
process.exit(failures ? 1 : 0);
