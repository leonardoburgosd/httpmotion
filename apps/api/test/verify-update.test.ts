import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

interface ManifestFile {
  path: string;
  sha256: string;
  size: number;
}

interface Manifest {
  schema: 1;
  commit: string;
  version: string;
  publishedAt: string;
  notes: string;
  files: ManifestFile[];
}

interface VerifyUpdateLib {
  VERIFICATION_ERROR_MESSAGE: string;
  VERIFICATION_OK_MESSAGE: string;
  isAcceptedCommit(options: {
    manifestCommit?: unknown;
    expectedCommit?: unknown;
    isAncestor?: (ancestor: string, descendant: string) => boolean;
  }): boolean;
  compareManifestWithFiles(options: {
    manifest?: unknown;
    filesDir?: string;
  }): Promise<string[]>;
  compareRuntimeArtifacts(options: {
    updatesFilesDir?: string;
    desktopBuildDir?: string;
    desktopDir?: string;
    version?: string;
  }): Promise<string[]>;
}

interface Fixture {
  root: string;
  updatesFilesDir: string;
  buildDir: string;
  manifest: Manifest;
}

interface FakeRepo {
  root: string;
  fakeDesktop: string;
  baseCommit: string;
  updatesCommit: string;
  updatesFilesDir: string;
}

const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const desktopDir = path.join(repoRoot, 'apps', 'desktop');
const COMMIT_A = 'a'.repeat(40);
const COMMIT_B = 'b'.repeat(40);
const VERSION = '0.1.0';

const lib = (await import(
  new URL('../../desktop/scripts/verify-update-lib.mjs', import.meta.url).href
)) as VerifyUpdateLib;

const tempDirs: string[] = [];

async function tempDir(prefix = 'httpmotion-verify-test-') {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function writeFiles(root: string, files: Record<string, string>) {
  for (const [relativePath, content] of Object.entries(files)) {
    const target = path.join(root, ...relativePath.split('/'));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
  }
}

function sha256(content: string | Buffer) {
  return createHash('sha256').update(content).digest('hex');
}

async function walk(dir: string, base = dir): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...(await walk(full, base)));
    else if (entry.isFile()) result.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return result;
}

async function buildManifest(
  filesDir: string,
  commit: string,
  version = VERSION,
): Promise<Manifest> {
  const relativePaths = (await walk(filesDir)).sort();
  const files: ManifestFile[] = [];
  for (const relativePath of relativePaths) {
    const bytes = await readFile(path.join(filesDir, ...relativePath.split('/')));
    files.push({ path: relativePath, sha256: sha256(bytes), size: bytes.length });
  }
  return {
    schema: 1,
    commit,
    version,
    publishedAt: '2026-12-20T12:00:00.000Z',
    notes: 'Prueba de verificación',
    files,
  };
}

async function createFixture(): Promise<Fixture> {
  const root = await tempDir();
  const updatesFilesDir = path.join(root, 'updates', 'files');
  const buildDir = path.join(root, 'apps', 'desktop');
  const runtimeFiles: Record<string, string> = {
    'main.cjs': 'main-v1',
    'preload.cjs': 'preload-v1',
    'web/updater-lib.cjs': 'updater-v1',
    'api.cjs': 'api-v1',
    'build-info.json': `${JSON.stringify({
      version: VERSION,
      commit: 'c'.repeat(40),
      builtAt: '2026-12-20T11:00:00.000Z',
    })}\n`,
    'web/index.html': '<html></html>',
    'web/assets/app.js': 'console.log(1)',
  };
  await writeFiles(updatesFilesDir, runtimeFiles);
  await writeFiles(buildDir, {
    ...runtimeFiles,
    'build-info.json': `${JSON.stringify({
      version: VERSION,
      commit: COMMIT_B,
      builtAt: '2026-12-20T12:30:00.000Z',
    })}\n`,
    'package.json': `${JSON.stringify({ version: VERSION })}\n`,
  });
  const manifest = await buildManifest(updatesFilesDir, COMMIT_A);
  return { root, updatesFilesDir, buildDir, manifest };
}

function git(cwd: string, args: string[]) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

