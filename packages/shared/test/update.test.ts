import { describe, expect, it } from 'vitest';

import {
  diffUpdateFiles,
  isAllowedUpdatePath,
  parseUpdateManifest,
  validUpdateUrl,
  type UpdateManifest,
} from '../src/index.js';

const HASH = 'a'.repeat(64);
const SHA = 'b'.repeat(40);

function manifest(overrides: Partial<UpdateManifest> = {}): UpdateManifest {
  return {
    schema: 1,
    commit: SHA,
    version: '0.2.0',
    publishedAt: '2026-12-20T12:00:00.000Z',
    notes: 'Variables reutilizables',
    files: [
      { path: 'main.cjs', sha256: HASH, size: 100 },
      { path: 'web/index.html', sha256: HASH, size: 50 },
    ],
    ...overrides,
  };
}

describe('UI [AC-014] rutas y manifiestos de actualización', () => {
  it('[AC-014] acepta los archivos gestionados y web/** y rechaza el resto', () => {
    expect(isAllowedUpdatePath('main.cjs')).toBe(true);
    expect(isAllowedUpdatePath('preload.cjs')).toBe(true);
    expect(isAllowedUpdatePath('web/updater-lib.cjs')).toBe(true);
    expect(isAllowedUpdatePath('api.cjs')).toBe(true);
    expect(isAllowedUpdatePath('build-info.json')).toBe(true);
    expect(isAllowedUpdatePath('web/index.html')).toBe(true);
    expect(isAllowedUpdatePath('web/report.html')).toBe(true);
    expect(isAllowedUpdatePath('web/assets/app.js')).toBe(true);

    expect(isAllowedUpdatePath('../evil.txt')).toBe(false);
    expect(isAllowedUpdatePath('web/../../evil.txt')).toBe(false);
    expect(isAllowedUpdatePath('/etc/passwd')).toBe(false);
    expect(isAllowedUpdatePath('web\\index.html')).toBe(false);
    expect(isAllowedUpdatePath('other.cjs')).toBe(false);
    expect(isAllowedUpdatePath('web/')).toBe(false);
    expect(isAllowedUpdatePath('')).toBe(false);
  });

  it('[AC-014] valida un manifiesto correcto campo a campo', () => {
    const parsed = parseUpdateManifest(manifest());
    expect(parsed).not.toBeNull();
    expect(parsed?.files).toHaveLength(2);
  });

  it('[AC-014] rechaza manifiestos inválidos', () => {
    expect(parseUpdateManifest(null)).toBeNull();
    expect(parseUpdateManifest({ ...manifest(), schema: 2 })).toBeNull();
    expect(parseUpdateManifest({ ...manifest(), commit: 'abc' })).toBeNull();
    expect(parseUpdateManifest({ ...manifest(), version: 'v1' })).toBeNull();
    expect(parseUpdateManifest({ ...manifest(), publishedAt: 'no-fecha' })).toBeNull();
    expect(parseUpdateManifest({ ...manifest(), notes: 'x'.repeat(201) })).toBeNull();
    expect(parseUpdateManifest({ ...manifest(), files: [] })).toBeNull();
    expect(
      parseUpdateManifest(manifest({ files: [{ path: '../x', sha256: HASH, size: 1 }] })),
    ).toBeNull();
    expect(
      parseUpdateManifest(manifest({ files: [{ path: 'main.cjs', sha256: 'abc', size: 1 }] })),
    ).toBeNull();
    expect(
      parseUpdateManifest(
        manifest({
          files: [
            { path: 'main.cjs', sha256: HASH, size: 1 },
            { path: 'main.cjs', sha256: HASH, size: 1 },
          ],
        }),
      ),
    ).toBeNull();
    expect(
      parseUpdateManifest(manifest({ files: [{ path: 'main.cjs', sha256: HASH, size: -1 }] })),
    ).toBeNull();
    expect(
      parseUpdateManifest(
        manifest({ files: [{ path: 'main.cjs', sha256: HASH, size: 11 * 1024 * 1024 }] }),
      ),
    ).toBeNull();
  });

  it('[AC-014] rechaza manifiestos con demasiados archivos o tamaño total excesivo', () => {
    const many = Array.from({ length: 401 }, (_, index) => ({
      path: `web/f${index}.js`,
      sha256: HASH,
      size: 1,
    }));
    expect(parseUpdateManifest(manifest({ files: many }))).toBeNull();

    const big = [
      { path: 'main.cjs', sha256: HASH, size: 10 * 1024 * 1024 },
      { path: 'api.cjs', sha256: HASH, size: 10 * 1024 * 1024 },
      { path: 'web/a.js', sha256: HASH, size: 1 },
    ];
    expect(parseUpdateManifest(manifest({ files: big }))).toBeNull();
  });

  it('[AC-014] solo acepta URLs del repositorio oficial en main o en un commit', () => {
    expect(validUpdateUrl('https://raw.githubusercontent.com/leonardoburgosd/httpmotion/main/updates/latest.json')).toBe(true);
    expect(validUpdateUrl(`https://raw.githubusercontent.com/leonardoburgosd/httpmotion/${SHA}/updates/files/main.cjs`)).toBe(true);
    expect(validUpdateUrl('http://raw.githubusercontent.com/leonardoburgosd/httpmotion/main/updates/latest.json')).toBe(false);
    expect(validUpdateUrl('https://raw.githubusercontent.com/otro/repo/main/updates/latest.json')).toBe(false);
    expect(validUpdateUrl('https://raw.githubusercontent.com/leonardoburgosd/httpmotion/otra/updates/latest.json')).toBe(false);
    expect(validUpdateUrl('https://raw.githubusercontent.com/leonardoburgosd/httpmotion/main/x y')).toBe(false);
  });
});

describe('Actualizaciones [AC-006] diferencia de archivos', () => {
  it('[AC-006] descarga solo los archivos que faltan o cambiaron', () => {
    const parsed = manifest() as UpdateManifest;
    const diff = diffUpdateFiles(parsed, {
      'main.cjs': HASH,
      'web/index.html': 'c'.repeat(64),
    });

    expect(diff.map((file) => file.path)).toEqual(['web/index.html']);
  });

  it('[AC-006] incluye archivos ausentes localmente', () => {
    const parsed = manifest() as UpdateManifest;
    const diff = diffUpdateFiles(parsed, { 'main.cjs': HASH });

    expect(diff.map((file) => file.path)).toEqual(['web/index.html']);
  });
});
