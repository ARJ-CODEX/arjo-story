/* Behavioral tests for the Android export save path (pre-dump hardening).
   Copyright (c) A.R.J. Evidence level E1: the real saveBlob code is
   extracted from app.js and executed against mocked native bridges;
   the SAF dialog itself needs a real phone (E4, NOT TESTED here).
   Locks in: success toast only after native completion, honest
   cancel/failure, busy guard, Capacitor Share files:[uri] (never a
   file:// url), and no false success in a shell without a save bridge. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appJs = fs.readFileSync(path.join(root, "app.js"), "utf8");

function extractSaveCode() {
  const start = appJs.indexOf("  function downloadBlob(blob, filename) {");
  const end = appJs.indexOf("  function preloadDesignImages() {");
  assert.ok(start >= 0 && end > start, "save code block found in app.js");
  return appJs.slice(start, end);
}

/* Run the extracted code in a fresh mocked environment per scenario. */
function makeEnv(windowProps) {
  const toasts = [];
  const anchors = [];
  const fakeWindow = Object.assign({}, windowProps);
  const fakeDocument = {
    createElement() {
      const a = { click() { anchors.push({ href: a.href, download: a.download }); },
                  remove() {} };
      return a;
    },
    body: { appendChild() {} },
  };
  const fakeUrl = {
    createObjectURL: () => "blob:fake",
    revokeObjectURL() {},
  };
  const factory = new Function(
    "window", "document", "URL", "toast", "btoa", "objectUrls",
    extractSaveCode() + "\nreturn { saveBlob };");
  const api = factory(fakeWindow, fakeDocument, fakeUrl,
    (msg, kind) => toasts.push({ msg, kind }), btoa, []);
  return { api, toasts, anchors, window: fakeWindow };
}

const tick = () => new Promise((r) => setTimeout(r, 10));
const pngBlob = () => new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3])],
  { type: "image/png" });

test("SAF bridge: success toast only after native saved callback", async () => {
  const calls = [];
  const env = makeEnv({ ArjoNativeSave: {
    saveBase64(name, mime, base64) { calls.push({ name, mime, base64 }); },
  } });
  env.api.saveBlob(pngBlob(), "design-1080x1920.png", "Exported 1080 × 1920 PNG.");
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "design-1080x1920.png");
  assert.equal(calls[0].mime, "image/png");
  assert.deepEqual([...Buffer.from(calls[0].base64, "base64")],
    [137, 80, 78, 71, 1, 2, 3], "base64 round-trips the exact bytes");
  assert.ok(env.toasts.some((t) => /Choose where to save/.test(t.msg)));
  assert.ok(!env.toasts.some((t) => /Exported/.test(t.msg)),
    "no success toast before the native side confirms");
  env.window.__arjoStorySaved("saved");
  assert.ok(env.toasts.some((t) => /Exported 1080/.test(t.msg)),
    "success toast after saved callback");
});

test("SAF bridge: cancel and failure are honest, pending clears", async () => {
  let calls = 0;
  const env = makeEnv({ ArjoNativeSave: { saveBase64() { calls++; } } });
  env.api.saveBlob(pngBlob(), "a.png", "Exported.");
  await tick();
  env.window.__arjoStorySaved("cancelled");
  assert.ok(env.toasts.some((t) => /Save cancelled\. Nothing was written\./.test(t.msg)));
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."));
  env.api.saveBlob(pngBlob(), "a.png", "Exported.");
  await tick();
  assert.equal(calls, 2, "a new save is allowed after cancel");
  env.window.__arjoStorySaved("failed");
  assert.ok(env.toasts.some((t) => /Save failed/.test(t.msg) && t.kind === "error"));
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."));
});

test("SAF bridge: busy guard blocks a second save while one is pending", async () => {
  let calls = 0;
  const env = makeEnv({ ArjoNativeSave: { saveBase64() { calls++; } } });
  env.api.saveBlob(pngBlob(), "a.png", "Exported.");
  await tick();
  env.api.saveBlob(pngBlob(), "b.png", "Exported.");
  await tick();
  assert.equal(calls, 1, "second save never reaches the bridge");
  assert.ok(env.toasts.some((t) => /Finish the current save first/.test(t.msg)));
  env.window.__arjoStorySaved("busy");
  assert.ok(env.toasts.some((t) => /Finish the current save first/.test(t.msg)));
});

test("SAF bridge: throwing bridge and oversize file fail honestly", async () => {
  const env = makeEnv({ ArjoNativeSave: {
    saveBase64() { throw new Error("bridge gone"); },
  } });
  env.api.saveBlob(pngBlob(), "a.png", "Exported.");
  await tick();
  assert.ok(env.toasts.some((t) => /Save failed/.test(t.msg) && t.kind === "error"));
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."));

  let calls = 0;
  const env2 = makeEnv({ ArjoNativeSave: { saveBase64() { calls++; } } });
  env2.api.saveBlob(new Blob([new Uint8Array(41 * 1024 * 1024)],
    { type: "image/png" }), "big.png", "Exported.");
  await tick();
  assert.equal(calls, 0, "oversize file never reaches the bridge");
  assert.ok(env2.toasts.some((t) => /too large/.test(t.msg) && t.kind === "error"));
});

