/* ARJO Story preload: no Node or IPC surface is exposed to the renderer.
   Copyright (c) A.R.J. All rights reserved. */
"use strict";
const { contextBridge } = require("electron");
contextBridge.exposeInMainWorld("arjoStoryDesktop", Object.freeze({ platform: "windows" }));
