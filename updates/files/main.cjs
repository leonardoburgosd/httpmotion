const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { app, BrowserWindow, Menu, clipboard, ipcMain, shell } = require('electron');

const { isUpdateAvailable } = require('./web/updater-lib.cjs');

const bootstrapped = process.env.HTTPMOTION_BOOTSTRAPPED === '1';
const appRoot = process.env.HTTPMOTION_APP_ROOT || app.getAppPath();
const runtimeDir = process.env.HTTPMOTION_RUNTIME_DIR || app.getAppPath();

const isLinuxVirtualMachine = () => {
  if (process.platform !== 'linux') return false;
  try {
    const files = [
      '/sys/class/dmi/id/product_name',
      '/sys/class/dmi/id/sys_vendor',
      '/sys/class/dmi/id/board_vendor',
    ];
    const text = files
      .map((file) => {
        try {
          return fs.readFileSync(file, 'utf8');
        } catch {
          return '';
        }
      })
      .join(' ');
    return /vmware|virtualbox|innotek|qemu|kvm|xen|parallels|bochs|bhyve|virtual machine/i.test(text);
  } catch {
    return false;
  }
};

// En una máquina virtual Linux sin aceleración 3D, Electron puede no mostrar la ventana.
// Se usa render por software y X11 (XWayland) cuando está disponible.
if (isLinuxVirtualMachine()) {
  app.disableHardwareAcceleration();
  if (process.env.WAYLAND_DISPLAY && process.env.DISPLAY) {
    app.commandLine.appendSwitch('ozone-platform', 'x11');
  }
}

app.setAppUserModelId('com.httpmotion.app');

