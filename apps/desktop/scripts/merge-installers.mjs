import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  isValidVersion,
  readDesktopVersion,
  regenerateDistribution,
  requireCompleteDistribution,
} from './installers-lib.mjs';

const desktopDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = path.resolve(desktopDir, '..', '..');

function argValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function gitCommit() {
  if (process.env.GITHUB_SHA && /^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA)) {
    return process.env.GITHUB_SHA;
  }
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

async function main() {
  const version = argValue('--version') ?? (await readDesktopVersion(desktopDir));
  if (!isValidVersion(version)) {
    throw new Error(`La versión "${String(version)}" no es semántica válida (X.Y.Z).`);
  }
  const dirArg = argValue('--dir');
  const versionDir = dirArg ? path.resolve(dirArg) : path.join(repoRoot, 'installers', version);

  await requireCompleteDistribution(versionDir, version);
  const manifest = await regenerateDistribution(versionDir, {
    version,
    commit: gitCommit(),
    builtAt: new Date().toISOString(),
  });

  console.log(`Carpeta de instaladores completa en ${versionDir}.`);
  for (const file of manifest.files) {
    console.log(`  - ${file.name} (${file.platform} ${file.arch}, ${file.size} bytes)`);
  }
  console.log('SHA256SUMS.txt e installers.json regenerados.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
