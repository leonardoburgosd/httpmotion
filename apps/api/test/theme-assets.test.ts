import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { app } from '../src/app.js';

const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');

describe('Fuente Montserrat y ventana redondeada', () => {
  it('[AC-011] fuente local con licencia', async () => {
    const fontPath = path.join(repoRoot, 'apps', 'web', 'public', 'fonts', 'Montserrat-Variable.woff2');
    const licensePath = path.join(repoRoot, 'apps', 'web', 'public', 'fonts', 'Montserrat-OFL.txt');

    const info = await stat(fontPath);
    expect(info.size).toBeGreaterThan(1000);
    expect(info.size).toBeLessThanOrEqual(400 * 1024);

    const bytes = await readFile(fontPath);
    expect(bytes.subarray(0, 4).toString('latin1')).toBe('wOF2');

    const license = await readFile(licensePath, 'utf8');
    expect(license).toContain('SIL Open Font License');

    const desktopPackage = JSON.parse(
      await readFile(path.join(repoRoot, 'apps', 'desktop', 'package.json'), 'utf8'),
    ) as { build?: { files?: string[] } };
    expect(desktopPackage.build?.files ?? []).toContain('web/**/*');

    const prepare = await readFile(
      path.join(repoRoot, 'apps', 'desktop', 'scripts', 'prepare.mjs'),
      'utf8',
    );
    expect(prepare).toContain('Montserrat-Variable.woff2');
    expect(prepare).toContain('Montserrat-OFL.txt');
  });

  it('[AC-009] el API sirve la fuente local con tipo woff2', async () => {
    const font = await request(app).get('/fonts/Montserrat-Variable.woff2');
    expect(font.status).toBe(200);
    expect(font.headers['content-type']).toContain('font/woff2');

    const license = await request(app).get('/fonts/Montserrat-OFL.txt');
    expect(license.status).toBe(200);
    expect(license.text).toContain('SIL Open Font License');
  });

  it('[AC-012] la ventana de escritorio permite esquinas transparentes y redondeadas', async () => {
    const main = await readFile(path.join(repoRoot, 'apps', 'desktop', 'main.cjs'), 'utf8');
    expect(main).toContain("const useTransparentWindow = process.platform !== 'linux';");
    expect(main).toContain('transparent: useTransparentWindow,');
    expect(main).toContain("backgroundColor: useTransparentWindow ? '#00000000' : '#222222',");
    expect(main).toMatch(/frame:\s*false/);
  });

  it('[AC-014] redimensionar con esquinas', async () => {
    const main = await readFile(path.join(repoRoot, 'apps', 'desktop', 'main.cjs'), 'utf8');
    expect(main).toMatch(/resizable:\s*true/);
    expect(main).toMatch(/minWidth:\s*980/);
    expect(main).toMatch(/minHeight:\s*640/);
    expect(main).toMatch(/contextIsolation:\s*true/);
    expect(main).toMatch(/sandbox:\s*true/);
  });

  it('[AC-013] emite pantalla completa y maximizado al renderer', async () => {
    const main = await readFile(path.join(repoRoot, 'apps', 'desktop', 'main.cjs'), 'utf8');
    expect(main).toMatch(/fullscreen:\s*win\.isFullScreen\(\)/);
    for (const eventName of [
      'maximize',
      'unmaximize',
      'enter-full-screen',
      'leave-full-screen',
      'focus',
      'blur',
    ]) {
      expect(main).toContain(`'${eventName}'`);
    }

    const preload = await readFile(path.join(repoRoot, 'apps', 'desktop', 'preload.cjs'), 'utf8');
    expect(preload).toMatch(/typeof value\.fullscreen === 'boolean'/);
  });
});
