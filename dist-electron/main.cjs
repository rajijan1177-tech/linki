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
var import_net = __toESM(require("net"), 1);
var import_path = __toESM(require("path"), 1);
var REMOTE_APP_URL = process.env.APP_URL || "";
var serverProcess = null;
var mainWindow = null;
var logStream = null;
function writeLog(message) {
  const line = `[${(/* @__PURE__ */ new Date()).toISOString()}] ${message}
`;
  if (logStream) {
    logStream.write(line);
  }
  console.log(message);
}
function getAvailablePort(preferred = 3e3) {
  return new Promise((resolve, reject) => {
    const tester = import_net.default.createServer();
    tester.once("error", () => {
      const fallback = import_net.default.createServer();
      fallback.once("error", reject);
      fallback.listen(0, "127.0.0.1", () => {
        const addr = fallback.address();
        const port = typeof addr === "object" && addr ? addr.port : preferred;
        fallback.close(() => resolve(port));
      });
    });
    tester.listen(preferred, "127.0.0.1", () => {
      tester.close(() => resolve(preferred));
    });
  });
}
function waitForHealth(url, timeoutMs = 2e4) {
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
async function startLocalServerIfPackaged() {
  if (REMOTE_APP_URL) return { url: REMOTE_APP_URL };
  const port = await getAvailablePort(Number(process.env.PORT || 3e3));
  const localUrl = `http://127.0.0.1:${port}`;
  const appPath = import_electron.app.getAppPath();
  const distDir = import_path.default.join(appPath, "dist");
  const serverEntry = import_path.default.join(distDir, "server.mjs");
  const userDataDir = import_electron.app.getPath("userData");
  const dataDir = import_path.default.join(userDataDir, "data");
  if (!import_electron.app.isPackaged) {
    return { url: localUrl };
  }
  if (!import_fs.default.existsSync(serverEntry)) {
    const msg = `Bundled server not found at: ${serverEntry}`;
    writeLog(msg);
    return { url: localUrl, startupError: msg };
  }
  try {
    import_fs.default.mkdirSync(dataDir, { recursive: true });
    writeLog(`Starting local Linki server from ${serverEntry} on ${localUrl}`);
    serverProcess = (0, import_child_process.fork)(serverEntry, [], {
      cwd: appPath,
      env: {
        ...process.env,
        NODE_ENV: "production",
        PORT: String(port),
        LINKI_DIST_DIR: distDir,
        LINKI_DATA_DIR: dataDir,
        ELECTRON_RUN_AS_NODE: "1"
      },
      stdio: ["ignore", "pipe", "pipe", "ipc"]
    });
    serverProcess.stdout?.on("data", (chunk) => writeLog(`[server] ${String(chunk).trim()}`));
    serverProcess.stderr?.on("data", (chunk) => writeLog(`[server:err] ${String(chunk).trim()}`));
    serverProcess.on("exit", (code, signal) => {
      writeLog(`Local server exited (code=${code}, signal=${signal})`);
      serverProcess = null;
    });
    await waitForHealth(localUrl);
    writeLog(`Local Linki server ready at ${localUrl}`);
    return { url: localUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    writeLog(`Failed to start local server: ${msg}`);
    return { url: localUrl, startupError: msg };
  }
}
function showErrorScreen(win, title, detail) {
  const safeTitle = title.replace(/[<>&]/g, "");
  const safeDetail = detail.replace(/[<>&]/g, "");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;background:#0b0f17;color:#f1f5f9;padding:48px;max-width:720px;margin:0 auto;">
    <h1 style="font-size:20px;margin:0 0 12px;">${safeTitle}</h1>
    <p style="font-size:14px;color:#94a3b8;line-height:1.5;margin:0 0 16px;">${safeDetail}</p>
    <p style="font-size:12px;color:#64748b;">Startup log: ${import_path.default.join(import_electron.app.getPath("userData"), "linki-startup.log").replace(/[<>&]/g, "")}</p>
  </body></html>`;
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}
function createMainWindow(targetUrl, startupError) {
  const win = new import_electron.BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: "Linki",
    backgroundColor: "#0b0f17",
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
  win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || validatedURL.startsWith("data:")) return;
    writeLog(`Main frame load failed (${errorCode}): ${errorDescription} [${validatedURL}]`);
    showErrorScreen(win, "Linki could not load the workspace", `${errorDescription} (${errorCode}) at ${validatedURL}`);
  });
  if (startupError) {
    showErrorScreen(win, "Linki local server could not start", startupError);
  } else {
    void win.loadURL(targetUrl);
  }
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
    try {
      const logPath = import_path.default.join(import_electron.app.getPath("userData"), "linki-startup.log");
      logStream = import_fs.default.createWriteStream(logPath, { flags: "a" });
    } catch {
    }
    const { url, startupError } = await startLocalServerIfPackaged();
    mainWindow = createMainWindow(url, startupError);
    import_electron.app.on("activate", () => {
      if (import_electron.BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow(url, startupError);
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
    if (logStream) {
      logStream.end();
      logStream = null;
    }
  });
}
