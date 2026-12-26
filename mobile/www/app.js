/* ARJO Story application. Copyright (c) A.R.J. All rights reserved. */
(function () {
  "use strict";
  var Core = window.ArjoStoryCore;
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $("canvas"), ctx = canvas.getContext("2d");
  var LS_CURRENT = "arjo-story-current-v1", LS_DRAFTS = "arjo-story-drafts-v1", LS_LICENSE = "arjo-story-license-v1";
  var LS_BACKUP = "arjo-story-backup-v1";
  var LS_CURRENT_CORRUPT = "arjo-story-current-corrupt-v1", LS_DRAFTS_CORRUPT = "arjo-story-drafts-corrupt-v1";

  var corruptNotice = null;
  var restoredDesign = loadCurrent();
  var design = restoredDesign || Core.blankDesign("story");
  /* A restored autosave is not yet a named draft: replacing it must keep an
     automatic backup even though it has no unsaved edits this session. */
  var restoredUnsaved = !!restoredDesign;
  var autosaveOk = true, lastQuotaToast = 0;
  var selectedId = design.layers.length ? design.layers[design.layers.length - 1].id : null;
  var history = Core.createHistory(50);
  var dirty = false, panel = "templates", panelOpen = true, showSafe = true;
  var photoMode = "background", jpgQuality = 0.92, exportFormat = "png";
  var transientSnapshot = null, toastTimer = null, objectUrls = [];
  var imageCache = new Map();
  var bgCache = { key: "", canvas: null };

  function preserveCorrupt(key, raw) {
    /* Never silently destroy unreadable saved data: keep the raw copy under a
       separate key so a later save cannot overwrite the only copy. Claim a
       backup only after the exact bytes are verified in storage; an older
       copy under the key or a failed write is reported honestly. */
    /* loadDrafts can run on every panel render; do not retry writing
       the same large raw copy each time. */
    var attempts = preserveCorrupt.attempts || (preserveCorrupt.attempts = {});
    if (attempts[key] === raw) return;
    attempts[key] = raw;
    var kept = false;
    try {
      if (localStorage.getItem(key) !== raw) localStorage.setItem(key, raw);
      kept = localStorage.getItem(key) === raw;
    } catch (e) { kept = false; }
    corruptNotice = kept
      ? "Some saved data could not be read. A backup copy was kept on this device; your current design is safe."
      : "Some saved data could not be read, and a backup copy could not be kept because storage is full. Your current design is safe; export it or delete old drafts.";
  }
  function loadCurrent() {
    var raw = null;
    try {
      raw = localStorage.getItem(LS_CURRENT);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      var report = {};
      var clean = Core.sanitizeDesign(parsed, report);
      if (!clean || !parsed || typeof parsed !== "object" || !Array.isArray(parsed.layers)) {
        preserveCorrupt(LS_CURRENT_CORRUPT, raw);
        return null;
      }
      if (report.droppedForSize) {
        corruptNotice = "This saved design was over the 7 MB design limit, so " +
          report.droppedForSize + " photo" +
          (report.droppedForSize === 1 ? " was" : "s were") +
          " removed to fit. Export a draft file as a backup.";
      }
      return clean;
    } catch (e) {
      if (raw) preserveCorrupt(LS_CURRENT_CORRUPT, raw);
      return null;
    }
  }
  function loadDrafts() {
    var raw = null;
    try {
      raw = localStorage.getItem(LS_DRAFTS);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) { preserveCorrupt(LS_DRAFTS_CORRUPT, raw); return []; }
      var clean = Core.sanitizeDraftList(parsed);
      /* Preserve the raw list when sanitizing drops a draft or trims
         an over-limit design, so the original bytes are never the
         only copy lost to a later save of the cleaned list. */
      var trimmed = parsed.some(function (d) {
        return d && d.design &&
          Core.estimateBytes(d.design) > Core.MAX_DESIGN_BYTES;
      });
      if (clean.length !== parsed.length || trimmed) {
        preserveCorrupt(LS_DRAFTS_CORRUPT, raw);
      }
      return clean;
    } catch (e) {
      if (raw) preserveCorrupt(LS_DRAFTS_CORRUPT, raw);
      return [];
    }
  }
  function store(key, value) {
    try {
      localStorage.setItem(key, value);
      if (key === LS_CURRENT) autosaveOk = true;
      return true;
    } catch (e) {
      if (key === LS_CURRENT) autosaveOk = false;
      /* Throttle: autosave can fail on many edits in a row. The status line
         keeps showing the failure between toasts, so it is never silent. */
      var now = Date.now();
      if (now - lastQuotaToast > 10000) {
        lastQuotaToast = now;
        toast("Storage is full, so this could not be saved. Export this design or delete old drafts.", "error");
      }
      refreshMeta();
      return false;
    }
  }
  function loadBackup() {
    try {
      var parsed = JSON.parse(localStorage.getItem(LS_BACKUP) || "null");
      if (!parsed || typeof parsed !== "object") return null;
      var clean = Core.sanitizeDesign(parsed.design);
      if (!clean) return null;
      return { savedAt: Number(parsed.savedAt) || 0, reason: Core.safeText(parsed.reason, 80), design: clean };
    } catch (e) { return null; }
  }
  function backupCurrent(reason) {
    if (!dirty && !restoredUnsaved) return true;
    return store(LS_BACKUP, JSON.stringify({ savedAt: Date.now(), reason: reason || "Replaced design", design: Core.clone(design) }));
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function toast(msg, kind, actionLabel, actionFn) {
    var t = $("toast"); t.textContent = "";
    t.appendChild(document.createTextNode(msg));
    if (actionLabel && actionFn) {
      var btn = el("button", "toast-action", actionLabel); btn.type = "button";
      btn.addEventListener("click", function () {
        t.classList.remove("show", "error", "has-action");
        actionFn();
      });
      t.appendChild(btn);
    }
    t.className = (kind === "error" ? "show error" : "show") + (actionLabel ? " has-action" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show", "error", "has-action"); }, actionLabel ? 7000 : 3200);
  }
  function fmt() { return Core.FORMATS[design.format] || Core.FORMATS.story; }
  function selected() {
    for (var i = 0; i < design.layers.length; i++) if (design.layers[i].id === selectedId) return design.layers[i];
    return null;
  }

  /* ---------- image handling ---------- */
  /* The cache must hold every photo of a maximum design at once: the
     background plus MAX_LAYERS photo layers. A smaller cap evicted
     photos from the same design during one draw, so they never all
     appeared and export could not be complete. Eviction is oldest
     first, so a full pass over the current design always leaves all
     of its photos cached while older designs fall out. */
  var IMAGE_CACHE_MAX = Core.MAX_LAYERS + 1;
  function cacheImage(src, img) {
    imageCache.set(src, img);
    while (imageCache.size > IMAGE_CACHE_MAX) {
      imageCache.delete(imageCache.keys().next().value);
    }
  }
  /* Decoded-memory budget: the cache count cap alone still allowed
     61 photos decoded full-size (over 120 megapixels at the import
     cap, far more from a crafted draft). A photo whose header
     declares dimensions past the hard guard is refused before any
     decode, and retained photos are downscaled to a shared total
     budget (Core.decodePlan) as each one loads, so the design being
     drawn or exported stays complete but bounded. Downscaled photos
     are cached as canvases, which draw exactly like images. */
  var decodeRefused = new Set(), decodeRefusedToasted = false;
  function drawableSize(img) {
    if (!img) return { width: 0, height: 0 };
    return {
      width: img.naturalWidth || img.width || 0,
      height: img.naturalHeight || img.height || 0
    };
  }
  function isDrawable(img) {
    if (!img) return false;
    if (img.naturalWidth) return !!img.complete;
    var size = drawableSize(img);
    return !!(size.width && size.height);
  }
  function refuseOversizedPhoto(src) {
    if (decodeRefused.has(src)) return true;
    var dims = Core.photoDimensions ? Core.photoDimensions(src) : null;
    if (!Core.photoTooLargeToDecode || !Core.photoTooLargeToDecode(dims)) {
      return false;
    }
    decodeRefused.add(src);
    if (!decodeRefusedToasted) {
      decodeRefusedToasted = true;
      if (typeof toast === "function") {
        toast("A photo in this design is too large to open safely, so it was not loaded. Delete that photo layer or replace it with a smaller photo.", "error");
      }
    }
    return true;
  }
  function downscaleCached(src, img, targetW, targetH) {
    if (typeof document === "undefined" || !document.createElement) return img;
    var size = drawableSize(img);
    if (targetW >= size.width && targetH >= size.height) return img;
    try {
      var c = document.createElement("canvas");
      c.width = Math.max(1, targetW);
      c.height = Math.max(1, targetH);
      var cx = c.getContext("2d");
      if (!cx) return img;
      cx.drawImage(img, 0, 0, c.width, c.height);
      if (imageCache.get(src) === img) imageCache.set(src, c);
      return c;
    } catch (e) { return img; }
  }
  function enforceDecodeBudget() {
    if (!Core.decodePlan) return;
    var entries = [];
    imageCache.forEach(function (img, src) {
      if (isDrawable(img)) {
        entries.push({ src: src, img: img, size: drawableSize(img) });
      }
    });
    if (!entries.length) return;
    var plan = Core.decodePlan(entries.map(function (e) { return e.size; }));
    entries.forEach(function (entry, i) {
      var target = plan[i];
      if (target && (target.width < entry.size.width ||
                     target.height < entry.size.height)) {
        downscaleCached(entry.src, entry.img, target.width, target.height);
      }
    });
  }
  /* Images that already carry the draw-on-load listener, so a draw
     during a preload still repaints when the photo arrives without
     stacking a new listener on every frame. */
  var imageDrawWaiters = typeof WeakSet !== "undefined" ? new WeakSet() : null;
  function ensureDrawListener(src, img) {
    if (imageDrawWaiters) {
      if (imageDrawWaiters.has(img)) return;
      imageDrawWaiters.add(img);
    }
    /* addEventListener, never onload assignment: preloadDesignImages
       may be waiting on this same image, and neither side may
       overwrite the other side's handler. */
    img.addEventListener("load", function () {
      enforceDecodeBudget(); bgCache.key = ""; draw();
    });
    img.addEventListener("error", function () {
      if (imageCache.get(src) === img) imageCache.delete(src);
    });
  }
  function getImage(src) {
    if (!src) return null;
    if (refuseOversizedPhoto(src)) return null;
    var img = imageCache.get(src);
    if (img) {
      if (isDrawable(img)) return img;
      if (!img.complete) ensureDrawListener(src, img);
      return null;
    }
    img = new Image();
    ensureDrawListener(src, img);
    img.src = src;
    cacheImage(src, img);
    return null;
  }
  function drawCover(c, img, w, h, originX, originY) {
    var size = drawableSize(img);
    var scale = Math.max(w / size.width, h / size.height);
    var dw = size.width * scale, dh = size.height * scale;
    c.drawImage(img, (originX || 0) + (w - dw) / 2, (originY || 0) + (h - dh) / 2, dw, dh);
  }

  /* ---------- shapes (drawn, no external assets) ---------- */
  function shapePath(c, shape, s) {
    var r = s / 2, i, a;
    c.beginPath();
    if (shape === "star") {
      for (i = 0; i < 10; i++) {
        a = -Math.PI / 2 + i * Math.PI / 5;
        var rad = i % 2 === 0 ? r : r * 0.45;
        var x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
    } else if (shape === "heart") {
      c.moveTo(0, r * 0.85);
      c.bezierCurveTo(-r * 1.25, r * 0.1, -r * 0.95, -r * 0.95, 0, -r * 0.38);
      c.bezierCurveTo(r * 0.95, -r * 0.95, r * 1.25, r * 0.1, 0, r * 0.85);
      c.closePath();
    } else if (shape === "bolt") {
      c.moveTo(r * 0.25, -r); c.lineTo(-r * 0.55, r * 0.18); c.lineTo(-r * 0.02, r * 0.18);
      c.lineTo(-r * 0.25, r); c.lineTo(r * 0.55, -r * 0.18); c.lineTo(r * 0.02, -r * 0.18);
      c.closePath();
    } else if (shape === "sparkle") {
      c.moveTo(0, -r); c.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0);
      c.quadraticCurveTo(r * 0.14, r * 0.14, 0, r);
      c.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0);
      c.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r);
      c.closePath();
    } else if (shape === "arrow") {
      c.moveTo(-r, -r * 0.28); c.lineTo(r * 0.25, -r * 0.28); c.lineTo(r * 0.25, -r * 0.72);
      c.lineTo(r, 0); c.lineTo(r * 0.25, r * 0.72); c.lineTo(r * 0.25, r * 0.28); c.lineTo(-r, r * 0.28);
      c.closePath();
    } else if (shape === "badge") {
      for (i = 0; i < 24; i++) {
        a = i * Math.PI / 12;
        var br = i % 2 === 0 ? r : r * 0.86;
        var bx = Math.cos(a) * br, by = Math.sin(a) * br;
        if (i === 0) c.moveTo(bx, by); else c.lineTo(bx, by);
      }
      c.closePath();
    } else if (shape === "ring") {
      c.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      c.arc(0, 0, r * 0.58, 0, Math.PI * 2, true);
    } else if (shape === "bar") {
      var bw = s, bh = s * 0.16;
      if (c.roundRect) c.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2); else c.rect(-bw / 2, -bh / 2, bw, bh);
    } else if (shape === "bubble") {
      if (c.roundRect) c.roundRect(-r, -r * 0.78, s, s * 1.36, r * 0.34); else c.rect(-r, -r * 0.78, s, s * 1.36);
      c.moveTo(-r * 0.45, r * 0.58); c.lineTo(-r * 0.7, r); c.lineTo(-r * 0.05, r * 0.58);
    } else if (shape === "check") {
      c.moveTo(-r * 0.85, 0); c.lineTo(-r * 0.25, r * 0.62); c.lineTo(r * 0.9, -r * 0.68);
      c.lineTo(r * 0.62, -r * 0.92); c.lineTo(-r * 0.25, r * 0.12); c.lineTo(-r * 0.58, -r * 0.28);
      c.closePath();
    } else if (shape === "crown") {
      c.moveTo(-r, r * 0.7); c.lineTo(-r, -r * 0.45); c.lineTo(-r * 0.42, r * 0.05);
      c.lineTo(0, -r * 0.85); c.lineTo(r * 0.42, r * 0.05); c.lineTo(r, -r * 0.45); c.lineTo(r, r * 0.7);
      c.closePath();
    } else { /* flame */
      c.moveTo(0, -r);
      c.bezierCurveTo(r * 0.75, -r * 0.25, r * 0.85, r * 0.25, r * 0.55, r * 0.68);
      c.bezierCurveTo(r * 0.3, r * 1.02, -r * 0.3, r * 1.02, -r * 0.55, r * 0.68);
      c.bezierCurveTo(-r * 0.9, r * 0.2, -r * 0.45, -r * 0.35, -r * 0.18, -r * 0.62);
      c.bezierCurveTo(-r * 0.1, -r * 0.32, r * 0.05, -r * 0.22, r * 0.18, -r * 0.45);
      c.bezierCurveTo(r * 0.12, -r * 0.68, r * 0.02, -r * 0.85, 0, -r);
      c.closePath();
    }
  }

  /* ---------- text layout ---------- */
  function wrapLines(c, layer, maxWidth) {
    var lines = [];
    String(layer.text).split("\n").forEach(function (para) {
      if (!para) { lines.push(""); return; }
      var words = para.split(/\s+/), line = "";
      words.forEach(function (word) {
        /* Break a single word wider than the layer instead of letting it
           overflow the canvas edge. */
        while (word.length > 1 && c.measureText(word).width > maxWidth) {
          var cut = word.length - 1;
          while (cut > 1 && c.measureText(word.slice(0, cut)).width > maxWidth) cut--;
          if (line) { lines.push(line); line = ""; }
          lines.push(word.slice(0, cut));
          word = word.slice(cut);
        }
        var test = line ? line + " " + word : word;
        if (c.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
        else line = test;
      });
      lines.push(line);
    });
    return lines.slice(0, 24);
  }
  function setTextFont(c, layer) {
    c.font = (layer.italic ? "italic " : "") + (layer.bold ? "700 " : "400 ") + layer.size + "px " + Core.fontStack(layer.font);
    try { c.letterSpacing = (layer.letterSpacing || 0) + "px"; } catch (e) { /* older engines */ }
  }
  function layerBounds(layer) {
    var f = fmt();
    if (layer.type === "text") {
      if (!layerBounds.probe) layerBounds.probe = document.createElement("canvas").getContext("2d");
      var probe = layerBounds.probe;
      setTextFont(probe, layer);
      var lines = wrapLines(probe, layer, layer.width * f.width);
      return { w: layer.width * f.width, h: Math.max(layer.size, lines.length * layer.size * layer.lineHeight), lines: lines };
    }
    if (layer.type === "photo") return { w: layer.size, h: layer.size / (layer.aspect || 1) };
    return { w: layer.size, h: layer.shape === "bar" ? layer.size * 0.3 : layer.size };
  }

  /* ---------- background (cached) ---------- */
  function renderBackground() {
    var f = fmt(), bg = design.background;
    var key = [design.format, bg.kind, bg.color, bg.gradient, bg.dim, design.filter, design.effect,
      bg.image ? bg.image.length + ":" + bg.image.slice(0, 64) : ""].join("|");
    if (bgCache.key === key && bgCache.canvas) return bgCache.canvas;
    var c = document.createElement("canvas");
    c.width = f.width; c.height = f.height;
    paintBackground(c.getContext("2d"), f.width, f.height);
    bgCache = { key: key, canvas: c };
    return c;
  }
  function paintBackground(b, width, height) {
    var f = { width: width, height: height }, bg = design.background;
    var u = Math.max(0.12, width / 1080); /* effect scale for thumbnails */
    b.filter = Core.filterCss(design.filter);
    if (bg.kind === "photo" && bg.image) {
      var img = getImage(bg.image);
      if (img) drawCover(b, img, f.width, f.height);
      else { b.fillStyle = "#1a1a22"; b.fillRect(0, 0, f.width, f.height); }
    } else if (bg.kind === "color") {
      b.fillStyle = bg.color; b.fillRect(0, 0, f.width, f.height);
    } else {
      var grad = null;
      Core.GRADIENTS.forEach(function (g) { if (g.id === bg.gradient) grad = g; });
      var lg = b.createLinearGradient(0, 0, f.width * 0.35, f.height);
      (grad ? grad.stops : ["#d90429", "#0b0b0f"]).forEach(function (stop, i, arr) {
        lg.addColorStop(arr.length === 1 ? 0 : i / (arr.length - 1), stop);
      });
      b.fillStyle = lg; b.fillRect(0, 0, f.width, f.height);
    }
    b.filter = "none";
    if (bg.kind === "photo" && bg.dim > 0) {
      b.fillStyle = "rgba(11,11,15," + bg.dim + ")"; b.fillRect(0, 0, f.width, f.height);
    }
    /* effects */
    if (design.effect === "vignette") {
      var vg = b.createRadialGradient(f.width / 2, f.height / 2, Math.min(f.width, f.height) * 0.36, f.width / 2, f.height / 2, Math.max(f.width, f.height) * 0.72);
      vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.52)");
      b.fillStyle = vg; b.fillRect(0, 0, f.width, f.height);
    } else if (design.effect === "glow-frame") {
      b.strokeStyle = "rgba(245,214,110,0.9)"; b.lineWidth = 10 * u;
      b.shadowColor = "rgba(245,214,110,0.85)"; b.shadowBlur = 34 * u;
      if (b.roundRect) { b.beginPath(); b.roundRect(42 * u, 42 * u, f.width - 84 * u, f.height - 84 * u, 44 * u); b.stroke(); }
      else b.strokeRect(42 * u, 42 * u, f.width - 84 * u, f.height - 84 * u);
      b.shadowBlur = 0;
    } else if (design.effect === "grain") {
      var seed = 1234567;
      b.fillStyle = "rgba(255,248,236,0.16)";
      for (var i = 0; i < Math.round(2600 * u); i++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        var gx = seed % f.width; seed = (seed * 1103515245 + 12345) % 2147483648;
        b.fillRect(gx, seed % f.height, Math.max(1, 2.4 * u), Math.max(1, 2.4 * u));
      }
    } else if (design.effect === "halftone") {
      b.fillStyle = "rgba(11,11,15,0.20)";
      for (var y = 30 * u; y < f.height; y += 56 * u)
        for (var x = 30 * u; x < f.width; x += 56 * u) { b.beginPath(); b.arc(x, y, 9 * u, 0, Math.PI * 2); b.fill(); }
    }
  }

  /* ---------- main render ---------- */
  function drawDesign(c, targetW, targetH, withSelection) {
    var f = fmt();
    c.save();
    c.clearRect(0, 0, targetW, targetH);
    if (targetW < f.width * 0.6) {
      paintBackground(c, targetW, targetH);
      c.scale(targetW / f.width, targetH / f.height);
    } else {
      c.scale(targetW / f.width, targetH / f.height);
      c.drawImage(renderBackground(), 0, 0);
    }
    design.layers.forEach(function (layer) {
      c.save();
      c.globalAlpha = layer.opacity;
      c.translate(layer.x * f.width, layer.y * f.height);
      c.rotate(layer.rotation * Math.PI / 180);
      if (layer.type === "text") {
        setTextFont(c, layer);
        var bounds = layerBounds(layer);
        c.textAlign = layer.align; c.textBaseline = "middle";
        var xOff = layer.align === "left" ? -bounds.w / 2 : layer.align === "right" ? bounds.w / 2 : 0;
        var startY = -bounds.h / 2 + (layer.size * layer.lineHeight) / 2;
        c.shadowColor = layer.shadowColor; c.shadowBlur = layer.shadow; c.shadowOffsetY = layer.shadow ? 6 : 0;
        bounds.lines.forEach(function (line, i) {
          var ly = startY + i * layer.size * layer.lineHeight;
          if (layer.outline > 0) {
            c.lineWidth = layer.outline; c.strokeStyle = layer.outlineColor; c.lineJoin = "round";
            c.strokeText(line, xOff, ly);
          }
          c.fillStyle = layer.color; c.fillText(line, xOff, ly);
        });
        try { c.letterSpacing = "0px"; } catch (e) { /* ignore */ }
      } else if (layer.type === "shape") {
        shapePath(c, layer.shape, layer.size);
        c.fillStyle = layer.color;
        if (layer.shape === "ring") c.fill("evenodd"); else c.fill();
        if (layer.outline > 0) { c.lineWidth = layer.outline; c.strokeStyle = layer.outlineColor; c.stroke(); }
      } else if (layer.type === "photo") {
        var img = getImage(layer.image);
        var pb = layerBounds(layer);
        c.beginPath();
        if (c.roundRect) c.roundRect(-pb.w / 2, -pb.h / 2, pb.w, pb.h, Math.min(layer.radius, pb.w / 2, pb.h / 2));
        else c.rect(-pb.w / 2, -pb.h / 2, pb.w, pb.h);
        c.clip();
        if (img) { c.filter = Core.filterCss(design.filter); drawCover(c, img, pb.w, pb.h, -pb.w / 2, -pb.h / 2); c.filter = "none"; }
        else { c.fillStyle = "#1a1a22"; c.fillRect(-pb.w / 2, -pb.h / 2, pb.w, pb.h); }
      }
      c.restore();
    });
    if (withSelection && showSafe) {
      var zone = Core.safeZone(design.format);
      c.save();
      c.strokeStyle = "rgba(245,214,110,0.95)"; c.lineWidth = 4; c.setLineDash([22, 16]);
      c.strokeRect(zone.side * f.width, zone.top * f.height, f.width * (1 - zone.side * 2), f.height * (1 - zone.top - zone.bottom));
      c.setLineDash([]);
      c.fillStyle = "rgba(11,11,15,0.78)";
      var labelY = Math.max(8, zone.top * f.height - 58);
      if (c.roundRect) { c.beginPath(); c.roundRect(zone.side * f.width, labelY, 250, 50, 14); c.fill(); }
      else c.fillRect(zone.side * f.width, labelY, 250, 50);
      c.fillStyle = "#f5d66e"; c.font = "700 32px Arial, sans-serif"; c.textAlign = "left"; c.textBaseline = "middle";
      c.fillText("SAFE ZONE", zone.side * f.width + 22, labelY + 26);
      c.restore();
    }
    var sel = withSelection ? selected() : null;
    if (sel) {
      var sb = layerBounds(sel);
      c.save();
      c.translate(sel.x * f.width, sel.y * f.height);
      c.rotate(sel.rotation * Math.PI / 180);
      c.strokeStyle = "#f5d66e"; c.lineWidth = 5; c.setLineDash([18, 12]);
      c.strokeRect(-sb.w / 2 - 14, -sb.h / 2 - 14, sb.w + 28, sb.h + 28);
      c.setLineDash([]);
      c.fillStyle = "#f5d66e"; c.strokeStyle = "#0b0b0f"; c.lineWidth = 5;
      c.beginPath(); c.arc(sb.w / 2 + 14, sb.h / 2 + 14, 30, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = "#0b0b0f"; c.font = "700 36px Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("⤡", sb.w / 2 + 14, sb.h / 2 + 16);
      c.strokeStyle = "#f5d66e"; c.lineWidth = 5;
      c.beginPath(); c.moveTo(0, -sb.h / 2 - 14); c.lineTo(0, -sb.h / 2 - 78); c.stroke();
      c.fillStyle = "#d90429"; c.strokeStyle = "#f5d66e";
      c.beginPath(); c.arc(0, -sb.h / 2 - 104, 30, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = "#fff8ec"; c.fillText("⟳", 0, -sb.h / 2 - 102);
      c.restore();
    }
    c.restore();
  }
  var drawQueued = false;
  function draw() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(function () {
      drawQueued = false;
      drawDesign(ctx, canvas.width, canvas.height, true);
    });
  }
  function drawNow() { drawDesign(ctx, canvas.width, canvas.height, true); }
  function fitCanvas() {
    var box = $("canvasBox"), f = fmt();
    var availW = Math.max(120, box.clientWidth - 8), availH = Math.max(120, box.clientHeight - 8);
    var scale = Math.min(availW / f.width, availH / f.height);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = Math.round(f.width * scale) + "px";
    canvas.style.height = Math.round(f.height * scale) + "px";
    var nextW = Math.round(f.width * scale * dpr), nextH = Math.round(f.height * scale * dpr);
    if (canvas.width !== nextW || canvas.height !== nextH) { canvas.width = nextW; canvas.height = nextH; }
    draw();
  }
  /* ---------- state changes ---------- */
  function refreshMeta() {
    var f = fmt();
    $("formatMeta").textContent = f.label + " · " + f.width + " × " + f.height + " px";
    $("dirtyMeta").textContent = !autosaveOk ? "⚠ Not saved — storage full"
      : dirty ? "● Unsaved changes" : "Saved on this device";
    $("undoBtn").disabled = !history.canUndo();
    $("redoBtn").disabled = !history.canRedo();
    if (document.activeElement !== $("designName")) $("designName").value = design.name;
  }
  var autosaveTimer = null;
  function scheduleAutosave() {
    /* Typing and slider gestures are transient for undo, but the work must
       still reach storage promptly if the app is closed mid-edit. */
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(function () {
      autosaveTimer = null;
      store(LS_CURRENT, JSON.stringify(Core.sanitizeDesign(design) || design));
      refreshMeta();
    }, 600);
  }
  /* Sanitize into the existing design/layer objects instead of replacing
     them. Panel controls close over the selected layer object; swapping in
     sanitized copies detached those controls, so later slider/text edits
     mutated a dead layer and layer-order actions saw indexOf(layer) === -1
     (Bring forward then deleted the last layer and re-inserted the stale
     one). Reusing the objects keeps every control bound to the live layer. */
  function sanitizeInPlace() {
    var clean = Core.sanitizeDesign(design);
    if (!clean) { design = Core.blankDesign("story"); return; }
    design.version = clean.version;
    design.name = clean.name;
    design.format = clean.format;
    if (!design.background || typeof design.background !== "object") design.background = {};
    Object.assign(design.background, clean.background);
    design.filter = clean.filter;
    design.effect = clean.effect;
    var reused = [], used = [];
    clean.layers.forEach(function (cleanLayer) {
      var live = null;
      for (var i = 0; i < design.layers.length; i++) {
        if (used.indexOf(i) < 0 && design.layers[i] && design.layers[i].id === cleanLayer.id) {
          live = design.layers[i]; used.push(i); break;
        }
      }
      if (!live) { reused.push(cleanLayer); return; }
      Object.keys(live).forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(cleanLayer, key)) delete live[key];
      });
      Object.assign(live, cleanLayer);
      reused.push(live);
    });
    design.layers = reused;
  }
  /* Rebuild the open panel after a transient edit so displayed values match
     the sanitized design, keeping scroll position and, for slider/color
     controls, keyboard focus. Text fields are leaving focus when their
     change event fires, so focus is not pulled back into them. */
  function refreshPanelAfterTransient() {
    if (!panelOpen || ["text", "layers", "background", "format"].indexOf(panel) < 0) return;
    var body = $("panelBody");
    var scroll = body ? body.scrollTop : 0;
    var active = document.activeElement;
    var keepFocus = active && body && body.contains(active) &&
      active.tagName === "INPUT" && (active.type === "range" || active.type === "color")
      ? active.getAttribute("aria-label") : null;
    renderPanel();
    body = $("panelBody");
    if (body) body.scrollTop = scroll;
    if (keepFocus && body) {
      var next = body.querySelector('input[aria-label="' + keepFocus.replace(/"/g, '\\"') + '"]');
      if (next) next.focus({ preventScroll: true });
    }
  }
  function afterChange(markDirty) {
    if (markDirty !== false) dirty = true;
    if (transientSnapshot) { scheduleAutosave(); refreshMeta(); draw(); return; }
    sanitizeInPlace();
    if (selectedId && !selected()) selectedId = design.layers.length ? design.layers[design.layers.length - 1].id : null;
    store(LS_CURRENT, JSON.stringify(design));
    bgCache.key = "";
    refreshMeta(); draw();
  }
  function commit(mutator) {
    history.push(design);
    mutator();
    afterChange(true);
  }
  function beginTransient() { if (!transientSnapshot) transientSnapshot = Core.clone(design); }
  function endTransient() {
    if (transientSnapshot && JSON.stringify(transientSnapshot) !== JSON.stringify(design)) {
      history.push(transientSnapshot);
      dirty = true;
      sanitizeInPlace();
      if (selectedId && !selected()) selectedId = design.layers.length ? design.layers[design.layers.length - 1].id : null;
      store(LS_CURRENT, JSON.stringify(design));
      bgCache.key = "";
      refreshMeta(); draw();
      refreshPanelAfterTransient();
    }
    transientSnapshot = null;
  }
  function replaceDesign(next, message, skipBackup) {
    var cleanNext = Core.sanitizeDesign(next) || Core.blankDesign("story");
    if (!skipBackup && (dirty || restoredUnsaved) &&
        JSON.stringify(design) !== JSON.stringify(cleanNext) && !backupCurrent("Before: " + (message || "design replaced"))) {
      /* Backup failed (storage full): do not destroy the only copy silently. */
      showModal({
        title: "Could not back up current design",
        body: "Storage is full, so the current design could not be kept as an automatic backup. Export it or delete old drafts first, or continue and replace it anyway.",
        buttons: [
          { label: "Keep editing", cls: "btn-dark", fn: null },
          { label: "Replace anyway", cls: "btn-red", fn: function () { replaceDesign(cleanNext, message, true); } }
        ]
      });
      return false;
    }
    history.push(design);
    design = cleanNext;
    restoredUnsaved = false;
    selectedId = design.layers.length ? design.layers[design.layers.length - 1].id : null;
    dirty = true; bgCache.key = "";
    store(LS_CURRENT, JSON.stringify(design));
    refreshMeta(); fitCanvas(); renderPanel();
    if (!reducedMotion) { canvas.classList.remove("pop"); void canvas.offsetWidth; canvas.classList.add("pop"); }
    if (message) toast(message);
    return true;
  }
  function confirmDiscard(actionLabel, onConfirm) {
    if (!dirty) { onConfirm(); return; }
    showModal({
      title: "Unsaved changes",
      body: "This design has unsaved changes. Save it as a draft first, or discard it to " + actionLabel + ".",
      buttons: [
        { label: "Keep editing", cls: "btn-dark", fn: null },
        { label: "Save draft first", cls: "btn-gold", fn: function () {
            saveDraft(true, function (saved) { if (saved) onConfirm(); });
          } },
        { label: "Discard", cls: "btn-red", fn: onConfirm }
      ]
    });
  }
  function showModal(opts) {
    var root = $("modalRoot");
    root.textContent = "";
    var back = el("div", "modal-back");
    var modal = el("div", "modal");
    modal.setAttribute("role", "dialog"); modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", opts.title);
    modal.appendChild(el("h2", null, opts.title));
    modal.appendChild(el("p", "modal-body", opts.body));
    var row = el("div", "row");
    row.style.flexWrap = "wrap";
    opts.buttons.forEach(function (b) {
      var btn = el("button", b.cls, b.label); btn.type = "button";
      btn.addEventListener("click", function () { closeModal(); if (b.fn) b.fn(); });
      row.appendChild(btn);
    });
    modal.appendChild(row);
    back.appendChild(modal);
    back.addEventListener("pointerdown", function (e) { if (e.target === back) closeModal(); });
    /* Focus trap: Tab cycles inside the modal while it is open, and
       focus returns to the opener when it closes. */
    modalLastFocus = document.activeElement;
    back.addEventListener("keydown", function (e) {
      if (e.key !== "Tab") return;
      var buttons = row.querySelectorAll("button");
      if (!buttons.length) return;
      var firstBtn = buttons[0], lastBtn = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === firstBtn) {
        e.preventDefault(); lastBtn.focus();
      } else if (!e.shiftKey && document.activeElement === lastBtn) {
        e.preventDefault(); firstBtn.focus();
      }
    });
    root.appendChild(back);
    var first = row.querySelector("button"); if (first) first.focus();
  }
  var modalLastFocus = null;
  function closeModal() {
    $("modalRoot").textContent = "";
    if (modalLastFocus && modalLastFocus.focus && document.contains(modalLastFocus)) {
      modalLastFocus.focus({ preventScroll: true });
    }
    modalLastFocus = null;
  }
  function modalOpen() { return $("modalRoot").children.length > 0; }

  /* ---------- drafts ---------- */
  function writeDrafts(drafts, silent, onDone) {
    if (store(LS_DRAFTS, JSON.stringify(drafts))) {
      dirty = false; restoredUnsaved = false; refreshMeta();
      if (!silent) toast("Draft saved: " + design.name);
      if (panel === "drafts") renderPanel();
      if (onDone) onDone(true);
      return true;
    }
    if (onDone) onDone(false);
    return false;
  }
  function saveDraft(silent, onDone) {
    var drafts = loadDrafts();
    var existing = -1;
    drafts.forEach(function (d, i) { if (d.name === design.name) existing = i; });
    var existingId = existing >= 0 ? drafts[existing].id : null;
    function entryFor(name, id) {
      return { id: id || Core.uid("draft"), name: name, updatedAt: Date.now(), design: Core.clone(design) };
    }
    /* A confirmation modal can stay open while another tab adds,
       edits, or deletes drafts. Writing the list captured when the
       modal opened would silently drop that tab's drafts or bring
       back deleted ones, so every confirm re-reads the stored list
       and applies only this save to the fresh list. Removing the
       oldest draft at the cap is allowed only for the exact draft
       the user was shown; if the oldest changed meanwhile, ask again
       naming the new oldest. */
    function applySave(mode, confirmedOldestId) {
      var fresh = loadDrafts();
      var idx = -1;
      fresh.forEach(function (d, i) { if (existingId && d.id === existingId) idx = i; });
      var next = fresh.slice();
      if (mode === "replace" && idx >= 0) {
        next[idx] = entryFor(design.name, existingId);
        writeDrafts(next, silent, onDone);
        return;
      }
      /* Inserting a new entry: a plain save, Keep both, or Replace
         whose target draft was deleted in another tab meanwhile. */
      var name = mode === "keepBoth"
        ? (design.name + " copy").slice(0, 80) : design.name;
      if (fresh.length >= Core.MAX_DRAFTS) {
        var oldest = fresh[fresh.length - 1];
        if (confirmedOldestId !== oldest.id) {
          showModal({
            title: "Draft limit reached",
            body: "You have " + Core.MAX_DRAFTS + " drafts. " +
              (mode === "keepBoth" ? "Keeping both" : "Saving this one") +
              " removes the oldest draft, \u201C" + oldest.name + "\u201D. Continue?",
            buttons: [
              { label: "Cancel", cls: "btn-dark", fn: function () { if (onDone) onDone(false); } },
              { label: mode === "keepBoth" ? "Keep both and remove oldest" : "Save and remove oldest",
                cls: "btn-red", fn: function () { applySave(mode, oldest.id); } }
            ]
          });
          return;
        }
        next.unshift(entryFor(name));
        writeDrafts(next.slice(0, Core.MAX_DRAFTS), silent, onDone);
        return;
      }
      next.unshift(entryFor(name));
      writeDrafts(next, silent, onDone);
    }
    if (existing >= 0 && JSON.stringify(drafts[existing].design) !== JSON.stringify(design)) {
      showModal({
        title: "Replace saved draft?",
        body: "A draft named \u201C" + design.name + "\u201D already exists on this device. Replace it, keep both, or cancel?",
        buttons: [
          { label: "Cancel", cls: "btn-dark", fn: function () { if (onDone) onDone(false); } },
          { label: "Keep both", cls: "btn-gold", fn: function () { applySave("keepBoth", null); } },
          { label: "Replace draft", cls: "btn-red", fn: function () { applySave("replace", null); } }
        ]
      });
      return;
    }
    if (existing < 0 && drafts.length >= Core.MAX_DRAFTS) {
      var oldest = drafts[drafts.length - 1];
      showModal({
        title: "Draft limit reached",
        body: "You have " + Core.MAX_DRAFTS + " drafts. Saving this one removes the oldest draft, \u201C" + oldest.name + "\u201D. Continue?",
        buttons: [
          { label: "Cancel", cls: "btn-dark", fn: function () { if (onDone) onDone(false); } },
          { label: "Save and remove oldest", cls: "btn-red", fn: function () {
              applySave("new", oldest.id);
            } }
        ]
      });
      return;
    }
    /* No modal: load and write happen in the same turn, so the list
       cannot change in between. */
    var next2 = drafts.slice();
    if (existing >= 0) next2[existing] = entryFor(design.name, drafts[existing].id);
    else next2.unshift(entryFor(design.name));
    writeDrafts(next2, silent, onDone);
  }
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    objectUrls.push(url);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  /* Android WebView cannot download blob: URLs, so a blob anchor there
     saves nothing. Export therefore uses a real native path first: the
     ArjoNativeSave system save dialog (SAF) in the Android shell,
     Capacitor Filesystem + Share with files:[uri], or the Electron save
     dialog on Windows. The success toast is shown only after the native
     side reports the file written; a Capacitor share sheet finishing is
     reported as handed to the chosen app, not as saved. Cancel and
     failure are reported honestly. Only a plain browser keeps the blob
     download. A shell without any save bridge must never fake success. */
  var nativeSavePending = null, lastExportCacheName = null;
  window.__arjoStorySaved = function (status) {
    if (!nativeSavePending) return;
    var pending = nativeSavePending;
    nativeSavePending = null;
    if (status === "saved") toast(pending.successMsg);
    else if (status === "cancelled") toast("Save cancelled. Nothing was written.");
    else if (status === "busy") toast("Finish the current save first.");
    else if (status === "too-large") toast("That file is too large to save on Android.", "error");
    else toast("Save failed. Please try again.", "error");
  };
  function blobToBase64(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf), binary = "", chunk = 0x8000;
      for (var i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    });
  }
  function saveBlob(blob, filename, successMsg) {
    if (nativeSavePending) { toast("Finish the current save first."); return; }
    var bridge = window.ArjoNativeSave;
    if (bridge && typeof bridge.saveBase64 === "function") {
      if (blob.size > 40 * 1024 * 1024) {
        toast("That file is too large to save on Android.", "error");
        return;
      }
      nativeSavePending = { successMsg: successMsg, filename: filename };
      blobToBase64(blob).then(function (base64) {
        try {
          bridge.saveBase64(filename, blob.type || "application/octet-stream", base64);
          toast("Choose where to save " + filename);
        } catch (e) {
          nativeSavePending = null;
          toast("Save failed. Please try again.", "error");
        }
      }).catch(function () {
        nativeSavePending = null;
        toast("Save failed. Please try again.", "error");
      });
      return;
    }
    var plugins = window.Capacitor && window.Capacitor.Plugins;
    if (plugins && plugins.Filesystem && plugins.Share) {
      nativeSavePending = { successMsg: successMsg, filename: filename };
      var fs = plugins.Filesystem;
      var cleanup = function (name) {
        if (name) fs.deleteFile({ path: name, directory: "CACHE" }).catch(function () { /* already gone */ });
      };
      cleanup(lastExportCacheName);
      lastExportCacheName = null;
      blobToBase64(blob).then(function (base64) {
        return fs.writeFile({ path: filename, data: base64, directory: "CACHE" });
      }).then(function (written) {
        lastExportCacheName = filename;
        return plugins.Share.share({ title: filename, files: [written.uri] });
      }).then(function () {
        nativeSavePending = null;
        /* The share sheet finishing proves the file was handed to the app
           the user chose, not that it was saved to a folder. Say exactly
           that instead of the export success message. */
        toast("File handed to the app you chose in the share sheet.");
      }).catch(function (err) {
        nativeSavePending = null;
        cleanup(filename);
        if (lastExportCacheName === filename) lastExportCacheName = null;
        if (err && /cancel/i.test(String(err.message || err))) {
          toast("Save cancelled. Nothing was written.");
        } else {
          toast("Save failed. Please try again.", "error");
        }
      });
      return;
    }
    var desktop = window.arjoStoryDesktop;
    if (desktop && typeof desktop.saveFile === "function") {
      nativeSavePending = { successMsg: successMsg, filename: filename };
      blob.arrayBuffer().then(function (buf) {
        return desktop.saveFile(filename, new Uint8Array(buf));
      }).then(function (result) {
        nativeSavePending = null;
        if (result && result.outcome === "saved") toast(successMsg);
        else if (result && result.outcome === "cancelled") toast("Save cancelled. Nothing was written.");
        else toast("Save failed. Please try again.", "error");
      }).catch(function () {
        nativeSavePending = null;
        toast("Save failed. Please try again.", "error");
      });
      return;
    }
    if (desktop || window.Capacitor) {
      /* A native shell is present but its save bridge/plugins are missing:
         a blob anchor would save nothing there, so never fake success. */
      toast("Saving files is not available in this build. Update ARJO Story and try again.", "error");
      return;
    }
    if (window.ArjNative && typeof window.ArjNative.exitApp === "function") {
      /* Manual Android shell without a save bridge: blob downloads do
         nothing there, so say so instead of toasting false success. */
      toast("Saving files is not available in this Android build. Update ARJO Story and try again.", "error");
      return;
    }
    downloadBlob(blob, filename);
    toast(successMsg);
  }
  function preloadDesignImages() {
    var srcs = [];
    if (design.background.kind === "photo" && design.background.image) srcs.push(design.background.image);
    design.layers.forEach(function (l) { if (l.type === "photo" && l.image) srcs.push(l.image); });
    /* The same photo can be the background and several layers. Load
       each distinct source once: duplicate waiters on one image used
       to overwrite each other's onload, so all but the last waited
       for the timeout and export stopped as if a photo had failed. */
    srcs = srcs.filter(function (src, i) { return srcs.indexOf(src) === i; });
    return Promise.all(srcs.map(function (src) {
      return new Promise(function (resolve, reject) {
        /* An oversized photo is never decoded; rejecting here makes
           export/share stop with their honest message instead of
           producing an incomplete image or exhausting memory. */
        if (refuseOversizedPhoto(src)) {
          reject(new Error("decode-budget")); return;
        }
        var cached = imageCache.get(src);
        if (cached && isDrawable(cached)) { resolve(); return; }
        var img = cached;
        if (img && img.complete && !img.naturalWidth) {
          /* A finished-but-broken cache entry will never fire load
             again; retry once with a fresh image so the failure is
             reported promptly instead of after the timeout. */
          imageCache.delete(src);
          img = null;
        }
        if (!img) img = new Image();
        var timer = null;
        function cleanup() {
          clearTimeout(timer);
          img.removeEventListener("load", onLoad);
          img.removeEventListener("error", onError);
        }
        function onLoad() {
          cleanup(); enforceDecodeBudget(); bgCache.key = ""; resolve();
        }
        function onError() {
          cleanup();
          if (imageCache.get(src) === img) imageCache.delete(src);
          reject(new Error("load"));
        }
        timer = setTimeout(function () { cleanup(); reject(new Error("timeout")); }, 8000);
        /* Listeners, not onload assignment, so a concurrent draw or a
           second preload (export while sharing) cannot clobber this
           waiter, and this waiter cannot clobber theirs. */
        img.addEventListener("load", onLoad);
        img.addEventListener("error", onError);
        if (img !== cached) { img.src = src; cacheImage(src, img); }
      });
    }));
  }
  function renderExportCanvas() {
    var f = fmt();
    var out = document.createElement("canvas");
    out.width = f.width; out.height = f.height;
    drawDesign(out.getContext("2d"), f.width, f.height, false);
    return out;
  }
  function exportImage() {
    var f = fmt();
    preloadDesignImages().then(function () {
      var out = renderExportCanvas();
      out.toBlob(function (blob) {
        if (!blob) { toast("Export failed in this browser. Try PNG instead.", "error"); return; }
        saveBlob(blob, Core.exportFileName(design, exportFormat),
          "Exported " + f.width + " × " + f.height + " " + exportFormat.toUpperCase() + " with no watermark.");
      }, exportFormat === "jpg" ? "image/jpeg" : "image/png", jpgQuality);
    }).catch(function () {
      toast("A photo in this design could not be loaded, so export was stopped instead of producing an incomplete image.", "error");
    });
  }
  function shareImage() {
    preloadDesignImages().then(function () {
      var out = renderExportCanvas();
      out.toBlob(function (blob) {
        if (!blob) { toast("Sharing is not available here. Use Export instead."); return; }
        var file;
        try { file = new File([blob], Core.exportFileName(design, "png"), { type: "image/png" }); }
        catch (e) { toast("Sharing is not available here. Use Export instead."); return; }
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: design.name }).catch(function (err) {
            if (err && err.name === "AbortError") toast("Share cancelled. Nothing was shared.");
            else toast("Sharing failed. Use Export instead.", "error");
          });
        } else {
          var plugins = window.Capacitor && window.Capacitor.Plugins;
          if (plugins && plugins.Filesystem && plugins.Share) {
            saveBlob(blob, Core.exportFileName(design, "png"), "Image shared.");
          } else toast("Sharing is not available here. Use Export instead.");
        }
      }, "image/png");
    }).catch(function () {
      toast("A photo in this design could not be loaded, so sharing was stopped.", "error");
    });
  }

  /* ---------- photo import ---------- */
  function importPhoto(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { toast("Use a PNG, JPG, or WebP photo."); return; }
    if (file.size > 15 * 1024 * 1024) { toast("That photo is over 15 MB. Choose a smaller file."); return; }
    function finishImport(source, srcW, srcH) {
      if (!srcW || !srcH) { toast("That photo could not be read. Try another file.", "error"); return; }
      var maxSide = 1440;
      var scale = Math.min(1, maxSide / Math.max(srcW, srcH));
      var c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(srcW * scale));
      c.height = Math.max(1, Math.round(srcH * scale));
      c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
      if (source.close) source.close();
      /* Keep PNG transparency when it stays reasonably small; otherwise JPEG. */
      var dataUrl = null;
      if (file.type === "image/png") {
        var pngUrl = c.toDataURL("image/png");
        if (pngUrl.length <= 1500000) dataUrl = pngUrl;
      }
      if (!dataUrl) dataUrl = c.toDataURL("image/jpeg", 0.88);
      if (dataUrl.length > 5500000) {
        dataUrl = c.toDataURL("image/jpeg", 0.72);
      }
      if (!Core.safeImage(dataUrl)) { toast("That photo is too large to store. Choose a smaller photo.", "error"); return; }
      /* Total design cap: refuse the add honestly instead of letting
         a later sanitize silently drop photos to fit. Replacing the
         background frees the old background photo's bytes. */
      var projected = Core.estimateBytes(design) + dataUrl.length +
        (photoMode === "background"
          ? -(design.background.image ? design.background.image.length : 0)
          : 512);
      if (projected > Core.MAX_DESIGN_BYTES) {
        toast("This design is at the 7 MB design limit. Delete a photo layer or use a smaller photo first.", "error");
        return;
      }
      var aspect = c.width / c.height;
      if (photoMode === "background") {
        commit(function () {
          design.background = { kind: "photo", color: design.background.color, gradient: design.background.gradient, image: dataUrl, dim: design.background.dim };
        });
        toast("Photo background added. Adjust dimming so text stays readable.");
      } else {
        if (design.layers.length >= Core.MAX_LAYERS) { toast("Layer limit reached (60). Delete a layer first."); return; }
        var layer = Core.photoLayer(dataUrl, { size: 640, aspect: aspect });
        commit(function () { design.layers.push(layer); selectedId = layer.id; });
        openPanel("layers");
        toast("Photo layer added. Drag it into place.");
      }
      renderPanel();
      if (Core.estimateBytes(design) > 3500000) {
        toast("This design is large. Export a draft file as a backup, and delete old drafts if saving fails.", "error");
      }
    }
    /* Read the header first: a small file can still declare enormous
       dimensions, and decoding it full-size can exhaust memory before
       the 1440 px downscale ever runs. Oversized photos are refused
       honestly; known large photos are resized during decode where
       supported, honoring photo orientation. */
    function startDecode(dims) {
      if (Core.photoTooLargeToDecode && Core.photoTooLargeToDecode(dims)) {
        toast("That photo's dimensions are too large to open safely. Choose a smaller photo.", "error");
        return;
      }
      if (window.createImageBitmap) {
        var opts = { imageOrientation: "from-image" };
        if (dims && Math.max(dims.width, dims.height) > 1440) {
          /* Only the long side: orientation may swap width/height,
             and the long side stays the long side either way. */
          if (dims.width >= dims.height) opts.resizeWidth = 1440;
          else opts.resizeHeight = 1440;
          opts.resizeQuality = "high";
        }
        var bitmapPromise;
        try {
          bitmapPromise = createImageBitmap(file, opts);
        } catch (e) { bitmapPromise = null; }
        if (bitmapPromise && bitmapPromise.then) {
          bitmapPromise.then(function (bitmap) {
            finishImport(bitmap, bitmap.width, bitmap.height);
          }).catch(function () { loadViaImage(); });
          return;
        }
      }
      loadViaImage();
    }
    var header = file.slice ? file.slice(0, 262144) : null;
    if (header && header.arrayBuffer) {
      header.arrayBuffer().then(function (buf) {
        startDecode(Core.photoDimensionsFromBytes
          ? Core.photoDimensionsFromBytes(new Uint8Array(buf)) : null);
      }).catch(function () { startDecode(null); });
    } else {
      startDecode(null);
    }
    function loadViaImage() {
      var url = URL.createObjectURL(file);
      objectUrls.push(url);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        finishImport(img, img.naturalWidth, img.naturalHeight);
      };
      img.onerror = function () { URL.revokeObjectURL(url); toast("That photo could not be read. Try another file.", "error"); };
      img.src = url;
    }
  }
  /* ---------- panel building helpers ---------- */
  function heading(text) { return el("h3", null, text); }
  function para(text) { return el("p", null, text); }
  function choiceBtn(label, sub, pressed, fn) {
    var b = el("button", "choice"); b.type = "button";
    b.setAttribute("aria-pressed", pressed ? "true" : "false");
    b.appendChild(document.createTextNode(label));
    if (sub) b.appendChild(el("small", null, sub));
    b.addEventListener("click", fn);
    return b;
  }
  function wideBtn(label, cls, fn) {
    var b = el("button", "wide-btn " + cls, label); b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  function slider(label, min, max, step, value, format, onInput) {
    var wrap = el("div");
    var lab = el("label", "field", label + ": " + format(value));
    var input = document.createElement("input");
    input.type = "range"; input.min = min; input.max = max; input.step = step; input.value = value;
    input.setAttribute("aria-label", label);
    input.addEventListener("pointerdown", beginTransient);
    input.addEventListener("focus", beginTransient);
    input.addEventListener("input", function () {
      beginTransient();
      var v = Number(input.value);
      lab.textContent = label + ": " + format(v);
      onInput(v);
      afterChange(true);
    });
    input.addEventListener("change", endTransient);
    wrap.appendChild(lab); wrap.appendChild(input);
    return wrap;
  }
  function colorField(label, value, onInput) {
    var wrap = el("div");
    wrap.appendChild(el("label", "field", label));
    var input = document.createElement("input");
    input.type = "color"; input.value = value; input.setAttribute("aria-label", label);
    input.addEventListener("focus", beginTransient);
    input.addEventListener("input", function () { beginTransient(); onInput(input.value); afterChange(true); });
    input.addEventListener("change", endTransient);
    wrap.appendChild(input);
    return wrap;
  }
  function toggleBtn(label, pressed, fn) {
    var b = el("button", "toggle"); b.type = "button";
    b.setAttribute("aria-pressed", pressed ? "true" : "false");
    b.appendChild(el("span", null, label));
    b.appendChild(el("span", "pill"));
    b.addEventListener("click", function () { fn(!pressed); });
    return b;
  }
  function segControl(options, current, fn) {
    var seg = el("div", "seg");
    options.forEach(function (opt) {
      var b = el("button", null, opt.label); b.type = "button";
      b.setAttribute("aria-pressed", opt.value === current ? "true" : "false");
      b.addEventListener("click", function () { fn(opt.value); });
      seg.appendChild(b);
    });
    return seg;
  }

  var MENU = [
    { id: "templates", label: "Templates", glyph: "▦" },
    { id: "format", label: "Format", glyph: "▭" },
    { id: "background", label: "Background", glyph: "◐" },
    { id: "text", label: "Text", glyph: "T" },
    { id: "stickers", label: "Stickers", glyph: "★" },
    { id: "layers", label: "Layers", glyph: "☰" },
    { id: "drafts", label: "Drafts", glyph: "▤" },
    { id: "export", label: "Export", glyph: "⬇" },
    { id: "guide", label: "Guide", glyph: "?" },
    { id: "pro", label: "Pro", glyph: "◆" }
  ];
  var PANEL_TITLES = { templates: "Templates", format: "Format", background: "Background", text: "Text", stickers: "Stickers & shapes", layers: "Layers", drafts: "Drafts", export: "Export", guide: "Guide", pro: "Pro & support" };

  function renderMenu() {
    var nav = $("menu"); nav.textContent = "";
    MENU.forEach(function (item) {
      var b = el("button", "menu-item"); b.type = "button";
      b.setAttribute("aria-current", panelOpen && panel === item.id ? "true" : "false");
      b.setAttribute("aria-label", item.label);
      b.appendChild(el("span", "glyph", item.glyph));
      b.appendChild(el("span", null, item.label));
      b.addEventListener("click", function () {
        if (panelOpen && panel === item.id) closePanel();
        else openPanel(item.id);
      });
      nav.appendChild(b);
    });
    var arjNav = el("nav", "arj-links"); arjNav.setAttribute("aria-label", "A.R.J links");
    [["https://github.com/ARJ-CODEX", "A.R.J on GitHub", "GitHub", null],
     ["https://arj-apps.pages.dev", "A.R.J apps", "A.R.J apps", "arj-home.webp"],
     ["https://arj-donate.pages.dev", "Support A.R.J", "Support A.R.J", "arj-donate.webp"]].forEach(function (l) {
      var a = el("a"); a.href = l[0]; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.setAttribute("aria-label", l[1]); a.title = l[2];
      if (l[3]) { var img = el("img"); img.src = l[3]; img.alt = ""; a.appendChild(img); }
      else {
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true");
        var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z");
        svg.appendChild(path); a.appendChild(svg);
      }
      arjNav.appendChild(a);
    });
    nav.appendChild(arjNav);
    var arjCopy = el("p", "arj-copy"); arjCopy.textContent = "\u00A9 A.R.J"; nav.appendChild(arjCopy);
  }
  function openPanel(id) {
    panel = id; panelOpen = true;
    $("panel").classList.remove("hidden");
    renderMenu(); renderPanel();
    requestAnimationFrame(fitCanvas);
  }
  function closePanel() {
    panelOpen = false;
    $("panel").classList.add("hidden");
    renderMenu();
    requestAnimationFrame(fitCanvas);
  }

  function renderPanel() {
    if (!panelOpen) return;
    $("panelTitle").textContent = PANEL_TITLES[panel] || "Tools";
    var body = $("panelBody");
    body.textContent = "";
    body.scrollTop = 0;
    ({ templates: panelTemplates, format: panelFormat, background: panelBackground,
       text: panelText, stickers: panelStickers, layers: panelLayers,
       drafts: panelDrafts, export: panelExport, guide: panelGuide, pro: panelPro }[panel] || panelTemplates)(body);
  }

  function panelTemplates(body) {
    body.appendChild(para("Every template is free, fully editable, and exports with no watermark. Applying one replaces the current design."));
    var grid = el("div", "grid2");
    Core.TEMPLATES.forEach(function (t) {
      var card = el("button", "template-card"); card.type = "button";
      card.setAttribute("aria-label", "Apply template " + t.name);
      var thumb = document.createElement("canvas");
      thumb.width = 270; thumb.height = 338;
      var saved = design, savedSel = selectedId;
      design = Core.applyTemplate(t.id, t.format);
      var tf = Core.FORMATS[design.format] || Core.FORMATS.story;
      var c = thumb.getContext("2d");
      c.fillStyle = "#0b0b0f"; c.fillRect(0, 0, 270, 338);
      var scale = Math.min(270 / tf.width, 338 / tf.height);
      c.save();
      c.translate((270 - tf.width * scale) / 2, (338 - tf.height * scale) / 2);
      drawDesign(c, tf.width * scale, tf.height * scale, false);
      c.restore();
      design = saved; selectedId = savedSel; bgCache.key = "";
      card.appendChild(thumb);
      card.appendChild(el("span", null, t.name));
      card.addEventListener("click", function () {
        confirmDiscard("apply this template", function () {
          replaceDesign(Core.applyTemplate(t.id, design.format), "Template applied: " + t.name + ". Tap any layer to edit it.");
        });
      });
      grid.appendChild(card);
    });
    body.appendChild(grid);
    body.appendChild(heading("Start blank"));
    body.appendChild(wideBtn("Blank design in current format", "btn-dark", function () {
      confirmDiscard("start a blank design", function () { replaceDesign(Core.blankDesign(design.format), "Blank design ready."); });
    }));
  }

  function panelFormat(body) {
    body.appendChild(para("Exports always use the exact pixel size below. Changing format keeps your layers and recenters them by proportion."));
    var grid = el("div", "grid2");
    Object.keys(Core.FORMATS).forEach(function (id) {
      var f = Core.FORMATS[id];
      grid.appendChild(choiceBtn(f.label, f.width + " × " + f.height + " px", design.format === id, function () {
        if (design.format === id) return;
        commit(function () { design.format = id; });
        fitCanvas(); renderPanel();
        toast("Format: " + f.label + " (" + f.width + " × " + f.height + ").");
      }));
    });
    body.appendChild(grid);
    body.appendChild(heading("Safe zone"));
    body.appendChild(para("Story interfaces cover roughly the top 14% and bottom 20% of a 9:16 canvas. Keep headlines and faces inside the dashed area."));
    body.appendChild(toggleBtn("Show safe zone guide", showSafe, function (v) { showSafe = v; draw(); renderPanel(); }));
    body.appendChild(heading("Design name"));
    var name = document.createElement("input");
    name.type = "text"; name.maxLength = 80; name.value = design.name;
    name.setAttribute("aria-label", "Design name");
    name.addEventListener("focus", beginTransient);
    name.addEventListener("input", function () { beginTransient(); design.name = Core.safeText(name.value, 80) || "Untitled design"; dirty = true; scheduleAutosave(); refreshMeta(); });
    name.addEventListener("change", endTransient);
    body.appendChild(name);
  }

  function panelBackground(body) {
    body.appendChild(heading("Gradients"));
    var grid = el("div", "grid2");
    Core.GRADIENTS.forEach(function (g) {
      var b = el("button", "grad-swatch", g.label); b.type = "button";
      b.style.background = "linear-gradient(150deg," + g.stops.join(",") + ")";
      b.setAttribute("aria-pressed", design.background.kind === "gradient" && design.background.gradient === g.id ? "true" : "false");
      b.addEventListener("click", function () {
        commit(function () { design.background.kind = "gradient"; design.background.gradient = g.id; });
        renderPanel();
      });
      grid.appendChild(b);
    });
    body.appendChild(grid);
    body.appendChild(heading("Solid colors"));
    var swatches = el("div", "grid4");
    Core.COLORS.forEach(function (col) {
      var b = el("button", "swatch"); b.type = "button";
      b.style.background = col;
      b.setAttribute("aria-label", "Background color " + col);
      b.setAttribute("aria-pressed", design.background.kind === "color" && design.background.color === col ? "true" : "false");
      b.addEventListener("click", function () {
        commit(function () { design.background.kind = "color"; design.background.color = col; });
        renderPanel();
      });
      swatches.appendChild(b);
    });
    body.appendChild(swatches);
    body.appendChild(colorField("Custom background color", design.background.color, function (v) {
      design.background.kind = "color"; design.background.color = v;
    }));
    body.appendChild(heading("Your photo"));
    body.appendChild(wideBtn("Use photo as background", "btn-red", function () {
      photoMode = "background"; $("photoInput").click();
    }));
    body.appendChild(wideBtn("Add photo as a layer", "btn-gold", function () {
      photoMode = "layer"; $("photoInput").click();
    }));
    if (design.background.kind === "photo") {
      body.appendChild(slider("Background dimming", 0, 0.85, 0.01, design.background.dim,
        function (v) { return Math.round(v * 100) + "%"; },
        function (v) { design.background.dim = v; }));
    }
    body.appendChild(heading("Filter"));
    var filters = el("div", "grid3");
    Core.FILTERS.forEach(function (id) {
      filters.appendChild(choiceBtn(id === "noir-red" ? "Noir red" : id[0].toUpperCase() + id.slice(1), null, design.filter === id, function () {
        commit(function () { design.filter = id; }); renderPanel();
      }));
    });
    body.appendChild(filters);
    body.appendChild(heading("Effect"));
    var effects = el("div", "grid3");
    var effectLabels = { none: "None", vignette: "Vignette", grain: "Grain", "glow-frame": "Glow frame", halftone: "Halftone" };
    Core.EFFECTS.forEach(function (id) {
      effects.appendChild(choiceBtn(effectLabels[id], null, design.effect === id, function () {
        commit(function () { design.effect = id; }); renderPanel();
      }));
    });
    body.appendChild(effects);
  }
  function addLayer(layer, message) {
    if (design.layers.length >= Core.MAX_LAYERS) { toast("Layer limit reached (60). Delete a layer first."); return; }
    commit(function () { design.layers.push(layer); selectedId = layer.id; });
    toast(message);
  }
  function panelText(body) {
    body.appendChild(wideBtn("+ Add headline", "btn-red", function () {
      addLayer(Core.textLayer("Your headline", { y: 0.45, size: 96 }), "Headline added. Edit it below or drag it.");
      renderPanel();
    }));
    body.appendChild(wideBtn("+ Add small text", "btn-dark", function () {
      addLayer(Core.textLayer("Supporting line", { y: 0.62, size: 44, font: "sans", bold: false }), "Text added.");
      renderPanel();
    }));
    var layer = selected();
    if (!layer || layer.type !== "text") {
      body.appendChild(para("Select a text layer on the canvas or in Layers to edit its wording, font, color, outline, and shadow."));
      return;
    }
    body.appendChild(heading("Selected text"));
    var area = document.createElement("textarea");
    area.value = layer.text; area.maxLength = 500;
    area.setAttribute("aria-label", "Layer text");
    area.addEventListener("focus", beginTransient);
    area.addEventListener("input", function () {
      beginTransient();
      layer.text = Core.safeText(area.value) || "Text";
      afterChange(true);
    });
    area.addEventListener("change", endTransient);
    body.appendChild(area);
    body.appendChild(el("label", "field", "Font (offline, from your device)"));
    var fontGrid = el("div", "grid2");
    Core.FONTS.forEach(function (font) {
      var b = choiceBtn(font.label, null, layer.font === font.id, function () {
        commit(function () { layer.font = font.id; }); renderPanel();
      });
      b.style.fontFamily = font.stack;
      fontGrid.appendChild(b);
    });
    body.appendChild(fontGrid);
    body.appendChild(slider("Text size", 18, 320, 1, layer.size, function (v) { return Math.round(v) + " px"; }, function (v) { layer.size = v; }));
    body.appendChild(slider("Text width", 0.2, 1.2, 0.01, layer.width, function (v) { return Math.round(v * 100) + "%"; }, function (v) { layer.width = v; }));
    body.appendChild(el("label", "field", "Alignment"));
    body.appendChild(segControl([
      { label: "Left", value: "left" }, { label: "Center", value: "center" }, { label: "Right", value: "right" }
    ], layer.align, function (v) { commit(function () { layer.align = v; }); renderPanel(); }));
    var styleRow = el("div", "row"); styleRow.style.marginTop = "12px";
    var boldBtn = choiceBtn("Bold", null, layer.bold, function () { commit(function () { layer.bold = !layer.bold; }); renderPanel(); });
    var italicBtn = choiceBtn("Italic", null, layer.italic, function () { commit(function () { layer.italic = !layer.italic; }); renderPanel(); });
    styleRow.appendChild(boldBtn); styleRow.appendChild(italicBtn);
    body.appendChild(styleRow);
    var swatches = el("div", "grid4"); swatches.style.marginTop = "14px";
    Core.COLORS.forEach(function (col) {
      var b = el("button", "swatch"); b.type = "button"; b.style.background = col;
      b.setAttribute("aria-label", "Text color " + col);
      b.setAttribute("aria-pressed", layer.color === col ? "true" : "false");
      b.addEventListener("click", function () { commit(function () { layer.color = col; }); renderPanel(); });
      swatches.appendChild(b);
    });
    body.appendChild(swatches);
    body.appendChild(colorField("Custom text color", layer.color, function (v) { layer.color = v; }));
    body.appendChild(slider("Outline width", 0, 24, 1, layer.outline, function (v) { return Math.round(v) + " px"; }, function (v) { layer.outline = v; }));
    body.appendChild(colorField("Outline color", layer.outlineColor, function (v) { layer.outlineColor = v; }));
    body.appendChild(slider("Shadow strength", 0, 60, 1, layer.shadow, function (v) { return Math.round(v) + " px"; }, function (v) { layer.shadow = v; }));
    body.appendChild(slider("Line height", 0.9, 2, 0.01, layer.lineHeight, function (v) { return v.toFixed(2); }, function (v) { layer.lineHeight = v; }));
    body.appendChild(slider("Letter spacing", -2, 24, 0.5, layer.letterSpacing, function (v) { return v + " px"; }, function (v) { layer.letterSpacing = v; }));
    body.appendChild(slider("Rotation", -180, 180, 1, layer.rotation, function (v) { return Math.round(v) + "°"; }, function (v) { layer.rotation = v; }));
    body.appendChild(slider("Opacity", 0.1, 1, 0.01, layer.opacity, function (v) { return Math.round(v * 100) + "%"; }, function (v) { layer.opacity = v; }));
  }

  var SHAPE_GLYPHS = { star: "★", heart: "♥", bolt: "⚡", sparkle: "✦", arrow: "➜", badge: "✺", ring: "◎", bar: "▬", bubble: "◍", check: "✓", crown: "♛", flame: "♨" };
  function panelStickers(body) {
    body.appendChild(para("Every sticker is drawn by the app itself. No downloads, no external assets, works offline."));
    var grid = el("div", "grid4");
    Core.SHAPES.forEach(function (shape) {
      var b = el("button", "shape-btn", SHAPE_GLYPHS[shape]); b.type = "button";
      b.setAttribute("aria-label", "Add " + shape + " sticker");
      b.addEventListener("click", function () {
        addLayer(Core.shapeLayer(shape, { size: shape === "bar" ? 340 : 190 }), shape[0].toUpperCase() + shape.slice(1) + " sticker added.");
        openPanel("layers");
      });
      grid.appendChild(b);
    });
    body.appendChild(grid);
    body.appendChild(heading("Photo sticker"));
    body.appendChild(wideBtn("Add photo layer", "btn-gold", function () {
      photoMode = "layer"; $("photoInput").click();
    }));
  }

  function layerName(layer) {
    if (layer.type === "text") return layer.text.split("\n")[0].slice(0, 34) || "Text";
    if (layer.type === "photo") return "Photo";
    return layer.shape[0].toUpperCase() + layer.shape.slice(1) + " sticker";
  }
  function panelLayers(body) {
    if (!design.layers.length) {
      body.appendChild(el("div", "empty", "No layers yet. Add text, a sticker, or a photo to begin."));
    }
    var list = design.layers.slice().reverse();
    list.forEach(function (layer) {
      var b = el("button", "layer-row"); b.type = "button";
      b.setAttribute("aria-current", layer.id === selectedId ? "true" : "false");
      b.appendChild(el("span", "kind", layer.type));
      b.appendChild(el("span", "lname", layerName(layer)));
      b.addEventListener("click", function () { selectedId = layer.id; draw(); renderPanel(); });
      body.appendChild(b);
    });
    var layer = selected();
    if (!layer) return;
    body.appendChild(heading("Selected: " + layerName(layer)));
    body.appendChild(slider("Size", 24, 1200, 2, layer.size, function (v) { return Math.round(v) + " px"; }, function (v) { layer.size = v; }));
    body.appendChild(slider("Rotation", -180, 180, 1, layer.rotation, function (v) { return Math.round(v) + "°"; }, function (v) { layer.rotation = v; }));
    body.appendChild(slider("Opacity", 0.1, 1, 0.01, layer.opacity, function (v) { return Math.round(v * 100) + "%"; }, function (v) { layer.opacity = v; }));
    body.appendChild(slider("Horizontal position", 0, 1, 0.005, layer.x, function (v) { return Math.round(v * 100) + "%"; }, function (v) { layer.x = v; }));
    body.appendChild(slider("Vertical position", 0, 1, 0.005, layer.y, function (v) { return Math.round(v * 100) + "%"; }, function (v) { layer.y = v; }));
    if (layer.type !== "photo") {
      var swatches = el("div", "grid4"); swatches.style.marginTop = "12px";
      Core.COLORS.forEach(function (col) {
        var b = el("button", "swatch"); b.type = "button"; b.style.background = col;
        b.setAttribute("aria-label", "Layer color " + col);
        b.setAttribute("aria-pressed", layer.color === col ? "true" : "false");
        b.addEventListener("click", function () { commit(function () { layer.color = col; }); renderPanel(); });
        swatches.appendChild(b);
      });
      body.appendChild(swatches);
      body.appendChild(colorField("Custom layer color", layer.color, function (v) { layer.color = v; }));
    }
    if (layer.type === "photo") {
      body.appendChild(slider("Corner radius", 0, 260, 2, layer.radius, function (v) { return Math.round(v) + " px"; }, function (v) { layer.radius = v; }));
    }
    if (layer.type === "text") {
      body.appendChild(wideBtn("Edit text and font", "btn-gold", function () { openPanel("text"); }));
    }
    var orderRow = el("div", "row");
    orderRow.appendChild(wideBtn("Bring forward", "btn-dark", function () {
      var i = design.layers.indexOf(layer);
      /* A detached layer (index -1) must never splice: splice(-1, 1) would
         delete the last layer and re-insert the stale one. */
      if (i >= 0 && i < design.layers.length - 1) commit(function () {
        design.layers.splice(i, 1); design.layers.splice(i + 1, 0, layer);
      });
      renderPanel();
    }));
    orderRow.appendChild(wideBtn("Send backward", "btn-dark", function () {
      var i = design.layers.indexOf(layer);
      if (i > 0) commit(function () {
        design.layers.splice(i, 1); design.layers.splice(i - 1, 0, layer);
      });
      renderPanel();
    }));
    body.appendChild(orderRow);
    var actRow = el("div", "row");
    actRow.appendChild(wideBtn("Duplicate", "btn-dark", function () {
      if (design.layers.indexOf(layer) < 0) { renderPanel(); return; }
      if (design.layers.length >= Core.MAX_LAYERS) { toast("Layer limit reached (60)."); return; }
      if (layer.type === "photo" &&
          Core.estimateBytes(design) + layer.image.length + 512 > Core.MAX_DESIGN_BYTES) {
        toast("This design is at the 7 MB design limit. Delete a photo layer first.", "error");
        return;
      }
      var copy = Core.clone(layer);
      copy.id = Core.uid(layer.type);
      copy.x = Core.clamp(copy.x + 0.04, 0, 1, 0.5);
      copy.y = Core.clamp(copy.y + 0.04, 0, 1, 0.5);
      commit(function () { design.layers.push(copy); selectedId = copy.id; });
      renderPanel(); toast("Layer duplicated.");
    }));
    actRow.appendChild(wideBtn("Center layer", "btn-dark", function () {
      if (design.layers.indexOf(layer) < 0) { renderPanel(); return; }
      commit(function () { layer.x = 0.5; layer.y = 0.5; }); renderPanel();
    }));
    body.appendChild(actRow);
    body.appendChild(wideBtn("Delete selected layer", "btn-danger", function () {
      if (design.layers.indexOf(layer) < 0) { renderPanel(); return; }
      commit(function () {
        design.layers = design.layers.filter(function (l) { return l.id !== layer.id; });
        selectedId = design.layers.length ? design.layers[design.layers.length - 1].id : null;
      });
      renderPanel();
      toast("Layer deleted.", null, "Undo", function () { $("undoBtn").click(); });
    }));
  }

  /* Restore a deleted draft from Undo, re-reading the stored list so
     drafts saved in another tab meanwhile are kept. At the cap, ask
     before removing the oldest instead of slicing it away silently;
     the consent covers only the exact oldest draft that was named. */
  function restoreDeletedDraft(removed, index, confirmedOldestId) {
    var current = loadDrafts();
    if (current.some(function (d) { return d.id === removed.id; })) return;
    if (current.length >= Core.MAX_DRAFTS) {
      var oldest = current[current.length - 1];
      if (confirmedOldestId !== oldest.id) {
        showModal({
          title: "Draft limit reached",
          body: "You have " + Core.MAX_DRAFTS + " drafts. Restoring \u201C" +
            removed.name + "\u201D removes the oldest draft, \u201C" +
            oldest.name + "\u201D. Continue?",
          buttons: [
            { label: "Keep deleted", cls: "btn-dark", fn: null },
            { label: "Restore and remove oldest", cls: "btn-red", fn: function () {
                restoreDeletedDraft(removed, index, oldest.id);
              } }
          ]
        });
        return;
      }
      current = current.slice(0, Core.MAX_DRAFTS - 1);
    }
    current.splice(Math.min(Math.max(index, 0), current.length), 0, removed);
    if (store(LS_DRAFTS, JSON.stringify(current))) {
      toast("Draft restored: " + removed.name);
      if (panel === "drafts") renderPanel();
    }
  }

  function panelDrafts(body) {
    body.appendChild(wideBtn("Save current design as draft", "btn-red", function () { saveDraft(false); }));
    body.appendChild(para("Drafts stay on this device. Your current design is also kept automatically, and replacing it keeps an automatic backup below. Export a draft file to move a design to another device."));
    var backup = loadBackup();
    if (backup) {
      var bcard = el("div", "draft-row backup-row");
      bcard.appendChild(el("strong", null, "Automatic backup: " + backup.design.name));
      var bf = Core.FORMATS[backup.design.format] || Core.FORMATS.story;
      bcard.appendChild(el("small", null, bf.label + " · " + backup.design.layers.length + " layers · " +
        (backup.savedAt ? new Date(backup.savedAt).toLocaleString("en-US") : "saved backup") +
        (backup.reason ? " · " + backup.reason : "")));
      var brow = el("div", "row");
      var restore = el("button", "btn-gold", "Restore backup"); restore.type = "button";
      restore.addEventListener("click", function () {
        if (replaceDesign(Core.clone(backup.design), "Backup restored: " + backup.design.name)) {
          openPanel("drafts");
        }
      });
      var bfile = el("button", "btn-dark", "Draft file"); bfile.type = "button";
      bfile.addEventListener("click", function () {
        saveBlob(new Blob([JSON.stringify(backup.design, null, 2)], { type: "application/json" }),
          Core.exportFileName(backup.design, "png").replace(/\.png$/, ".arjo-story.json"),
          "Backup draft file saved.");
      });
      brow.appendChild(restore); brow.appendChild(bfile);
      bcard.appendChild(brow);
      body.appendChild(bcard);
    }
    var drafts = loadDrafts();
    if (!drafts.length) body.appendChild(el("div", "empty", "No saved drafts yet. Save this design to find it here later."));
    drafts.forEach(function (draft) {
      var card = el("div", "draft-row");
      card.appendChild(el("strong", null, draft.name));
      var f = Core.FORMATS[draft.design.format] || Core.FORMATS.story;
      card.appendChild(el("small", null, f.label + " · " + draft.design.layers.length + " layers · " +
        (draft.updatedAt ? new Date(draft.updatedAt).toLocaleString("en-US") : "saved draft")));
      var row = el("div", "row");
      var open = el("button", "btn-gold", "Open"); open.type = "button";
      open.addEventListener("click", function () {
        confirmDiscard("open this draft", function () {
          if (replaceDesign(Core.clone(draft.design), "Draft opened: " + draft.name)) {
            dirty = false; restoredUnsaved = false; refreshMeta();
          }
        });
      });
      var fileBtn = el("button", "btn-dark", "Draft file"); fileBtn.type = "button";
      fileBtn.addEventListener("click", function () {
        saveBlob(new Blob([JSON.stringify(draft.design, null, 2)], { type: "application/json" }),
          Core.exportFileName(draft.design, "png").replace(/\.png$/, ".arjo-story.json"),
          "Draft file saved.");
      });
      var del = el("button", "btn-danger", "Delete"); del.type = "button";
      del.addEventListener("click", function () {
        showModal({
          title: "Delete this draft?",
          body: "\u201C" + draft.name + "\u201D will be removed from this device. Exported images are not affected.",
          buttons: [
            { label: "Keep draft", cls: "btn-dark", fn: null },
            { label: "Delete draft", cls: "btn-red", fn: function () {
              var before = loadDrafts();
              var index = -1;
              before.forEach(function (d, i) { if (d.id === draft.id) index = i; });
              var removed = index >= 0 ? before[index] : draft;
              var after = before.filter(function (d) { return d.id !== draft.id; });
              if (!store(LS_DRAFTS, JSON.stringify(after))) { renderPanel(); return; }
              renderPanel();
              toast("Draft deleted: " + draft.name, null, "Undo", function () {
                restoreDeletedDraft(removed, index, null);
              });
            } }
          ]
        });
      });
      row.appendChild(open); row.appendChild(fileBtn); row.appendChild(del);
      card.appendChild(row);
      body.appendChild(card);
    });
    body.appendChild(heading("Move designs between devices"));
    body.appendChild(wideBtn("Import draft file", "btn-dark", function () { $("draftInput").click(); }));
  }

  function panelExport(body) {
    var f = fmt();
    body.appendChild(para("Export is free, exact-size, and watermark-free. PNG keeps text edges crisp. JPG makes smaller files for photos."));
    var grid = el("div", "grid2");
    grid.appendChild(choiceBtn("PNG", f.width + " × " + f.height, exportFormat === "png", function () { exportFormat = "png"; renderPanel(); }));
    grid.appendChild(choiceBtn("JPG", f.width + " × " + f.height, exportFormat === "jpg", function () { exportFormat = "jpg"; renderPanel(); }));
    body.appendChild(grid);
    if (exportFormat === "jpg") {
      body.appendChild(slider("JPG quality", 0.6, 1, 0.01, jpgQuality, function (v) { return Math.round(v * 100) + "%"; }, function (v) { jpgQuality = v; }));
    }
    body.appendChild(wideBtn("Download " + exportFormat.toUpperCase() + " · " + f.width + " × " + f.height, "btn-red", exportImage));
    body.appendChild(wideBtn("Share image", "btn-gold", shareImage));
    body.appendChild(heading("Before you post"));
    var list = el("ul", "check-list");
    ["Headline inside the safe zone", "Text readable at phone size", "Photo not stretched or blurry", "Correct format for the destination"].forEach(function (item) {
      list.appendChild(el("li", null, item));
    });
    body.appendChild(list);
    body.appendChild(toggleBtn("Show safe zone guide", showSafe, function (v) { showSafe = v; draw(); renderPanel(); }));
  }

  function panelGuide(body) {
    (window.ArjoStoryGuide || []).forEach(function (item) {
      var card = el("div", "guide-item");
      card.appendChild(el("h4", null, item.title));
      card.appendChild(el("p", null, item.body));
      body.appendChild(card);
    });
    body.appendChild(para("ARJO Story by A.R.J. Designs and photos stay on your device."));
  }

  function panelPro(body) {
    var licensed = false;
    try { licensed = Core.validateLicenseKey(localStorage.getItem(LS_LICENSE) || "").valid; } catch (e) { licensed = false; }
    var card = el("div", "pro-card");
    card.appendChild(el("h3", null, licensed ? "License recorded on this device" : "Free is complete. Planned Pro adds more."));
    if (licensed) card.appendChild(para("Your license key is stored on this device. Pro features arrive in a future update; everything in this build remains free and unlocked."));
    card.appendChild(para("All templates, filters, stickers, drafts, and exact-size watermark-free export are free. Nothing essential is locked."));
    var list = el("ul", "check-list");
    ["Brand kit: saved colors, fonts, and logo layer (planned)", "Batch export in every format at once (planned)", "Priority support from A.R.J (planned)"].forEach(function (item) {
      list.appendChild(el("li", null, item));
    });
    card.appendChild(list);
    body.appendChild(card);
    body.appendChild(heading("License key"));
    body.appendChild(para("If you received a license key from A.R.J, enter it here. Keys are checked on this device. No Pro checkout is configured and no payment is taken inside this build."));
    var input = document.createElement("input");
    input.type = "text"; input.placeholder = "ARJO-XXXX-XXXX-XXXX";
    input.setAttribute("aria-label", "License key");
    input.autocomplete = "off"; input.spellcheck = false;
    body.appendChild(input);
    body.appendChild(wideBtn(licensed ? "Replace license key" : "Activate license", "btn-gold", function () {
      var result = Core.validateLicenseKey(input.value);
      if (!result.valid) { toast(result.reason); return; }
      if (!store(LS_LICENSE, input.value.trim().toUpperCase())) {
        toast("Storage is full, so the license key could not be recorded on this device.", "error");
        return;
      }
      toast(result.reason);
      renderPanel();
    }));
    if (licensed) {
      body.appendChild(wideBtn("Remove license from this device", "btn-dark", function () {
        try { localStorage.removeItem(LS_LICENSE); }
        catch (e) { toast("The license key could not be removed from this device.", "error"); return; }
        toast("License removed from this device.");
        renderPanel();
      }));
    }
    body.appendChild(heading("Support the project"));
    body.appendChild(para("To support A.R.J, use the coffee (donate) icon in the menu or at the bottom of the app — it opens the official donate page. Only trust donation details on that official page. The free version remains fully usable."));
  }
  /* ---------- canvas pointer interaction ---------- */
  function canvasPoint(e) {
    var rect = canvas.getBoundingClientRect(), f = fmt();
    return {
      x: (e.clientX - rect.left) / rect.width * f.width,
      y: (e.clientY - rect.top) / rect.height * f.height
    };
  }
  function toLocal(layer, p) {
    var f = fmt();
    var dx = p.x - layer.x * f.width, dy = p.y - layer.y * f.height;
    var a = -layer.rotation * Math.PI / 180;
    return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
  }
  var drag = null;
  canvas.addEventListener("pointerdown", function (e) {
    var p = canvasPoint(e), f = fmt();
    var sel = selected();
    if (sel) {
      var b = layerBounds(sel), local = toLocal(sel, p);
      /* Hit area, not the drawn 30 px circle: at least a 44 CSS px
         touch target at the canvas's displayed size. */
      var handleR = Core.handleHitRadius(f.width,
        canvas.getBoundingClientRect().width);
      if (Math.hypot(local.x - (b.w / 2 + 14), local.y - (b.h / 2 + 14)) < handleR) {
        drag = { mode: "resize", layer: sel, startDist: Math.max(20, Math.hypot(local.x, local.y)), startSize: sel.size, startWidth: sel.width };
        beginTransient(); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ } return;
      }
      if (Math.hypot(local.x, local.y - (-b.h / 2 - 104)) < handleR) {
        drag = { mode: "rotate", layer: sel };
        beginTransient(); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ } return;
      }
    }
    for (var i = design.layers.length - 1; i >= 0; i--) {
      var layer = design.layers[i];
      var lb = layerBounds(layer), lp = toLocal(layer, p);
      if (Math.abs(lp.x) <= lb.w / 2 + 18 && Math.abs(lp.y) <= lb.h / 2 + 18) {
        selectedId = layer.id;
        drag = { mode: "move", layer: layer, dx: p.x - layer.x * f.width, dy: p.y - layer.y * f.height, moved: false };
        beginTransient();
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
        draw();
        if (panel === "layers" || panel === "text") renderPanel();
        return;
      }
    }
    selectedId = null;
    draw();
    if (panel === "layers" || panel === "text") renderPanel();
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var p = canvasPoint(e), f = fmt(), layer = drag.layer;
    if (drag.mode === "move") {
      layer.x = Core.clamp((p.x - drag.dx) / f.width, -0.2, 1.2, 0.5);
      layer.y = Core.clamp((p.y - drag.dy) / f.height, -0.2, 1.2, 0.5);
      drag.moved = true;
    } else if (drag.mode === "resize") {
      var local = toLocal(layer, p);
      var ratio = Math.max(20, Math.hypot(local.x, local.y)) / drag.startDist;
      layer.size = Core.clamp(drag.startSize * ratio, 18, 1400, drag.startSize);
      if (layer.type === "text" && drag.startWidth) layer.width = Core.clamp(drag.startWidth * Math.sqrt(ratio), 0.2, 1.3, drag.startWidth);
    } else if (drag.mode === "rotate") {
      var angle = Math.atan2(p.y - layer.y * f.height, p.x - layer.x * f.width) * 180 / Math.PI + 90;
      if (e.shiftKey) angle = Math.round(angle / 15) * 15;
      layer.rotation = Core.clamp(((angle + 540) % 360) - 180, -180, 180, 0);
    }
    dirty = true; refreshMeta(); draw();
  });
  function endDrag() {
    if (!drag) return;
    drag = null;
    /* endTransient refreshes Text/Layers controls with scroll preserved;
       selection was already rendered on pointerdown. */
    endTransient();
    afterChange(dirty);
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("dblclick", function () {
    var layer = selected();
    if (layer && layer.type === "text") openPanel("text");
    else if (layer) openPanel("layers");
  });

  /* ---------- top bar and files ---------- */
  $("undoBtn").addEventListener("click", function () {
    var prev = history.undo(design);
    if (prev) { design = prev; dirty = true; bgCache.key = ""; store(LS_CURRENT, JSON.stringify(design)); refreshMeta(); fitCanvas(); renderPanel(); }
  });
  $("redoBtn").addEventListener("click", function () {
    var next = history.redo(design);
    if (next) { design = next; dirty = true; bgCache.key = ""; store(LS_CURRENT, JSON.stringify(design)); refreshMeta(); fitCanvas(); renderPanel(); }
  });
  $("newBtn").addEventListener("click", function () {
    confirmDiscard("start a new design", function () { replaceDesign(Core.blankDesign(design.format), "New design ready."); });
  });
  $("saveBtn").addEventListener("click", function () { saveDraft(false); });
  $("exportBtn").addEventListener("click", function () { openPanel("export"); });
  $("designName").addEventListener("focus", beginTransient);
  $("designName").addEventListener("input", function () {
    beginTransient();
    design.name = Core.safeText($("designName").value, 80) || "Untitled design";
    dirty = true; scheduleAutosave(); refreshMeta();
  });
  $("designName").addEventListener("change", endTransient);
  $("panelClose").addEventListener("click", closePanel);
  $("panelBack").addEventListener("click", function () { closePanel(); $("stageWrap").focus(); });
  $("photoInput").addEventListener("change", function (e) {
    importPhoto(e.target.files && e.target.files[0]);
    e.target.value = "";
  });
  $("draftInput").addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast("That draft file is too large."); return; }
    file.text().then(function (text) {
      var parsed;
      try { parsed = JSON.parse(text); } catch (err) { toast("That file is not a valid draft.", "error"); return; }
      var result = Core.validateImport(parsed);
      if (!result) { toast("That file is not a valid ARJO Story draft.", "error"); return; }
      var clean = result.design;
      var f = Core.FORMATS[clean.format] || Core.FORMATS.story;
      var lines = [
        "\u201C" + clean.name + "\u201D",
        f.label + " · " + f.width + " × " + f.height + " px · " + clean.layers.length + " layers" +
          (result.photos ? " · " + result.photos + " photo" + (result.photos === 1 ? "" : "s") : "")
      ];
      result.warnings.forEach(function (w) { lines.push(w); });
      lines.push(dirty || restoredUnsaved
        ? "Your current design will be kept as an automatic backup in Drafts before it is replaced."
        : "This will replace the current design. Undo can bring the previous design back in this session.");
      var buttons = [{ label: "Cancel", cls: "btn-dark", fn: null }];
      if (dirty) {
        buttons.push({ label: "Save current draft first", cls: "btn-gold", fn: function () {
          saveDraft(true, function (saved) {
            if (saved) replaceDesign(clean, "Draft imported: " + clean.name);
          });
        } });
      }
      buttons.push({ label: "Import draft", cls: "btn-red", fn: function () {
        replaceDesign(clean, "Draft imported: " + clean.name);
      } });
      showModal({ title: "Import this draft?", body: lines.join("\n"), buttons: buttons });
    }).catch(function () { toast("That draft file could not be read.", "error"); });
  });

  /* ---------- keyboard, back, lifecycle ---------- */
  document.addEventListener("keydown", function (e) {
    var tag = (e.target && e.target.tagName) || "";
    var typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if (e.key === "Escape") {
      if (modalOpen()) { closeModal(); return; }
      if (panelOpen) { closePanel(); return; }
      if (selectedId) { selectedId = null; draw(); return; }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveDraft(false); return; }
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) $("redoBtn").click(); else $("undoBtn").click();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); $("redoBtn").click(); return; }
    var layer = selected();
    if (!layer) return;
    var step = e.shiftKey ? 0.02 : 0.004, handled = true;
    beginTransient();
    if (e.key === "ArrowLeft") layer.x = Core.clamp(layer.x - step, -0.2, 1.2, layer.x);
    else if (e.key === "ArrowRight") layer.x = Core.clamp(layer.x + step, -0.2, 1.2, layer.x);
    else if (e.key === "ArrowUp") layer.y = Core.clamp(layer.y - step, -0.2, 1.2, layer.y);
    else if (e.key === "ArrowDown") layer.y = Core.clamp(layer.y + step, -0.2, 1.2, layer.y);
    else if (e.key === "Delete" || e.key === "Backspace") {
      design.layers = design.layers.filter(function (l) { return l.id !== layer.id; });
      selectedId = design.layers.length ? design.layers[design.layers.length - 1].id : null;
      toast("Layer deleted.", null, "Undo", function () { $("undoBtn").click(); });
    } else handled = false;
    if (handled) { e.preventDefault(); dirty = true; endTransient(); afterChange(true); }
    else transientSnapshot = null;
  });
  /* Multi-tab safety: adopt a design saved by another tab when this tab has
     no unsaved edits; if it does, keep the other tab's version as the
     automatic backup and warn instead of silently overwriting it. */
  window.addEventListener("storage", function (e) {
    if (e.key === LS_CURRENT && e.newValue) {
      var incoming = null;
      try { incoming = Core.sanitizeDesign(JSON.parse(e.newValue)); } catch (err) { incoming = null; }
      if (!incoming || JSON.stringify(incoming) === JSON.stringify(design)) return;
      if (!dirty && !transientSnapshot) {
        design = incoming;
        restoredUnsaved = true;
        selectedId = design.layers.length ? design.layers[design.layers.length - 1].id : null;
        bgCache.key = "";
        refreshMeta(); fitCanvas(); renderPanel();
        toast("This design was updated in another tab. The latest version is shown here.");
      } else if (store(LS_BACKUP, JSON.stringify({ savedAt: Date.now(),
          reason: "Saved in another tab", design: incoming }))) {
        toast("Another tab saved a different version. It was kept as the automatic backup; your edits here are unchanged.", "error");
      } else {
        /* The backup write failed: never claim the other version was kept. */
        toast("Another tab saved a different version, but it could not be kept as a backup because storage is full. Your edits here are unchanged; export this design or delete old drafts.", "error");
      }
    } else if (e.key === LS_DRAFTS) {
      if (panel === "drafts") renderPanel();
    } else if (e.key === LS_LICENSE) {
      if (panel === "pro") renderPanel(); /* re-reads the stored license */
    }
  });
  window.addEventListener("beforeunload", function (e) {
    /* The current design autosaves, so only warn when that save failed. */
    if (!autosaveOk) { e.preventDefault(); e.returnValue = ""; }
  });
  var resizeObserver = null;
  if (window.ResizeObserver) {
    resizeObserver = new ResizeObserver(function () { fitCanvas(); });
    resizeObserver.observe($("canvasBox"));
  } else {
    window.addEventListener("resize", fitCanvas);
  }
  window.addEventListener("pagehide", function () {
    /* Flush only a pending debounced autosave. Writing unconditionally
       would let a stale tab overwrite a newer design saved by another tab. */
    if (autosaveTimer) {
      clearTimeout(autosaveTimer); autosaveTimer = null;
      try { localStorage.setItem(LS_CURRENT, JSON.stringify(Core.sanitizeDesign(design) || design)); } catch (e) { /* already reported */ }
    }
    if (resizeObserver) resizeObserver.disconnect();
    clearTimeout(toastTimer);
    objectUrls.forEach(function (u) { URL.revokeObjectURL(u); });
    objectUrls = [];
  });
  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () { /* offline cache is optional */ });
    });
  }

  /* Android hardware back: a single path for every shell. Capacitor
     delivers backButton here; the manual Android shell calls
     __arjBack() directly. Both must run the same Back-law handler
     (exit dialog, guide, modal, panel, then Stay/Exit), never a
     partial copy that bypasses the modal and dialog checks. */
  try {
    var capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (capApp && capApp.addListener) {
      capApp.addListener("backButton", function () {
        if (typeof window.__arjBack === "function") { window.__arjBack(); return; }
        if (panelOpen) closePanel();
        else if (capApp.exitApp) capApp.exitApp();
      });
    }
  } catch (e) { /* native bridge unavailable; in-app menu still works */ }

  /* ---------- init ---------- */
  renderMenu();
  renderPanel();
  refreshMeta();
  requestAnimationFrame(fitCanvas);
  setTimeout(function () {
    if (corruptNotice) toast(corruptNotice, "error");
    else if (!localStorage.getItem(LS_CURRENT)) toast("Welcome to ARJO Story. Pick a template, edit the words, export exact-size with no watermark.");
  }, 500);

