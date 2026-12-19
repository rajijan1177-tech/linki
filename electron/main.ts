/**
 * Linki — Secure Electron Main Process
 * Enforces contextIsolation, sandboxed renderer, no Node.js in websites,
 * strict permission handling, and zero automatic script injection.
 */
import { app, BrowserWindow, session, shell } from 'electron';
import { fork, type ChildProcess } from 'child_process';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';

const REMOTE_APP_URL = process.env.APP_URL || '';
let serverProcess: ChildProcess | null = null;
let mainWindow: BrowserWindow | null = null;
let logStream: fs.WriteStream | null = null;

function writeLog(message: string) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  if (logStream) {
    logStream.write(line);
  }
  console.log(message);
}

function getAvailablePort(preferred = 3000): Promise<number> {
  return new Promise((resolve, reject) => {
    const tester = net.createServer();
    tester.once('error', () => {
      const fallback = net.createServer();
      fallback.once('error', reject);
      fallback.listen(0, '127.0.0.1', () => {
        const addr = fallback.address();
        const port = typeof addr === 'object' && addr ? addr.port : preferred;
        fallback.close(() => resolve(port));
      });
    });
    tester.listen(preferred, '127.0.0.1', () => {
      tester.close(() => resolve(preferred));
    });
  });
}

function waitForHealth(url: string, timeoutMs = 20000): Promise<void> {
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

async function startLocalServerIfPackaged(): Promise<{ url: string; startupError?: string }> {
  if (REMOTE_APP_URL) return { url: REMOTE_APP_URL };

  const port = await getAvailablePort(Number(process.env.PORT || 3000));
  const localUrl = `http://127.0.0.1:${port}`;
  const appPath = app.getAppPath();
  const distDir = path.join(appPath, 'dist');
  const serverEntry = path.join(distDir, 'server.mjs');
  const userDataDir = app.getPath('userData');
  const dataDir = path.join(userDataDir, 'data');

  if (!app.isPackaged) {
    return { url: localUrl };
  }

  if (!fs.existsSync(serverEntry)) {
    const msg = `Bundled server not found at: ${serverEntry}`;
    writeLog(msg);
    return { url: localUrl, startupError: msg };
  }

  try {
    fs.mkdirSync(dataDir, { recursive: true });
    writeLog(`Starting local Linki server from ${serverEntry} on ${localUrl}`);
    serverProcess = fork(serverEntry, [], {
      cwd: appPath,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
        LINKI_DIST_DIR: distDir,
        LINKI_DATA_DIR: dataDir,
        ELECTRON_RUN_AS_NODE: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });

    serverProcess.stdout?.on('data', (chunk) => writeLog(`[server] ${String(chunk).trim()}`));
    serverProcess.stderr?.on('data', (chunk) => writeLog(`[server:err] ${String(chunk).trim()}`));
    serverProcess.on('exit', (code, signal) => {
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

function showErrorScreen(win: BrowserWindow, title: string, detail: string) {
  const safeTitle = title.replace(/[<>&]/g, '');
  const safeDetail = detail.replace(/[<>&]/g, '');
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;background:#0b0f17;color:#f1f5f9;padding:48px;max-width:720px;margin:0 auto;">
    <h1 style="font-size:20px;margin:0 0 12px;">${safeTitle}</h1>
    <p style="font-size:14px;color:#94a3b8;line-height:1.5;margin:0 0 16px;">${safeDetail}</p>
    <p style="font-size:12px;color:#64748b;">Startup log: ${path.join(app.getPath('userData'), 'linki-startup.log').replace(/[<>&]/g, '')}</p>
  </body></html>`;
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function createMainWindow(targetUrl: string, startupError?: string): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'Linki',
    backgroundColor: '#0b0f17',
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

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || validatedURL.startsWith('data:')) return;
    writeLog(`Main frame load failed (${errorCode}): ${errorDescription} [${validatedURL}]`);
    showErrorScreen(win, 'Linki could not load the workspace', `${errorDescription} (${errorCode}) at ${validatedURL}`);
  });

  if (startupError) {
    showErrorScreen(win, 'Linki local server could not start', startupError);
  } else {
    void win.loadURL(targetUrl);
  }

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
    try {
      const logPath = path.join(app.getPath('userData'), 'linki-startup.log');
      logStream = fs.createWriteStream(logPath, { flags: 'a' });
    } catch {
      // ignore log stream errors
    }

    const { url, startupError } = await startLocalServerIfPackaged();
    mainWindow = createMainWindow(url, startupError);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow(url, startupError);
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
    if (logStream) {
      logStream.end();
      logStream = null;
    }
  });
}
