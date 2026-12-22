import { app, BrowserWindow, ipcMain, shell, Menu, nativeTheme, protocol } from 'electron';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  startApiServer,
  stopApiServer,
  getApiServerStatus,
  getAccessibleHosts,
} from '../server/apiServer.mjs';
import {
  APP_PROTOCOL,
  APP_ENTRY_URL,
  createAppProtocolHandler,
} from './bundleProtocol.mjs';

const { autoUpdater } = createRequire(import.meta.url)('electron-updater');

// Register app:// as a standard secure scheme before app.ready so root-relative
// Expo bundle URLs (/_expo/..., /assets/...) and localStorage work cleanly on all OSes.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

if (process.platform === 'win32') {
  app.setAppUserModelId('com.01a.devvault');
}

// Force dark mode for OS window decorations, system dialogs, and caption controls
nativeTheme.themeSource = 'dark';

// Remove default application menu bar
Menu.setApplicationMenu(null);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIST_DIR = path.join(__dirname, '..', 'dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');
const RELEASES_URL = 'https://github.com/eknowlton/devvault-vibed/releases/latest';

let mainWindow = null;
let lastSelfWriteAt = 0;
let dataFileWatcher = null;
let dataWatchTimer = null;

function notifySnippetsChanged(snippets) {
  if (mainWindow && !mainWindow.isDestroyed() && Array.isArray(snippets)) {
    mainWindow.webContents.send('sync:snippets-changed', snippets);
  }
}

function startDataFileWatcher() {
  if (dataFileWatcher) return;
  try {
    const { dataFile } = getStoragePaths();
    if (!fs.existsSync(dataFile)) return;
    dataFileWatcher = fs.watch(dataFile, () => {
      if (Date.now() - lastSelfWriteAt < 400) return;
      if (dataWatchTimer) clearTimeout(dataWatchTimer);
      dataWatchTimer = setTimeout(() => {
        if (Date.now() - lastSelfWriteAt < 400) return;
        try {
          const raw = fs.readFileSync(dataFile, 'utf8');
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            notifySnippetsChanged(parsed);
          }
        } catch {}
      }, 150);
    });
  } catch {}
}

function stopDataFileWatcher() {
  if (dataWatchTimer) {
    clearTimeout(dataWatchTimer);
    dataWatchTimer = null;
  }
  if (dataFileWatcher) {
    try {
      dataFileWatcher.close();
    } catch {}
    dataFileWatcher = null;
  }
}
const updateState = {
  status: 'idle',
  currentVersion: app.getVersion(),
  supported: false,
  availableVersion: null,
  progress: 0,
  message: null,
};

autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.allowPrerelease = false;

function isAutomaticUpdateSupported() {
  if (!app.isPackaged) return false;
  if (process.platform === 'win32') {
    if (process.windowsStore) return false;
    return !process.env.PORTABLE_EXECUTABLE_DIR;
  }
  return process.platform === 'linux' && Boolean(process.env.APPIMAGE);
}

function publishUpdateState(updates) {
  Object.assign(updateState, updates);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updates:state-change', { ...updateState });
  }
}

async function checkForAppUpdates() {
  if (!isAutomaticUpdateSupported()) {
    const message = !app.isPackaged
      ? 'Automatic updates are available in packaged desktop builds.'
      : process.windowsStore
        ? 'Updates for Microsoft Store installations are managed automatically by the Microsoft Store.'
        : 'Automatic updates are available for the Windows installer and Linux AppImage. Download the latest release for this installation type.';
    publishUpdateState({
      status: 'unsupported',
      currentVersion: app.getVersion(),
      supported: false,
      message,
    });
    return { ...updateState };
  }

  publishUpdateState({
    status: 'checking',
    currentVersion: app.getVersion(),
    supported: true,
    availableVersion: null,
    progress: 0,
    message: null,
  });
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    console.error('[Electron] Update check failed:', error);
    publishUpdateState({ status: 'error', message: error.message });
  }
  return { ...updateState };
}

