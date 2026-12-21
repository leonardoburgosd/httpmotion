const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');

const { isUpdateAvailable } = require('./updater-lib.cjs');

app.setAppUserModelId('com.httpmotion.app');

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  let runningApi = null;
  let mainWindow = null;
  let updateTimer = null;

  // ------------------------------------------------------------ updater state

  const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
  const SHA256_PATTERN = /^[0-9a-f]{64}$/;
  const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;
  const UPDATE_BASE = 'https://raw.githubusercontent.com/leonardoburgosd/httpmotion/';
  const UPDATE_MANIFEST_URL = `${UPDATE_BASE}main/updates/latest.json`;
  const UPDATE_FILES_URL = `${UPDATE_BASE}main/updates/files/`;
  const UPDATE_ALLOWED_FILES = [
    'main.cjs',
    'preload.cjs',
    'updater-lib.cjs',
    'api.cjs',
    'build-info.json',
  ];
  const UPDATE_LIMITS = {
    maxFiles: 400,
    maxFileBytes: 10 * 1024 * 1024,
    maxTotalBytes: 20 * 1024 * 1024,
    maxNotes: 200,
  };

  const INITIAL_UPDATE_STATE = {
    phase: 'idle',
    available: null,
    progress: null,
    error: null,
  };

  let updateState = INITIAL_UPDATE_STATE;
  let updateManifest = null;
  let updateBusy = false;
  let checkInFlight = null;
  let recoveryDone = false;

  const validUpdateUrl = (url) => {
    if (typeof url !== 'string' || /\s/.test(url)) return false;
    if (!url.startsWith(UPDATE_BASE)) return false;
    const rest = url.slice(UPDATE_BASE.length);
    return rest.startsWith('main/') || /^[0-9a-f]{40}\//.test(rest);
  };

  const isAllowedUpdatePath = (filePath) => {
    if (typeof filePath !== 'string' || filePath === '') return false;
    if (filePath.includes('\0') || filePath.includes('\\') || filePath.includes('..')) return false;
    if (filePath.startsWith('/')) return false;
    if (UPDATE_ALLOWED_FILES.includes(filePath)) return true;
    if (!filePath.startsWith('web/')) return false;
    const rest = filePath.slice(4);
    if (rest === '') return false;
    return rest.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
  };

  const parseManifest = (value) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
    if (value.schema !== 1) return null;
    if (typeof value.commit !== 'string' || !COMMIT_PATTERN.test(value.commit)) return null;
    if (typeof value.version !== 'string' || !VERSION_PATTERN.test(value.version)) return null;
    if (typeof value.publishedAt !== 'string' || Number.isNaN(new Date(value.publishedAt).getTime())) {
      return null;
    }
    if (typeof value.notes !== 'string' || value.notes.length > UPDATE_LIMITS.maxNotes) return null;
    if (!Array.isArray(value.files)) return null;
    if (value.files.length < 1 || value.files.length > UPDATE_LIMITS.maxFiles) return null;

    const files = [];
    const seen = new Set();
    let totalBytes = 0;

    for (const entry of value.files) {
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return null;
      if (typeof entry.path !== 'string' || !isAllowedUpdatePath(entry.path)) return null;
      if (seen.has(entry.path)) return null;
      if (typeof entry.sha256 !== 'string' || !SHA256_PATTERN.test(entry.sha256)) return null;
      if (typeof entry.size !== 'number' || !Number.isInteger(entry.size) || entry.size < 0) {
        return null;
      }
      if (entry.size > UPDATE_LIMITS.maxFileBytes) return null;
      totalBytes += entry.size;
      if (totalBytes > UPDATE_LIMITS.maxTotalBytes) return null;
      seen.add(entry.path);
      files.push({ path: entry.path, sha256: entry.sha256, size: entry.size });
    }

    return {
      schema: 1,
      commit: value.commit,
      version: value.version,
      publishedAt: value.publishedAt,
      notes: value.notes,
      files,
    };
  };

  const availableFrom = (manifest) => ({
    commit: manifest.commit,
    version: manifest.version,
    notes: manifest.notes,
  });

  const sha256Hex = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

  const hashFile = async (filePath) => {
    try {
      return sha256Hex(await fsp.readFile(filePath));
    } catch {
      return null;
    }
  };

  const publishUpdateState = (next) => {
    updateState = next;
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send('update:state-changed', updateState);
    }
  };

  const fetchWithTimeout = async (url, timeoutMs) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal, cache: 'no-store', redirect: 'follow' });
    } finally {
      clearTimeout(timer);
    }
  };

  const encodeUpdatePath = (filePath) =>
    filePath
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');

  const readInstalledBuildInfo = async () => {
    try {
      const raw = await fsp.readFile(path.join(app.getAppPath(), 'build-info.json'), 'utf8');
      const parsed = JSON.parse(raw);
      if (
        parsed !== null &&
        typeof parsed === 'object' &&
        typeof parsed.version === 'string' &&
        typeof parsed.commit === 'string'
      ) {
        return parsed;
      }
    } catch {
      // build-info ausente o corrupto: se trata como commit desconocido.
    }
    return { version: 'desconocido', commit: 'desconocido' };
  };

  const listFilesRecursive = async (dir, base = dir) => {
    const result = [];
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return result;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        result.push(...(await listFilesRecursive(full, base)));
      } else if (entry.isFile()) {
        result.push(path.relative(base, full).split(path.sep).join('/'));
      }
    }
    return result;
  };

  const checkForUpdate = async () => {
    if (!app.isPackaged) return updateState;
    if (
      updateBusy ||
      updateState.phase === 'downloading' ||
      updateState.phase === 'applying'
    ) {
      return updateState;
    }
    if (checkInFlight) return checkInFlight;
    if (!validUpdateUrl(UPDATE_MANIFEST_URL)) return updateState;

    checkInFlight = (async () => {
      try {
        const response = await fetchWithTimeout(UPDATE_MANIFEST_URL, 15000);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const manifest = parseManifest(await response.json());
        if (!manifest) throw new Error('Manifiesto inválido');
        const installed = await readInstalledBuildInfo();
        const localHashes = {};
        for (const file of manifest.files) {
          if (file.path === 'build-info.json') continue;
          localHashes[file.path] = await hashFile(
            path.join(app.getAppPath(), ...file.path.split('/')),
          );
        }

        if (
          !isUpdateAvailable({
            manifest,
            installedVersion: installed.version,
            localHashes,
          })
        ) {
          updateManifest = null;
          publishUpdateState({ ...INITIAL_UPDATE_STATE });
        } else {
          updateManifest = manifest;
          publishUpdateState({
            phase: 'available',
            available: availableFrom(manifest),
            progress: null,
            error: null,
          });
        }
      } catch {
        updateManifest = null;
        publishUpdateState({ ...INITIAL_UPDATE_STATE });
      }
      return updateState;
    })();

    try {
      return await checkInFlight;
    } finally {
      checkInFlight = null;
    }
  };

  const rollbackFiles = async (appDir, backupDir, backedUp, added) => {
    for (const rel of added) {
      try {
        await fsp.rm(path.join(appDir, rel), { force: true });
      } catch {
        // Mejor esfuerzo.
      }
    }
    for (const rel of backedUp) {
      try {
        const destination = path.join(appDir, rel);
        await fsp.mkdir(path.dirname(destination), { recursive: true });
        await fsp.copyFile(path.join(backupDir, rel), destination);
      } catch {
        // Mejor esfuerzo.
      }
    }
  };

  const applyDownloadedFiles = async (manifest, tempDir, toDownload, appDir, backupDir) => {
    const manifestPaths = new Set(manifest.files.map((file) => file.path));
    const changed = toDownload.map((file) => file.path);
    const obsolete = [];
    for (const rel of await listFilesRecursive(path.join(appDir, 'web'))) {
      const candidate = `web/${rel}`;
      if (!manifestPaths.has(candidate)) obsolete.push(candidate);
    }

    const backedUp = [];
    const added = [];
    await fsp.mkdir(backupDir, { recursive: true });

    for (const rel of [...changed, ...obsolete]) {
      const target = path.join(appDir, rel);
      let exists = true;
      try {
        await fsp.access(target);
      } catch {
        exists = false;
      }
      if (exists) {
        const backupTarget = path.join(backupDir, rel);
        await fsp.mkdir(path.dirname(backupTarget), { recursive: true });
        await fsp.copyFile(target, backupTarget);
        backedUp.push(rel);
      } else if (changed.includes(rel)) {
        added.push(rel);
      }
    }

    for (const rel of changed) {
      if (rel === 'build-info.json') continue;
      const target = path.join(appDir, rel);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.copyFile(path.join(tempDir, rel), target);
    }

    for (const rel of obsolete) {
      await fsp.rm(path.join(appDir, rel), { force: true });
    }

    const info = {
      version: manifest.version,
      commit: manifest.commit,
      builtAt: new Date().toISOString(),
    };
    await fsp.writeFile(
      path.join(appDir, 'build-info.json'),
      `${JSON.stringify(info, null, 2)}\n`,
      'utf8',
    );

    return { backedUp, added };
  };

  const recoverPendingUpdates = async () => {
    if (recoveryDone) return;
    recoveryDone = true;
    const tmp = os.tmpdir();
    let entries = [];
    try {
      entries = await fsp.readdir(tmp);
    } catch {
      return;
    }
    const appDir = app.getAppPath();

    for (const name of entries) {
      if (!name.startsWith('httpmotion-update-') || !name.endsWith('-backup')) continue;
      const dir = path.join(tmp, name);
      for (const rel of await listFilesRecursive(dir)) {
        try {
          const destination = path.join(appDir, rel);
          await fsp.mkdir(path.dirname(destination), { recursive: true });
          await fsp.copyFile(path.join(dir, rel), destination);
        } catch {
          // Mejor esfuerzo.
        }
      }
      await fsp.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }

    for (const name of entries) {
      if (!name.startsWith('httpmotion-update-') || name.endsWith('-backup')) continue;
      await fsp.rm(path.join(tmp, name), { recursive: true, force: true }).catch(() => undefined);
    }
  };

  const installUpdate = async () => {
    if (!app.isPackaged) {
      return { ok: false, error: 'Las actualizaciones solo están disponibles en la app instalada.' };
    }
    if (updateBusy) {
      return { ok: false, error: 'La actualización ya está en curso.' };
    }

    let manifest = updateManifest;
    if (!manifest) {
      await checkForUpdate();
      manifest = updateManifest;
    }
    if (!manifest) {
      const message = 'No se pudo comprobar la actualización.';
      publishUpdateState({ ...updateState, phase: 'error', progress: null, error: message });
      return { ok: false, error: message };
    }

    updateBusy = true;
    const available = availableFrom(manifest);
    const appDir = app.getAppPath();
    const id = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    const tempDir = path.join(os.tmpdir(), `httpmotion-update-${id}`);
    const backupDir = path.join(os.tmpdir(), `httpmotion-update-${id}-backup`);
    let backupInfo = { backedUp: [], added: [] };

    try {
      const localHashes = {};
      for (const file of manifest.files) {
        localHashes[file.path] = await hashFile(path.join(appDir, file.path));
      }
      const toDownload = manifest.files.filter(
        (file) => localHashes[file.path] !== file.sha256,
      );

      publishUpdateState({
        phase: 'downloading',
        available,
        progress: { done: 0, total: toDownload.length },
        error: null,
      });

      await fsp.mkdir(tempDir, { recursive: true });
      const deadline = Date.now() + 60000;
      let done = 0;

      for (const file of toDownload) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          const error = new Error('Timeout de descarga');
          error.code = 'NETWORK';
          throw error;
        }
        let response;
        try {
          response = await fetchWithTimeout(
            UPDATE_FILES_URL + encodeUpdatePath(file.path),
            Math.min(15000, remaining),
          );
        } catch {
          const error = new Error('Error de red');
          error.code = 'NETWORK';
          throw error;
        }
        if (!response.ok) {
          const error = new Error(`HTTP ${response.status}`);
          error.code = 'NETWORK';
          throw error;
        }
        let buffer;
        try {
          buffer = Buffer.from(await response.arrayBuffer());
        } catch {
          const error = new Error('Error de red');
          error.code = 'NETWORK';
          throw error;
        }
        if (buffer.length !== file.size || sha256Hex(buffer) !== file.sha256) {
          const error = new Error('Archivo dañado');
          error.code = 'DAMAGED';
          throw error;
        }
        const destination = path.join(tempDir, file.path);
        await fsp.mkdir(path.dirname(destination), { recursive: true });
        await fsp.writeFile(destination, buffer);
        done += 1;
        publishUpdateState({
          phase: 'downloading',
          available,
          progress: { done, total: toDownload.length },
          error: null,
        });
      }

      publishUpdateState({ phase: 'applying', available, progress: null, error: null });

      try {
        backupInfo = await applyDownloadedFiles(manifest, tempDir, toDownload, appDir, backupDir);
      } catch {
        await rollbackFiles(appDir, backupDir, backupInfo.backedUp, backupInfo.added);
        const error = new Error('Error de escritura');
        error.code = 'WRITE';
        throw error;
      }

      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
      await fsp.rm(backupDir, { recursive: true, force: true }).catch(() => undefined);
      updateManifest = null;
      updateBusy = false;
      publishUpdateState({ phase: 'installed', available, progress: null, error: null });
      return { ok: true };
    } catch (error) {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
      await rollbackFiles(appDir, backupDir, backupInfo.backedUp, backupInfo.added);
      await fsp.rm(backupDir, { recursive: true, force: true }).catch(() => undefined);

      const message =
        error?.code === 'DAMAGED'
          ? 'El archivo descargado está dañado. Inténtalo de nuevo.'
          : error?.code === 'WRITE'
            ? 'No se pudo escribir en la carpeta de la app. Reinstala HttpMotion.'
            : 'No se pudo comprobar la actualización.';
      updateBusy = false;
      publishUpdateState({
        phase: 'error',
        available: updateState.available ?? available,
        progress: null,
        error: message,
      });
      return { ok: false, error: message };
    }
  };

  // -------------------------------------------------------------- ventana

  const windowFromEvent = (event) => BrowserWindow.fromWebContents(event.sender);

  const sendWindowState = (win) => {
    if (win.isDestroyed()) return;
    win.webContents.send('window:state-changed', {
      maximized: win.isMaximized(),
      fullscreen: win.isFullScreen(),
      focused: win.isFocused(),
    });
  };

  const registerWindowIpc = () => {
    ipcMain.on('window:minimize', (event) => {
      windowFromEvent(event)?.minimize();
    });
    ipcMain.on('window:toggle-maximize', (event) => {
      const win = windowFromEvent(event);
      if (!win) return;
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    });
    ipcMain.on('window:close', (event) => {
      windowFromEvent(event)?.close();
    });
    ipcMain.handle('window:is-maximized', (event) => windowFromEvent(event)?.isMaximized() ?? false);

    ipcMain.handle('update:get-state', () => updateState);
    ipcMain.handle('update:check', () => checkForUpdate());
    ipcMain.handle('update:install', async () => {
      const result = await installUpdate();
      if (result.ok) {
        setTimeout(() => {
          const finish = () => {
            app.relaunch();
            app.quit();
          };
          if (runningApi) {
            const current = runningApi;
            runningApi = null;
            current.close().catch(() => undefined).finally(finish);
          } else {
            finish();
          }
        }, 600);
      }
      return result;
    });
  };

  const openWindow = (url) => {
    mainWindow = new BrowserWindow({
      width: 1380,
      height: 900,
      minWidth: 980,
      minHeight: 640,
      title: 'HttpMotion',
      icon: path.join(__dirname, 'assets', 'icon.png'),
      frame: false,
      // Ventana transparente para que las esquinas redondeadas de la web muestren el escritorio.
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: true,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        additionalArguments: app.isPackaged ? ['--httpmotion-updates=1'] : [],
      },
    });

    mainWindow.once('ready-to-show', () => mainWindow.show());

    for (const eventName of [
      'maximize',
      'unmaximize',
      'enter-full-screen',
      'leave-full-screen',
      'focus',
      'blur',
    ]) {
      mainWindow.on(eventName, () => sendWindowState(mainWindow));
    }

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
  };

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

    if (app.isPackaged) await recoverPendingUpdates();
    registerWindowIpc();

    try {
      const { startApi } = require(path.join(__dirname, 'api.cjs'));
      runningApi = await startApi({ port: 0 });
      openWindow(runningApi.url);

      if (app.isPackaged) {
        void checkForUpdate();
        updateTimer = setInterval(() => void checkForUpdate(), 30 * 60 * 1000);
        if (typeof updateTimer.unref === 'function') updateTimer.unref();
      }
    } catch (error) {
      console.error(error);
      dialog.showErrorBox(
        'HttpMotion no pudo arrancar',
        error?.stack ? error.stack : String(error),
      );
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    if (updateTimer) {
      clearInterval(updateTimer);
      updateTimer = null;
    }
    if (runningApi) {
      runningApi.close().catch(() => undefined);
      runningApi = null;
    }
  });
}
