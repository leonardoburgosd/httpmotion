const UPDATE_METADATA_FILES = new Set(['build-info.json']);

/**
 * Decide si el manifiesto publicado contiene una actualización aplicable.
 *
 * `pack-update` guarda el commit `HEAD` anterior al commit que publica `updates/`,
 * por lo que comparar solo commits produce falsos positivos (o no detecta cambios).
 * Se compara la versión instalada y los hashes de los archivos gestionados;
 * `build-info.json` se excluye porque siempre se reescribe al aplicar.
 */
function isUpdateAvailable({ manifest, installedVersion, localHashes } = {}) {
  if (manifest === null || typeof manifest !== 'object' || !Array.isArray(manifest.files)) {
    return false;
  }
  if (manifest.version !== installedVersion) return true;
  const hashes =
    localHashes !== null && typeof localHashes === 'object' && !Array.isArray(localHashes)
      ? localHashes
      : {};
  return manifest.files.some(
    (file) =>
      file !== null &&
      typeof file === 'object' &&
      typeof file.path === 'string' &&
      !UPDATE_METADATA_FILES.has(file.path) &&
      hashes[file.path] !== file.sha256,
  );
}

module.exports = { isUpdateAvailable };
