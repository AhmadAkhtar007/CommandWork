import { dictation } from './dictation/index.mjs';
import { BrowserWindow, WebContentsView, app, dialog, ipcMain, powerSaveBlocker, shell } from 'electron';
import { getSettings, isBlocked, saveSettings } from './app-settings.mjs';
import { usageStats } from './usage-log.mjs';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

// CommandWork's own version. app.getVersion() gives Electron's when the app starts from a script, as it does here.
const APP_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
import { accountUsage, commandCodeAccount, manageConnectors, manageSkills } from './connectors.mjs';
import { listApprovals, revokeApproval } from './approvals.mjs';
import { defaultWorkspacePath } from './work-projects.mjs';
import { createDesktopUse } from './desktop-use/index.mjs';
import { createChatRouter } from './chat-router.mjs';

import { mkdir } from 'node:fs/promises';
import { createResearchBrowser } from './research-browser.mjs';
import { createBroker } from './broker.mjs';
import { createPdfPrinter } from './office/print-pdf.mjs';
import { installSkills } from './office/index.mjs';
import { findSession } from './acp.mjs';
import { handleAttachments, handleFiles } from './workspace-files.mjs';
const browserPort = 40000 + Math.floor(Math.random() * 15000);
app.commandLine.appendSwitch('remote-debugging-port', String(browserPort));
app.commandLine.appendSwitch('remote-debugging-address', '127.0.0.1');
// Windows shows notifications only for an app with an identity.
// Names the app in Windows notifications. Only in the installed app: in development Windows would take the
// taskbar icon for this identity from electron.exe and show Electron's icon instead of ours.
if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId('com.commandwork.app');
let window;
let controller;
let powerSaveId = null;

ipcMain.handle('commandwork:power-save', (_event, active) => {
  if (active) {
    if (powerSaveId === null || !powerSaveBlocker.isStarted(powerSaveId)) {
      powerSaveId = powerSaveBlocker.start('prevent-app-suspension');
    }
  } else if (powerSaveId !== null && powerSaveBlocker.isStarted(powerSaveId)) {
    powerSaveBlocker.stop(powerSaveId);
    powerSaveId = null;
  }
});

async function createWindow() {
  window = new BrowserWindow({
    title: 'CommandWork',
    width: 1180,
    height: 760,
    minWidth: 860,
    minHeight: 560,
    center: true,
    backgroundColor: '#020202',
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'win32' ? 'hidden' : 'hiddenInset',
    ...(process.platform === 'win32' ? {
      titleBarOverlay: { color: '#090909', symbolColor: '#a8a8a8', height: 44 },
    } : {}),
    trafficLightPosition: { x: 16, y: 16 },
    icon: fileURLToPath(new URL('./icon.png', import.meta.url)),
    webPreferences: {
      preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });


  const desktop = createDesktopUse({ blocked: window => isBlocked(window) });
  let broker;
  const browser = createResearchBrowser({
    window,
    createView: options => new WebContentsView(options),
    openExternal: url => shell.openExternal(url),
    browserPort,
    brokerUrl: () => broker.url,
    scripts: {
      browser: fileURLToPath(new URL('./browser-mcp.mjs', import.meta.url)),
      desktop: fileURLToPath(new URL('./desktop-use/mcp.mjs', import.meta.url)),
      files: fileURLToPath(new URL('./office/mcp.mjs', import.meta.url)),
    },
  });
  const print = createPdfPrinter(BrowserWindow);
  /** The open chat a broker request came from. */
  const chatOf = owner => {
    const session = findSession(...JSON.parse(owner));
    if (!session) throw new Error('This chat is not open.');
    return session;
  };
  broker = await createBroker({ browser, desktop, getSettings,
    printPdf: (owner, input) => chatOf(owner).writeFile(String(input?.pdf), () => print(input)),
    requestAccess: (owner, input) => chatOf(owner).requestAccess(input) });
  /** Only CommandWork's own window, never a page inside it, may call the app. */
  const ownWindow = event => event.sender === window?.webContents && event.senderFrame === event.sender.mainFrame;

  ipcMain.handle('commandwork:browser', (event, body) => {
    if (!ownWindow(event)) throw new Error('Invalid window');
    return browser.handle(body);
  });
  ipcMain.handle('commandwork:files', (event, payload) => {
    if (!ownWindow(event)) throw new Error('Invalid window');
    return handleFiles(payload, { controller, window, dialog, shell, app });
  });
  controller = createChatRouter({
    mcpServers: browser.bindBrowser,
    select: browser.showSession,
    emit(event) {
      if (window && !window.isDestroyed()) window.webContents.send('commandwork:event', event);
    },
  });

  ipcMain.handle('commandwork:dispatch', (event, action, payload) => {
    if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame) {
      throw new Error('CommandWork requires its own workbench window.');
    }
    if (typeof action === 'string' && action.startsWith('connectors:')) return manageConnectors(action, payload);
    if (typeof action === 'string' && action.startsWith('skills:')) return manageSkills(action, payload);
    if (action === 'account:profile') return commandCodeAccount();
    if (action === 'account:usage') return accountUsage();
    if (action === 'approvals:list') return listApprovals();
    if (action === 'settings:get') return getSettings();
    if (action === 'settings:set') return saveSettings(payload);
    if (action === 'usage:stats') return usageStats();
    if (action === 'approvals:revoke') return revokeApproval(String(payload?.key ?? ''));
    if (action === 'app:info') return { version: APP_VERSION, chatsFolder: defaultWorkspacePath };
    if (action === 'app:openChatsFolder') return mkdir(defaultWorkspacePath, { recursive: true }).then(() => shell.openPath(defaultWorkspacePath)).then(() => undefined);
    return controller.dispatch(action, payload);
  });

  ipcMain.handle('commandwork:dictation', (event, action, language) => {
    if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame) throw new Error('Invalid window');
    return dictation(event.sender, action, language);
  });

  ipcMain.handle('commandwork:attachments', (event, action, payload) => {
    if (!ownWindow(event)) throw new Error('Invalid window');
    return handleAttachments(action, payload, { controller, window, dialog });
  });

  ipcMain.handle('commandwork:pick-folder', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Choose a workspace folder',
      properties: ['openDirectory'],
    });
    return result.canceled ? null : result.filePaths[0] ?? null;
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.once('ready-to-show', () => window?.show());
  window.once('closed', () => {
    broker.close();
    void desktop.close();
    browser.close();
    ipcMain.removeHandler('commandwork:browser');
    ipcMain.removeHandler('commandwork:files');
    ipcMain.removeHandler('commandwork:dispatch');
    ipcMain.removeHandler('commandwork:pick-folder');
    ipcMain.removeHandler('commandwork:attachments');
    ipcMain.removeHandler('commandwork:power-save');
    if (powerSaveId !== null && powerSaveBlocker.isStarted(powerSaveId)) {
      powerSaveBlocker.stop(powerSaveId);
      powerSaveId = null;
    }
    controller?.close();
    controller = undefined;
    window = undefined;
  });

  const devUrl = process.env.COMMANDWORK_DEV_URL;
  if (devUrl) await window.loadURL(devUrl);
  else await window.loadFile(fileURLToPath(new URL('../dist/index.html', import.meta.url)));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.focus();}});
app.whenReady().then(async () => {
  // The document skills ride along with the app; refresh them so they match the bundled officecli.
  try { installSkills(); } catch (error) { console.error('Could not install document skills:', error); }
  await createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => controller?.close());
