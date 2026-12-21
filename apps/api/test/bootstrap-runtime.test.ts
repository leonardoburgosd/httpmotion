import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

interface RuntimeLib {
  RUNTIME_FILES: string[];
  compareVersions(first: unknown, second: unknown): number | null;
  runtimeDirFor(userDataDir: string): string;
  shouldSeedRuntime(options: {
    bundledInfo?: unknown;
    runtimeInfo?: unknown;
    runtimeReady?: boolean;
  }): boolean;
}

const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const desktopDir = path.join(repoRoot, 'apps', 'desktop');

const imported = (await import(
  new URL('../../desktop/runtime-lib.cjs', import.meta.url).href
)) as Partial<RuntimeLib> & { default?: RuntimeLib };
const lib = (imported.default ?? imported) as RuntimeLib;

describe('Actualización en caliente en Windows y Linux', () => {
  it('[AC-001] bootstrap arranca el runtime escribible en Windows y Linux', async () => {
    const [desktopPackage, bootstrap, runtimeLib] = await Promise.all([
      readFile(path.join(desktopDir, 'package.json'), 'utf8'),
      readFile(path.join(desktopDir, 'bootstrap.cjs'), 'utf8'),
      readFile(path.join(desktopDir, 'runtime-lib.cjs'), 'utf8'),
    ]);

    const parsed = JSON.parse(desktopPackage) as {
      main: string;
      build: { files: string[] };
    };
    expect(parsed.main).toBe('bootstrap.cjs');
    expect(parsed.build.files).toContain('bootstrap.cjs');
    expect(parsed.build.files).toContain('runtime-lib.cjs');
    expect(parsed.build.files).toContain('main.cjs');
    expect(parsed.build.files).toContain('web/**/*');

    expect(bootstrap).toContain('runtimeDirFor(userDataDir)');
    expect(bootstrap).toContain('app.isPackaged');
    expect(bootstrap).toContain("process.env.HTTPMOTION_RUNTIME_DIR = runtimeDir");
    expect(bootstrap).toContain("process.env.HTTPMOTION_APP_ROOT = app.getAppPath()");
    expect(bootstrap).toContain("process.env.HTTPMOTION_BOOTSTRAPPED = '1'");
    expect(bootstrap).toContain("require(path.join(runtimeDir, 'main.cjs'))");
    expect(bootstrap).toContain("path.join(appRoot, 'web')");
    expect(bootstrap).toContain('fsp.rename(staging, runtimeDir)');
    expect(runtimeLib).toContain("path.join(userDataDir, 'runtime')");
    expect(lib.RUNTIME_FILES).toEqual(['main.cjs', 'preload.cjs', 'api.cjs', 'build-info.json']);

    const userData = path.join('/home', 'usuario', '.config', 'HttpMotion');
    expect(lib.runtimeDirFor(userData)).toBe(path.join(userData, 'runtime'));
  });

  it('[AC-002] main usa el runtime escribible y conserva el respaldo a appPath', async () => {
    const main = await readFile(path.join(desktopDir, 'main.cjs'), 'utf8');

    expect(main).toContain("process.env.HTTPMOTION_RUNTIME_DIR || app.getAppPath()");
    expect(main).toContain("process.env.HTTPMOTION_APP_ROOT || app.getAppPath()");
    expect(main).toContain("path.join(runtimeDir, 'build-info.json')");
    expect(main).toContain("const { isUpdateAvailable } = require('./web/updater-lib.cjs');");
    expect(main).toContain('installedVersion: installed.version');
    expect(main).toContain('hashFile(path.join(appDir, file.path))');
    expect(main).toContain('const appDir = runtimeDir;');
    expect(main).toContain("preload: path.join(runtimeDir, 'preload.cjs')");
    expect(main).toContain("process.env.HTTPMOTION_WEB_DIR = path.join(runtimeDir, 'web')");
    expect(main).toContain("require(path.join(runtimeDir, 'api.cjs'))");

    expect(main).not.toContain("path.join(app.getAppPath(), 'build-info.json')");
  });

  it('[AC-003] bootstrap actualiza el runtime con un instalador más nuevo', () => {
    expect(lib.compareVersions('0.5.0', '0.4.0')).toBe(1);
    expect(lib.compareVersions('0.4.0', '0.5.0')).toBe(-1);
    expect(lib.compareVersions('0.5.0', '0.5.0')).toBe(0);
    expect(lib.compareVersions('1.0.0', '0.9.9')).toBe(1);
    expect(lib.compareVersions('0.5.0-beta.1', '0.5.0')).toBe(-1);
    expect(lib.compareVersions('0.5.0', '0.5.0-beta.1')).toBe(1);
    expect(lib.compareVersions('no-valida', '0.4.0')).toBeNull();

    expect(lib.shouldSeedRuntime({ runtimeReady: false })).toBe(true);
    expect(lib.shouldSeedRuntime({ runtimeReady: true, runtimeInfo: null })).toBe(true);
    expect(
      lib.shouldSeedRuntime({
        runtimeReady: true,
        bundledInfo: { version: '0.5.0' },
        runtimeInfo: { version: '0.4.0' },
      }),
    ).toBe(true);
    expect(
      lib.shouldSeedRuntime({
        runtimeReady: true,
        bundledInfo: { version: '0.4.0' },
        runtimeInfo: { version: '0.5.0' },
      }),
    ).toBe(false);
    expect(
      lib.shouldSeedRuntime({
        runtimeReady: true,
        bundledInfo: { version: '0.5.0' },
        runtimeInfo: { version: '0.5.0' },
      }),
    ).toBe(false);
    expect(
      lib.shouldSeedRuntime({
        runtimeReady: true,
        bundledInfo: null,
        runtimeInfo: { version: '0.5.0' },
      }),
    ).toBe(false);
  });

  it('[AC-004] el bootstrap no se reemplaza por la actualización y los instaladores siguen completos', async () => {
    const [verifyLib, packUpdate, installersLib, desktopPackage] = await Promise.all([
      readFile(path.join(desktopDir, 'scripts', 'verify-update-lib.mjs'), 'utf8'),
      readFile(path.join(desktopDir, 'scripts', 'pack-update.mjs'), 'utf8'),
      readFile(path.join(desktopDir, 'scripts', 'installers-lib.mjs'), 'utf8'),
      readFile(path.join(desktopDir, 'package.json'), 'utf8'),
    ]);

    expect(verifyLib).toContain("TOP_LEVEL_RUNTIME = ['main.cjs', 'preload.cjs', 'api.cjs']");
    expect(verifyLib).not.toContain('bootstrap.cjs');
    expect(packUpdate).not.toContain('bootstrap.cjs');
    expect(installersLib).toMatch(/HttpMotion-Setup-\$\{version\}\.exe/);
    expect(installersLib).toMatch(/HttpMotion-\$\{version\}-x64\.AppImage/);
    expect(installersLib).toMatch(/HttpMotion-\$\{version\}-amd64\.deb/);
    expect(JSON.parse(desktopPackage)).toMatchObject({ version: expect.stringMatching(/^\d+\.\d+\.\d+$/) });
  });

  it('[AC-005] la documentación cubre publicar cambios y detectar novedades en Windows y Linux', async () => {
    const [readme, flow, agents, spec, spec006, spec008] = await Promise.all([
      readFile(path.join(repoRoot, 'README.md'), 'utf8'),
      readFile(path.join(repoRoot, 'docs', 'flujo-implementacion.md'), 'utf8'),
      readFile(path.join(repoRoot, 'AGENTS.md'), 'utf8'),
      readFile(path.join(repoRoot, 'specs', '012-cross-platform-hot-update', 'spec.md'), 'utf8'),
      readFile(path.join(repoRoot, 'specs', '006-app-updates', 'spec.md'), 'utf8'),
      readFile(path.join(repoRoot, 'specs', '008-installers-linux-windows', 'spec.md'), 'utf8'),
    ]);

    expect(readme).toContain('Actualizaciones y publicación de cambios');
    expect(readme).toContain('rushx pack-update');
    expect(readme).toContain('rushx installers');
    expect(readme).toContain('rushx verify-update');
    expect(readme).toContain('30 minutos');
    expect(readme).toContain('Windows');
    expect(readme).toContain('Linux');
    expect(readme).toContain('runtime');

    expect(flow).toContain('bootstrap.cjs');
    expect(flow).toContain('runtime');
    expect(flow).toContain('Publicar cambios en GitHub');
    expect(flow).toContain('git push origin main');
    expect(flow).not.toContain('Linux sin actualización en caliente');

    expect(agents).toContain('HTTPMOTION_RUNTIME_DIR');
    expect(spec).toContain('Windows y Linux');
    expect(spec006).toContain('spec 012');
    expect(spec008).toContain('spec 012');
  });
});
