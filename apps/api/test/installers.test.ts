import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

interface DistributionFile {
  name: string;
  platform: 'windows' | 'linux';
  arch: 'x64';
  size: number;
  sha256: string;
}

interface DistributionManifest {
  schema: 1;
  version: string;
  commit: string;
  builtAt: string;
  files: DistributionFile[];
}

interface InstallersLib {
  isValidVersion(value: unknown): boolean;
  artifactNames(version: string): { windows: string; appImage: string; deb: string };
  validateInstallerInputs(input: { repoRoot: string; desktopDir: string }): Promise<void>;
  findBuiltArtifacts(
    releaseDir: string,
    platform: string,
    version: string,
  ): Promise<Record<string, string>>;
  publishArtifacts(options: {
    releaseDir: string;
    installersDir: string;
    version: string;
    platform: 'windows' | 'linux';
    commit: string;
    builtAt: string;
  }): Promise<{ versionDir: string; files: string[]; manifest: DistributionManifest }>;
  regenerateDistribution(
    versionDir: string,
    options: { version: string; commit: string; builtAt: string },
  ): Promise<DistributionManifest>;
  requireCompleteDistribution(versionDir: string, version: string): Promise<void>;
  missingPlatforms(versionDir: string, version: string): Promise<string[]>;
}

const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const desktopDir = path.join(repoRoot, 'apps', 'desktop');
const COMMIT = 'a'.repeat(40);
const BUILT_AT = '2026-12-20T12:00:00.000Z';

const lib = (await import(
  new URL('../../desktop/scripts/installers-lib.mjs', import.meta.url).href
)) as InstallersLib;

const tempDirs: string[] = [];