autoUpdater.on('checking-for-update', () => {
  publishUpdateState({ status: 'checking', message: null });
});
autoUpdater.on('update-available', (info) => {
  publishUpdateState({
    status: 'available',
    availableVersion: info.version,
    progress: 0,
    message: null,
  });
});
autoUpdater.on('update-not-available', () => {
  publishUpdateState({
    status: 'up-to-date',
    availableVersion: null,
    progress: 0,
    message: null,
  });
});
autoUpdater.on('download-progress', (progress) => {
  publishUpdateState({
    status: 'downloading',
    progress: Math.max(0, Math.min(100, Math.round(progress.percent))),
  });
});
autoUpdater.on('update-downloaded', (info) => {
  publishUpdateState({
    status: 'downloaded',
    availableVersion: info.version,
    progress: 100,
    message: null,
  });
});
autoUpdater.on('error', (error) => {
  console.error('[Electron] Update error:', error);
  publishUpdateState({ status: 'error', message: error.message });
});

// Determine safe writable storage directory for user data & server configuration
function getStoragePaths() {
  const userDataDir = app.getPath('userData');
  try {
    if (!fs.existsSync(userDataDir)) {
      fs.mkdirSync(userDataDir, { recursive: true });
    }
  } catch {}

  const bundledDataFile = path.join(__dirname, '..', 'devvault-data.json');
  const userDataFile = path.join(userDataDir, 'devvault-data.json');
  const userConfigFile = path.join(userDataDir, 'server-config.json');
  const userEnvSharesFile = path.join(userDataDir, 'devvault-env-shares.json');

  // In packaged app (Linux native binary, AppImage, deb, etc.), always use userData to avoid read-only asar.
  // In development (unpackaged), if project root is writable, use project root; otherwise userData.
  let dataFile = userDataFile;
  let configFile = userConfigFile;
  let envSharesFile = userEnvSharesFile;

  if (!app.isPackaged) {
    const devDataFile = path.join(__dirname, '..', 'devvault-data.json');
    const devConfigFile = path.join(__dirname, '..', 'server-config.json');
    const devEnvSharesFile = path.join(__dirname, '..', 'devvault-env-shares.json');
    try {
      fs.accessSync(path.dirname(devDataFile), fs.constants.W_OK);
      dataFile = devDataFile;
      configFile = devConfigFile;
      envSharesFile = devEnvSharesFile;
    } catch {
      dataFile = userDataFile;
      configFile = userConfigFile;
      envSharesFile = userEnvSharesFile;
    }
  }

  // Ensure dataFile exists: if not in userData, copy bundled seed data file over
  if (!fs.existsSync(dataFile) && fs.existsSync(bundledDataFile)) {
    try {
      fs.copyFileSync(bundledDataFile, dataFile);
    } catch (e) {
      console.warn('[Electron] Note: could not seed data file from bundle:', e.message);
    }
  }

  return { dataFile, configFile, envSharesFile };
}

// Read stored server configuration
function loadServerConfig() {
  const { configFile } = getStoragePaths();
  if (fs.existsSync(configFile)) {
    try {
      return JSON.parse(fs.readFileSync(configFile, 'utf8'));
    } catch {}
  }
  return {
    enabled: false,
    port: 4141,
    apiKey: '',
    allowWrite: false,
  };
}

