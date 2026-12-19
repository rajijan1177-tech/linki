import { contextBridge } from 'electron';

// Minimal read-only bridge exposed only to the Linki desktop UI shell.
// Third-party websites in <webview> tabs never receive access to this bridge or Node.js APIs.
contextBridge.exposeInMainWorld('linkiDesktop', {
  isDesktopElectron: true,
  platform: process.platform,
});
