import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

interface UpdaterLib {
  compareVersions(first: unknown, second: unknown): number | null;
  isUpdateAvailable(options: {
    manifest?: unknown;
    installedVersion?: unknown;
    localHashes?: Record<string, string | null>;
  }): boolean;
}

const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const desktopDir = path.join(repoRoot, 'apps', 'desktop');

const imported = (await import(
  new URL('../../desktop/updater-lib.cjs', import.meta.url).href
)) as Partial<UpdaterLib> & { default?: UpdaterLib };
const lib = (imported.default ?? imported) as UpdaterLib;

const COMMIT_A = 'a'.repeat(40);
const COMMIT_B = 'b'.repeat(40);
const HASH_MAIN = '1'.repeat(64);
const HASH_WEB = '2'.repeat(64);
const HASH_INFO = '3'.repeat(64);

function manifest(overrides: Record<string, unknown> = {}) {
  return {
    schema: 1,
    commit: COMMIT_A,
    version: '0.4.0',
    publishedAt: '2026-12-20T12:00:00.000Z',
    notes: 'Actualización',
    files: [
      { path: 'main.cjs', sha256: HASH_MAIN, size: 10 },
      { path: 'web/index.html', sha256: HASH_WEB, size: 20 },
      { path: 'build-info.json', sha256: HASH_INFO, size: 30 },
    ],
    ...overrides,
  };
}

describe('Detección de actualizaciones [AC-001] [AC-002] [AC-017]', () => {
  it('[AC-001] no muestra actualización si la versión publicada es igual aunque cambien commit o archivos', () => {
    expect(
      lib.isUpdateAvailable({
        manifest: manifest({ commit: COMMIT_B }),
        installedVersion: '0.4.0',
        localHashes: {
          'main.cjs': '9'.repeat(64),
          'web/index.html': null,
          'build-info.json': '8'.repeat(64),
        },
      }),
    ).toBe(false);
  });

  it('[AC-002] muestra actualización solo si la versión publicada es mayor que la instalada', () => {
    expect(
      lib.isUpdateAvailable({
        manifest: manifest({ version: '0.5.0' }),
        installedVersion: '0.4.0',
      }),
    ).toBe(true);
    expect(
      lib.isUpdateAvailable({
        manifest: manifest({ version: '0.4.0' }),
        installedVersion: '0.4.0',
        localHashes: { 'main.cjs': '9'.repeat(64) },
      }),
    ).toBe(false);
    expect(
      lib.isUpdateAvailable({
        manifest: manifest({ version: '0.3.0' }),
        installedVersion: '0.4.0',
      }),
    ).toBe(false);
    expect(
      lib.isUpdateAvailable({
        manifest: manifest({ version: '1.0.0' }),
        installedVersion: '0.9.9',
      }),
    ).toBe(true);
  });

  it('[AC-002] compara versiones semánticas con prereléase', () => {
    expect(lib.compareVersions('0.5.0', '0.4.0')).toBe(1);
    expect(lib.compareVersions('0.4.0', '0.5.0')).toBe(-1);
    expect(lib.compareVersions('0.5.0', '0.5.0')).toBe(0);
    expect(lib.compareVersions('0.5.0-beta.1', '0.5.0')).toBe(-1);
    expect(lib.compareVersions('0.5.0', '0.5.0-beta.1')).toBe(1);
    expect(lib.compareVersions('no-valida', '0.4.0')).toBeNull();

    expect(
      lib.isUpdateAvailable({
        manifest: manifest({ version: '0.5.0' }),
        installedVersion: '0.5.0-beta.1',
      }),
    ).toBe(true);
    expect(
      lib.isUpdateAvailable({
        manifest: manifest({ version: '0.5.0-beta.1' }),
        installedVersion: '0.5.0',
      }),
    ).toBe(false);
  });

  it('[AC-017] muestra actualización con build-info ausente o corrupto', () => {
    expect(
      lib.isUpdateAvailable({
        manifest: manifest(),
        installedVersion: 'desconocido',
      }),
    ).toBe(true);
    expect(
      lib.isUpdateAvailable({
        manifest: manifest(),
        installedVersion: null,
      }),
    ).toBe(true);
  });

  it('[AC-014] ignora manifiestos inválidos', () => {
    expect(lib.isUpdateAvailable({ manifest: null, installedVersion: '0.4.0' })).toBe(false);
    expect(
      lib.isUpdateAvailable({ manifest: { version: '0.5.0', files: 'no' }, installedVersion: '0.4.0' }),
    ).toBe(false);
    expect(
      lib.isUpdateAvailable({ manifest: manifest({ version: 'v1' }), installedVersion: '0.4.0' }),
    ).toBe(false);
    expect(
      lib.isUpdateAvailable({ manifest: manifest({ version: '0.4.0' }), installedVersion: '0.4.0' }),
    ).toBe(false);
  });

  it('[AC-013] main decide por versión y descarga solo los archivos con hash distinto', async () => {
    const [main, prepare, verifyLib, desktopPackage] = await Promise.all([
      readFile(path.join(desktopDir, 'main.cjs'), 'utf8'),
      readFile(path.join(desktopDir, 'scripts', 'prepare.mjs'), 'utf8'),
      readFile(path.join(desktopDir, 'scripts', 'verify-update-lib.mjs'), 'utf8'),
      readFile(path.join(desktopDir, 'package.json'), 'utf8'),
    ]);

    const checkBlock = main.slice(main.indexOf('const checkForUpdate'), main.indexOf('const rollbackFiles'));
    expect(main).toContain("require('./web/updater-lib.cjs')");
    expect(checkBlock).toContain('installedVersion: installed.version');
    expect(checkBlock).not.toContain('localHashes');
    expect(main).toContain('isUpdateAvailable');
    expect(main).toContain('const toDownload = manifest.files.filter(');
    expect(main).not.toContain('manifest.commit === installed.commit');

    expect(prepare).toContain("'updater-lib.cjs'");
    expect(prepare).toContain(
      "await cp(path.join(desktopDir, 'updater-lib.cjs'), path.join(webTarget, 'updater-lib.cjs'));",
    );
    expect(verifyLib).toContain("'web'");
    const files = JSON.parse(desktopPackage).build.files as string[];
    expect(files).toContain('web/**/*');
    expect(files).not.toContain('updater-lib.cjs');
  });
});