// Persist server configuration
function saveServerConfig(cfg) {
  try {
    const { configFile } = getStoragePaths();
    const dir = path.dirname(configFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(configFile, JSON.stringify(cfg, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[Electron] Error writing server-config.json:', err);
    return false;
  }
}

function isAllowedExternalUrl(url) {
  return Boolean(
    typeof url === 'string' &&
      (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:'))
  );
}

async function createWindow() {
  const windowOptions = {
    width: 1280,
    height: 840,
    minWidth: 700,
    minHeight: 480,
    backgroundColor: '#0d1117',
    title: 'DevVault: CLI & Code Notebook',
    icon: path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false,
    },
    show: false,
    frame: false, // Default window decorations removed completely
    hasShadow: true,
    resizable: true,
  };

  mainWindow = new BrowserWindow(windowOptions);

  // Completely hide and remove menu bar from the window
  mainWindow.setMenuBarVisibility(false);
  if (typeof mainWindow.removeMenu === 'function') {
    mainWindow.removeMenu();
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Handle external links (http/https and mailto)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url).catch((err) => {
        console.error('[Electron] Failed to open external URL:', err);
      });
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url && url.startsWith('mailto:')) {
      event.preventDefault();
      void shell.openExternal(url).catch((err) => {
        console.error('[Electron] Failed to open mailto URL:', err);
      });
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[Electron] Failed to load (${errorCode}): ${errorDescription} [${validatedURL}]`);
  });

  mainWindow.webContents.on('preload-error', (_event, preloadPath, err) => {
    console.error(`[Electron] Preload error (${preloadPath}):`, err);
  });

  const devUrl = process.env.DEVVAULT_DEV_URL || (process.argv.includes('--dev') ? 'http://localhost:8081' : null);

  if (devUrl) {
    console.log(`[Electron] Loading development URL: ${devUrl}`);
    await mainWindow.loadURL(devUrl);
  } else if (fs.existsSync(DIST_INDEX)) {
    console.log(`[Electron] Loading production bundle via ${APP_ENTRY_URL} from ${DIST_DIR}`);
    await mainWindow.loadURL(APP_ENTRY_URL);
  } else {
    console.warn(`[Electron] dist/index.html not found, fallback to dev server at http://localhost:8081`);
    try {
      await mainWindow.loadURL('http://localhost:8081');
    } catch (err) {
      console.error('[Electron] Unable to load dev server fallback:', err.message);
      await mainWindow.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(
          '<html><body style="background:#0d1117;color:#c9d1d9;font-family:monospace;padding:32px;"><h2>DevVault Bundle Not Found</h2><p>Run <code>npm run build:web</code> to generate the desktop bundle.</p></body></html>'
        )}`
      );
    }
  }

  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized-change', true);
    }
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:maximized-change', false);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers for In-App API Server Management
ipcMain.handle('server:start', async (_event, customConfig) => {
  try {
    const { dataFile, configFile, envSharesFile } = getStoragePaths();
    const config = customConfig || loadServerConfig();
    const result = await startApiServer({
      port: config.port || 4141,
      apiKey: config.apiKey || '',
      allowWrite: Boolean(config.allowWrite),
      dataFile,
      configFile,
      envSharesFile,
      host: '0.0.0.0',
      silent: false,
      onSnippetsChanged: (snippets) => {
        lastSelfWriteAt = Date.now();
        notifySnippetsChanged(snippets);
      },
    });

    // Mark as enabled in config
    const savedConfig = { ...config, enabled: true };
    saveServerConfig(savedConfig);

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('server:state-change', {
        running: true,
        port: result.port,
        url: result.url,
      });
    }

    return { success: true, port: result.port, url: result.url };
  } catch (err) {
    console.error('[Electron] Error starting API server:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('server:stop', async () => {
  try {
    await stopApiServer();
    const cfg = loadServerConfig();
    saveServerConfig({ ...cfg, enabled: false });

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('server:state-change', {
        running: false,
      });
    }

    return { success: true };
  } catch (err) {
    console.error('[Electron] Error stopping API server:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('server:status', async () => {
  return getApiServerStatus();
});

ipcMain.handle('server:getHosts', async (_event, options = {}) => {
  const status = getApiServerStatus();
  const cfg = loadServerConfig();
  const port = Number(options?.port) || (status.running && status.port) || cfg.port || 4141;
  return getAccessibleHosts({
    port,
    bindHost: '0.0.0.0',
    includePublic: options?.includePublic !== false,
    forceRefresh: Boolean(options?.forceRefresh),
  });
});

ipcMain.handle('server:getConfig', async () => {
  return loadServerConfig();
});

ipcMain.handle('server:saveConfig', async (_event, cfg) => {
  return saveServerConfig(cfg);
});

// IPC Handlers for Snippet Sync
ipcMain.handle('sync:saveSnippets', async (_event, snippets) => {
  try {
    const { dataFile } = getStoragePaths();
    const dir = path.dirname(dataFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    lastSelfWriteAt = Date.now();
    fs.writeFileSync(dataFile, JSON.stringify(snippets, null, 2), 'utf8');
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('sync:loadSnippets', async () => {
  const { dataFile } = getStoragePaths();
  if (fs.existsSync(dataFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  }
  return null;
});

// App Utility Handlers
ipcMain.handle('shell:openExternal', async (_event, url) => {
  if (!isAllowedExternalUrl(url)) {
    return false;
  }
  try {
    await shell.openExternal(url);
    return true;
  } catch (err) {
    console.error('[Electron] shell:openExternal failed:', err);
    return false;
  }
});

ipcMain.handle('app:getPlatform', () => {
  return process.platform; // 'win32' | 'linux' | 'darwin'
});

ipcMain.handle('updates:getState', () => ({ ...updateState }));

ipcMain.handle('updates:check', () => checkForAppUpdates());

ipcMain.handle('updates:install', () => {
  if (updateState.status !== 'downloaded') {
    return { success: false, error: 'There is no downloaded update ready to install.' };
  }
  autoUpdater.quitAndInstall();
  return { success: true };
});

ipcMain.handle('updates:openReleases', async () => {
  await shell.openExternal(RELEASES_URL);
  return true;
});

// Window State Management Handlers
ipcMain.handle('window:minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.handle('window:maximize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.handle('window:close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});

ipcMain.handle('window:isMaximized', () => {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow.isMaximized() : false;
});

ipcMain.handle('window:getBounds', () => {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null;
});

ipcMain.handle('window:setBounds', (_event, bounds) => {
  if (mainWindow && !mainWindow.isDestroyed() && bounds) {
    const current = mainWindow.getBounds();
    const newBounds = {
      x: typeof bounds.x === 'number' ? Math.round(bounds.x) : current.x,
      y: typeof bounds.y === 'number' ? Math.round(bounds.y) : current.y,
      width: typeof bounds.width === 'number' ? Math.max(700, Math.round(bounds.width)) : current.width,
      height: typeof bounds.height === 'number' ? Math.max(480, Math.round(bounds.height)) : current.height,
    };
    mainWindow.setBounds(newBounds);
    return mainWindow.getBounds();
  }
  return null;
});

// Application Lifecycle
app.whenReady().then(async () => {
  protocol.handle(APP_PROTOCOL, createAppProtocolHandler(DIST_DIR));
  await createWindow();
  startDataFileWatcher();
  void checkForAppUpdates();

  // Auto-start embedded API server if previously enabled in server-config.json
  const cfg = loadServerConfig();
  if (cfg.enabled) {
    try {
      const { dataFile, configFile, envSharesFile } = getStoragePaths();
      console.log(`[Electron] Auto-starting embedded API server on port ${cfg.port || 4141}...`);
      await startApiServer({
        port: cfg.port || 4141,
        apiKey: cfg.apiKey || '',
        allowWrite: Boolean(cfg.allowWrite),
        dataFile,
        configFile,
        envSharesFile,
        host: '0.0.0.0',
        silent: false,
        onSnippetsChanged: (snippets) => {
          lastSelfWriteAt = Date.now();
          notifySnippetsChanged(snippets);
        },
      });
    } catch (err) {
      console.warn('[Electron] Auto-start API server encountered an error:', err.message);
    }
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('before-quit', async () => {
  stopDataFileWatcher();
  try {
    await stopApiServer();
  } catch {}
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