async function tempDir(prefix = 'httpmotion-installers-test-') {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function readDesktopPackage() {
  return JSON.parse(await readFile(path.join(desktopDir, 'package.json'), 'utf8')) as {
    version: string;
    scripts: Record<string, string>;
    build: {
      appId: string;
      productName: string;
      asar: boolean;
      files: string[];
      win: { icon: string; target: { target: string; arch: string[] }[] };
      nsis: Record<string, unknown>;
      linux: {
        icon: string;
        executableName: string;
        category: string;
        synopsis: string;
        maintainer: string;
        target: { target: string; arch: string[] }[];
        desktop: { entry: Record<string, string> };
      };
      deb: { artifactName: string; depends: string[] };
    };
  };
}

async function writeFiles(dir: string, files: Record<string, string>) {
  await mkdir(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await writeFile(path.join(dir, name), content, 'utf8');
  }
}

function sha256(content: string) {
  return createHash('sha256').update(content).digest('hex');
}

async function exists(target: string) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function publish(
  installersDir: string,
  releaseFiles: Record<string, string>,
  platform: 'windows' | 'linux',
  version = '0.1.0',
) {
  const releaseDir = await tempDir('httpmotion-release-');
  await writeFiles(releaseDir, releaseFiles);
  return lib.publishArtifacts({
    releaseDir,
    installersDir,
    version,
    platform,
    commit: COMMIT,
    builtAt: BUILT_AT,
  });
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('Instaladores de Windows y Linux', () => {
  it('[AC-006] version unica en package.json', async () => {
    const desktopPackage = await readDesktopPackage();
    expect(lib.isValidVersion(desktopPackage.version)).toBe(true);

    for (const invalid of ['', '1.0', 'v1.0.0', '1.0.0.0', '1.0.x', '01.0.0']) {
      expect(lib.isValidVersion(invalid), invalid).toBe(false);
    }

    const prepare = await readFile(path.join(desktopDir, 'scripts', 'prepare.mjs'), 'utf8');
    expect(prepare).toContain('desktopPackage.version');
    expect(prepare).toContain('gitCommit()');

    const installersScript = await readFile(
      path.join(desktopDir, 'scripts', 'installers.mjs'),
      'utf8',
    );
    expect(installersScript).toContain('readDesktopVersion(desktopDir)');

    const updatesManifest = JSON.parse(
      await readFile(path.join(repoRoot, 'updates', 'latest.json'), 'utf8'),
    ) as { version: string };
    expect(updatesManifest.version).toBe(desktopPackage.version);
  });

  it('[AC-001] genera instalador de Windows', async () => {
    const desktopPackage = await readDesktopPackage();
    expect(desktopPackage.scripts.installers).toBe('node scripts/installers.mjs');
    expect(desktopPackage.build.win.target).toEqual([
      { target: 'nsis', arch: ['x64'] },
    ]);
    expect(desktopPackage.build.nsis.artifactName).toBe('HttpMotion-Setup-${version}.${ext}');
    expect(desktopPackage.build.nsis.shortcutName).toBe('HttpMotion');
    expect(lib.artifactNames('0.1.0').windows).toBe('HttpMotion-Setup-0.1.0.exe');

    const releaseDir = await tempDir('httpmotion-release-');
    await writeFiles(releaseDir, { 'HttpMotion Setup 0.1.0.exe': 'nsis' });
    const found = await lib.findBuiltArtifacts(releaseDir, 'windows', '0.1.0');
    expect(found.windows).toBe(path.join(releaseDir, 'HttpMotion Setup 0.1.0.exe'));
  });

  it('[AC-002] instalador NSIS con version', async () => {
    const desktopPackage = await readDesktopPackage();
    expect(desktopPackage.build.appId).toBe('com.httpmotion.app');
    expect(desktopPackage.build.productName).toBe('HttpMotion');
    expect(desktopPackage.build.asar).toBe(false);
    expect(desktopPackage.build.win.icon).toBe('assets/icon.ico');
    expect(desktopPackage.build.nsis).toMatchObject({
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: 'HttpMotion',
      installerIcon: 'assets/icon.ico',
      uninstallerIcon: 'assets/icon.ico',
    });

    const workflow = await readFile(
      path.join(repoRoot, '.github', 'workflows', 'installers.yml'),
      'utf8',
    );
    expect(workflow).toContain('windows-latest');
  });

  it('[AC-002] funciona sin Node', async () => {
    const desktopPackage = await readDesktopPackage();
    for (const file of [
      'bootstrap.cjs',
      'runtime-lib.cjs',
      'main.cjs',
      'preload.cjs',
      'api.cjs',
      'web/**/*',
      'assets/icon.png',
      'build-info.json',
    ]) {
      expect(desktopPackage.build.files).toContain(file);
    }

    const main = await readFile(path.join(desktopDir, 'main.cjs'), 'utf8');
    expect(main).toContain('HTTPMOTION_DATA_DIR');
    expect(main).toContain("path.join(app.getPath('userData'), 'data')");
    expect(main).toContain("require(path.join(runtimeDir, 'api.cjs'))");

    const prepare = await readFile(path.join(desktopDir, 'scripts', 'prepare.mjs'), 'utf8');
    expect(prepare).toContain("'api.cjs'");
    expect(prepare).toContain("'web'");
    expect(prepare).toContain("'build-info.json'");
  });

  it('[AC-003] genera AppImage y deb', async () => {
    expect(lib.artifactNames('0.2.0')).toEqual({
      windows: 'HttpMotion-Setup-0.2.0.exe',
      appImage: 'HttpMotion-0.2.0-x64.AppImage',
      deb: 'HttpMotion-0.2.0-amd64.deb',
    });

    const installersDir = await tempDir('httpmotion-installers-out-');
    const result = await publish(
      installersDir,
      {
        'HttpMotion-0.2.0-x86_64.AppImage': 'appimage-bytes',
        'httpmotion_0.2.0_amd64.deb': 'deb-bytes',
      },
      'linux',
      '0.2.0',
    );

    expect(result.files).toEqual([
      'HttpMotion-0.2.0-x64.AppImage',
      'HttpMotion-0.2.0-amd64.deb',
    ]);
    expect(await exists(path.join(result.versionDir, 'HttpMotion-0.2.0-x64.AppImage'))).toBe(true);
    expect(await exists(path.join(result.versionDir, 'HttpMotion-0.2.0-amd64.deb'))).toBe(true);
    expect(result.manifest.version).toBe('0.2.0');
    expect(result.manifest.files.map((file) => file.name)).toEqual(result.files);
    expect(result.manifest.files.every((file) => file.platform === 'linux')).toBe(true);

    if (process.platform !== 'win32') {
      const info = await stat(path.join(result.versionDir, 'HttpMotion-0.2.0-x64.AppImage'));
      expect(info.mode & 0o111).not.toBe(0);
    }
  });

  it('[AC-004] configuracion Linux', async () => {
    const desktopPackage = await readDesktopPackage();
    expect(desktopPackage.build.appId).toBe('com.httpmotion.app');
    expect(desktopPackage.build.productName).toBe('HttpMotion');
    expect(desktopPackage.build.linux).toMatchObject({
      icon: 'assets/icon.png',
      executableName: 'httpmotion',
      category: 'Development',
      synopsis: 'Cliente HTTP local',
      maintainer: 'HttpMotion',
      target: [
        { target: 'AppImage', arch: ['x64'] },
        { target: 'deb', arch: ['x64'] },
      ],
      desktop: {
        entry: { Name: 'HttpMotion', StartupWMClass: 'HttpMotion' },
      },
    });
    expect(desktopPackage.build.deb.artifactName).toBe('HttpMotion-${version}-amd64.${ext}');
    for (const dependency of ['libgtk-3-0', 'libnss3', 'libasound2', 'libgbm1']) {
      expect(desktopPackage.build.deb.depends).toContain(dependency);
    }

    const main = await readFile(path.join(desktopDir, 'main.cjs'), 'utf8');
    expect(main).toContain("path.join(appRoot, 'assets', 'icon.png')");
    expect(main).toContain("path.join(app.getPath('userData'), 'data')");
  });

  it('[AC-005] carpeta installers version', async () => {
    const installersDir = await tempDir('httpmotion-installers-out-');
    const result = await publish(
      installersDir,
      { 'HttpMotion Setup 0.1.0.exe': 'exe-bytes' },
      'windows',
    );
    expect(result.versionDir).toBe(path.join(installersDir, '0.1.0'));
    expect(await exists(path.join(result.versionDir, 'HttpMotion-Setup-0.1.0.exe'))).toBe(true);
  });

  it('[AC-005] manifiesto y sumas validos', async () => {
    const installersDir = await tempDir('httpmotion-installers-out-');
    await publish(
      installersDir,
      { 'HttpMotion Setup 0.1.0.exe': 'exe-bytes', 'blockmap.yml': 'ignored' },
      'windows',
    );
    const result = await publish(
      installersDir,
      {
        'HttpMotion-0.1.0-x86_64.AppImage': 'appimage-bytes',
        'httpmotion_0.1.0_amd64.deb': 'deb-bytes',
        'builder-debug.yml': 'ignored',
      },
      'linux',
    );

    const manifestPath = path.join(result.versionDir, 'installers.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as DistributionManifest;
    expect(manifest.schema).toBe(1);
    expect(manifest.version).toBe('0.1.0');
    expect(manifest.commit).toBe(COMMIT);
    expect(manifest.builtAt).toBe(BUILT_AT);
    expect(manifest.files).toHaveLength(3);
    expect(manifest.files.map((file) => file.name)).toEqual([
      'HttpMotion-Setup-0.1.0.exe',
      'HttpMotion-0.1.0-x64.AppImage',
      'HttpMotion-0.1.0-amd64.deb',
    ]);

    const contents: Record<string, string> = {
      'HttpMotion-Setup-0.1.0.exe': 'exe-bytes',
      'HttpMotion-0.1.0-x64.AppImage': 'appimage-bytes',
      'HttpMotion-0.1.0-amd64.deb': 'deb-bytes',
    };
    for (const file of manifest.files) {
      const content = contents[file.name] ?? '';
      expect(file.arch).toBe('x64');
      expect(file.platform).toBe(
        file.name.endsWith('.exe') ? 'windows' : 'linux',
      );
      expect(file.size).toBe(content.length);
      expect(file.sha256).toBe(sha256(content));
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
    }

    const sums = await readFile(path.join(result.versionDir, 'SHA256SUMS.txt'), 'utf8');
    expect(sums.trimEnd().split('\n')).toEqual([
      `${sha256('exe-bytes')}  HttpMotion-Setup-0.1.0.exe`,
      `${sha256('appimage-bytes')}  HttpMotion-0.1.0-x64.AppImage`,
      `${sha256('deb-bytes')}  HttpMotion-0.1.0-amd64.deb`,
    ]);
  });

  it('[AC-005] nombres normalizados', async () => {
    const installersDir = await tempDir('httpmotion-installers-out-');
    const result = await publish(
      installersDir,
      {
        'HttpMotion Setup 0.1.0.exe': 'exe-bytes',
        'HttpMotion-0.1.0-x86_64.AppImage': 'appimage-bytes',
        'httpmotion_0.1.0_amd64.deb': 'deb-bytes',
      },
      'windows',
    );
    expect(result.files).toEqual(['HttpMotion-Setup-0.1.0.exe']);

    const linuxResult = await publish(
      installersDir,
      {
        'HttpMotion-0.1.0-x86_64.AppImage': 'appimage-bytes',
        'httpmotion_0.1.0_amd64.deb': 'deb-bytes',
      },
      'linux',
    );
    expect(linuxResult.files).toEqual([
      'HttpMotion-0.1.0-x64.AppImage',
      'HttpMotion-0.1.0-amd64.deb',
    ]);
  });

  it('[AC-007] falla sin build o version', async () => {
    const fakeRepo = await tempDir('httpmotion-repo-');
    const fakeDesktop = await tempDir('httpmotion-desktop-');
    await mkdir(path.join(fakeRepo, 'apps', 'api', 'dist'), { recursive: true });
    await mkdir(path.join(fakeRepo, 'apps', 'web', 'dist'), { recursive: true });
    await writeFiles(fakeDesktop, { 'package.json': '{}' });

    await expect(
      lib.validateInstallerInputs({ repoRoot: fakeRepo, desktopDir: fakeDesktop }),
    ).rejects.toThrow(/Falta apps\/api\/dist\/desktop\.js/);

    await writeFile(path.join(fakeRepo, 'apps', 'api', 'dist', 'desktop.js'), 'api');
    await expect(
      lib.validateInstallerInputs({ repoRoot: fakeRepo, desktopDir: fakeDesktop }),
    ).rejects.toThrow(/Falta apps\/web\/dist\/index\.html/);

    await writeFile(path.join(fakeRepo, 'apps', 'web', 'dist', 'index.html'), 'web');
    await writeFile(path.join(fakeRepo, 'apps', 'web', 'dist', 'icon.png'), 'icon');
    await expect(
      lib.validateInstallerInputs({ repoRoot: fakeRepo, desktopDir: fakeDesktop }),
    ).rejects.toThrow(/Falta el icono apps\/desktop\/assets\/icon\.png/);

    await mkdir(path.join(fakeDesktop, 'assets'), { recursive: true });
    await writeFile(path.join(fakeDesktop, 'assets', 'icon.png'), 'png');
    await expect(
      lib.validateInstallerInputs({ repoRoot: fakeRepo, desktopDir: fakeDesktop }),
    ).rejects.toThrow(/Falta el icono apps\/desktop\/assets\/icon\.ico/);

    await writeFile(path.join(fakeDesktop, 'assets', 'icon.ico'), 'ico');
    await expect(
      lib.validateInstallerInputs({ repoRoot: fakeRepo, desktopDir: fakeDesktop }),
    ).resolves.toBeUndefined();

    const installersDir = path.join(fakeRepo, 'installers');
    expect(await exists(installersDir)).toBe(false);
  });

  it('[AC-007] sin archivos parciales', async () => {
    const installersDir = await tempDir('httpmotion-installers-out-');
    const releaseDir = await tempDir('httpmotion-release-');
    await writeFiles(releaseDir, { 'HttpMotion-0.1.0-x64.AppImage': 'only-appimage' });

    await expect(
      lib.publishArtifacts({
        releaseDir,
        installersDir,
        version: '0.1.0',
        platform: 'linux',
        commit: COMMIT,
        builtAt: BUILT_AT,
      }),
    ).rejects.toThrow(/No se encontró el paquete \.deb/);
    expect(await exists(path.join(installersDir, '0.1.0'))).toBe(false);

    await expect(
      lib.publishArtifacts({
        releaseDir,
        installersDir,
        version: '0.1.0',
        platform: 'windows',
        commit: COMMIT,
        builtAt: BUILT_AT,
      }),
    ).rejects.toThrow(/No se encontró el instalador NSIS/);
    expect(await exists(path.join(installersDir, '0.1.0'))).toBe(false);

    await expect(
      lib.publishArtifacts({
        releaseDir,
        installersDir,
        version: '1.0',
        platform: 'windows',
        commit: COMMIT,
        builtAt: BUILT_AT,
      }),
    ).rejects.toThrow(/no es semántica válida/);
    expect(await exists(path.join(installersDir, '1.0'))).toBe(false);
  });

  it('[AC-008] installers ignorada por git', async () => {
    const gitignore = await readFile(path.join(repoRoot, '.gitignore'), 'utf8');
    expect(gitignore.split(/\r?\n/)).toContain('installers/');
    expect(gitignore.split(/\r?\n/)).toContain('apps/desktop/release/');
  });

  it('[AC-009] CI junta ambas plataformas', async () => {
    const workflow = await readFile(
      path.join(repoRoot, '.github', 'workflows', 'installers.yml'),
      'utf8',
    );
    expect(workflow).toMatch(/workflow_dispatch:/);
    expect(workflow).toMatch(/push:\s*\n\s*branches:\s*\[main\]/);
    expect(workflow).toMatch(/tags:\s*\n\s*-\s*"v\*"/);
    expect(workflow).toContain('windows-latest');
    expect(workflow).toContain('ubuntu-latest');
    expect(workflow).toContain('install-run-rush.js install');
    expect(workflow).toContain('install-run-rush.js build');
    expect(workflow).toContain('node scripts/installers.mjs');
    expect(workflow).toContain('merge-installers.mjs');
    expect(workflow).toContain('sha256sum --check SHA256SUMS.txt');
    expect(workflow).toContain('HttpMotion-installers-');
    expect(workflow).toContain('actions/upload-artifact@v4');
    expect(workflow).toContain('actions/download-artifact@v4');
    expect(workflow).toMatch(/collect:\s*\n\s*needs: \[check-tag, build\]/);

    const versionDir = await tempDir('httpmotion-merge-');
    await writeFiles(versionDir, {
      'HttpMotion-Setup-0.1.0.exe': 'exe',
      'HttpMotion-0.1.0-x64.AppImage': 'appimage',
    });
    await expect(lib.requireCompleteDistribution(versionDir, '0.1.0')).rejects.toThrow(
      /HttpMotion-0\.1\.0-amd64\.deb/,
    );
    await writeFile(path.join(versionDir, 'HttpMotion-0.1.0-amd64.deb'), 'deb');
    await expect(lib.requireCompleteDistribution(versionDir, '0.1.0')).resolves.toBeUndefined();
    expect(await lib.missingPlatforms(versionDir, '0.1.0')).toEqual([]);
  });

  it('[AC-010] CI valida tag sin secretos', async () => {
    const workflow = await readFile(
      path.join(repoRoot, '.github', 'workflows', 'installers.yml'),
      'utf8',
    );
    expect(workflow).toContain('La etiqueta v');
    expect(workflow).toContain('no coincide con la versión');
    expect(workflow).toContain('apps/desktop/package.json');
    expect(workflow).toContain('GITHUB_REF_NAME');
    expect(workflow).toMatch(/build:\s*\n\s*needs: check-tag/);
    expect(workflow).not.toMatch(/secrets\./);
    expect(workflow).not.toMatch(/git push/);
  });

  it('[AC-012] publica instaladores en GitHub Release siempre', async () => {
    const workflow = await readFile(
      path.join(repoRoot, '.github', 'workflows', 'installers.yml'),
      'utf8',
    );
    expect(workflow).toMatch(/on:[\s\S]*?push:[\s\S]*?branches:\s*\[main\]/);
    expect(workflow).toMatch(/on:[\s\S]*?workflow_dispatch:/);
    expect(workflow).toMatch(/on:[\s\S]*?tags:[\s\S]*?"v\*"/);
    expect(workflow).toMatch(/collect:[\s\S]*?permissions:\s*\n\s*contents: write/);
    expect(workflow).toContain('GH_TOKEN: ${{ github.token }}');
    expect(workflow).toContain('Publish installers to GitHub Release');
    expect(workflow).toContain('gh release view');
    expect(workflow).toContain('gh release upload "$TAG" "$DIR"/* --clobber');
    expect(workflow).toContain('gh release create "$TAG" "$DIR"/*');
    expect(workflow).toContain('--target "$TARGET"');
    expect(workflow).toContain('updates/latest.json');
    expect(workflow).toContain('SHA256SUMS.txt');
    expect(workflow).toContain('installers.json');
    expect(workflow).not.toMatch(/secrets\./);
  });

  it('[AC-006] conserva versiones anteriores', async () => {
    const installersDir = await tempDir('httpmotion-installers-out-');
    const first = await publish(
      installersDir,
      { 'HttpMotion Setup 0.1.0.exe': 'old-exe' },
      'windows',
      '0.1.0',
    );
    const firstManifest = await readFile(path.join(first.versionDir, 'installers.json'), 'utf8');

    const second = await publish(
      installersDir,
      { 'HttpMotion Setup 0.2.0.exe': 'new-exe' },
      'windows',
      '0.2.0',
    );

    expect(second.versionDir).toBe(path.join(installersDir, '0.2.0'));
    expect(await readFile(path.join(second.versionDir, 'HttpMotion-Setup-0.2.0.exe'), 'utf8')).toBe(
      'new-exe',
    );
    expect(await readFile(path.join(first.versionDir, 'HttpMotion-Setup-0.1.0.exe'), 'utf8')).toBe(
      'old-exe',
    );
    expect(await readFile(path.join(first.versionDir, 'installers.json'), 'utf8')).toBe(
      firstManifest,
    );
    expect(await readFile(path.join(second.versionDir, 'installers.json'), 'utf8')).toContain(
      '"version": "0.2.0"',
    );
  });

  it('[AC-011] recompila sin duplicados', async () => {
    const installersDir = await tempDir('httpmotion-installers-out-');
    await publish(installersDir, { 'HttpMotion Setup 0.1.0.exe': 'exe-v1' }, 'windows');
    await publish(
      installersDir,
      {
        'HttpMotion-0.1.0-x86_64.AppImage': 'appimage-v1',
        'httpmotion_0.1.0_amd64.deb': 'deb-v1',
      },
      'linux',
    );
    const rebuilt = await publish(
      installersDir,
      { 'HttpMotion Setup 0.1.0.exe': 'exe-v2' },
      'windows',
    );

    expect(
      await readFile(path.join(rebuilt.versionDir, 'HttpMotion-Setup-0.1.0.exe'), 'utf8'),
    ).toBe('exe-v2');
    expect(
      await readFile(path.join(rebuilt.versionDir, 'HttpMotion-0.1.0-x64.AppImage'), 'utf8'),
    ).toBe('appimage-v1');
    expect(
      await readFile(path.join(rebuilt.versionDir, 'HttpMotion-0.1.0-amd64.deb'), 'utf8'),
    ).toBe('deb-v1');

    const manifest = JSON.parse(
      await readFile(path.join(rebuilt.versionDir, 'installers.json'), 'utf8'),
    ) as DistributionManifest;
    expect(manifest.files).toHaveLength(3);
    expect(new Set(manifest.files.map((file) => file.name)).size).toBe(3);
    const exe = manifest.files.find((file) => file.name === 'HttpMotion-Setup-0.1.0.exe');
    expect(exe?.sha256).toBe(sha256('exe-v2'));

    const sums = (await readFile(path.join(rebuilt.versionDir, 'SHA256SUMS.txt'), 'utf8'))
      .trimEnd()
      .split('\n');
    expect(sums).toHaveLength(3);
    expect(new Set(sums.map((line) => line.split('  ')[1])).size).toBe(3);
    expect(sums.some((line) => line === `${sha256('exe-v2')}  HttpMotion-Setup-0.1.0.exe`)).toBe(
      true,
    );

    // También se puede regenerar el manifiesto sin volver a publicar artefactos.
    const again = await lib.regenerateDistribution(rebuilt.versionDir, {
      version: '0.1.0',
      commit: COMMIT,
      builtAt: BUILT_AT,
    });
    expect(again.files).toHaveLength(3);
  });
});