/* ---- Back law (2026-12-17) by A.R.J ----
   Internal Back is immediate unless unsaved data or a running operation
   would be lost. Back on the root screen (Android) and closing the desktop
   window ask Stay/Exit first. The Android shell calls __arjBack(); the
   desktop shell calls __arjRequestExit() and closes only if it resolves
   true. */
(function () {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  var NAME = "ARJO Story", RED_DOMINANT = true;
  var open = false, settle = null, backdropEl = null, lastFocus = null;

  function warning() { try { return (!autosaveOk ? "Your design could not be autosaved because storage is full, so exiting may lose it." : null) || null; } catch (e) { return null; } }
  function flush() { try { if (autosaveTimer) { clearTimeout(autosaveTimer); autosaveTimer = null; try { localStorage.setItem(LS_CURRENT, JSON.stringify(Core.sanitizeDesign(design) || design)); } catch (e) {} } } catch (e) { /* best effort before exit */ } }
  function closeDialog(result) {
    if (!open) return;
    open = false;
    if (backdropEl) { backdropEl.remove(); backdropEl = null; }
    if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    var s = settle; settle = null;
    if (s) s(result);
  }
  function exitNow() {
    flush();
    closeDialog(true);
    try {
      if (window.ArjNative && window.ArjNative.exitApp) { window.ArjNative.exitApp(); return; }
      if (window.ArjoNativeSave && window.ArjoNativeSave.exitApp) { window.ArjoNativeSave.exitApp(); return; }
      var cap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (cap && cap.exitApp) { cap.exitApp(); return; }
    } catch (e) { /* desktop shell closes via the resolved promise */ }
  }
  function showDialog(title, body, stayLabel, exitLabel, onExit) {
    if (open) return Promise.resolve(false);
    open = true;
    lastFocus = document.activeElement;
    return new Promise(function (resolve) {
      settle = resolve;
      var gold = "#f5c542", red = "#e8102e";
      backdropEl = document.createElement("div");
      backdropEl.setAttribute("role", "alertdialog");
      backdropEl.setAttribute("aria-modal", "true");
      backdropEl.setAttribute("aria-label", title);
      backdropEl.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;" +
        "align-items:center;justify-content:center;padding:20px;box-sizing:border-box;" +
        "background:rgba(0,0,0,.66);backdrop-filter:blur(3px)";
      var panel = document.createElement("div");
      panel.style.cssText = "max-width:420px;width:100%;box-sizing:border-box;border-radius:18px;" +
        "padding:24px;color:#fff;font:inherit;border:1px solid " + gold + ";" +
        "box-shadow:0 24px 60px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.25);" +
        "background:" + (RED_DOMINANT
          ? "linear-gradient(150deg,#5c0a12 0%,#a30d20 34%,#160507 72%,#0b0b0f 100%)"
          : "linear-gradient(150deg,#26262e 0%,#0b0b0f 55%,#1a0508 100%)");
      var h = document.createElement("h2");
      h.textContent = title;
      h.style.cssText = "margin:0 0 10px;font-size:1.35rem;line-height:1.25;color:" + gold;
      var p = document.createElement("p");
      p.textContent = body;
      p.style.cssText = "margin:0 0 20px;line-height:1.55;font-size:1rem";
      var row = document.createElement("div");
      row.style.cssText = "display:flex;gap:12px;flex-wrap:wrap;justify-content:flex-end";
      function button(label, primary) {
        var b = document.createElement("button");
        b.type = "button"; b.textContent = label;
        b.style.cssText = "min-height:48px;padding:12px 26px;border-radius:999px;cursor:pointer;" +
          "font:inherit;font-weight:700;font-size:1rem;" +
          (primary
            ? "border:1px solid " + gold + ";color:#fff;background:linear-gradient(180deg,#ff3350," + red + " 55%,#8f0a1d);box-shadow:0 8px 22px rgba(232,16,46,.45),inset 0 1px 0 rgba(255,255,255,.5)"
            : "border:1px solid " + gold + ";color:" + gold + ";background:linear-gradient(180deg,#2c2c34,#0b0b0f);box-shadow:inset 0 1px 0 rgba(255,255,255,.25)");
        return b;
      }
      var stay = button(stayLabel, false), exit = button(exitLabel, true);
      stay.addEventListener("click", function () { closeDialog(false); });
      exit.addEventListener("click", function () { onExit(); });
      backdropEl.addEventListener("mousedown", function (e) { if (e.target === backdropEl) closeDialog(false); });
      backdropEl.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(false); }
        if (e.key === "Tab") {
          e.preventDefault();
          (document.activeElement === stay ? exit : stay).focus();
        }
      });
      row.appendChild(stay); row.appendChild(exit);
      panel.appendChild(h); panel.appendChild(p); panel.appendChild(row);
      backdropEl.appendChild(panel);
      document.body.appendChild(backdropEl);
      stay.focus();
    });
  }
  function showExit() {
    var w = warning();
    return showDialog("Exit " + NAME + "?",
      w ? w + " Exit anyway, or stay?" : "You are on the main screen. Exit " + NAME + ", or stay?",
      "Stay", "Exit", exitNow);
  }
  function showDiscard(onDiscard) {
    return showDialog("Discard unsaved changes?",
      "These settings have not been saved. Discard them, or keep editing?",
      "Keep editing", "Discard changes", function () { closeDialog(true); onDiscard(); });
  }
  window.__arjRequestExit = function () { return showExit(); };
  window.__arjBack = function () {
    if (open) { closeDialog(false); return true; }
    if (document.querySelector(".arj-guide-backdrop")) { try { history.back(); } catch (e) {} return true; }
    if (modalOpen()) { closeModal(); return true; }
    if (panelOpen) { closePanel(); return true; }
    showExit();
    return true;
  };
})();

})();
