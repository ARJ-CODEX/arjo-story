/* ARJO Story for Windows (Electron). Copyright (c) A.R.J. All rights reserved. */
"use strict";
const { app, BrowserWindow, shell, Menu, dialog, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

app.enableSandbox();
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }

let mainWindow = null;
/* electron-builder flattens the "../" entries in build.files beside
   main.js inside the asar, so packaged assets live in __dirname
   itself; only in development do they sit in the parent folder.
   Loading "../index.html" unconditionally pointed outside the asar
   in the packaged app (a white screen), so resolve by existence. */
function appRoot() {
  const candidates = [__dirname, path.join(__dirname, "..")];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, "index.html"))) return candidate;
  }
  return __dirname;
}
const timers = new Set();
function clearTimers() { for (const t of timers) clearTimeout(t); timers.clear(); }

/* Save bridge: the renderer hands over export bytes, the main process
   shows the Windows save dialog and writes the file, and only then
   reports "saved". A cancelled dialog reports "cancelled", so the page
   never toasts export success for a file that was not written (the old
   blob-anchor download reported success immediately, whatever happened).
   Only the app's own bundled page may call it, the name is reduced to a
   plain basename, and bytes must arrive as a typed array. */
async function handleSaveFile(event, payload) {
  const senderUrl = event && event.senderFrame && event.senderFrame.url;
  let allowed = false;
  try {
    const parsed = new URL(senderUrl || "");
    allowed = parsed.protocol === "file:" && parsed.pathname.endsWith("/index.html");
  } catch { allowed = false; }
  if (!allowed) return { outcome: "failed" };
  const rawName = payload && typeof payload.name === "string" ? payload.name : "";
  const name = path.basename(rawName.replace(/[\\/]+/g, "/")).trim();
  const bytes = payload && payload.bytes;
  if (!name || name === "." || name === ".." ||
      !(bytes instanceof Uint8Array) || bytes.length > 64 * 1024 * 1024) {
    return { outcome: "failed" };
  }
  const choice = await dialog.showSaveDialog(mainWindow, {
    title: "Save ARJO Story export",
    defaultPath: name
  });
  if (choice.canceled || !choice.filePath) return { outcome: "cancelled" };
  try {
    await fs.promises.writeFile(choice.filePath, Buffer.from(bytes));
    return { outcome: "saved" };
  } catch { return { outcome: "failed" }; }
}
ipcMain.handle("arjo-story:save-file", handleSaveFile);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240, height: 860, minWidth: 380, minHeight: 560,
    backgroundColor: "#0b0b0f",
    icon: path.join(appRoot(), "icon-512.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false
    }
  });
  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(appRoot(), "index.html"));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "https://github.com/ARJ-CODEX") shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
  mainWindow.on("closed", () => { mainWindow = null; });

  /* Back law (2026-12-17): closing the window asks Stay/Exit in-app first,
     with a warning when unsaved work or a running operation would be lost. */
  {
    const w = mainWindow;
    let allowClose = false, exitPromptOpen = false;
    w.on("close", (event) => {
      if (allowClose) return;
      event.preventDefault();
      if (exitPromptOpen) return;
      exitPromptOpen = true;
      w.webContents.executeJavaScript(
        "window.__arjRequestExit ? window.__arjRequestExit() : true")
        .then((ok) => {
          exitPromptOpen = false;
          if (ok) { allowClose = true; if (!w.isDestroyed()) w.close(); }
        })
        .catch(() => {
          exitPromptOpen = false; allowClose = true;
          if (!w.isDestroyed()) w.close();
        });
    });
    w.webContents.on("will-prevent-unload", (event) => {
      if (allowClose) event.preventDefault();
    });
  }

}

app.on("second-instance", () => {
  if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
});
app.whenReady().then(createWindow);
app.on("activate", () => { if (!mainWindow) createWindow(); });
app.on("window-all-closed", () => { clearTimers(); app.quit(); });
app.on("before-quit", clearTimers);
