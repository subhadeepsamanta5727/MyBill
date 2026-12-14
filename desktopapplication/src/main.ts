import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { URL } from 'node:url';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  shell,
  type MenuItemConstructorOptions,
} from 'electron';

interface DesktopConfig {
  apiBaseUrl: string;
}

const DEFAULT_API_URL = (process.env.MYBILL_API_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const PREFERRED_PORTS = [15175, 15176, 15177, 15178, 15179];

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let bridgeServer: http.Server | null = null;
let backendChild: ChildProcess | null = null;
let activeBridgeBaseUrl = '';

function getConfigPath(): string {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

function loadConfig(): DesktopConfig {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DesktopConfig>;
    if (parsed.apiBaseUrl && /^https?:\/\//i.test(parsed.apiBaseUrl)) {
      return { apiBaseUrl: parsed.apiBaseUrl.replace(/\/+$/, '') };
    }
  } catch {
    // Use default config on first run
  }
  return { apiBaseUrl: DEFAULT_API_URL };
}

function saveConfig(next: DesktopConfig): void {
  fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify(next, null, 2), 'utf-8');
}

function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_API_URL;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

async function checkApiHealth(baseUrl: string): Promise<{ ok: boolean; message: string }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${baseUrl}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, message: `Server returned HTTP ${res.status}` };
    }
    return { ok: true, message: `Connected to ${baseUrl}` };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : `Unable to reach ${baseUrl}`,
    };
  }
}

async function ensureLocalBackendRunning(apiBaseUrl: string): Promise<void> {
  const health = await checkApiHealth(apiBaseUrl);
  if (health.ok) return;

  const isLocalHost = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(apiBaseUrl);
  if (!isLocalHost) return;

  // Attempt to start sibling server build if present and user launched desktop standalone
  const candidateServerDir = path.resolve(__dirname, '../../server');
  const candidateEntry = path.join(candidateServerDir, 'dist/index.js');
  if (!fs.existsSync(candidateEntry)) return;

  backendChild = spawn(process.execPath, [candidateEntry], {
    cwd: candidateServerDir,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'ignore',
    windowsHide: true,
  });

  backendChild.on('exit', () => {
    backendChild = null;
  });

  for (let i = 0; i < 16; i += 1) {
    await new Promise((r) => setTimeout(r, 300));
    const retry = await checkApiHealth(apiBaseUrl);
    if (retry.ok) break;
  }
}

function resolveRendererDir(): string {
  const localDist = path.resolve(__dirname, '../dist-renderer');
  if (fs.existsSync(path.join(localDist, 'index.html'))) return localDist;
  const siblingWebDist = path.resolve(__dirname, '../../web/dist');
  if (fs.existsSync(path.join(siblingWebDist, 'index.html'))) return siblingWebDist;
  throw new Error(
    'Desktop UI bundle not found. Run "npm run build" in desktopapplication/ first.'
  );
}

function proxyApiRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  apiBaseUrl: string
): void {
  let target: URL;
  try {
    target = new URL(req.url || '/', apiBaseUrl);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid API URL configuration' }));
    return;
  }

  const transport = target.protocol === 'https:' ? https : http;
  const headers: http.OutgoingHttpHeaders = { ...req.headers, host: target.host };
  delete headers.origin;
  delete headers.referer;

  const proxyReq = transport.request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port,
      path: `${target.pathname}${target.search}`,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
    }
    res.end(
      JSON.stringify({
        error: `Desktop cannot reach MyBill API at ${apiBaseUrl}: ${err.message}`,
      })
    );
  });

  req.pipe(proxyReq);
}

