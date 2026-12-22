/* ARJO Story preload. Copyright (c) A.R.J. All rights reserved.
   Exposes platform identity and one narrow save operation: export bytes
   go to the main process, which shows the save dialog, writes the file,
   and reports whether it was saved or cancelled. No filesystem path,
   shell, or Node capability reaches the renderer. */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("arjoStoryDesktop", Object.freeze({
  platform: "windows",
  saveFile: (name, bytes) =>
    ipcRenderer.invoke("arjo-story:save-file", { name: String(name), bytes })
}));
