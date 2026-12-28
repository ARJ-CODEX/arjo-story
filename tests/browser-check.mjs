/* Chromium interaction check via CDP. Copyright (c) A.R.J. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || [
  path.join(process.env.HOME || "", ".cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell"),
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium", "/usr/bin/chromium-browser", "/opt/google/chrome/chrome",
].find((p) => fs.existsSync(p));
if (!CHROME) { console.error("No Chromium/Chrome executable found. Set CHROME=/path/to/chrome."); process.exit(1); }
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

  // Round-1: Text/Layers controls must stay live after endTransient, and
  // Bring forward after a slider edit must move the selected layer, not
  // delete the last one and restore a stale copy.
  if (!(await evalJs(`document.querySelector('#panelTitle').textContent==='Layers' && !document.querySelector('#panel').classList.contains('hidden')`))) {
    await clickMenu("Layers"); await wait(350);
  }
  const orderBefore = await evalJs(`JSON.parse(localStorage.getItem('arjo-story-current-v1')).layers.map(l=>l.id)`);
  await evalJs(`document.querySelectorAll('.layer-row')[1].click()`); await wait(350);
  const targetId = orderBefore[orderBefore.length - 2];
  for (const size of [300, 420]) {
    await evalJs(`(()=>{const s=document.querySelector('#panelBody input[aria-label="Size"]');
      s.focus();s.value=${size};
      s.dispatchEvent(new Event('input',{bubbles:true}));
      s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await wait(350);
  }
  check("layers size slider works twice after endTransient",
    await evalJs(`(()=>{const d=JSON.parse(localStorage.getItem('arjo-story-current-v1'));
      const l=d.layers.find(x=>x.id===${JSON.stringify(targetId)});return !!l && l.size===420})()`));
  await clickText("Bring forward"); await wait(400);
  check("bring forward moves selected layer, deletes nothing",
    await evalJs(`(()=>{const ids=JSON.parse(localStorage.getItem('arjo-story-current-v1')).layers.map(l=>l.id);
      return ids.length===${orderBefore.length}
        && ids[ids.length-1]===${JSON.stringify(targetId)}
        && ${JSON.stringify(orderBefore)}.every(id=>ids.includes(id))})()`));
  await clickMenu("Text"); await wait(350);
  await clickText("+ Add headline"); await wait(350);
  for (const word of ["FIRST EDIT", "SECOND EDIT"]) {
    await evalJs(`(()=>{const a=document.querySelector('#panelBody textarea');
      a.focus();a.value=${JSON.stringify(word)};
      a.dispatchEvent(new Event('input',{bubbles:true}));
      a.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await wait(350);
  }
  check("text area works twice after endTransient",
    await evalJs(`JSON.parse(localStorage.getItem('arjo-story-current-v1')).layers.some(l=>l.text==='SECOND EDIT')`));

  // Format switch to portrait exact size
  await clickMenu("Format"); await wait(300);
  await clickText("Portrait 4:5"); await wait(450);
  check("portrait exact size meta", await evalJs(`document.querySelector('#formatMeta').textContent.includes('1080 × 1350')`));
  check("safe zone toggle present", await evalJs(`document.body.textContent.includes('Show safe zone guide')`));

  // Background gradient + filter
  await clickMenu("Background"); await wait(300);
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
  check("pro honest, no fake checkout", await evalJs(`document.body.textContent.includes('no payment is taken') && document.body.textContent.includes('coffee (donate) icon') && !document.body.textContent.includes('will be announced by A.R.J when configured')`));

  // Escape closes panel
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await wait(350);
  check("escape closes panel", await evalJs(`document.querySelector('#panel').classList.contains('hidden')`));

  // Exact export dimensions for every format (intercept canvas size)
  await evalJs(`window.__exports=[];const __orig=HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob=function(cb,type,q){window.__exports.push(this.width+'x'+this.height+' '+type);return __orig.call(this,cb,type,q)}`);
  for (const [label, dims] of [["Story 9:16","1080x1920"],["Square 1:1","1080x1080"],["Portrait 4:5","1080x1350"],["Wide 16:9","1920x1080"]]) {
    await clickMenu("Format"); await wait(250);
    await clickText(label); await wait(350);
    await clickMenu("Export"); await wait(250);
    await clickText("Download PNG"); await wait(700);
    const got = await evalJs(`window.__exports[window.__exports.length-1]`);
    check("exact export " + label + " " + dims, got === dims + " image/png");
  }

  // Photo layer renders centered in its frame (pixel check)
  await evalJs(`(()=>{const c=document.createElement('canvas');c.width=200;c.height=200;
    const x=c.getContext('2d');x.fillStyle='#00c853';x.fillRect(0,0,200,200);
    const d=JSON.parse(localStorage.getItem('arjo-story-current-v1'));
    d.format='square';d.background={kind:'color',color:'#0b0b0f',gradient:'carbon',image:null,dim:0};
    d.filter='none';d.effect='none';
    d.layers=[{id:'photo-1',type:'photo',image:c.toDataURL('image/png'),x:0.5,y:0.5,size:800,rotation:0,opacity:1,radius:0,aspect:1}];
    localStorage.setItem('arjo-story-current-v1',JSON.stringify(d));})()`);
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  await wait(1500);
  for (let i = 0; i < 20; i++) {
    const px = await evalJs(`(()=>{const c=document.querySelector('#canvas');const x=c.getContext('2d');
      const d=x.getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data;return d[1]})()`);
    if (px > 140) break;
    await evalJs(`window.dispatchEvent(new Event('resize'))`);
    await wait(300);
  }
  const centerPixel = await evalJs(`(()=>{const c=document.querySelector('#canvas');
    const x=c.getContext('2d');const px=x.getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data;
    return px[0]+','+px[1]+','+px[2]})()`);
  check("photo layer center pixel is photo green (" + centerPixel + ")",
    await evalJs(`(()=>{const p=${JSON.stringify(centerPixel)}.split(',').map(Number);return p[1]>140&&p[0]<90})()`));

  // Import preview: invalid file rejected, valid file previews then cancels
  await clickMenu("Drafts"); await wait(300);
  const importFile = async (name, text) => evalJs(`(()=>{const input=document.querySelector('#draftInput');
    const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(text)}],${JSON.stringify(name)},{type:'application/json'}));
    input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await importFile("bad.json", "{}"); await wait(500);
  check("empty-object import rejected", await evalJs(`document.querySelector('#toast').textContent.includes('not a valid') && document.querySelector('#modalRoot').children.length===0`));
  const validDraft = JSON.stringify({version:1,name:"Imported Sale",format:"portrait",
    background:{kind:"gradient",gradient:"ruby",color:"#d90429",image:null,dim:0.1},filter:"none",effect:"none",
    layers:[{id:"t1",type:"text",text:"IMPORTED",x:0.5,y:0.5,size:90,width:0.8,rotation:0,font:"display",color:"#fff8ec",align:"center",bold:true,italic:false,outline:0,outlineColor:"#0b0b0f",shadow:0,shadowColor:"#0b0b0f",lineHeight:1.1,letterSpacing:0,opacity:1}]});
  await importFile("sale.arjo-story.json", validDraft); await wait(600);
  check("import preview shows name/format/layers", await evalJs(`document.body.textContent.includes('Import this draft?') && document.body.textContent.includes('Imported Sale') && document.body.textContent.includes('1080 × 1350')`));
  await clickText("Cancel"); await wait(300);
  check("import cancel keeps current design", await evalJs(`JSON.parse(localStorage.getItem('arjo-story-current-v1')).format==='square'`));
  await importFile("sale.arjo-story.json", validDraft); await wait(600);
  await evalJs(`[...document.querySelectorAll('#modalRoot button')].find(b=>b.textContent.trim()==='Import draft')?.click()`); await wait(600);
  check("import applies after preview", await evalJs(`document.querySelector('#formatMeta').textContent.includes('1080 × 1350')`));
  check("auto-backup kept previous design", await evalJs(`(()=>{const b=JSON.parse(localStorage.getItem('arjo-story-backup-v1')||'null');return !!b && b.design.format==='square'})()`));

  // Draft delete undo
  await evalJs(`document.querySelector('#saveBtn').click()`); await wait(500);
  await clickMenu("Drafts"); await wait(350);
  check("backup card visible in drafts", await evalJs(`document.body.textContent.includes('Automatic backup')`));
  const draftCount = await evalJs(`document.querySelectorAll('.draft-row:not(.backup-row)').length`);
  await evalJs(`document.querySelector('.draft-row:not(.backup-row) .btn-danger').click()`); await wait(350);
  await clickText("Delete draft"); await wait(500);
  check("draft deleted with undo offered", await evalJs(`document.querySelector('#toast').textContent.includes('Draft deleted') && !!document.querySelector('.toast-action')`));
  await evalJs(`document.querySelector('.toast-action').click()`); await wait(500);
  check("draft delete undone", await evalJs(`document.querySelectorAll('.draft-row:not(.backup-row)').length === ${draftCount}`));

  // Quota failure: save fails visibly, design not discarded
  await evalJs(`window.__origSet=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){if(k==='arjo-story-drafts-v1')throw new DOMException('quota','QuotaExceededError');return window.__origSet.call(this,k,v)}`);
  await evalJs(`(()=>{const i=document.querySelector('#designName');i.focus();i.value='Quota Test';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait(300);
  await evalJs(`document.querySelector('#newBtn').click()`); await wait(350);
  check("unsaved modal before quota save", await evalJs(`document.body.textContent.includes('Unsaved changes')`));
  await clickText("Save draft first"); await wait(600);
  check("failed save does not discard design", await evalJs(`document.querySelector('#designName').value==='Quota Test' && document.querySelector('#toast').textContent.includes('Storage is full')`));
  await evalJs(`Storage.prototype.setItem=window.__origSet`);

  // Stress: 40 drafts render + many layers + repeated undo timing
  const stress = await evalJs(`(()=>{const t0=performance.now();
    const base=JSON.parse(localStorage.getItem('arjo-story-current-v1'));
    const drafts=Array.from({length:40},(_,i)=>({id:'stress-'+i,name:'Stress draft '+i,updatedAt:Date.now()-i*60000,design:base}));
    localStorage.setItem('arjo-story-drafts-v1',JSON.stringify(drafts));
    return Math.round(performance.now()-t0)})()`);
  await clickMenu("Templates"); await wait(250);
  const renderStart = Date.now();
  await clickMenu("Drafts"); await wait(800);
  check("40 drafts render (" + (Date.now()-renderStart) + "ms)", await evalJs(`document.querySelectorAll('.draft-row:not(.backup-row)').length===40`));
  console.log("stress seed ms:", stress, "drafts render ms:", Date.now()-renderStart);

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
