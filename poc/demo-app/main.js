const { app, BrowserWindow, ipcMain, Menu } = require("electron");
const path = require("path");
app.commandLine.appendSwitch("enable-features", "DelegatedCompositing:mode/full");
ipcMain.handle("get-metrics", () => {
  const m = app.getAppMetrics();
  let browser = 0, gpu = 0, renderer = 0, other = 0;
  for (const p of m) {
    const c = (p.cpu && p.cpu.percentCPUUsage) ? p.cpu.percentCPUUsage : 0;
    if (p.type === "Browser") browser += c;
    else if (p.type === "GPU") gpu += c;
    else if (p.type === "Tab") renderer += c;
    else other += c;
  }
  return { total: browser + gpu + renderer + other, renderer, gpu, browser };
});
ipcMain.on("open-native-menu", (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  Menu.buildFromTemplate([
    { label: "Native OS Context Menu" },
    { type: "separator" },
    { label: "Open Worktree Terminal" },
    { label: "Create Child Worktree" },
    { label: "Copy Branch Name" },
  ]).popup({ window: win });
});
app.whenReady().then(() => {
  const mode = process.env.POC_MODE || "dcomp_showcase";
  const win = new BrowserWindow({
    width: 820, height: 500, backgroundColor: "#121418",
    webPreferences: { nodeIntegration: false, contextIsolation: true, preload: path.join(__dirname, "preload.js") },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, "index.html"), { query: { mode } });
});
app.on("window-all-closed", () => app.quit());
