import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

console.log('Testing Electron Frameless Window & In-App Manipulation Controls...\n');

// 1. Validate electron/main.mjs configuration
const mainPath = path.join(rootDir, 'electron', 'main.mjs');
assert.ok(fs.existsSync(mainPath), 'electron/main.mjs should exist');
const mainContent = fs.readFileSync(mainPath, 'utf8');

// Check nativeTheme dark mode
assert.ok(
  mainContent.includes("nativeTheme.themeSource = 'dark'"),
  'main.mjs must set nativeTheme.themeSource to dark for system dialogs'
);

// Check Menu removal
assert.ok(
  mainContent.includes('Menu.setApplicationMenu(null)'),
  'main.mjs must call Menu.setApplicationMenu(null) to remove the application menu'
);

// Check BrowserWindow menu hiding options
assert.ok(
  mainContent.includes('autoHideMenuBar: true'),
  'BrowserWindow options must include autoHideMenuBar: true'
);
assert.ok(
  mainContent.includes('setMenuBarVisibility(false)'),
  'main.mjs must call setMenuBarVisibility(false) on mainWindow'
);
assert.ok(
  mainContent.includes('removeMenu()'),
  'main.mjs must call removeMenu() on mainWindow'
);

// Check frameless window configuration (default OS window decorations removed)
assert.ok(
  mainContent.includes('frame: false'),
  'main.mjs must configure frame: false to remove default OS window decorations'
);
assert.ok(
  mainContent.includes('resizable: true'),
  'main.mjs must configure resizable: true for window resizing'
);

// Check window IPC handlers
assert.ok(mainContent.includes("'window:minimize'"), 'main.mjs must handle window:minimize IPC');
assert.ok(mainContent.includes("'window:maximize'"), 'main.mjs must handle window:maximize IPC');
assert.ok(mainContent.includes("'window:close'"), 'main.mjs must handle window:close IPC');
assert.ok(mainContent.includes("'window:isMaximized'"), 'main.mjs must handle window:isMaximized IPC');
assert.ok(mainContent.includes("'window:getBounds'"), 'main.mjs must handle window:getBounds IPC');
assert.ok(mainContent.includes("'window:setBounds'"), 'main.mjs must handle window:setBounds IPC');
assert.ok(mainContent.includes("'window:maximized-change'"), 'main.mjs must emit window:maximized-change event');

console.log('✔ Test 1 Passed: electron/main.mjs properly removes default window decorations and handles window IPC.');

// 2. Validate electron/preload.mjs
const preloadPath = path.join(rootDir, 'electron', 'preload.mjs');
assert.ok(fs.existsSync(preloadPath), 'electron/preload.mjs should exist');
const preloadContent = fs.readFileSync(preloadPath, 'utf8');

assert.ok(
  preloadContent.includes("from 'electron'") && preloadContent.includes('contextBridge'),
  'preload.mjs must import contextBridge and ipcRenderer from electron'
);
assert.ok(
  preloadContent.includes('data-electron') && preloadContent.includes('data-electron-platform'),
  'preload.mjs must inject data-electron and data-electron-platform attributes'
);
assert.ok(preloadContent.includes('minimizeWindow:'), 'preload.mjs must expose minimizeWindow');
assert.ok(preloadContent.includes('maximizeWindow:'), 'preload.mjs must expose maximizeWindow');
assert.ok(preloadContent.includes('closeWindow:'), 'preload.mjs must expose closeWindow');
assert.ok(preloadContent.includes('getWindowBounds:'), 'preload.mjs must expose getWindowBounds');
assert.ok(preloadContent.includes('setWindowBounds:'), 'preload.mjs must expose setWindowBounds');
assert.ok(preloadContent.includes('onWindowMaximizedChange:'), 'preload.mjs must expose onWindowMaximizedChange');

console.log('✔ Test 2 Passed: electron/preload.mjs properly exposes window manipulation controls.');

// 3. Validate in-app WindowHeader component (Close, Minimize, Move)
const headerPath = path.join(rootDir, 'src', 'components', 'WindowHeader.tsx');
assert.ok(fs.existsSync(headerPath), 'src/components/WindowHeader.tsx must exist');
const headerContent = fs.readFileSync(headerPath, 'utf8');

assert.ok(headerContent.includes('minimizeWindow'), 'WindowHeader must have minimize handler');
assert.ok(headerContent.includes('maximizeWindow'), 'WindowHeader must have maximize/restore handler');
assert.ok(headerContent.includes('closeWindow'), 'WindowHeader must have close handler');
assert.ok(headerContent.includes('moveHandle') || headerContent.includes('Drag to Move'), 'WindowHeader must include a move handle');
assert.ok(headerContent.includes('dragRegion'), 'WindowHeader must specify dragRegion for window movement');

console.log('✔ Test 3 Passed: WindowHeader provides in-app Close, Minimize, Maximize, and Move handles.');

// 4. Validate in-app ResizeHandle component
const resizePath = path.join(rootDir, 'src', 'components', 'ResizeHandle.tsx');
assert.ok(fs.existsSync(resizePath), 'src/components/ResizeHandle.tsx must exist');
const resizeContent = fs.readFileSync(resizePath, 'utf8');

assert.ok(resizeContent.includes('setWindowBounds'), 'ResizeHandle must adjust window bounds');
assert.ok(resizeContent.includes('se-resize'), 'ResizeHandle must use se-resize cursor');

console.log('✔ Test 4 Passed: ResizeHandle provides in-app window resize manipulation.');

// 5. Validate window drag & pointer styling in injectGlobalWebStyles.ts
const stylesPath = path.join(rootDir, 'src', 'theme', 'injectGlobalWebStyles.ts');
const stylesContent = fs.readFileSync(stylesPath, 'utf8');

assert.ok(
  stylesContent.includes('-webkit-app-region: drag'),
  'injectGlobalWebStyles.ts must declare drag region for frameless window movement'
);
assert.ok(
  stylesContent.includes('-webkit-app-region: no-drag'),
  'injectGlobalWebStyles.ts must declare no-drag region for buttons and inputs'
);
assert.ok(
  stylesContent.includes('cursor: pointer !important'),
  'injectGlobalWebStyles.ts must enforce cursor: pointer !important for interactive elements'
);
assert.ok(
  stylesContent.includes('[data-resize-handle="true"]'),
  'injectGlobalWebStyles.ts must style data-resize-handle'
);

console.log('✔ Test 5 Passed: Global styles & preload enforce drag regions, no-drag buttons, and pointer cursor.\n');

console.log('All Electron Frameless Window & In-App Manipulation Controls tests passed successfully!\n');
