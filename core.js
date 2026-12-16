/* ARJO Story core logic. Copyright (c) A.R.J. All rights reserved. */
(function (global) {
  "use strict";
  var FORMATS = {
    story: { id: "story", label: "Story 9:16", ratio: "9:16", width: 1080, height: 1920 },
    square: { id: "square", label: "Square 1:1", ratio: "1:1", width: 1080, height: 1080 },
    portrait: { id: "portrait", label: "Portrait 4:5", ratio: "4:5", width: 1080, height: 1350 },
    wide: { id: "wide", label: "Wide 16:9", ratio: "16:9", width: 1920, height: 1080 }
  };
  var FONTS = [
    { id: "sans", label: "Bold Sans", stack: "Arial, Roboto, Helvetica, sans-serif" },
    { id: "display", label: "Display Heavy", stack: "'Arial Black', 'Roboto Black', Arial, Roboto, sans-serif" },
    { id: "serif", label: "Elegant Serif", stack: "Georgia, 'Times New Roman', serif" },
    { id: "condensed", label: "Condensed", stack: "'Arial Narrow', 'Roboto Condensed', Arial, Roboto, sans-serif" },
    { id: "rounded", label: "Rounded Friendly", stack: "Verdana, 'Segoe UI', Roboto, Geneva, sans-serif" },
    { id: "mono", label: "Typewriter Mono", stack: "'Courier New', Courier, monospace" },
    { id: "script", label: "Hand Script", stack: "'Segoe Script', 'Brush Script MT', 'Comic Sans MS', cursive" },
    { id: "classic", label: "Classic Book", stack: "'Palatino Linotype', Palatino, Georgia, serif" }
  ];
  var FILTERS = ["none", "vivid", "mono", "warm", "cool", "fade", "contrast", "noir-red"];
  var EFFECTS = ["none", "vignette", "grain", "glow-frame", "halftone"];
  var SHAPES = ["star", "heart", "bolt", "sparkle", "arrow", "badge", "ring", "bar", "bubble", "check", "crown", "flame"];
  var GRADIENTS = [
    { id: "crimson-night", label: "Crimson Night", stops: ["#e1062c", "#7a0016", "#0b0b0f"] },
    { id: "gold-ember", label: "Gold Ember", stops: ["#f5d66e", "#d90429", "#16060a"] },
    { id: "ruby", label: "Ruby", stops: ["#ff2e4d", "#a10020"] },
    { id: "midnight-gold", label: "Midnight Gold", stops: ["#1a1a22", "#0b0b0f", "#6b4e00"] },
    { id: "scarlet", label: "Scarlet Bold", stops: ["#ff4d2e", "#d90429", "#5c0011"] },
    { id: "royal", label: "Royal Plum", stops: ["#3b0a2a", "#7a0016", "#0b0b0f"] },
    { id: "champagne", label: "Champagne", stops: ["#f5d66e", "#c9971c", "#7a0016"] },
    { id: "carbon", label: "Carbon", stops: ["#2a2a33", "#0b0b0f"] }
  ];
  var COLORS = ["#d90429", "#ff2e4d", "#0b0b0f", "#1a1a22", "#f5d66e", "#d4af37", "#fff8ec", "#ff6e1e", "#7a0016", "#2e7d6b", "#1d4e89", "#5b2a86"];
  var MAX_LAYERS = 60, MAX_TEXT = 500, MAX_DRAFTS = 40;
  var idCounter = 0;
  function uid(prefix) { idCounter += 1; return (prefix || "id") + "-" + Date.now().toString(36) + "-" + idCounter.toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36); }
  function clamp(n, lo, hi, fallback) { n = Number(n); if (!Number.isFinite(n)) return fallback; return Math.min(hi, Math.max(lo, n)); }
  function isColor(v) { return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v); }
  function color(v, fallback) { return isColor(v) ? v.toLowerCase() : fallback; }
  function safeText(v, max) {
    if (typeof v !== "string") return "";
    return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, max || MAX_TEXT);
  }
  function safeImage(v) {
    if (typeof v !== "string") return null;
    if (v.length > 6000000) return null;
    return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null;
  }
  function fontStack(id) { for (var i = 0; i < FONTS.length; i++) if (FONTS[i].id === id) return FONTS[i].stack; return FONTS[0].stack; }

  function textLayer(text, opts) {
    opts = opts || {};
    return sanitizeLayer(Object.assign({
      id: uid("text"), type: "text", text: text || "Your headline", x: 0.5, y: 0.42,
      size: 92, width: 0.84, rotation: 0, font: "display", color: "#fff8ec",
      align: "center", bold: true, italic: false, outline: 0, outlineColor: "#0b0b0f",
      shadow: 18, shadowColor: "#0b0b0f", lineHeight: 1.12, letterSpacing: 0, opacity: 1
    }, opts));
  }
  function shapeLayer(shape, opts) {
    opts = opts || {};
    return sanitizeLayer(Object.assign({
      id: uid("shape"), type: "shape", shape: shape || "star", x: 0.5, y: 0.6,
      size: 180, rotation: 0, color: "#f5d66e", outline: 0, outlineColor: "#0b0b0f", opacity: 1
    }, opts));
  }
  function photoLayer(image, opts) {
    opts = opts || {};
    return sanitizeLayer(Object.assign({
      id: uid("photo"), type: "photo", image: image, x: 0.5, y: 0.5,
      size: 620, rotation: 0, radius: 36, opacity: 1, aspect: 1
    }, opts));
  }
  function sanitizeLayer(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    var type = ["text", "shape", "photo"].indexOf(raw.type) >= 0 ? raw.type : null;
    if (!type) return null;
    var base = {
      id: typeof raw.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(raw.id) ? raw.id : uid(type),
      type: type,
      x: clamp(raw.x, -0.5, 1.5, 0.5), y: clamp(raw.y, -0.5, 1.5, 0.5),
      size: clamp(raw.size, 12, 1600, type === "text" ? 92 : 200),
      rotation: clamp(raw.rotation, -360, 360, 0),
      opacity: clamp(raw.opacity, 0.05, 1, 1)
    };
    if (type === "text") {
      base.text = safeText(raw.text) || "Text";
      base.width = clamp(raw.width, 0.15, 1.4, 0.84);
      base.font = FONTS.some(function (f) { return f.id === raw.font; }) ? raw.font : "sans";
      base.color = color(raw.color, "#fff8ec");
      base.align = ["left", "center", "right"].indexOf(raw.align) >= 0 ? raw.align : "center";
      base.bold = raw.bold !== false; base.italic = raw.italic === true;
      base.outline = clamp(raw.outline, 0, 24, 0);
      base.outlineColor = color(raw.outlineColor, "#0b0b0f");
      base.shadow = clamp(raw.shadow, 0, 60, 0);
      base.shadowColor = color(raw.shadowColor, "#0b0b0f");
      base.lineHeight = clamp(raw.lineHeight, 0.9, 2, 1.12);
      base.letterSpacing = clamp(raw.letterSpacing, -4, 30, 0);
    } else if (type === "shape") {
      base.shape = SHAPES.indexOf(raw.shape) >= 0 ? raw.shape : "star";
      base.color = color(raw.color, "#f5d66e");
      base.outline = clamp(raw.outline, 0, 24, 0);
      base.outlineColor = color(raw.outlineColor, "#0b0b0f");
    } else {
      base.image = safeImage(raw.image);
      if (!base.image) return null;
      base.radius = clamp(raw.radius, 0, 300, 36);
      base.aspect = clamp(raw.aspect, 0.2, 5, 1);
    }
    return base;
  }

  function blankDesign(formatId) {
    return sanitizeDesign({
      version: 1, name: "Untitled design", format: FORMATS[formatId] ? formatId : "story",
      background: { kind: "gradient", color: "#d90429", gradient: "crimson-night", image: null, dim: 0.25 },
      filter: "none", effect: "vignette",
      layers: [
        shapeLayer("sparkle", { x: 0.5, y: 0.24, size: 120, color: "#f5d66e" }),
        textLayer("MAKE IT\nBOLD", { y: 0.42, size: 118 }),
        textLayer("Tap Text to edit this line", { y: 0.58, size: 44, font: "sans", bold: false, color: "#f5d66e", shadow: 8 })
      ]
    });
  }
  function sanitizeDesign(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    var bg = (raw.background && typeof raw.background === "object") ? raw.background : {};
    var kind = ["color", "gradient", "photo"].indexOf(bg.kind) >= 0 ? bg.kind : "gradient";
    var image = safeImage(bg.image);
    if (kind === "photo" && !image) kind = "gradient";
    var layers = [];
    if (Array.isArray(raw.layers)) {
      for (var i = 0; i < raw.layers.length && layers.length < MAX_LAYERS; i++) {
        var l = sanitizeLayer(raw.layers[i]);
        if (l) layers.push(l);
      }
    }
    return {
      version: 1,
      name: safeText(raw.name, 80) || "Untitled design",
      format: FORMATS[raw.format] ? raw.format : "story",
      background: {
        kind: kind, color: color(bg.color, "#d90429"),
        gradient: GRADIENTS.some(function (g) { return g.id === bg.gradient; }) ? bg.gradient : "crimson-night",
        image: image, dim: clamp(bg.dim, 0, 0.85, 0.25)
      },
      filter: FILTERS.indexOf(raw.filter) >= 0 ? raw.filter : "none",
      effect: EFFECTS.indexOf(raw.effect) >= 0 ? raw.effect : "none",
      layers: layers
    };
  }
  function clone(design) { return JSON.parse(JSON.stringify(design)); }
  /* Strict validation for imported draft files. sanitizeDesign alone accepts
     almost any object (even {}), which would silently replace the current
     design with an empty one. An import must look like a real ARJO Story
     design: a known format, a background object, and a layers array. */
  function validateImport(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    var inner = (raw.design && typeof raw.design === "object" && !Array.isArray(raw.design)) ? raw.design : raw;
    if (!Array.isArray(inner.layers)) return null;
    if (!inner.background || typeof inner.background !== "object" || Array.isArray(inner.background)) return null;
    if (inner.format !== undefined && !FORMATS[inner.format]) return null;
    if (inner.version !== undefined && inner.version !== 1) return null;
    var design = sanitizeDesign(inner);
    if (!design) return null;
    var warnings = [];
    var dropped = inner.layers.length - design.layers.length;
    if (inner.layers.length > MAX_LAYERS) warnings.push("Only the first " + MAX_LAYERS + " layers were kept.");
    else if (dropped > 0) warnings.push(dropped + " invalid layer" + (dropped === 1 ? " was" : "s were") + " removed.");
    if (inner.background.kind === "photo" && design.background.kind !== "photo")
      warnings.push("The background photo was invalid and was replaced with a gradient.");
    var photos = design.layers.filter(function (l) { return l.type === "photo"; }).length +
      (design.background.kind === "photo" ? 1 : 0);
    return { design: design, warnings: warnings, photos: photos };
  }

  var TEMPLATES = [
    { id: "bold-launch", name: "Bold Launch", format: "story", make: function () { return { background: { kind: "gradient", gradient: "crimson-night", color: "#d90429", dim: 0.2 }, filter: "none", effect: "vignette", layers: [shapeLayer("badge", { x: 0.5, y: 0.2, size: 210, color: "#d90429" }), textLayer("NEW", { y: 0.2, size: 64, color: "#f5d66e" }), textLayer("SOMETHING\nBIG IS HERE", { y: 0.45, size: 104 }), textLayer("Save the date and stay tuned", { y: 0.62, size: 42, font: "sans", bold: false })] }; } },
    { id: "gold-quote", name: "Gold Quote", format: "portrait", make: function () { return { background: { kind: "gradient", gradient: "midnight-gold", color: "#0b0b0f", dim: 0.2 }, filter: "none", effect: "glow-frame", layers: [shapeLayer("sparkle", { x: 0.5, y: 0.18, size: 90, color: "#f5d66e" }), textLayer("\u201CDiscipline is\nchoosing what\nyou want most.\u201D", { y: 0.46, size: 76, font: "serif", color: "#f5d66e" }), shapeLayer("bar", { x: 0.5, y: 0.72, size: 240, color: "#d90429" }), textLayer("DAILY REMINDER", { y: 0.8, size: 36, font: "condensed", letterSpacing: 8 })] }; } },
    { id: "sale-pop", name: "Sale Pop", format: "square", make: function () { return { background: { kind: "color", color: "#d90429", gradient: "ruby", dim: 0 }, filter: "vivid", effect: "halftone", layers: [shapeLayer("star", { x: 0.82, y: 0.18, size: 230, color: "#f5d66e", rotation: 14 }), textLayer("50% OFF", { x: 0.82, y: 0.18, size: 56, color: "#0b0b0f", width: 0.34 }), textLayer("WEEKEND\nSALE", { x: 0.44, y: 0.46, size: 110, align: "left", width: 0.8 }), textLayer("Everything must go. Today only.", { x: 0.42, y: 0.68, size: 42, font: "sans", bold: false, align: "left" })] }; } },
    { id: "minimal-note", name: "Minimal Note", format: "story", make: function () { return { background: { kind: "gradient", gradient: "champagne", color: "#c9971c", dim: 0.1 }, filter: "fade", effect: "none", layers: [shapeLayer("ring", { x: 0.5, y: 0.3, size: 330, color: "#0b0b0f" }), textLayer("slow\nmornings", { y: 0.3, size: 70, font: "script", color: "#0b0b0f", shadow: 0 }), textLayer("A QUIET MOMENT, KEPT", { y: 0.68, size: 36, font: "condensed", color: "#0b0b0f", letterSpacing: 6, shadow: 0 })] }; } },
    { id: "event-night", name: "Event Night", format: "story", make: function () { return { background: { kind: "gradient", gradient: "royal", color: "#3b0a2a", dim: 0.25 }, filter: "none", effect: "grain", layers: [textLayer("FRIDAY", { y: 0.22, size: 44, font: "condensed", color: "#f5d66e", letterSpacing: 14 }), textLayer("LIVE\nSESSION", { y: 0.42, size: 126 }), shapeLayer("bolt", { x: 0.5, y: 0.62, size: 110, color: "#f5d66e" }), textLayer("Doors 20:00 \u00B7 Bring a friend", { y: 0.74, size: 42, font: "sans", bold: false })] }; } },
    { id: "photo-frame", name: "Photo Frame", format: "portrait", make: function () { return { background: { kind: "color", color: "#0b0b0f", gradient: "carbon", dim: 0 }, filter: "contrast", effect: "glow-frame", layers: [textLayer("ADD YOUR PHOTO", { y: 0.16, size: 52, color: "#f5d66e" }), shapeLayer("bubble", { x: 0.5, y: 0.52, size: 520, color: "#1a1a22" }), textLayer("Use Background or Photo\nto place your image here", { y: 0.52, size: 40, font: "sans", bold: false }), textLayer("#myday", { y: 0.86, size: 44, font: "rounded", color: "#ff2e4d" })] }; } },
    { id: "wide-banner", name: "Wide Banner", format: "wide", make: function () { return { background: { kind: "gradient", gradient: "scarlet", color: "#d90429", dim: 0.15 }, filter: "none", effect: "vignette", layers: [shapeLayer("flame", { x: 0.12, y: 0.5, size: 240, color: "#f5d66e" }), textLayer("YOUR CHANNEL, YOUR STORY", { x: 0.56, y: 0.42, size: 92, width: 0.72 }), textLayer("New posts every week", { x: 0.56, y: 0.64, size: 46, font: "sans", bold: false, color: "#f5d66e" })] }; } },
    { id: "checklist", name: "Checklist", format: "square", make: function () { return { background: { kind: "gradient", gradient: "carbon", color: "#0b0b0f", dim: 0.1 }, filter: "none", effect: "none", layers: [textLayer("TODAY I WILL", { y: 0.18, size: 72, color: "#ff2e4d" }), shapeLayer("check", { x: 0.16, y: 0.4, size: 80, color: "#f5d66e" }), textLayer("Move my body", { x: 0.56, y: 0.4, size: 54, font: "rounded", align: "left", width: 0.7 }), shapeLayer("check", { x: 0.16, y: 0.56, size: 80, color: "#f5d66e" }), textLayer("Finish one task", { x: 0.56, y: 0.56, size: 54, font: "rounded", align: "left", width: 0.7 }), shapeLayer("check", { x: 0.16, y: 0.72, size: 80, color: "#f5d66e" }), textLayer("Rest without guilt", { x: 0.56, y: 0.72, size: 54, font: "rounded", align: "left", width: 0.7 })] }; } }
  ];
  function applyTemplate(templateId, currentFormat) {
    var t = null;
    for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === templateId) t = TEMPLATES[i];
    if (!t) return null;
    var made = t.make();
    return sanitizeDesign({ version: 1, name: t.name, format: currentFormat && FORMATS[currentFormat] ? currentFormat : t.format, background: made.background, filter: made.filter, effect: made.effect, layers: made.layers });
  }

  function estimateBytes(state) {
    /* Approximate serialized size without stringifying embedded photos. */
    if (!state || typeof state !== "object") return 0;
    var total = 1024 + (typeof state.name === "string" ? state.name.length : 0);
    if (state.background && typeof state.background.image === "string") total += state.background.image.length;
    if (Array.isArray(state.layers)) {
      total += state.layers.length * 512;
      state.layers.forEach(function (l) {
        if (!l) return;
        if (typeof l.image === "string") total += l.image.length;
        if (typeof l.text === "string") total += l.text.length;
      });
    }
    return total;
  }
  function createHistory(limit) {
    var past = [], future = [], max = limit || 50;
    /* Photo-heavy designs are large; cap total snapshot memory as well as
       count so undo history cannot exhaust device memory. Snapshot sizes are
       measured once when pushed, never re-measured for the whole stack. */
    var byteBudget = 24 * 1024 * 1024;
    var pastBytes = 0;
    function pushPast(state) {
      var copy = clone(state);
      var bytes = estimateBytes(copy);
      past.push({ state: copy, bytes: bytes });
      pastBytes += bytes;
      while (past.length > 1 && (past.length > max || pastBytes > byteBudget)) {
        pastBytes -= past.shift().bytes;
      }
      if (past.length > max) {
        var removed = past.splice(0, past.length - max);
        removed.forEach(function (e) { pastBytes -= e.bytes; });
      }
    }
    return {
      push: function (state) { pushPast(state); future = []; },
      undo: function (current) {
        if (!past.length) return null;
        future.push(clone(current));
        var entry = past.pop(); pastBytes -= entry.bytes;
        return entry.state;
      },
      redo: function (current) {
        if (!future.length) return null;
        pushPast(current);
        return future.pop();
      },
      canUndo: function () { return past.length > 0; },
      canRedo: function () { return future.length > 0; },
      clear: function () { past = []; future = []; pastBytes = 0; },
      sizes: function () { return { past: past.length, future: future.length, pastBytes: pastBytes }; }
    };
  }
  function sanitizeDraftList(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    for (var i = 0; i < raw.length && out.length < MAX_DRAFTS; i++) {
      var d = raw[i];
      if (!d || typeof d !== "object") continue;
      var design = sanitizeDesign(d.design);
      if (!design) continue;
      out.push({
        id: typeof d.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(d.id) ? d.id : uid("draft"),
        name: safeText(d.name, 80) || design.name,
        updatedAt: clamp(d.updatedAt, 0, 4102444800000, 0),
        design: design
      });
    }
    return out;
  }
  function exportFileName(design, ext) {
    var base = safeText(design && design.name, 60).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "arjo-story";
    var f = FORMATS[design && design.format] || FORMATS.story;
    return base + "-" + f.width + "x" + f.height + "." + (ext === "jpg" ? "jpg" : "png");
  }
  function filterCss(id) {
    return {
      none: "none", vivid: "saturate(1.45) contrast(1.12)", mono: "grayscale(1) contrast(1.08)",
      warm: "sepia(0.35) saturate(1.25) hue-rotate(-8deg)", cool: "saturate(1.1) hue-rotate(12deg) brightness(1.03)",
      fade: "contrast(0.86) brightness(1.12) saturate(0.78)", contrast: "contrast(1.3) saturate(1.15)",
      "noir-red": "grayscale(0.72) contrast(1.28) sepia(0.28) hue-rotate(-18deg) saturate(1.6)"
    }[id] || "none";
  }
  function safeZone(formatId) {
    var f = FORMATS[formatId] || FORMATS.story;
    if (formatId === "story") return { top: 0.14, bottom: 0.2, side: 0.06, width: f.width, height: f.height };
    return { top: 0.05, bottom: 0.05, side: 0.05, width: f.width, height: f.height };
  }
  /* License architecture: format + checksum validation only. Payment is not
     configured; no key is sold or verified against a server in this build. */
  function licenseChecksum(body) {
    var sum = 0;
    for (var i = 0; i < body.length; i++) sum = (sum * 31 + body.charCodeAt(i)) >>> 0;
    return sum.toString(36).toUpperCase().padStart(4, "0").slice(-4);
  }
  function validateLicenseKey(key) {
    if (typeof key !== "string") return { valid: false, reason: "Enter a license key." };
    var m = key.trim().toUpperCase().match(/^ARJO-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/);
    if (!m) return { valid: false, reason: "Key format must be ARJO-XXXX-XXXX-XXXX." };
    if (licenseChecksum(m[1] + m[2]) !== m[3]) return { valid: false, reason: "This key does not pass its checksum. Check for typing errors." };
    return { valid: true, reason: "License key accepted on this device." };
  }
  var ENTITLEMENTS = { free: ["all-templates", "all-filters", "exact-export", "no-watermark", "drafts", "offline"], pro: ["brand-kit", "batch-export", "priority-support"] };

  var api = {
    FORMATS: FORMATS, FONTS: FONTS, FILTERS: FILTERS, EFFECTS: EFFECTS, SHAPES: SHAPES,
    GRADIENTS: GRADIENTS, COLORS: COLORS, TEMPLATES: TEMPLATES, ENTITLEMENTS: ENTITLEMENTS,
    MAX_LAYERS: MAX_LAYERS, MAX_DRAFTS: MAX_DRAFTS,
    uid: uid, clamp: clamp, isColor: isColor, safeText: safeText, safeImage: safeImage,
    fontStack: fontStack, textLayer: textLayer, shapeLayer: shapeLayer, photoLayer: photoLayer,
    sanitizeLayer: sanitizeLayer, sanitizeDesign: sanitizeDesign, sanitizeDraftList: sanitizeDraftList,
    blankDesign: blankDesign, applyTemplate: applyTemplate, clone: clone, createHistory: createHistory,
    validateImport: validateImport, estimateBytes: estimateBytes,
    exportFileName: exportFileName, filterCss: filterCss, safeZone: safeZone,
    validateLicenseKey: validateLicenseKey, licenseChecksum: licenseChecksum
  };
  global.ArjoStoryCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
