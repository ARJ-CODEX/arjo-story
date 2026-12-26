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
  /* Total design budget (background photo + every photo layer + overhead,
     as measured by estimateBytes). Without it, sixty individually valid
     photos could make a design over 100 MB: impossible to autosave, and
     its exported draft file could never pass the 8 MB import limit.
     7 MiB keeps every exported draft file re-importable. */
  var MAX_DESIGN_BYTES = 7 * 1024 * 1024;
  /* Decoded-photo budget. The byte cap above bounds encoded size, not
     decoded memory: sixty-one photos stored at the 1440 px import cap
     can still decode to over 120 megapixels (about 500 MB as RGBA),
     and a crafted draft photo can declare far larger dimensions in a
     small file. Retained decoded photos are therefore downscaled to
     at most MAX_PHOTO_SIDE / MAX_PHOTO_PIXELS each and
     MAX_TOTAL_DECODE_PIXELS in total, and a single photo past the
     hard decode guard is refused before decoding starts. */
  var MAX_PHOTO_SIDE = 2048;
  var MAX_PHOTO_PIXELS = 4 * 1024 * 1024;
  var MAX_TOTAL_DECODE_PIXELS = 48 * 1024 * 1024;
  var MAX_PHOTO_DECODE_SIDE = 8192;
  var MAX_PHOTO_DECODE_PIXELS = 32 * 1024 * 1024;
  /* Selection handles are drawn small (30 design px radius) but must
     stay easy to touch: the hit area is at least a 44 CSS px diameter
     target at whatever size the canvas is displayed. */
  var HANDLE_TOUCH_MIN_PX = 44;
  function handleHitRadius(formatWidth, displayWidth) {
    var base = Math.max(46, (Number(formatWidth) || 1080) * 0.055);
    var display = Number(displayWidth);
    if (!Number.isFinite(display) || display <= 0) return base;
    return Math.max(base,
      (HANDLE_TOUCH_MIN_PX / 2) * (Number(formatWidth) || 1080) / display);
  }
  function photoTooLargeToDecode(dims) {
    return !!dims && (dims.width > MAX_PHOTO_DECODE_SIDE ||
      dims.height > MAX_PHOTO_DECODE_SIDE ||
      dims.width * dims.height > MAX_PHOTO_DECODE_PIXELS);
  }
  /* Plan retained decode sizes for a list of {width, height}: cap each
     photo, then scale all of them down together if the total would
     pass the budget, so a 61-photo design shares it instead of the
     last photos being dropped. */
  function decodePlan(dimsList) {
    if (!Array.isArray(dimsList)) return [];
    var targets = dimsList.map(function (d) {
      var w = d ? Number(d.width) : 0, h = d ? Number(d.height) : 0;
      if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
        return { width: 0, height: 0 };
      }
      var scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(w, h),
        Math.sqrt(MAX_PHOTO_PIXELS / (w * h)));
      return {
        width: Math.max(1, Math.floor(w * scale)),
        height: Math.max(1, Math.floor(h * scale))
      };
    });
    var total = targets.reduce(function (sum, t) {
      return sum + t.width * t.height;
    }, 0);
    if (total > MAX_TOTAL_DECODE_PIXELS) {
      var shrink = Math.sqrt(MAX_TOTAL_DECODE_PIXELS / total);
      targets = targets.map(function (t) {
        return t.width ? {
          width: Math.max(1, Math.floor(t.width * shrink)),
          height: Math.max(1, Math.floor(t.height * shrink))
        } : t;
      });
    }
    return targets;
  }
  /* Read pixel dimensions from a PNG/JPEG/WebP header without decoding
     the photo, so an oversized image can be refused (or downscaled
     during decode) before it allocates its full bitmap. Returns null
     when the header is missing, truncated, or not understood; callers
     then fall back to the normal decode path. */
  function photoDimensionsFromBytes(b) {
    if (!b || typeof b.length !== "number" || b.length < 30) return null;
    function be16(i) { return (b[i] << 8) | b[i + 1]; }
    function be32(i) {
      return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    }
    function le24(i) { return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16); }
    function ok(w, h) {
      return w > 0 && h > 0 ? { width: w, height: h } : null;
    }
    /* PNG: IHDR width/height are big-endian at bytes 16 and 20. */
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
      return ok(be32(16), be32(20));
    }
    /* WebP: RIFF container, chunk type at bytes 12-15. */
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
        b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
      var chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
      if (chunk === "VP8X") return ok(le24(24) + 1, le24(27) + 1);
      if (chunk === "VP8L" && b[20] === 0x2f) {
        var bits = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0;
        return ok((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
      }
      if (chunk === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
        return ok((b[26] | (b[27] << 8)) & 0x3fff,
          (b[28] | (b[29] << 8)) & 0x3fff);
      }
      return null;
    }
    /* JPEG: walk segments to a start-of-frame marker. */
    if (b[0] === 0xff && b[1] === 0xd8) {
      var i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) return null;
        var marker = b[i + 1];
        while (marker === 0xff && i + 2 < b.length) { i += 1; marker = b[i + 1]; }
        if (marker === 0xd9 || marker === 0xda) return null;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
          i += 2; continue;
        }
        var segLen = be16(i + 2);
        if (segLen < 2) return null;
        var isSof = marker >= 0xc0 && marker <= 0xcf &&
          marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
        if (isSof) return ok(be16(i + 7), be16(i + 5));
        i += 2 + segLen;
      }
      return null;
    }
    return null;
  }
  function photoDimensions(src) {
    if (typeof src !== "string") return null;
    var m = src.match(/^data:image\/(?:png|jpeg|webp);base64,/);
    if (!m || typeof atob !== "function") return null;
    /* Only the header is needed; decoding a bounded prefix keeps this
       cheap even for a multi-megabyte photo. */
    var prefix = src.slice(m[0].length, m[0].length + 262144);
    prefix = prefix.slice(0, prefix.length - (prefix.length % 4));
    try {
      var raw = atob(prefix);
      var bytes = new Uint8Array(raw.length);
      for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return photoDimensionsFromBytes(bytes);
    } catch (e) { return null; }
  }
  /* FORMATS["toString"] and friends are inherited Object members, not
     formats; a bare truthiness check accepted them and produced
     undefined canvas sizes. Only own keys are real formats. */
  function hasFormat(id) {
    return typeof id === "string" &&
      Object.prototype.hasOwnProperty.call(FORMATS, id);
  }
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
      version: 1, name: "Untitled design", format: hasFormat(formatId) ? formatId : "story",
      background: { kind: "gradient", color: "#d90429", gradient: "crimson-night", image: null, dim: 0.25 },
      filter: "none", effect: "vignette",
      layers: [
        shapeLayer("sparkle", { x: 0.5, y: 0.24, size: 120, color: "#f5d66e" }),
        textLayer("MAKE IT\nBOLD", { y: 0.42, size: 118 }),
        textLayer("Tap Text to edit this line", { y: 0.58, size: 44, font: "sans", bold: false, color: "#f5d66e", shadow: 8 })
      ]
    });
  }
  function sanitizeDesign(raw, report) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    var bg = (raw.background && typeof raw.background === "object") ? raw.background : {};
    var kind = ["color", "gradient", "photo"].indexOf(bg.kind) >= 0 ? bg.kind : "gradient";
    var image = safeImage(bg.image);
    if (kind === "photo" && !image) kind = "gradient";
    var name = safeText(raw.name, 80) || "Untitled design";
    /* Byte accounting mirrors estimateBytes so a sanitized design is
       always within MAX_DESIGN_BYTES. Photo layers that would pass the
       cap are dropped (later smaller layers still fit); text and shape
       layers are tiny and always kept. Callers that must tell the user
       pass a report object and read droppedForSize. */
    var totalBytes = 1024 + name.length + (image ? image.length : 0);
    if (image && totalBytes > MAX_DESIGN_BYTES) {
      image = null;
      if (kind === "photo") kind = "gradient";
      totalBytes = 1024 + name.length;
      if (report) report.droppedForSize = (report.droppedForSize || 0) + 1;
    }
    var layers = [];
    if (Array.isArray(raw.layers)) {
      for (var i = 0; i < raw.layers.length && layers.length < MAX_LAYERS; i++) {
        var l = sanitizeLayer(raw.layers[i]);
        if (!l) continue;
        var layerBytes = 512 + (l.image ? l.image.length : 0) +
          (typeof l.text === "string" ? l.text.length : 0);
        if (l.type === "photo" && totalBytes + layerBytes > MAX_DESIGN_BYTES) {
          if (report) report.droppedForSize = (report.droppedForSize || 0) + 1;
          continue;
        }
        totalBytes += layerBytes;
        layers.push(l);
      }
    }
    return {
      version: 1,
      name: name,
      format: hasFormat(raw.format) ? raw.format : "story",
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
    if (inner.format !== undefined && !hasFormat(inner.format)) return null;
    if (inner.version !== undefined && inner.version !== 1) return null;
    var report = {};
    var design = sanitizeDesign(inner, report);
    if (!design) return null;
    var warnings = [];
    var dropped = inner.layers.length - design.layers.length;
    if (inner.layers.length > MAX_LAYERS) warnings.push("Only the first " + MAX_LAYERS + " layers were kept.");
    else if (dropped > (report.droppedForSize || 0)) {
      var invalid = dropped - (report.droppedForSize || 0);
      warnings.push(invalid + " invalid layer" + (invalid === 1 ? " was" : "s were") + " removed.");
    }
    if (report.droppedForSize) warnings.push(
      "This design is over the 7 MB design limit, so " + report.droppedForSize +
      " photo" + (report.droppedForSize === 1 ? " was" : "s were") + " removed to fit.");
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
    return sanitizeDesign({ version: 1, name: t.name, format: hasFormat(currentFormat) ? currentFormat : t.format, background: made.background, filter: made.filter, effect: made.effect, layers: made.layers });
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
    var pastBytes = 0, futureBytes = 0;
    function pushFuture(state) {
      var copy = clone(state);
      var bytes = estimateBytes(copy);
      future.push({ state: copy, bytes: bytes });
      futureBytes += bytes;
      /* The redo stack gets the same byte budget as undo: repeated
         undo of photo-heavy designs must not grow memory without cap.
         Oldest redo entries are dropped first. */
      while (future.length > 1 && futureBytes > byteBudget) {
        futureBytes -= future.shift().bytes;
      }
    }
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
      push: function (state) { pushPast(state); future = []; futureBytes = 0; },
      undo: function (current) {
        if (!past.length) return null;
        pushFuture(current);
        var entry = past.pop(); pastBytes -= entry.bytes;
        return entry.state;
      },
      redo: function (current) {
        if (!future.length) return null;
        pushPast(current);
        var entry = future.pop(); futureBytes -= entry.bytes;
        return entry.state;
      },
      canUndo: function () { return past.length > 0; },
      canRedo: function () { return future.length > 0; },
      clear: function () { past = []; future = []; pastBytes = 0; futureBytes = 0; },
      sizes: function () { return { past: past.length, future: future.length, pastBytes: pastBytes, futureBytes: futureBytes }; }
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
    var f = hasFormat(design && design.format) ? FORMATS[design.format] : FORMATS.story;
    return base + "-" + f.width + "x" + f.height + "." + (ext === "jpg" ? "jpg" : "png");
  }
  function filterCss(id) {
    var map = {
      none: "none", vivid: "saturate(1.45) contrast(1.12)", mono: "grayscale(1) contrast(1.08)",
      warm: "sepia(0.35) saturate(1.25) hue-rotate(-8deg)", cool: "saturate(1.1) hue-rotate(12deg) brightness(1.03)",
      fade: "contrast(0.86) brightness(1.12) saturate(0.78)", contrast: "contrast(1.3) saturate(1.15)",
      "noir-red": "grayscale(0.72) contrast(1.28) sepia(0.28) hue-rotate(-18deg) saturate(1.6)"
    };
    return Object.prototype.hasOwnProperty.call(map, id) ? map[id] : "none";
  }
  function safeZone(formatId) {
    var f = hasFormat(formatId) ? FORMATS[formatId] : FORMATS.story;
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
    MAX_LAYERS: MAX_LAYERS, MAX_DRAFTS: MAX_DRAFTS, MAX_DESIGN_BYTES: MAX_DESIGN_BYTES,
    MAX_PHOTO_SIDE: MAX_PHOTO_SIDE, MAX_PHOTO_PIXELS: MAX_PHOTO_PIXELS,
    MAX_TOTAL_DECODE_PIXELS: MAX_TOTAL_DECODE_PIXELS,
    MAX_PHOTO_DECODE_SIDE: MAX_PHOTO_DECODE_SIDE,
    MAX_PHOTO_DECODE_PIXELS: MAX_PHOTO_DECODE_PIXELS,
    HANDLE_TOUCH_MIN_PX: HANDLE_TOUCH_MIN_PX,
    handleHitRadius: handleHitRadius, decodePlan: decodePlan,
    photoDimensions: photoDimensions,
    photoDimensionsFromBytes: photoDimensionsFromBytes,
    photoTooLargeToDecode: photoTooLargeToDecode,
    hasFormat: hasFormat,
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
