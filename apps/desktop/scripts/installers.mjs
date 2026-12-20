import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  isValidVersion,
  missingPlatforms,
  pathExists,
  publishArtifacts,
  readDesktopVersion,
  validateInstallerInputs,
} from './installers-lib.mjs';

const desktopDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = path.resolve(desktopDir, '..', '..');
const installersDir = path.join(repoRoot, 'installers');

function fail(message) {
  throw new Error(message);
}

function currentPlatform() {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'linux') return 'linux';
  fail(
    `Plataforma no soportada para generar instaladores: ${process.platform}. Usa Windows o Linux.`,
  );
}

function gitCommit() {
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: repoRoot,
      encoding: 'utf8',
    }).trim();
    return /^[0-9a-f]{40}$/.test(commit) ? commit : 'desconocido';
  } catch {
    return 'desconocido';
  }
}

function runBuilder(platform, outputDir) {
  const cli = path.join(desktopDir, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');
  const platformArgs =
    platform === 'windows' ? ['--win', 'nsis', '--x64'] : ['--linux', 'AppImage', 'deb', '--x64'];
  const args = [
    cli,
    ...platformArgs,
    '--publish',
    'never',
    `--config.directories.output=${outputDir}`,
  ];

  console.log(`Ejecutando electron-builder (${platform})…`);
  try {
    execFileSync(process.execPath, args, {
      cwd: desktopDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        CSC_IDENTITY_AUTO_DISCOVERY: 'false',
      },
    });
  } catch {
    fail(
      'electron-builder falló. No se modificó installers/. Revisa la salida anterior y vuelve a intentarlo.',
    );
  }
}

async function main() {
  const version = await readDesktopVersion(desktopDir);
  if (!isValidVersion(version)) {
    fail(
      `La versión "${String(version)}" de apps/desktop/package.json no es semántica válida (X.Y.Z).`,
    );
  }

  const platform = currentPlatform();
  await validateInstallerInputs({ repoRoot, desktopDir });

  console.log('Preparando api.cjs, web/ y build-info.json…');
  try {
    execFileSync(process.execPath, [path.join(desktopDir, 'scripts', 'prepare.mjs')], {
      cwd: desktopDir,
      stdio: 'inherit',
    });
  } catch {
    fail('No se pudo preparar el escritorio. No se modificó installers/.');
  }

  const tempOutput = await mkdtemp(path.join(os.tmpdir(), 'httpmotion-installers-'));
  let result;
  try {
    runBuilder(platform, tempOutput);
    const commit = gitCommit();
    result = await publishArtifacts({
      releaseDir: tempOutput,
      installersDir,
      version,
      platform,
      commit,
      builtAt: new Date().toISOString(),
    });
  } finally {
    await rm(tempOutput, { recursive: true, force: true }).catch(() => undefined);
  }

  console.log('');
  console.log(`Instaladores de HttpMotion ${version} generados en:`);
  console.log(`  ${result.versionDir}`);
  for (const file of result.manifest.files) {
    console.log(`  - ${file.name} (${file.platform} ${file.arch}, ${file.size} bytes)`);
  }
  const missing = await missingPlatforms(result.versionDir, version);
  console.log(`Plataforma generada: ${platform}.`);
  if (missing.length > 0) {
    console.log(
      `Pendiente: ${missing.join(', ')}. Genera los de la otra plataforma en su sistema o usa el workflow "Installers" de CI.`,
    );
  } else {
    console.log('La carpeta contiene instaladores de Windows y Linux.');
  }
  console.log('Verificación: SHA256SUMS.txt e installers.json regenerados.');
  if (!(await pathExists(path.join(result.versionDir, 'installers.json')))) {
    fail('No se generó installers.json.');
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
