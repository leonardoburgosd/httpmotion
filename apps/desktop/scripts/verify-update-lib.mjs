import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

export const VERIFICATION_ERROR_MESSAGE =
  'La carpeta updates/ no corresponde al commit actual. Ejecuta "rushx pack-update" en apps/desktop y sube los cambios.';
export const VERIFICATION_OK_MESSAGE =
  'updates/ corresponde a la compilación actual y sus hashes son válidos.';

const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const TOP_LEVEL_RUNTIME = ['main.cjs', 'preload.cjs', 'api.cjs'];
const TOP_LEVEL_ALLOWED = new Set([...TOP_LEVEL_RUNTIME, 'build-info.json']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isAllowedUpdatePath(filePath) {
  if (typeof filePath !== 'string' || filePath === '') return false;
  if (filePath.includes('\0') || filePath.includes('\\') || filePath.includes('..')) return false;
  if (filePath.startsWith('/')) return false;
  if (TOP_LEVEL_ALLOWED.has(filePath)) return true;
  if (!filePath.startsWith('web/')) return false;
  const rest = filePath.slice(4);
  if (rest === '') return false;
  return rest
    .split('/')
    .every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function canonicalizeTextBytes(bytes) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  if (buffer.includes(0)) return buffer;
  const text = buffer.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(buffer)) return buffer;
  const normalized = text.replace(/\r+\n?/g, '\n');
  return normalized === text ? buffer : Buffer.from(normalized, 'utf8');
}

export function isAcceptedCommit({ manifestCommit, expectedCommit, isAncestor } = {}) {
  if (typeof manifestCommit !== 'string' || !COMMIT_PATTERN.test(manifestCommit)) return false;
  if (typeof expectedCommit !== 'string' || !COMMIT_PATTERN.test(expectedCommit)) return false;
  if (manifestCommit === expectedCommit) return true;
  if (typeof isAncestor !== 'function') return false;
  try {
    return Boolean(isAncestor(manifestCommit, expectedCommit));
  } catch {
    return false;
  }
}

async function walk(dir, base = dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...(await walk(full, base)));
    } else if (entry.isFile()) {
      result.push(path.relative(base, full).split(path.sep).join('/'));
    }
  }
  return result;
}

export async function compareManifestWithFiles({ manifest, filesDir } = {}) {
  if (!isRecord(manifest)) return ['El manifiesto no es un objeto válido.'];

  const problems = [];
  if (manifest.schema !== 1) problems.push('El manifiesto no tiene schema 1.');
  if (typeof manifest.commit !== 'string' || !COMMIT_PATTERN.test(manifest.commit)) {
    problems.push('El commit del manifiesto no es un SHA de 40 hex válido.');
  }
  if (typeof manifest.version !== 'string' || manifest.version === '') {
    problems.push('El manifiesto no tiene versión.');
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    problems.push('El manifiesto no lista archivos.');
    return problems;
  }

  const listed = new Set();
  for (const file of manifest.files) {
    if (
      !isRecord(file) ||
      typeof file.path !== 'string' ||
      !isAllowedUpdatePath(file.path) ||
      typeof file.sha256 !== 'string' ||
      !SHA256_PATTERN.test(file.sha256) ||
      typeof file.size !== 'number' ||
      !Number.isInteger(file.size) ||
      file.size < 0
    ) {
      problems.push('El manifiesto contiene una entrada de archivo inválida.');
      continue;
    }
    if (listed.has(file.path)) {
      problems.push(`Ruta duplicada en el manifiesto: ${file.path}.`);
      continue;
    }
    listed.add(file.path);

    try {
      const bytes = canonicalizeTextBytes(
        await readFile(path.join(filesDir, ...file.path.split('/'))),
      );
      if (bytes.length !== file.size || sha256(bytes) !== file.sha256) {
        problems.push(`El archivo ${file.path} no coincide con el manifiesto.`);
      }
    } catch {
      problems.push(`Falta el archivo ${file.path} en updates/files/.`);
    }
  }

  let present;
  try {
    present = await walk(filesDir);
  } catch {
    problems.push('No existe la carpeta updates/files/.');
    return problems;
  }
  for (const relativePath of present) {
    if (!listed.has(relativePath)) {
      problems.push(`El archivo ${relativePath} no está en el manifiesto.`);
    }
  }

  return problems;
}