test("Capacitor: Filesystem cache write then Share with files:[uri]", async () => {
  const writes = [], shares = [], deletes = [];
  const env = makeEnv({ Capacitor: { Plugins: {
    Filesystem: {
      writeFile(opts) { writes.push(opts);
        return Promise.resolve({ uri: "file:///cache/" + opts.path }); },
      deleteFile(opts) { deletes.push(opts); return Promise.resolve(); },
    },
    Share: { share(opts) { shares.push(opts); return Promise.resolve({}); } },
  } } });
  env.api.saveBlob(pngBlob(), "design.png", "Exported.");
  await tick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].directory, "CACHE");
  assert.deepEqual([...Buffer.from(writes[0].data, "base64")],
    [137, 80, 78, 71, 1, 2, 3]);
  assert.equal(shares.length, 1);
  assert.deepEqual(shares[0].files, ["file:///cache/design.png"]);
  assert.equal(shares[0].url, undefined, "never Share.share({url: file://...})");
  assert.ok(env.toasts.some((t) =>
    /handed to the app you chose/.test(t.msg)),
    "share-sheet completion is not claimed as a saved export");
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."));
});

test("Capacitor: share cancel deletes the temp file and says so", async () => {
  const deletes = [];
  const env = makeEnv({ Capacitor: { Plugins: {
    Filesystem: {
      writeFile: () => Promise.resolve({ uri: "file:///cache/design.png" }),
      deleteFile(opts) { deletes.push(opts); return Promise.resolve(); },
    },
    Share: { share: () => Promise.reject(new Error("Share canceled")) },
  } } });
  env.api.saveBlob(pngBlob(), "design.png", "Exported.");
  await tick();
  assert.ok(env.toasts.some((t) => /Save cancelled/.test(t.msg)));
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."));
  assert.ok(deletes.some((d) => d.path === "design.png" && d.directory === "CACHE"),
    "temp export copy cleaned up on cancel");
});

test("Capacitor: write failure is an error, never success", async () => {
  const env = makeEnv({ Capacitor: { Plugins: {
    Filesystem: {
      writeFile: () => Promise.reject(new Error("no space")),
      deleteFile: () => Promise.resolve(),
    },
    Share: { share: () => Promise.resolve({}) },
  } } });
  env.api.saveBlob(pngBlob(), "design.png", "Exported.");
  await tick();
  assert.ok(env.toasts.some((t) => /Save failed/.test(t.msg) && t.kind === "error"));
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."));
});

test("manual shell without save bridge: honest error, no fake download", async () => {
  const env = makeEnv({ ArjNative: { exitApp() {} } });
  env.api.saveBlob(pngBlob(), "design.png", "Exported.");
  await tick();
  assert.equal(env.anchors.length, 0, "blob anchor would save nothing there");
  assert.ok(env.toasts.some((t) =>
    /not available in this Android build/.test(t.msg) && t.kind === "error"));
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."));
});

test("Electron: save dialog outcome drives the toast, never immediate success", async () => {
  let resolveSave;
  const calls = [];
  const env = makeEnv({ arjoStoryDesktop: {
    platform: "windows",
    saveFile(name, bytes) {
      calls.push({ name, bytes: [...bytes] });
      return new Promise((r) => { resolveSave = r; });
    },
  } });
  env.api.saveBlob(pngBlob(), "design.png", "Exported.");
  await tick();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].bytes, [137, 80, 78, 71, 1, 2, 3],
    "exact bytes reach the desktop bridge");
  assert.equal(env.anchors.length, 0, "no blob anchor in Electron");
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."),
    "no success toast while the save dialog is open");
  resolveSave({ outcome: "cancelled" });
  await tick();
  assert.ok(env.toasts.some((t) => /Save cancelled/.test(t.msg)));
  assert.ok(!env.toasts.some((t) => t.msg === "Exported."));

  const env2 = makeEnv({ arjoStoryDesktop: {
    saveFile: () => Promise.resolve({ outcome: "saved" }),
  } });
  env2.api.saveBlob(pngBlob(), "design.png", "Exported.");
  await tick();
  assert.ok(env2.toasts.some((t) => t.msg === "Exported."),
    "success toast only after the main process wrote the file");

  const env3 = makeEnv({ arjoStoryDesktop: {
    saveFile: () => Promise.reject(new Error("ipc gone")),
  } });
  env3.api.saveBlob(pngBlob(), "design.png", "Exported.");
  await tick();
  assert.ok(env3.toasts.some((t) => /Save failed/.test(t.msg) && t.kind === "error"));
  assert.ok(!env3.toasts.some((t) => t.msg === "Exported."));
});

test("native shell without save bridge/plugins: honest error, no blob fallback", async () => {
  for (const props of [
    { arjoStoryDesktop: { platform: "windows" } },
    { Capacitor: { Plugins: { Filesystem: {} } } },
    { Capacitor: { Plugins: {} } },
  ]) {
    const env = makeEnv(props);
    env.api.saveBlob(pngBlob(), "design.png", "Exported.");
    await tick();
    assert.equal(env.anchors.length, 0, "blob anchor saves nothing in a shell");
    assert.ok(env.toasts.some((t) =>
      /not available in this build/.test(t.msg) && t.kind === "error"));
    assert.ok(!env.toasts.some((t) => t.msg === "Exported."));
  }
});

test("web: blob download still works with success toast", async () => {
  const env = makeEnv({});
  env.api.saveBlob(pngBlob(), "design.png", "Exported.");
  await tick();
  assert.deepEqual(env.anchors, [{ href: "blob:fake", download: "design.png" }]);
  assert.ok(env.toasts.some((t) => t.msg === "Exported."));
});
