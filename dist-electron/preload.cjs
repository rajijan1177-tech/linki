// electron/preload.ts
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("linkiDesktop", {
  isDesktopElectron: true,
  platform: process.platform
});