const gotLock = bootstrapped ? true : app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  let runningApi = null;
  let mainWindow = null;
  let reportWindow = null;
  let updateTimer = null;
  let apiModule = null;
  let reportInitialFailureId = null;
  let reportWarning = null;
  let fatalHandling = false;

  // ------------------------------------------------------------ updater state

  const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
  const SHA256_PATTERN = /^[0-9a-f]{64}$/;
  const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;
  const UPDATE_BASE = 'https://raw.githubusercontent.com/leonardoburgosd/httpmotion/';
  const UPDATE_MANIFEST_URL = `${UPDATE_BASE}main/updates/latest.json`;
  const UPDATE_FILES_URL = `${UPDATE_BASE}main/updates/files/`;
  const UPDATE_ALLOWED_FILES = ['main.cjs', 'preload.cjs', 'api.cjs', 'build-info.json'];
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
      const raw = await fsp.readFile(path.join(runtimeDir, 'build-info.json'), 'utf8');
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

        if (
          !isUpdateAvailable({
            manifest,
            installedVersion: installed.version,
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
    const appDir = runtimeDir;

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
    const appDir = runtimeDir;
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

  // --------------------------------------------------------------- fallos

  const failuresFile = () => path.join(app.getPath('userData'), 'data', 'failures.json');

  const loadApiModule = () => {
    if (!apiModule) apiModule = require(path.join(runtimeDir, 'api.cjs'));
    return apiModule;
  };

  const readFailuresFallback = async () => {
    try {
      const parsed = JSON.parse(await fsp.readFile(failuresFile(), 'utf8'));
      if (!parsed || !Array.isArray(parsed.failures)) return [];
      return parsed.failures.filter((item) => item && typeof item.id === 'string');
    } catch {
      return [];
    }
  };

  const writeFailuresFallback = async (failures) => {
    await fsp.mkdir(path.dirname(failuresFile()), { recursive: true });
    await fsp.writeFile(
      failuresFile(),
      `${JSON.stringify({ failures }, null, 2)}\n`,
      'utf8',
    );
  };

  const recordDesktopFailure = async (input) => {
    try {
      const api = loadApiModule();
      if (typeof api.recordFailure === 'function') {
        const result = await api.recordFailure(input);
        reportWarning = result?.warning ?? null;
        return result?.failure ?? null;
      }
    } catch {
      // El servicio local no está disponible: se guarda directamente en disco.
    }

    try {
      const failures = await readFailuresFallback();
      const at = new Date().toISOString();
      const failure = {
        id: crypto.randomUUID(),
        sequence: failures.reduce((max, item) => Math.max(max, Number(item.sequence) || 0), 0) + 1,
        at,
        kind: input.kind,
        fatal: Boolean(input.fatal),
        message: String(input.message ?? '').slice(0, 1000),
        ...(input.stack !== undefined ? { stack: String(input.stack).slice(0, 20000) } : {}),
        ...(input.context !== undefined ? { context: String(input.context).slice(-8000) } : {}),
        count: 1,
        lastAt: at,
      };
      await writeFailuresFallback([failure, ...failures].slice(0, 20));
      reportWarning = null;
      return failure;
    } catch {
      reportWarning = 'No se pudo guardar el fallo en el disco.';
      return null;
    }
  };

  const readReportContext = async () => {
    let failures = [];
    let build = { version: 'desconocido', commit: 'desconocido' };
    let usedApi = false;
    try {
      const api = loadApiModule();
      if (typeof api.readFailures === 'function' && typeof api.readBuildInfo === 'function') {
        [failures, build] = await Promise.all([api.readFailures(), api.readBuildInfo()]);
        usedApi = true;
      }
    } catch {
      usedApi = false;
    }
    if (!usedApi) {
      failures = await readFailuresFallback();
      try {
        const parsed = JSON.parse(
          await fsp.readFile(path.join(runtimeDir, 'build-info.json'), 'utf8'),
        );
        if (parsed && typeof parsed.version === 'string' && typeof parsed.commit === 'string') {
          build = { version: parsed.version, commit: parsed.commit };
        }
      } catch {
        // build-info ausente o corrupto.
      }
    }
    return {
      failures,
      build,
      platform: process.platform,
      initialFailureId: reportInitialFailureId,
      autoOpen: true,
      ...(reportWarning ? { warning: reportWarning } : {}),
    };
  };

  const clearReportFailures = async () => {
    reportWarning = null;
    try {
      const api = loadApiModule();
      if (typeof api.clearFailures === 'function') {
        await api.clearFailures();
        return;
      }
    } catch {
      // Sin servicio local se limpia el archivo directamente.
    }
    await writeFailuresFallback([]).catch(() => undefined);
  };

  const isSafeExternalUrl = (url) => typeof url === 'string' && /^https?:\/\//i.test(url);

  const openExternalSafe = async (url) => {
    if (!isSafeExternalUrl(url)) return false;
    try {
      await shell.openExternal(url);
      return true;
    } catch {
      return false;
    }
  };

  const REPORT_ISSUE_PREFIX = 'https://github.com/leonardoburgosd/httpmotion/issues/new?';

  const openReportExternal = async (url) => {
    if (typeof url !== 'string' || !url.startsWith(REPORT_ISSUE_PREFIX)) return false;
    try {
      await shell.openExternal(url);
      return true;
    } catch {
      return false;
    }
  };

  // En Linux/Wayland, Electron puede no emitir 'ready-to-show' en ventanas con show:false.
  // Se muestra la ventana con el primer evento disponible para evitar que quede oculta.
  const showWhenReady = (win, timeoutMs = 3000) => {
    let shown = false;
    const show = () => {
      if (shown || win.isDestroyed()) return;
      shown = true;
      win.show();
    };
    win.once('ready-to-show', show);
    if (process.platform === 'linux') {
      win.webContents.once('did-finish-load', show);
      win.webContents.once('did-fail-load', show);
      const timer = setTimeout(show, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      win.once('closed', () => clearTimeout(timer));
    }
    return show;
  };

  const openReportWindow = (failureId = null) => {
    if (failureId) reportInitialFailureId = failureId;

    if (reportWindow && !reportWindow.isDestroyed()) {
      reportWindow.show();
      reportWindow.focus();
      reportWindow.webContents.reload();
      return reportWindow;
    }

    reportWindow = new BrowserWindow({
      width: 720,
      height: 760,
      minWidth: 520,
      minHeight: 560,
      title: 'Reportar un problema',
      icon: path.join(appRoot, 'assets', 'icon.png'),
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(runtimeDir, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        additionalArguments: ['--httpmotion-report=1'],
      },
    });

    reportWindow.setMenuBarVisibility(false);
    showWhenReady(reportWindow);

    reportWindow.webContents.setWindowOpenHandler(({ url: target }) => {
      if (isSafeExternalUrl(target)) void shell.openExternal(target);
      return { action: 'deny' };
    });

    reportWindow.webContents.on('will-navigate', (event, target) => {
      if (!target.startsWith('file://')) {
        event.preventDefault();
        if (isSafeExternalUrl(target)) void shell.openExternal(target);
      }
    });

    reportWindow.on('closed', () => {
      reportWindow = null;
      reportInitialFailureId = null;
    });

    void reportWindow
      .loadFile(path.join(runtimeDir, 'web', 'report.html'))
      .catch((error) => console.error(error));
    return reportWindow;
  };

  const handleFatalFailure = async (input) => {
    if (fatalHandling) {
      openReportWindow(reportInitialFailureId);
      return;
    }
    fatalHandling = true;
    try {
      const failure = await recordDesktopFailure(input);
      openReportWindow(failure?.id ?? null);
    } catch {
      openReportWindow(null);
    } finally {
      fatalHandling = false;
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

    ipcMain.handle('shell:open-external', (_event, url) => openExternalSafe(url));
    ipcMain.handle('report:get-context', () => readReportContext());
    ipcMain.handle('report:open-external', (_event, url) => openReportExternal(url));
    ipcMain.handle('report:copy-text', (_event, text) => {
      if (typeof text !== 'string') return false;
      try {
        clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    });
    ipcMain.handle('report:clear-failures', async () => {
      await clearReportFailures();
      return readReportContext();
    });
    ipcMain.on('report:discard', (event) => {
      const win = windowFromEvent(event);
      if (win && win === reportWindow) win.close();
    });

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
    // En Windows/macOS la ventana es transparente para mostrar las esquinas redondeadas.
    // En Linux se usa opaca porque la transparencia falla sin compositor o aceleración 3D.
    const useTransparentWindow = process.platform !== 'linux';
    mainWindow = new BrowserWindow({
      width: 1380,
      height: 900,
      minWidth: 980,
      minHeight: 640,
      title: 'HttpMotion',
      icon: path.join(appRoot, 'assets', 'icon.png'),
      frame: false,
      transparent: useTransparentWindow,
      backgroundColor: useTransparentWindow ? '#00000000' : '#222222',
      hasShadow: false,
      resizable: true,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        preload: path.join(runtimeDir, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        additionalArguments: app.isPackaged ? ['--httpmotion-updates=1'] : [],
      },
    });

    showWhenReady(mainWindow);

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

    mainWindow.webContents.on('render-process-gone', (_event, details) => {
      void handleFatalFailure({
        kind: 'renderer',
        fatal: true,
        message: `La ventana principal se cerró inesperadamente (${details?.reason ?? 'desconocido'}).`,
        context: `exitCode=${details?.exitCode ?? 'desconocido'}`,
      });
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
    process.env.HTTPMOTION_WEB_DIR = path.join(runtimeDir, 'web');

    if (app.isPackaged) await recoverPendingUpdates();
    registerWindowIpc();

    try {
      const { startApi } = loadApiModule();
      runningApi = await startApi({ port: 0 });
      openWindow(runningApi.url);

      if (app.isPackaged) {
        void checkForUpdate();
        updateTimer = setInterval(() => void checkForUpdate(), 30 * 60 * 1000);
        if (typeof updateTimer.unref === 'function') updateTimer.unref();
      }
    } catch (error) {
      console.error(error);
      await handleFatalFailure({
        kind: 'startup',
        fatal: true,
        message: 'No se pudo iniciar el servicio local.',
        stack: error?.stack ? error.stack : String(error),
        context: 'Arranque de HttpMotion',
      });
    }
  });

  process.on('uncaughtException', (error) => {
    console.error(error);
    void handleFatalFailure({
      kind: 'main',
      fatal: true,
      message: error?.message ? error.message : String(error),
      ...(error?.stack ? { stack: error.stack } : {}),
      context: 'Proceso principal',
    });
  });

  process.on('unhandledRejection', (reason) => {
    console.error(reason);
    const error = reason instanceof Error ? reason : null;
    void handleFatalFailure({
      kind: 'main',
      fatal: true,
      message: error?.message ? error.message : String(reason),
      ...(error?.stack ? { stack: error.stack } : {}),
      context: 'Proceso principal',
    });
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
