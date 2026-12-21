import { execFileSync } from 'node:child_process';
import { access, cp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const desktopDir = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = path.resolve(desktopDir, '..', '..');
const apiEntry = path.join(repoRoot, 'apps', 'api', 'dist', 'desktop.js');
const webDist = path.join(repoRoot, 'apps', 'web', 'dist');

function gitCommit() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  } catch {
    return 'desconocido';
  }
}

async function requirePath(target, hint) {
  try {
    await access(target);
  } catch {
    throw new Error(`Falta ${target}. ${hint}`);
  }
}

await requirePath(apiEntry, 'Ejecuta "rush build" antes de empaquetar.');
await requirePath(
  path.join(webDist, 'index.html'),
  'Ejecuta "rush build" (compila apps/web) antes de empaquetar.',
);

for (const [target, label] of [
  [path.join(webDist, 'fonts', 'Montserrat-Variable.woff2'), 'apps/web/public/fonts/Montserrat-Variable.woff2'],
  [path.join(webDist, 'fonts', 'Montserrat-OFL.txt'), 'apps/web/public/fonts/Montserrat-OFL.txt'],
]) {
  try {
    await access(target);
  } catch {
    throw new Error(`Falta la fuente ${label}. Ejecuta 'rush build' (incluye la copia de public/) antes de empaquetar.`);
  }
}

const iconHint = 'Genera los iconos desde apps/desktop/assets/icon-source.png.';
for (const [target, label] of [
  [path.join(desktopDir, 'assets', 'icon.png'), 'apps/desktop/assets/icon.png'],
  [path.join(desktopDir, 'assets', 'icon.ico'), 'apps/desktop/assets/icon.ico'],
  [path.join(webDist, 'icon.png'), 'apps/web/dist/icon.png'],
]) {
  try {
    await access(target);
  } catch {
    throw new Error(`Falta el icono ${label}. ${iconHint}`);
  }
}

console.log('Empaquetando el API en api.cjs…');
await build({
  entryPoints: [apiEntry],
  outfile: path.join(desktopDir, 'api.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'warning',
});

console.log('Copiando la web compilada…');
const webTarget = path.join(desktopDir, 'web');
await rm(webTarget, { recursive: true, force: true });
await cp(webDist, webTarget, { recursive: true });
await cp(path.join(desktopDir, 'updater-lib.cjs'), path.join(webTarget, 'updater-lib.cjs'));

console.log('Escribiendo build-info.json…');
const desktopPackage = JSON.parse(
  await readFile(path.join(desktopDir, 'package.json'), 'utf8'),
);
await writeFile(
  path.join(desktopDir, 'build-info.json'),
  `${JSON.stringify(
    {
      version: desktopPackage.version,
      commit: gitCommit(),
      builtAt: new Date().toISOString(),
    },
    null,
    2,
  )}\n`,
  'utf8',
);

console.log('Listo: api.cjs, web/ y build-info.json preparados para electron-builder.');
