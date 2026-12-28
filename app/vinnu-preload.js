const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pilot", {
  onGuideClear: (fn) => ipcRenderer.on("vinnu:guide-clear", () => fn()),
  level: (fn) => ipcRenderer.on("vinnu:level", (_, level) => fn(level)),
  transcript: (fn) => ipcRenderer.on("vinnu:transcript", (_, text) => fn(text)),
  send: (op, data) => ipcRenderer.invoke("vinnu:action", op, data),
  watch: (fn) => ipcRenderer.on("vinnu:event", (_, data) => fn(data)),
});