export async function compareRuntimeArtifacts({
  updatesFilesDir,
  desktopBuildDir,
  desktopDir,
  version,
} = {}) {
  const problems = [];
  let expectedVersion = version;

  if (typeof expectedVersion !== 'string' || expectedVersion === '') {
    try {
      const desktopPackage = JSON.parse(
        await readFile(path.join(desktopDir, 'package.json'), 'utf8'),
      );
      expectedVersion = isRecord(desktopPackage) ? desktopPackage.version : '';
    } catch {
      problems.push('No se pudo leer la versión de apps/desktop/package.json.');
      return problems;
    }
  }
  if (typeof expectedVersion !== 'string' || expectedVersion === '') {
    problems.push('No se pudo determinar la versión esperada de la app.');
    return problems;
  }

  let entries;
  try {
    entries = await readdir(updatesFilesDir, { withFileTypes: true });
  } catch {
    problems.push('No existe la carpeta updates/files/.');
    return problems;
  }

  const names = new Set(entries.map((entry) => entry.name));
  for (const required of [...TOP_LEVEL_RUNTIME, 'build-info.json']) {
    if (!names.has(required)) problems.push(`Falta ${required} en updates/files/.`);
  }
  for (const entry of entries) {
    if (!TOP_LEVEL_ALLOWED.has(entry.name) && entry.name !== 'web') {
      problems.push(`Archivo sobrante en updates/files/: ${entry.name}.`);
    }
  }

  for (const file of TOP_LEVEL_RUNTIME) {
    try {
      const [fromUpdates, fromBuild] = await Promise.all([
        readFile(path.join(updatesFilesDir, file)),
        readFile(path.join(desktopBuildDir, file)),
      ]);
      if (!canonicalizeTextBytes(fromUpdates).equals(canonicalizeTextBytes(fromBuild))) {
        problems.push(`El archivo ${file} no coincide con la compilación actual.`);
      }
    } catch {
      problems.push(`Falta ${file} en updates/files/ o en la compilación de apps/desktop.`);
    }
  }

  const listWeb = async (dir, label) => {
    try {
      return (await walk(dir)).sort();
    } catch {
      problems.push(`Falta la carpeta ${label}web/.`);
      return null;
    }
  };
  const updatesWeb = await listWeb(path.join(updatesFilesDir, 'web'), 'updates/files/');
  const buildWeb = await listWeb(path.join(desktopBuildDir, 'web'), 'apps/desktop/');
  if (updatesWeb !== null && buildWeb !== null) {
    const updateSet = new Set(updatesWeb);
    const buildSet = new Set(buildWeb);
    for (const relativePath of updatesWeb) {
      if (!buildSet.has(relativePath)) {
        problems.push(`El archivo web/${relativePath} sobra en updates/files/.`);
      }
    }
    for (const relativePath of buildWeb) {
      if (!updateSet.has(relativePath)) {
        problems.push(`Falta web/${relativePath} en updates/files/.`);
      }
    }
    for (const relativePath of updatesWeb) {
      if (!buildSet.has(relativePath)) continue;
      try {
        const [fromUpdates, fromBuild] = await Promise.all([
          readFile(path.join(updatesFilesDir, 'web', ...relativePath.split('/'))),
          readFile(path.join(desktopBuildDir, 'web', ...relativePath.split('/'))),
        ]);
        if (!canonicalizeTextBytes(fromUpdates).equals(canonicalizeTextBytes(fromBuild))) {
          problems.push(`El archivo web/${relativePath} no coincide con la compilación actual.`);
        }
      } catch {
        problems.push(`No se pudo leer web/${relativePath}.`);
      }
    }
  }

  try {
    const info = JSON.parse(await readFile(path.join(updatesFilesDir, 'build-info.json'), 'utf8'));
    if (!isRecord(info)) {
      problems.push('build-info.json no es un objeto JSON válido.');
    } else if (info.version !== expectedVersion) {
      problems.push('La versión de build-info.json no coincide con apps/desktop/package.json.');
    }
  } catch {
    problems.push('build-info.json falta o no es JSON válido.');
  }

  return problems;
}