function startBridgeServer(rendererDir: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = req.url || '/';
      if (reqUrl.startsWith('/api/')) {
        const cfg = loadConfig();
        proxyApiRequest(req, res, cfg.apiBaseUrl);
        return;
      }

      const cleanPath = decodeURIComponent(reqUrl.split('?')[0]);
      const relative = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const fullPath = path.resolve(rendererDir, relative);

      const safeInside = fullPath.startsWith(rendererDir + path.sep) || fullPath === rendererDir;
      let fileToServe = safeInside && fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()
        ? fullPath
        : path.join(rendererDir, 'index.html');

      if (!fs.existsSync(fileToServe)) {
        fileToServe = path.join(rendererDir, 'index.html');
      }

      const ext = path.extname(fileToServe).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      });
      fs.createReadStream(fileToServe).pipe(res);
    });

    const tryListen = (idx: number) => {
      const port = idx < PREFERRED_PORTS.length ? PREFERRED_PORTS[idx] : 0;
      const onError = (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && idx < PREFERRED_PORTS.length) {
          server.removeListener('error', onError);
          tryListen(idx + 1);
          return;
        }
        reject(err);
      };

      server.once('error', onError);
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', onError);
        const addr = server.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : port;
        bridgeServer = server;
        resolve(`http://127.0.0.1:${boundPort}`);
      });
    };

    tryListen(0);
  });
}

function navigateTo(routePath: string): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const escaped = JSON.stringify(routePath);
  void mainWindow.webContents.executeJavaScript(`
    if (window.location.pathname !== ${escaped}) {
      window.history.pushState({}, '', ${escaped});
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  `);
}

function openServerConfigWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  const currentUrl = loadConfig().apiBaseUrl;
  settingsWindow = new BrowserWindow({
    width: 460,
    height: 300,
    resizable: false,
    minimizable: false,
    maximizable: false,
    parent: mainWindow ?? undefined,
    modal: Boolean(mainWindow),
    title: 'MyBill Desktop — API Server Connection',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  settingsWindow.setMenuBarVisibility(false);

  const html = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; background: #fff; color: #171717; }
        h2 { margin: 0 0 6px; font-size: 16px; color: #b91c1c; }
        p { margin: 0 0 14px; font-size: 12px; color: #525252; line-height: 1.4; }
        label { display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px; }
        input { width: 100%; box-sizing: border-box; padding: 9px 10px; border: 1px solid #fecaca; border-radius: 8px; font-size: 13px; }
        .row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
        button { padding: 8px 14px; border-radius: 8px; font-size: 12px; font-weight: 700; cursor: pointer; border: 1px solid #fecaca; background: #fff; color: #b91c1c; }
        button.primary { background: #dc2626; border-color: #dc2626; color: #fff; }
        #status { margin-top: 10px; font-size: 12px; font-weight: 600; min-height: 18px; }
      </style>
    </head>
    <body>
      <h2>MyBill API Server URL</h2>
      <p>Connect to your local MyBill server (<code>http://127.0.0.1:4000</code>) or LAN/Cloud API server.</p>
      <label for="url">Server URL</label>
      <input id="url" value="${currentUrl.replace(/"/g, '&quot;')}" placeholder="http://127.0.0.1:4000" />
      <div id="status"></div>
      <div class="row">
        <button id="testBtn" type="button">Test</button>
        <button id="saveBtn" class="primary" type="button">Save &amp; Reload</button>
      </div>
      <script>
        const input = document.getElementById('url');
        const statusEl = document.getElementById('status');
        document.getElementById('testBtn').onclick = async () => {
          statusEl.style.color = '#525252';
          statusEl.textContent = 'Testing...';
          const res = await window.mybillDesktop.testServerHealth(input.value);
          statusEl.style.color = res.ok ? '#059669' : '#dc2626';
          statusEl.textContent = res.message;
        };
        document.getElementById('saveBtn').onclick = async () => {
          await window.mybillDesktop.setServerUrl(input.value);
          window.close();
        };
      </script>
    </body>
  </html>`;

  void settingsWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function buildAppMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Print Current Bill / View',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            mainWindow?.webContents.print();
          },
        },
        {
          label: 'API Server Connection...',
          click: () => openServerConfigWindow(),
        },
        {
          label: 'Check API Health',
          click: async () => {
            const cfg = loadConfig();
            const res = await checkApiHealth(cfg.apiBaseUrl);
            if (mainWindow) {
              void dialog.showMessageBox(mainWindow, {
                type: res.ok ? 'info' : 'warning',
                title: 'MyBill API Status',
                message: res.ok ? 'Connected' : 'Unreachable',
                detail: res.message,
              });
            }
          },
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Billing',
      submenu: [
        { label: 'Dashboard', click: () => navigateTo('/') },
        { label: 'Quick Sale (Calculator)', click: () => navigateTo('/quick-sale') },
        { label: 'New Sale Bill', click: () => navigateTo('/sales/new') },
        { label: 'Sales History', click: () => navigateTo('/sales') },
        { label: 'Price Check', click: () => navigateTo('/price-check') },
        { label: 'Purchases & Quick Purchase', click: () => navigateTo('/purchases') },
        { type: 'separator' },
        { label: 'Items Sheet (Catalog)', click: () => navigateTo('/items') },
        { label: 'Parties & Ledger', click: () => navigateTo('/parties') },
        { label: 'Payments In / Out', click: () => navigateTo('/payments') },
        { label: 'Expenses', click: () => navigateTo('/expenses') },
        { type: 'separator' },
        { label: 'Reports & GST', click: () => navigateTo('/reports') },
        { label: 'Invoice Themes', click: () => navigateTo('/themes') },
        { label: 'Business Settings', click: () => navigateTo('/settings') },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function isDevViteReachable(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function createMainWindow(): Promise<void> {
  const cfg = loadConfig();
  await ensureLocalBackendRunning(cfg.apiBaseUrl);

  const devUrl = process.env.MYBILL_DESKTOP_DEV_URL || 'http://127.0.0.1:5175';
  const useDevServer =
    (process.argv.includes('--dev') || process.env.MYBILL_DESKTOP_DEV === '1') &&
    (await isDevViteReachable(devUrl));

  if (useDevServer) {
    activeBridgeBaseUrl = devUrl;
  } else {
    const rendererDir = resolveRendererDir();
    activeBridgeBaseUrl = await startBridgeServer(rendererDir);
  }

  const iconPath = path.resolve(__dirname, '../assets/icon.png');
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    title: 'MyBill — Billing, Inventory & GST Accounting',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#fdfbfb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith('http://') ||
      url.startsWith('https://') ||
      url.startsWith('upi://') ||
      url.startsWith('mailto:')
    ) {
      if (!url.startsWith(activeBridgeBaseUrl)) {
        void shell.openExternal(url);
        return { action: 'deny' };
      }
    }
    return { action: 'allow' };
  });

  await mainWindow.loadURL(activeBridgeBaseUrl);
  mainWindow.maximize();

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('desktop:get-server-url', () => loadConfig().apiBaseUrl);

ipcMain.handle('desktop:set-server-url', (_ev, raw: string) => {
  const nextUrl = normalizeServerUrl(raw);
  saveConfig({ apiBaseUrl: nextUrl });
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.reload();
  }
  return nextUrl;
});

ipcMain.handle('desktop:test-server-health', (_ev, raw: string) => {
  return checkApiHealth(normalizeServerUrl(raw));
});

ipcMain.handle('desktop:print', () => {
  mainWindow?.webContents.print();
});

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
    buildAppMenu();
    try {
      await createMainWindow();
    } catch (err) {
      dialog.showErrorBox(
        'MyBill Desktop Failed to Start',
        err instanceof Error ? err.message : String(err)
      );
      app.quit();
    }
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  if (bridgeServer) {
    bridgeServer.close();
    bridgeServer = null;
  }
  if (backendChild) {
    backendChild.kill();
    backendChild = null;
  }
});
