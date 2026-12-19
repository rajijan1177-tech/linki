/**
 * Linki — Secure Electron Main Process
 * Enforces contextIsolation, sandboxed renderer, no Node.js in websites,
 * strict permission handling, and zero automatic script injection.
 */
import { app, BrowserWindow, session, shell } from 'electron';
import { fork, type ChildProcess } from 'child_process';
import fs from 'fs';
import http from 'http';
import path from 'path';

const DEFAULT_PORT = Number(process.env.PORT || 3000);
const REMOTE_APP_URL = process.env.APP_URL || '';
let serverProcess: ChildProcess | null = null;
let mainWindow: BrowserWindow | null = null;

function waitForHealth(url: string, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`${url}/api/health`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 500) {
          resolve();
          return;
        }
        retry();
      });
      req.on('error', retry);
      req.setTimeout(1000, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() >= deadline) {
        reject(new Error('Timed out waiting for local Linki server to start.'));
        return;
      }
      setTimeout(attempt, 250);
    };

    attempt();
  });
}

function startLocalServerIfPackaged(): string {
  if (REMOTE_APP_URL) return REMOTE_APP_URL;

  const localUrl = `http://127.0.0.1:${DEFAULT_PORT}`;
  const appPath = app.getAppPath();
  const unpackedEntry = path.join(appPath.replace(/app\.asar$/, 'app.asar.unpacked'), 'dist', 'server.mjs');
  const asarEntry = path.join(appPath, 'dist', 'server.mjs');
  const serverEntry = fs.existsSync(unpackedEntry) ? unpackedEntry : asarEntry;

  if (app.isPackaged && fs.existsSync(serverEntry)) {
    const userDataDir = app.getPath('userData');
    serverProcess = fork(serverEntry, [], {
      cwd: userDataDir,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(DEFAULT_PORT),
        ELECTRON_RUN_AS_NODE: '1',
      },
      stdio: 'ignore',
    });
  }
  return localUrl;
}

function createMainWindow(targetUrl: string): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'Linki',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: true,
      spellcheck: true,
    },
  });

  // Strict permission policy: deny intrusive permissions by default
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = new Set(['clipboard-read', 'clipboard-sanitized-write']);
    callback(allowed.has(permission));
  });

  // Isolate guest webview partition permissions as well
  const guestSession = session.fromPartition('persist:linki-web');
  guestSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
    callback(allowed.has(permission));
  });

  // Safe navigation controls: open mailto externally and block unknown protocols
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      return { action: 'allow' };
    }
    if (url.startsWith('mailto:')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Enforce hardened webPreferences on every embedded native Chromium <webview>
  win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.allowRunningInsecureContent = false;
    if (!params.src.startsWith('https://') && !params.src.startsWith('http://')) {
      event.preventDefault();
    }
  });

  void win.loadURL(targetUrl);
  win.on('closed', () => {
    mainWindow = null;
  });
  return win;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const targetUrl = startLocalServerIfPackaged();
    if (serverProcess) {
      try {
        await waitForHealth(targetUrl);
      } catch (err) {
        console.error(err instanceof Error ? err.message : err);
      }
    }
    mainWindow = createMainWindow(targetUrl);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow(targetUrl);
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (serverProcess) {
      serverProcess.kill();
      serverProcess = null;
    }
  });
}
