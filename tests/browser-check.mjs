/* Chromium interaction check via CDP. Copyright (c) A.R.J. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || path.join(process.env.HOME, ".cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell");
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(root, url === "/" ? "index.html" : url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const profile = fs.mkdtempSync("/tmp/arjo-story-chrome-");
const chrome = spawn(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--remote-debugging-port=0",
  `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
let wsUrl = null;
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Chrome DevTools timeout")), 20000);
  chrome.stderr.on("data", (d) => {
    const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) { wsUrl = m[1]; clearTimeout(timer); resolve(); }
  });
});
const httpPort = new URL(wsUrl).port;
const targets = await (await fetch(`http://127.0.0.1:${httpPort}/json/new?http://127.0.0.1:${port}/`, { method: "PUT" })).json();
const ws = new WebSocket(targets.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0; const pending = new Map(); const consoleErrors = [];
ws.addEventListener("message", (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")
    consoleErrors.push(msg.params.args.map((a) => a.value || a.description || "").join(" "));
  if (msg.method === "Runtime.exceptionThrown")
    consoleErrors.push("EXCEPTION: " + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
});
const send = (method, params = {}) => new Promise((resolve) => {
  const mid = ++id; pending.set(mid, resolve);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  return r.result.result.value;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(root, "docs", name), Buffer.from(r.result.data, "base64"));
}
const checks = [];
const check = (name, cond) => { checks.push([name, !!cond]); if (!cond) console.error("FAIL:", name); };
const clickText = (text) => evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(${JSON.stringify(text)}))?.click()`);
const clickMenu = (label) => evalJs(`[...document.querySelectorAll('.menu-item')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)})?.click()`);

try {
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 850, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  for (let i = 0; i < 40; i++) { await wait(200); if (await evalJs(`document.querySelectorAll('.template-card').length === 8`)) break; }
  check("brand and canvas render", await evalJs(`document.body.textContent.includes('ARJO Story') && !!document.querySelector('#canvas')`));
  check("templates panel with 8 templates", await evalJs(`document.querySelectorAll('.template-card').length === 8`));
  check("format meta exact story size", await evalJs(`document.querySelector('#formatMeta').textContent.includes('1080 × 1920')`));
  check("menu has 10 tools", await evalJs(`document.querySelectorAll('.menu-item').length === 10`));
  check("no horizontal overflow desktop", await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  await shot("screenshot-desktop.png");

  // Apply a template (dirty=false initially, no confirm expected)
  await evalJs(`document.querySelectorAll('.template-card')[0].click()`);
  await wait(500);
  check("template applied toast", await evalJs(`document.querySelector('#toast').textContent.includes('Template applied')`));
  check("dirty after template", await evalJs(`document.querySelector('#dirtyMeta').textContent.includes('Unsaved')`));
  await shot("screenshot-editor.png");

  // Text editing with hostile markup must stay text
  await clickMenu("Text"); await wait(350);
  check("text panel opens", await evalJs(`document.querySelector('#panelTitle').textContent === 'Text'`));
  await clickText("+ Add headline"); await wait(350);
  await evalJs(`(()=>{const a=document.querySelector('#panelBody textarea');a.focus();a.value='<img src=x onerror=window.__xss=1>HELLO';a.dispatchEvent(new Event('input',{bubbles:true}));a.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait(350);
  check("hostile text does not execute", await evalJs(`window.__xss === undefined && !document.querySelector('#panelBody img')`));
  check("fonts offered offline", await evalJs(`document.querySelectorAll('#panelBody .choice').length >= 8`));

  // Sticker add
  await clickMenu("Stickers"); await wait(300);
  check("12 stickers", await evalJs(`document.querySelectorAll('.shape-btn').length === 12`));
  await evalJs(`document.querySelectorAll('.shape-btn')[2].click()`); await wait(400);
  check("sticker added, layers panel", await evalJs(`document.querySelector('#panelTitle').textContent === 'Layers' && document.querySelectorAll('.layer-row').length >= 5`));

  // Drag selected layer on canvas via pointer events
  const before = await evalJs(`(()=>{const d=JSON.parse(localStorage.getItem('arjo-story-current-v1'));const l=d.layers[d.layers.length-1];return l.x+','+l.y})()`);
  await evalJs(`(()=>{const c=document.querySelector('#canvas');const r=c.getBoundingClientRect();
    const opts=(x,y)=>({pointerId:7,clientX:r.left+r.width*x,clientY:r.top+r.height*y,bubbles:true});
    c.dispatchEvent(new PointerEvent('pointerdown',opts(0.5,0.6)));
    c.dispatchEvent(new PointerEvent('pointermove',opts(0.62,0.68)));
    c.dispatchEvent(new PointerEvent('pointerup',opts(0.62,0.68)));})()`);
  await wait(400);
  const after = await evalJs(`(()=>{const d=JSON.parse(localStorage.getItem('arjo-story-current-v1'));const l=d.layers[d.layers.length-1];return l.x+','+l.y})()`);
  check("drag moves layer", before !== after);

  // Undo / redo
  await evalJs(`document.querySelector('#undoBtn').click()`); await wait(350);
  check("undo enabled redo", await evalJs(`!document.querySelector('#redoBtn').disabled`));
  await evalJs(`document.querySelector('#redoBtn').click()`); await wait(350);

  // Format switch to portrait exact size
  await clickMenu("Format"); await wait(300);
  await clickText("Portrait 4:5"); await wait(450);
  check("portrait exact size meta", await evalJs(`document.querySelector('#formatMeta').textContent.includes('1080 × 1350')`));
  check("safe zone toggle present", await evalJs(`document.body.textContent.includes('Show safe zone guide')`));

  // Background gradient + filter
  await clickMenu("Backgr."); await wait(300);
  check("gradients and filters", await evalJs(`document.querySelectorAll('.grad-swatch').length===8 && document.body.textContent.includes('Noir red')`));
  await evalJs(`document.querySelectorAll('.grad-swatch')[1].click()`); await wait(350);

  // Save draft, drafts list
  await evalJs(`document.querySelector('#saveBtn').click()`); await wait(400);
  check("draft saved, clean state", await evalJs(`document.querySelector('#dirtyMeta').textContent.includes('Saved')`));
  await clickMenu("Drafts"); await wait(350);
  check("draft listed", await evalJs(`document.querySelectorAll('.draft-row').length >= 1`));

  // Unsaved confirm only when dirty: edit name then New
  await evalJs(`(()=>{const i=document.querySelector('#designName');i.focus();i.value='Changed name';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait(250);
  await evalJs(`document.querySelector('#newBtn').click()`); await wait(350);
  check("unsaved changes ask first", await evalJs(`document.body.textContent.includes('Unsaved changes')`));
  await clickText("Keep editing"); await wait(300);
  check("modal closed after keep editing", await evalJs(`document.querySelector('#modalRoot').children.length===0`));

  // Export panel + download toast with exact dimensions
  await clickMenu("Export"); await wait(350);
  check("export choices exact", await evalJs(`document.body.textContent.includes('1080 × 1350') && document.body.textContent.includes('watermark-free')`));
  await clickText("Download PNG");
  let exportToast = false;
  for (let i = 0; i < 30 && !exportToast; i++) {
    await wait(200);
    exportToast = await evalJs(`document.querySelector('#toast').textContent.includes('1080 × 1350')`);
  }
  check("export toast exact size", exportToast);

  // Guide + Pro
  await clickMenu("Guide"); await wait(300);
  check("in-app guide complete", await evalJs(`document.querySelectorAll('.guide-item').length >= 12`));
  await clickMenu("Pro"); await wait(300);
  check("pro honest, no fake checkout", await evalJs(`document.body.textContent.includes('No payment is taken') && document.body.textContent.includes('github.com/ARJ-CODEX')`));

  // Escape closes panel
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await wait(350);
  check("escape closes panel", await evalJs(`document.querySelector('#panel').classList.contains('hidden')`));

  // Hostile stored design recovery
  await evalJs(`localStorage.setItem('arjo-story-current-v1', JSON.stringify({format:'evil',background:{kind:'photo',image:'javascript:alert(1)'},layers:[{type:'text',text:'<script>window.__xss2=1</'+'script>',size:1e9},{type:'photo',image:'data:text/html;base64,x'}]}))`);
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  await wait(1200);
  check("hostile stored design sanitized, app renders", await evalJs(`window.__xss2===undefined && !!document.querySelector('#canvas') && document.querySelector('#formatMeta').textContent.includes('1080')`));

  // Mobile viewport
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evalJs(`localStorage.clear()`);
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  await wait(1400);
  check("mobile renders menu strip", await evalJs(`document.querySelectorAll('.menu-item').length===10`));
  check("no horizontal overflow mobile", await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  check("mobile canvas visible", await evalJs(`(()=>{const r=document.querySelector('#canvas').getBoundingClientRect();return r.width>150&&r.height>200})()`));
  await shot("screenshot-mobile.png");

  // Reduced motion emulation smoke
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await wait(300);
  check("reduced motion still renders", await evalJs(`!!document.querySelector('#canvas')`));

  check("no console errors", consoleErrors.length === 0);
  if (consoleErrors.length) console.error(consoleErrors.join("\n"));
} finally {
  const failed = checks.filter(([, ok]) => !ok);
  console.log(`browser checks: ${checks.length - failed.length}/${checks.length} passed`);
  try { ws.close(); } catch {}
  chrome.kill("SIGTERM");
  await wait(400);
  try { chrome.kill("SIGKILL"); } catch {}
  server.close();
  fs.rmSync(profile, { recursive: true, force: true });
  if (failed.length) process.exit(1);
}
