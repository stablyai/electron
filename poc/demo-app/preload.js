const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pocApi", {
  getMetrics: () => ipcRenderer.invoke("get-metrics"),
  openNativeMenu: () => ipcRenderer.send("open-native-menu"),
});
