const path = require('node:path');

const { app, BrowserWindow, Menu, dialog, shell } = require('electron');

app.setAppUserModelId('com.httpmotion.app');

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  let runningApi = null;
  let mainWindow = null;

  function openWindow(url) {
    mainWindow = new BrowserWindow({
      width: 1380,
      height: 900,
      minWidth: 980,
      minHeight: 640,
      title: 'HttpMotion',
      backgroundColor: '#0f1216',
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    mainWindow.once('ready-to-show', () => mainWindow.show());

    mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
      if (/^https?:/i.test(target)) void shell.openExternal(target);
      return { action: 'deny' };
    });

    mainWindow.webContents.on('will-navigate', (event, target) => {
      if (!target.startsWith(url)) {
        event.preventDefault();
        if (/^https?:/i.test(target)) void shell.openExternal(target);
      }
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    void mainWindow.loadURL(url);
  }

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    // The API keeps collections, projects and the AI key in the per-user app data folder.
    process.env.HTTPMOTION_DATA_DIR = path.join(app.getPath('userData'), 'data');
    process.env.HTTPMOTION_WEB_DIR = path.join(__dirname, 'web');

    try {
      const { startApi } = require(path.join(__dirname, 'api.cjs'));
      runningApi = await startApi({ port: 0 });
      openWindow(runningApi.url);
    } catch (error) {
      console.error(error);
      dialog.showErrorBox(
        'HttpMotion no pudo arrancar',
        error && error.stack ? error.stack : String(error),
      );
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    if (runningApi) {
      runningApi.close().catch(() => undefined);
      runningApi = null;
    }
  });
}
