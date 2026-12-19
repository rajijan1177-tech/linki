# Linki — Electron Desktop Build

The `electron/` directory contains the hardened Chromium desktop wrapper for **Linki**. Unlike a web browser preview (`<iframe>`), the Electron desktop app renders external websites (Google, Instagram, LinkedIn, YouTube, X, directories, etc.) inside native Chromium `<webview>` tabs with no `X-Frame-Options` refusal errors.

## Security Model
- **Context Isolation**: `contextIsolation: true`
- **Sandboxed Rendering**: `sandbox: true` on the shell and every attached `<webview>`
- **Isolated Guest Partition**: External websites run in `persist:linki-web` with no Node.js access and preload stripping
- **Strict Permission Handling**: Only clipboard permissions allowed by default
- **Zero Script Injection**: Third-party websites load natively without injected scripts, credential interception, or unauthorised scraping

## Already Compiled
Running `npm run build:electron` compiles:
- `dist-electron/main.cjs` — Electron main process (CommonJS bundle compatible with `"type": "module"`)
- `dist-electron/preload.cjs` — minimal read-only `window.linkiDesktop` bridge

## Run Locally on Your Computer
1. Build the web UI, server, and Electron shell:
   ```bash
   npm run build && npm run build:electron
   ```
2. Install Electron tooling locally (not bundled into the web preview):
   ```bash
   npm install --no-save --legacy-peer-deps electron electron-builder
   ```
3. Launch Linki desktop pointing at your running server or deployed URL:
   ```bash
   APP_URL=https://your-linki-url.example npx electron dist-electron/main.cjs
   ```
   Or locally with the server running on port `3000`:
   ```bash
   npx electron dist-electron/main.cjs
   ```

## Package Installers (`.exe` / `.dmg` / `.AppImage`)
Run on your target OS (or CI runner) using `electron-builder.yml`:
```bash
npm run desktop:pack
```
Outputs are written to `release/`:
- **Windows**: `release/Linki-Setup-<version>.exe`
- **macOS**: `release/Linki-<version>.dmg`
- **Linux**: `release/Linki-<version>.AppImage`
