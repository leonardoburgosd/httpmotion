const path = require('node:path');

const RUNTIME_FILES = ['main.cjs', 'preload.cjs', 'api.cjs', 'build-info.json'];
const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseVersion(value) {
  if (typeof value !== 'string') return null;
  const match = VERSION_PATTERN.exec(value.trim());
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ?? null,
  };
}

/** Compara dos versiones semánticas; devuelve null si alguna no es válida. */
function compareVersions(first, second) {
  const a = parseVersion(first);
  const b = parseVersion(second);
  if (!a || !b) return null;

  for (let index = 0; index < 3; index += 1) {
    if (a.core[index] !== b.core[index]) return a.core[index] > b.core[index] ? 1 : -1;
  }

  if (a.pre === null && b.pre === null) return 0;
  if (a.pre === null) return 1;
  if (b.pre === null) return -1;

  const aParts = a.pre.split('.');
  const bParts = b.pre.split('.');
  const length = Math.max(aParts.length, bParts.length);
  for (let index = 0; index < length; index += 1) {
    const left = aParts[index];
    const right = bParts[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNumber = /^\d+$/.test(left) ? Number(left) : null;
    const rightNumber = /^\d+$/.test(right) ? Number(right) : null;
    if (leftNumber !== null && rightNumber !== null) {
      if (leftNumber !== rightNumber) return leftNumber > rightNumber ? 1 : -1;
    } else if (left !== right) {
      return left > right ? 1 : -1;
    }
  }
  return 0;
}

/**
 * Decide si la carpeta de runtime debe copiarse desde la app instalada.
 * Se copia si no hay runtime válido o si el instalador trae una versión mayor.
 */
function shouldSeedRuntime({ bundledInfo, runtimeInfo, runtimeReady } = {}) {
  if (!runtimeReady) return true;
  if (!isRecord(runtimeInfo) || parseVersion(runtimeInfo.version) === null) return true;
  if (!isRecord(bundledInfo) || parseVersion(bundledInfo.version) === null) return false;
  const comparison = compareVersions(bundledInfo.version, runtimeInfo.version);
  return comparison !== null && comparison > 0;
}

function runtimeDirFor(userDataDir) {
  return path.join(userDataDir, 'runtime');
}

module.exports = {
  RUNTIME_FILES,
  compareVersions,
  runtimeDirFor,
  shouldSeedRuntime,
};
