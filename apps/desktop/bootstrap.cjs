const fsp = require('node:fs/promises');
const path = require('node:path');

const { app, dialog } = require('electron');

const { RUNTIME_FILES, runtimeDirFor, shouldSeedRuntime } = require('./runtime-lib.cjs');
const { prepareLinuxVirtualMachine } = require('./linux-vm.cjs');

// Debe ejecutarse antes de app.whenReady().
prepareLinuxVirtualMachine(app);

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app
    .whenReady()
    .then(() => boot())
    .catch(async (error) => {
      console.error('HttpMotion bootstrap:', error);
      const appRoot = app.getAppPath();
      try {
        startFrom(appRoot);
      } catch (fallbackError) {
        dialog.showErrorBox(
          'HttpMotion no pudo arrancar',
          fallbackError?.stack ? fallbackError.stack : String(fallbackError),
        );
        app.quit();
      }
    });
}

function startFrom(runtimeDir) {
  process.env.HTTPMOTION_BOOTSTRAPPED = '1';
  process.env.HTTPMOTION_APP_ROOT = app.getAppPath();
  process.env.HTTPMOTION_RUNTIME_DIR = runtimeDir;
  require(path.join(runtimeDir, 'main.cjs'));
}

async function pathExists(target) {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}

async function readBuildInfo(dir) {
  try {
    const parsed = JSON.parse(await fsp.readFile(path.join(dir, 'build-info.json'), 'utf8'));
    if (
      parsed !== null &&
      typeof parsed === 'object' &&
      typeof parsed.version === 'string' &&
      typeof parsed.commit === 'string'
    ) {
      return parsed;
    }
  } catch {
    // build-info ausente o corrupto: el runtime se trata como no inicializado.
  }
  return null;
}

async function copyTree(source, destination) {
  await fsp.mkdir(destination, { recursive: true });
  let entries = [];
  try {
    entries = await fsp.readdir(source, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      await copyTree(from, to);
    } else if (entry.isFile()) {
      await fsp.copyFile(from, to);
    }
  }
}

async function cleanupStaging(userDataDir) {
  let entries = [];
  try {
    entries = await fsp.readdir(userDataDir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (name.startsWith('runtime.tmp-')) {
      await fsp.rm(path.join(userDataDir, name), { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

async function seedRuntime(appRoot, runtimeDir, userDataDir) {
  const staging = path.join(userDataDir, `runtime.tmp-${process.pid}`);
  await fsp.rm(staging, { recursive: true, force: true });
  await fsp.mkdir(staging, { recursive: true });

  for (const file of RUNTIME_FILES) {
    await fsp.copyFile(path.join(appRoot, file), path.join(staging, file));
  }
  await copyTree(path.join(appRoot, 'web'), path.join(staging, 'web'));

  if (!(await pathExists(path.join(staging, 'main.cjs')))) {
    throw new Error('La compilación instalada no contiene main.cjs.');
  }

  await fsp.rm(runtimeDir, { recursive: true, force: true });
  await fsp.rename(staging, runtimeDir);
}

async function boot() {
  const appRoot = app.getAppPath();
  if (!app.isPackaged) {
    startFrom(appRoot);
    return;
  }

  const userDataDir = app.getPath('userData');
  const runtimeDir = runtimeDirFor(userDataDir);
  await cleanupStaging(userDataDir);

  const runtimeReady =
    (await pathExists(path.join(runtimeDir, 'main.cjs'))) &&
    (await pathExists(path.join(runtimeDir, 'web', 'index.html')));

  let needsSeed = !runtimeReady;
  if (!needsSeed) {
    const [bundledInfo, runtimeInfo] = await Promise.all([
      readBuildInfo(appRoot),
      readBuildInfo(runtimeDir),
    ]);
    needsSeed = shouldSeedRuntime({ bundledInfo, runtimeInfo, runtimeReady });
  }

  if (needsSeed) {
    await seedRuntime(appRoot, runtimeDir, userDataDir);
  }

  startFrom(runtimeDir);
}
