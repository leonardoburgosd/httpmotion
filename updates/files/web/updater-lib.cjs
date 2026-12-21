const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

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
 * Decide si el manifiesto publicado corresponde a una versión nueva.
 *
 * El botón de actualización aparece solo cuando la versión publicada en
 * `updates/latest.json` es mayor que la versión instalada en `build-info.json`.
 * Los hashes de los archivos se usan al descargar, no para mostrar el botón.
 * Si la versión instalada falta o está corrupta, cualquier manifiesto válido cuenta
 * como actualización.
 */
function isUpdateAvailable({ manifest, installedVersion } = {}) {
  if (manifest === null || typeof manifest !== 'object' || !Array.isArray(manifest.files)) {
    return false;
  }
  const published = parseVersion(manifest.version);
  if (!published) return false;
  if (parseVersion(installedVersion) === null) return true;
  return compareVersions(manifest.version, installedVersion) > 0;
}

module.exports = { compareVersions, isUpdateAvailable };
