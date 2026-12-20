import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, copyFile, mkdir, readFile, readdir, rename, rm, stat, chmod, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
export const COMMIT_PATTERN = /^[0-9a-f]{40}$/;

export function isValidVersion(value) {
  return typeof value === 'string' && VERSION_PATTERN.test(value);
}

export function isValidCommit(value) {
  return value === 'desconocido' || (typeof value === 'string' && COMMIT_PATTERN.test(value));
}

export function artifactNames(version) {
  return {
    windows: `HttpMotion-Setup-${version}.exe`,
    appImage: `HttpMotion-${version}-x64.AppImage`,
    deb: `HttpMotion-${version}-amd64.deb`,
  };
}

export function expectedArtifacts(version) {
  const names = artifactNames(version);
  return [
    { name: names.windows, platform: 'windows', arch: 'x64' },
    { name: names.appImage, platform: 'linux', arch: 'x64' },
    { name: names.deb, platform: 'linux', arch: 'x64' },
  ];
}

export async function sha256File(filePath) {
  return await new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function pathExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Comprueba la compilación previa y los iconos antes de ejecutar electron-builder.
 * Lanza un error en español que nombra el archivo que falta.
 */
export async function validateInstallerInputs({ repoRoot, desktopDir }) {
  const required = [
    [
      path.join(repoRoot, 'apps', 'api', 'dist', 'desktop.js'),
      'Falta apps/api/dist/desktop.js. Ejecuta "rush build" antes de generar los instaladores.',
    ],
    [
      path.join(repoRoot, 'apps', 'web', 'dist', 'index.html'),
      'Falta apps/web/dist/index.html. Ejecuta "rush build" antes de generar los instaladores.',
    ],
    [
      path.join(desktopDir, 'assets', 'icon.png'),
      'Falta el icono apps/desktop/assets/icon.png. Genera los iconos desde apps/desktop/assets/icon-source.png.',
    ],
    [
      path.join(desktopDir, 'assets', 'icon.ico'),
      'Falta el icono apps/desktop/assets/icon.ico. Genera los iconos desde apps/desktop/assets/icon-source.png.',
    ],
    [
      path.join(repoRoot, 'apps', 'web', 'dist', 'icon.png'),
      'Falta el icono apps/web/dist/icon.png. Ejecuta "rush build" antes de generar los instaladores.',
    ],
  ];

  for (const [target, message] of required) {
    if (!(await pathExists(target))) throw new Error(message);
  }
}

export async function findBuiltArtifacts(releaseDir, platform, version) {
  const entries = await readdir(releaseDir, { withFileTypes: true }).catch(() => []);
  const files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
  const names = artifactNames(version);
  const result = {};

  const findExact = (expected) =>
    files.find((file) => file.toLowerCase() === expected.toLowerCase());

  if (platform === 'windows') {
    const candidate =
      findExact(names.windows) ??
      files.find(
        (file) => file.toLowerCase().endsWith('.exe') && file.toLowerCase().includes('setup'),
      );
    if (candidate) result.windows = path.join(releaseDir, candidate);
  } else if (platform === 'linux') {
    const appImage =
      findExact(names.appImage) ?? files.find((file) => file.toLowerCase().endsWith('.appimage'));
    const deb = findExact(names.deb) ?? files.find((file) => file.toLowerCase().endsWith('.deb'));
    if (appImage) result.appImage = path.join(releaseDir, appImage);
    if (deb) result.deb = path.join(releaseDir, deb);
  }

  return result;
}

/**
 * Devuelve los pares origen temporal → nombre normalizado, o lanza un error en español.
 */
export async function normalizeBuiltArtifacts(releaseDir, platform, version) {
  const names = artifactNames(version);
  const found = await findBuiltArtifacts(releaseDir, platform, version);
  const pairs = [];

  if (platform === 'windows') {
    if (!found.windows) {
      throw new Error('No se encontró el instalador NSIS de Windows en la salida de electron-builder.');
    }
    pairs.push({ source: found.windows, name: names.windows });
  } else if (platform === 'linux') {
    if (!found.appImage) {
      throw new Error('No se encontró el AppImage en la salida de electron-builder.');
    }
    if (!found.deb) {
      throw new Error('No se encontró el paquete .deb en la salida de electron-builder.');
    }
    pairs.push({ source: found.appImage, name: names.appImage });
    pairs.push({ source: found.deb, name: names.deb });
  } else {
    throw new Error(`Plataforma no soportada para instaladores: ${platform}.`);
  }

  return pairs;
}

/**
 * Recalcula SHA256SUMS.txt e installers.json a partir de los artefactos presentes
 * que corresponden a la versión. Conserva los archivos de otras plataformas.
 */
export async function regenerateDistribution(versionDir, options) {
  const { version, builtAt, commit } = options;
  if (!isValidVersion(version)) {
    throw new Error(`La versión "${String(version)}" no es semántica válida (X.Y.Z).`);
  }

  const expected = expectedArtifacts(version);
  let files = [];

  for (const artifact of expected) {
    const target = path.join(versionDir, artifact.name);
    let info;
    try {
      info = await stat(target);
    } catch {
      continue;
    }
    if (!info.isFile()) continue;
    files.push({
      name: artifact.name,
      platform: artifact.platform,
      arch: artifact.arch,
      size: info.size,
      sha256: await sha256File(target),
    });
  }

  files = files.sort((first, second) => {
    const order = expected.map((item) => item.name);
    return order.indexOf(first.name) - order.indexOf(second.name);
  });

  const manifest = {
    schema: 1,
    version,
    commit: isValidCommit(commit) ? commit : 'desconocido',
    builtAt: typeof builtAt === 'string' ? builtAt : new Date().toISOString(),
    files,
  };

  const sums = files.map((file) => `${file.sha256}  ${file.name}`).join('\n');
  await mkdir(versionDir, { recursive: true });
  await writeFile(
    path.join(versionDir, 'SHA256SUMS.txt'),
    sums === '' ? '' : `${sums}\n`,
    'utf8',
  );
  await writeFile(
    path.join(versionDir, 'installers.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  return manifest;
}

/**
 * Comprueba que la carpeta de versión contiene los tres instaladores antes de fusionar.
 */
export async function requireCompleteDistribution(versionDir, version) {
  if (!isValidVersion(version)) {
    throw new Error(`La versión "${String(version)}" no es semántica válida (X.Y.Z).`);
  }
  const missing = [];
  for (const artifact of expectedArtifacts(version)) {
    if (!(await pathExists(path.join(versionDir, artifact.name)))) {
      missing.push(artifact.name);
    }
  }
  if (missing.length > 0) {
    throw new Error(`Faltan instaladores en ${versionDir}: ${missing.join(', ')}.`);
  }
}

export async function missingPlatforms(versionDir, version) {
  const names = artifactNames(version);
  const missing = [];
  if (!(await pathExists(path.join(versionDir, names.windows)))) {
    missing.push('Windows (NSIS x64)');
  }
  const hasAppImage = await pathExists(path.join(versionDir, names.appImage));
  const hasDeb = await pathExists(path.join(versionDir, names.deb));
  if (!hasAppImage || !hasDeb) {
    missing.push('Linux (AppImage y .deb x64)');
  }
  return missing;
}

/**
 * Copia los artefactos normalizados de una plataforma a installers/<versión>/
 * y recalcula SHA256SUMS.txt e installers.json.
 */
export async function publishArtifacts(options) {
  const { releaseDir, installersDir, version, platform, commit, builtAt } = options;
  if (!isValidVersion(version)) {
    throw new Error(`La versión "${String(version)}" no es semántica válida (X.Y.Z).`);
  }

  // Se valida todo antes de crear o modificar la carpeta de entrega.
  const pairs = await normalizeBuiltArtifacts(releaseDir, platform, version);

  const versionDir = path.join(installersDir, version);
  await mkdir(versionDir, { recursive: true });

  for (const pair of pairs) {
    const target = path.join(versionDir, pair.name);
    const temporary = path.join(versionDir, `.${pair.name}.tmp-${process.pid}`);
    await copyFile(pair.source, temporary);
    await rm(target, { force: true });
    await rename(temporary, target);
    if (pair.name.toLowerCase().endsWith('.appimage') && process.platform !== 'win32') {
      await chmod(target, 0o755).catch(() => undefined);
    }
  }

  const manifest = await regenerateDistribution(versionDir, { version, commit, builtAt });
  return { versionDir, files: pairs.map((pair) => pair.name), manifest };
}

export async function readDesktopVersion(desktopDir) {
  const desktopPackage = JSON.parse(
    await readFile(path.join(desktopDir, 'package.json'), 'utf8'),
  );
  return desktopPackage.version;
}