async function createFakeRepo(): Promise<FakeRepo> {
  const root = await tempDir('httpmotion-verify-cli-');
  const fakeDesktop = path.join(root, 'apps', 'desktop');
  const scriptsDir = path.join(fakeDesktop, 'scripts');
  await mkdir(scriptsDir, { recursive: true });
  await cp(
    path.join(desktopDir, 'scripts', 'verify-update.mjs'),
    path.join(scriptsDir, 'verify-update.mjs'),
  );
  await cp(
    path.join(desktopDir, 'scripts', 'verify-update-lib.mjs'),
    path.join(scriptsDir, 'verify-update-lib.mjs'),
  );

  const desktopFiles: Record<string, string> = {
    'main.cjs': 'main-v1',
    'preload.cjs': 'preload-v1',
    'web/updater-lib.cjs': 'updater-v1',
    'api.cjs': 'api-v1',
    'web/index.html': '<html></html>',
    'package.json': `${JSON.stringify({ version: VERSION })}\n`,
  };
  await writeFiles(fakeDesktop, desktopFiles);

  git(root, ['init']);
  git(root, ['config', 'user.name', 'Test']);
  git(root, ['config', 'user.email', 'test@example.com']);
  git(root, ['add', '-A']);
  git(root, ['commit', '-m', 'base']);
  const baseCommit = git(root, ['rev-parse', 'HEAD']);

  const updatesFilesDir = path.join(root, 'updates', 'files');
  await writeFiles(updatesFilesDir, {
    'main.cjs': 'main-v1',
    'preload.cjs': 'preload-v1',
    'web/updater-lib.cjs': 'updater-v1',
    'api.cjs': 'api-v1',
    'web/index.html': '<html></html>',
    'build-info.json': `${JSON.stringify({
      version: VERSION,
      commit: baseCommit,
      builtAt: '2026-12-20T11:00:00.000Z',
    })}\n`,
  });
  const manifest = await buildManifest(updatesFilesDir, baseCommit);
  await writeFile(
    path.join(root, 'updates', 'latest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );
  git(root, ['add', '-A']);
  git(root, ['commit', '-m', 'updates']);
  const updatesCommit = git(root, ['rev-parse', 'HEAD']);

  return { root, fakeDesktop, baseCommit, updatesCommit, updatesFilesDir };
}

function runVerify(repo: FakeRepo, githubSha?: string) {
  const env = { ...process.env };
  delete env.GITHUB_SHA;
  if (githubSha !== undefined) env.GITHUB_SHA = githubSha;
  return spawnSync(process.execPath, ['scripts/verify-update.mjs'], {
    cwd: repo.fakeDesktop,
    env,
    encoding: 'utf8',
  });
}

function mutation(fixture: Fixture, patch: (next: Fixture) => Promise<void> | void) {
  const next: Fixture = {
    ...fixture,
    manifest: structuredClone(fixture.manifest),
  };
  return Promise.resolve(patch(next)).then(() => next);
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

describe('Verificación de actualizaciones', () => {
  it('[AC-001] acepta commit actual o ancestro y rechaza otros', () => {
    expect(lib.isAcceptedCommit({ manifestCommit: COMMIT_A, expectedCommit: COMMIT_A })).toBe(true);
    expect(
      lib.isAcceptedCommit({
        manifestCommit: COMMIT_A,
        expectedCommit: COMMIT_B,
        isAncestor: (ancestor, descendant) => ancestor === COMMIT_A && descendant === COMMIT_B,
      }),
    ).toBe(true);
    expect(
      lib.isAcceptedCommit({
        manifestCommit: COMMIT_A,
        expectedCommit: COMMIT_B,
        isAncestor: () => false,
      }),
    ).toBe(false);
    expect(
      lib.isAcceptedCommit({
        manifestCommit: COMMIT_A,
        expectedCommit: COMMIT_B,
        isAncestor: () => {
          throw new Error('git no disponible');
        },
      }),
    ).toBe(false);
    expect(
      lib.isAcceptedCommit({ manifestCommit: 'abc', expectedCommit: COMMIT_A, isAncestor: () => true }),
    ).toBe(false);
    expect(
      lib.isAcceptedCommit({
        manifestCommit: COMMIT_A.toUpperCase(),
        expectedCommit: COMMIT_A,
        isAncestor: () => true,
      }),
    ).toBe(false);
    expect(lib.isAcceptedCommit({ manifestCommit: COMMIT_A, expectedCommit: 'xyz' })).toBe(false);
    expect(lib.isAcceptedCommit({})).toBe(false);
  });

  it('[AC-002] compara archivos con la compilacion actual', async () => {
    const base = await createFixture();
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: base.updatesFilesDir,
        desktopBuildDir: base.buildDir,
        desktopDir: base.buildDir,
        version: VERSION,
      }),
    ).toEqual([]);
    expect(
      await lib.compareManifestWithFiles({ manifest: base.manifest, filesDir: base.updatesFilesDir }),
    ).toEqual([]);

    const crlf = await mutation(base, async (next) => {
      const lfMain = 'main-v1\n';
      const lfIndex = '<html></html>\n';
      await writeFile(path.join(next.updatesFilesDir, 'main.cjs'), lfMain, 'utf8');
      await writeFile(path.join(next.buildDir, 'main.cjs'), lfMain, 'utf8');
      await writeFile(path.join(next.updatesFilesDir, 'web', 'index.html'), lfIndex, 'utf8');
      await writeFile(path.join(next.buildDir, 'web', 'index.html'), lfIndex, 'utf8');
      next.manifest = await buildManifest(next.updatesFilesDir, COMMIT_A);
      await writeFile(
        path.join(next.updatesFilesDir, 'main.cjs'),
        lfMain.replace(/\n/g, '\r\n'),
        'utf8',
      );
      await writeFile(
        path.join(next.buildDir, 'main.cjs'),
        lfMain.replace(/\n/g, '\r\n'),
        'utf8',
      );
      await writeFile(
        path.join(next.buildDir, 'web', 'index.html'),
        lfIndex.replace(/\n/g, '\r\r\n'),
        'utf8',
      );
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: crlf.updatesFilesDir,
        desktopBuildDir: crlf.buildDir,
        desktopDir: crlf.buildDir,
        version: VERSION,
      }),
    ).toEqual([]);
    expect(
      await lib.compareManifestWithFiles({ manifest: crlf.manifest, filesDir: crlf.updatesFilesDir }),
    ).toEqual([]);

    // build-info puede tener otro commit/builtAt (o faltar en la build) si coincide la versión.
    const differentBuildInfo = await mutation(base, async (next) => {
      const content = `${JSON.stringify({
        version: VERSION,
        commit: COMMIT_B,
        builtAt: '2026-12-21T00:00:00.000Z',
      })}\n`;
      await writeFile(path.join(next.updatesFilesDir, 'build-info.json'), content, 'utf8');
      next.manifest = await buildManifest(next.updatesFilesDir, COMMIT_A);
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: differentBuildInfo.updatesFilesDir,
        desktopBuildDir: differentBuildInfo.buildDir,
        desktopDir: differentBuildInfo.buildDir,
        version: VERSION,
      }),
    ).toEqual([]);

    const changedMain = await mutation(base, async (next) => {
      await writeFile(path.join(next.updatesFilesDir, 'main.cjs'), 'main-tampered', 'utf8');
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: changedMain.updatesFilesDir,
        desktopBuildDir: changedMain.buildDir,
        desktopDir: changedMain.buildDir,
        version: VERSION,
      }),
    ).toContainEqual(expect.stringContaining('main.cjs'));

    const missingPreload = await mutation(base, async (next) => {
      await rm(path.join(next.updatesFilesDir, 'preload.cjs'));
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: missingPreload.updatesFilesDir,
        desktopBuildDir: missingPreload.buildDir,
        desktopDir: missingPreload.buildDir,
        version: VERSION,
      }),
    ).toContainEqual(expect.stringContaining('preload.cjs'));

    const extraRoot = await mutation(base, async (next) => {
      await writeFile(path.join(next.updatesFilesDir, 'sobrante.txt'), 'x', 'utf8');
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: extraRoot.updatesFilesDir,
        desktopBuildDir: extraRoot.buildDir,
        desktopDir: extraRoot.buildDir,
        version: VERSION,
      }),
    ).toContainEqual(expect.stringContaining('sobrante.txt'));

    const extraWeb = await mutation(base, async (next) => {
      await writeFile(path.join(next.updatesFilesDir, 'web', 'old.js'), 'old', 'utf8');
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: extraWeb.updatesFilesDir,
        desktopBuildDir: extraWeb.buildDir,
        desktopDir: extraWeb.buildDir,
        version: VERSION,
      }),
    ).toContainEqual(expect.stringContaining('web/old.js'));

    const missingWeb = await mutation(base, async (next) => {
      await rm(path.join(next.updatesFilesDir, 'web', 'assets', 'app.js'));
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: missingWeb.updatesFilesDir,
        desktopBuildDir: missingWeb.buildDir,
        desktopDir: missingWeb.buildDir,
        version: VERSION,
      }),
    ).toContainEqual(expect.stringContaining('web/assets/app.js'));

    const buildWebChanged = await mutation(base, async (next) => {
      await writeFile(path.join(next.buildDir, 'web', 'index.html'), '<html>new</html>', 'utf8');
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: buildWebChanged.updatesFilesDir,
        desktopBuildDir: buildWebChanged.buildDir,
        desktopDir: buildWebChanged.buildDir,
        version: VERSION,
      }),
    ).toContainEqual(expect.stringContaining('web/index.html'));

    const invalidBuildInfo = await mutation(base, async (next) => {
      await writeFile(path.join(next.updatesFilesDir, 'build-info.json'), '{ roto', 'utf8');
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: invalidBuildInfo.updatesFilesDir,
        desktopBuildDir: invalidBuildInfo.buildDir,
        desktopDir: invalidBuildInfo.buildDir,
        version: VERSION,
      }),
    ).toContainEqual(expect.stringContaining('build-info.json'));

    const wrongVersion = await mutation(base, async (next) => {
      await writeFile(
        path.join(next.updatesFilesDir, 'build-info.json'),
        `${JSON.stringify({ version: '9.9.9', commit: COMMIT_A, builtAt: '2026-12-20T12:00:00.000Z' })}\n`,
        'utf8',
      );
    });
    expect(
      await lib.compareRuntimeArtifacts({
        updatesFilesDir: wrongVersion.updatesFilesDir,
        desktopBuildDir: wrongVersion.buildDir,
        desktopDir: wrongVersion.buildDir,
        version: VERSION,
      }),
    ).toContainEqual(expect.stringContaining('versión'));

    const badHash = await mutation(base, (next) => {
      const file = next.manifest.files.find((candidate) => candidate.path === 'main.cjs');
      if (file) {
        file.sha256 = '0'.repeat(64);
      }
    });
    expect(
      await lib.compareManifestWithFiles({ manifest: badHash.manifest, filesDir: badHash.updatesFilesDir }),
    ).toContainEqual(expect.stringContaining('main.cjs'));

    const badSize = await mutation(base, (next) => {
      const file = next.manifest.files.find((candidate) => candidate.path === 'api.cjs');
      if (file) {
        file.size += 1;
      }
    });
    expect(
      await lib.compareManifestWithFiles({ manifest: badSize.manifest, filesDir: badSize.updatesFilesDir }),
    ).toContainEqual(expect.stringContaining('api.cjs'));

    const missingListed = await mutation(base, (next) => {
      next.manifest.files.push({
        path: 'web/missing.js',
        sha256: sha256('missing'),
        size: 7,
      });
    });
    expect(
      await lib.compareManifestWithFiles({
        manifest: missingListed.manifest,
        filesDir: missingListed.updatesFilesDir,
      }),
    ).toContainEqual(expect.stringContaining('web/missing.js'));

    const unlistedFile = await mutation(base, async (next) => {
      await writeFile(path.join(next.updatesFilesDir, 'web', 'extra.js'), 'extra', 'utf8');
    });
    expect(
      await lib.compareManifestWithFiles({
        manifest: unlistedFile.manifest,
        filesDir: unlistedFile.updatesFilesDir,
      }),
    ).toContainEqual(expect.stringContaining('web/extra.js'));

    const invalidPath = await mutation(base, (next) => {
      next.manifest.files.push({
        path: '../evil.txt',
        sha256: sha256('evil'),
        size: 4,
      });
    });
    expect(
      await lib.compareManifestWithFiles({
        manifest: invalidPath.manifest,
        filesDir: invalidPath.updatesFilesDir,
      }),
    ).toContainEqual(expect.stringContaining('inválida'));
  });

  it('[AC-003] mensaje exacto y codigo de salida', { timeout: 15_000 }, async () => {
    expect(lib.VERIFICATION_ERROR_MESSAGE).toBe(
      'La carpeta updates/ no corresponde al commit actual. Ejecuta "rushx pack-update" en apps/desktop y sube los cambios.',
    );
    expect(lib.VERIFICATION_OK_MESSAGE).toBe(
      'updates/ corresponde a la compilación actual y sus hashes son válidos.',
    );

    const repo = await createFakeRepo();
    const manifestBefore = await readFile(path.join(repo.root, 'updates', 'latest.json'), 'utf8');
    const mainBefore = await readFile(path.join(repo.updatesFilesDir, 'main.cjs'), 'utf8');

    const ok = runVerify(repo);
    expect(ok.status).toBe(0);
    expect(ok.stdout.trim()).toBe(lib.VERIFICATION_OK_MESSAGE);
    expect(ok.stderr).toBe('');
    expect(await readFile(path.join(repo.root, 'updates', 'latest.json'), 'utf8')).toBe(manifestBefore);
    expect(await readFile(path.join(repo.updatesFilesDir, 'main.cjs'), 'utf8')).toBe(mainBefore);

    await writeFile(path.join(repo.updatesFilesDir, 'main.cjs'), 'main-tampered', 'utf8');
    const failed = runVerify(repo);
    expect(failed.status).toBe(1);
    expect(failed.stderr.trim()).toBe(lib.VERIFICATION_ERROR_MESSAGE);
    expect(failed.stdout).toBe('');
    expect(await readFile(path.join(repo.root, 'updates', 'latest.json'), 'utf8')).toBe(manifestBefore);

    await rm(path.join(repo.root, 'updates', 'latest.json'));
    const missing = runVerify(repo);
    expect(missing.status).toBe(1);
    expect(missing.stderr.trim()).toBe(lib.VERIFICATION_ERROR_MESSAGE);

    await writeFile(path.join(repo.root, 'updates', 'latest.json'), '{ roto', 'utf8');
    const invalid = runVerify(repo);
    expect(invalid.status).toBe(1);
    expect(invalid.stderr.trim()).toBe(lib.VERIFICATION_ERROR_MESSAGE);
  });

  it('[AC-004] workflow usa historial completo y orden correcto', async () => {
    const workflow = await readFile(
      path.join(repoRoot, '.github', 'workflows', 'ci.yml'),
      'utf8',
    );

    expect(workflow).toMatch(/fetch-depth:\s*0/);
    expect(workflow).not.toMatch(/fetch-depth:\s*[12]\b/);

    const install = workflow.indexOf('Rush install');
    const build = workflow.indexOf('Rush build');
    const verify = workflow.indexOf('Verify updates');
    const test = workflow.indexOf('Rush test');
    const lint = workflow.indexOf('Rush lint');
    expect(install).toBeGreaterThanOrEqual(0);
    expect(build).toBeGreaterThan(install);
    expect(verify).toBeGreaterThan(build);
    expect(test).toBeGreaterThan(verify);
    expect(lint).toBeGreaterThan(test);

    expect(workflow).toMatch(
      /name: Verify updates\r?\n\s+if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'\r?\n\s+working-directory: apps\/desktop\r?\n\s+run: node scripts\/verify-update\.mjs/,
    );
  });

  it('[AC-005] workflows solo de escritorio sin despliegue web', async () => {
    const workflows = await Promise.all(
      ['ci.yml', 'installers.yml'].map((name) =>
        readFile(path.join(repoRoot, '.github', 'workflows', name), 'utf8'),
      ),
    );

    for (const workflow of workflows) {
      expect(workflow).not.toMatch(/secrets\./);
      expect(workflow).not.toMatch(/git\s+push/);
      expect(workflow).not.toMatch(/github-pages|actions\/deploy-pages|deploy-pages|gh-pages/i);
      expect(workflow).not.toMatch(/vercel|netlify|surge\.sh|firebase\s+hosting/i);
      expect(workflow).not.toMatch(/upload-pages-artifact|upload-artifact.*web/i);
    }

    const ci = workflows[0] ?? '';
    const installers = workflows[1] ?? '';
    expect(ci).not.toMatch(/gh\s+release|softprops\/action-gh-release|action-gh-release/);
    expect(ci).not.toContain('upload-artifact');
    expect(ci).not.toMatch(/https?:\/\//);
    expect(installers).toContain('HttpMotion-installers-');
    expect(installers).toContain('actions/upload-artifact@v4');
    expect(installers).toContain('Publish installers to GitHub Release');
    expect(installers).toContain('gh release create');
    expect(installers).toContain('gh release upload');

    const desktopPackage = JSON.parse(
      await readFile(path.join(desktopDir, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string>; build: { files: string[] } };
    expect(desktopPackage.build.files).toContain('web/**/*');
    expect(desktopPackage.build.files).toContain('assets/icon.png');
  });

  it('[AC-006] CI compila y prueba todos los proyectos', async () => {
    const ci = await readFile(path.join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(ci).toContain('install-run-rush.js install');
    expect(ci).toContain('install-run-rush.js build --verbose');
    expect(ci).toContain('install-run-rush.js test --verbose');
    expect(ci).toContain('install-run-rush.js lint --verbose');
    expect(ci).toContain('node scripts/verify-update.mjs');
    expect(ci).not.toMatch(/rush\s+dev|vite\s+preview|npm\s+run\s+dev/);
    expect(ci).not.toMatch(/https?:\/\//);

    const desktopPackage = JSON.parse(
      await readFile(path.join(desktopDir, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string> };
    expect(desktopPackage.scripts.build).toBe('node scripts/prepare.mjs');

    const prepare = await readFile(path.join(desktopDir, 'scripts', 'prepare.mjs'), 'utf8');
    expect(prepare).toContain("'api.cjs'");
    expect(prepare).toContain("'web'");
    expect(prepare).toContain("'build-info.json'");
    expect(prepare).toContain('cp(webDist, webTarget');
  });

  it('[AC-007] verificacion local usa HEAD', async () => {
    const script = await readFile(path.join(desktopDir, 'scripts', 'verify-update.mjs'), 'utf8');
    expect(script).toContain('process.env.GITHUB_SHA');
    expect(script).toContain("['rev-parse', 'HEAD']");
    expect(script).toContain('merge-base');

    const repo = await createFakeRepo();
    expect(repo.baseCommit).not.toBe(repo.updatesCommit);

    const local = runVerify(repo);
    expect(local.status).toBe(0);
    expect(local.stdout.trim()).toBe(lib.VERIFICATION_OK_MESSAGE);

    const wrongSha = runVerify(repo, 'f'.repeat(40));
    expect(wrongSha.status).toBe(1);
    expect(wrongSha.stderr.trim()).toBe(lib.VERIFICATION_ERROR_MESSAGE);
  });

  it('[AC-008] pruebas y contratos actualizados', async () => {
    const desktopPackage = JSON.parse(
      await readFile(path.join(desktopDir, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    expect(desktopPackage.scripts['verify-update']).toBe('node scripts/verify-update.mjs');
    expect(desktopPackage.dependencies).toBeUndefined();

    const libSource = await readFile(
      path.join(desktopDir, 'scripts', 'verify-update-lib.mjs'),
      'utf8',
    );
    expect(libSource).not.toMatch(/from\s+['"](?!node:)/);
    expect(libSource).toContain('VERIFICATION_ERROR_MESSAGE');
    expect(libSource).toContain('compareRuntimeArtifacts');

    const spec006 = await readFile(
      path.join(repoRoot, 'specs', '006-app-updates', 'spec.md'),
      'utf8',
    );
    expect(spec006).toContain('ancestro');
    expect(spec006).toContain('compilación actual');
    expect(spec006).not.toContain('su `commit` no coincide con el commit subido');
    expect(spec006).toContain('fetch-depth: 0');

    const docs = await readFile(path.join(repoRoot, 'docs', 'flujo-implementacion.md'), 'utf8');
    expect(docs).toContain('fetch-depth: 0');
    expect(docs).toContain('ancestro');
    expect(docs).toContain('compilación actual');
    expect(docs).not.toContain('latest.json.commit === GITHUB_SHA');
  });
});
