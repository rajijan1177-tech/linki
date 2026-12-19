var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// electron/main.ts
var import_electron = require("electron");
var import_child_process = require("child_process");
var import_fs = __toESM(require("fs"), 1);
var import_http = __toESM(require("http"), 1);
var import_path = __toESM(require("path"), 1);
var DEFAULT_PORT = Number(process.env.PORT || 3e3);
var REMOTE_APP_URL = process.env.APP_URL || "";
var serverProcess = null;
var mainWindow = null;
function waitForHealth(url, timeoutMs = 15e3) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = import_http.default.get(`${url}/api/health`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 500) {
          resolve();
          return;
        }
        retry();
      });
      req.on("error", retry);
      req.setTimeout(1e3, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() >= deadline) {
        reject(new Error("Timed out waiting for local Linki server to start."));
        return;
      }
      setTimeout(attempt, 250);
    };
    attempt();
  });
}
function startLocalServerIfPackaged() {
  if (REMOTE_APP_URL) return REMOTE_APP_URL;
  const localUrl = `http://127.0.0.1:${DEFAULT_PORT}`;
  const appPath = import_electron.app.getAppPath();
  const unpackedEntry = import_path.default.join(appPath.replace(/app\.asar$/, "app.asar.unpacked"), "dist", "server.mjs");
  const asarEntry = import_path.default.join(appPath, "dist", "server.mjs");
  const serverEntry = import_fs.default.existsSync(unpackedEntry) ? unpackedEntry : asarEntry;
  if (import_electron.app.isPackaged && import_fs.default.existsSync(serverEntry)) {
    const userDataDir = import_electron.app.getPath("userData");
    serverProcess = (0, import_child_process.fork)(serverEntry, [], {
      cwd: userDataDir,
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(DEFAULT_PORT),
        ELECTRON_RUN_AS_NODE: "1"
      },
      stdio: "ignore"
    });
  }
  return localUrl;
}
function createMainWindow(targetUrl) {
  const win = new import_electron.BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: "Linki",
    webPreferences: {
      preload: import_path.default.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: true
    }
  });
  import_electron.session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = /* @__PURE__ */ new Set(["clipboard-read", "clipboard-sanitized-write"]);
    callback(allowed.has(permission));
  });
  const guestSession = import_electron.session.fromPartition("persist:linki-web");
  guestSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = /* @__PURE__ */ new Set(["clipboard-read", "clipboard-sanitized-write", "fullscreen"]);
    callback(allowed.has(permission));
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      return { action: "allow" };
    }
    if (url.startsWith("mailto:")) {
      void import_electron.shell.openExternal(url);
    }
    return { action: "deny" };
  });
  win.webContents.on("will-attach-webview", (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.allowRunningInsecureContent = false;
    if (!params.src.startsWith("https://") && !params.src.startsWith("http://")) {
      event.preventDefault();
    }
  });
  void win.loadURL(targetUrl);
  win.on("closed", () => {
    mainWindow = null;
  });
  return win;
}
var gotLock = import_electron.app.requestSingleInstanceLock();
if (!gotLock) {
  import_electron.app.quit();
} else {
  import_electron.app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  import_electron.app.whenReady().then(async () => {
    const targetUrl = startLocalServerIfPackaged();
    if (serverProcess) {
      try {
        await waitForHealth(targetUrl);
      } catch (err) {
        console.error(err instanceof Error ? err.message : err);
      }
    }
    mainWindow = createMainWindow(targetUrl);
    import_electron.app.on("activate", () => {
      if (import_electron.BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow(targetUrl);
      }
    });
  });
  import_electron.app.on("window-all-closed", () => {
    if (process.platform !== "darwin") import_electron.app.quit();
  });
  import_electron.app.on("before-quit", () => {
    if (serverProcess) {
      serverProcess.kill();
      serverProcess = null;
    }
  });
}
