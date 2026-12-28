import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const desktopDir = path.join(repoRoot, 'apps', 'desktop');

describe('Ventana de escritorio en Linux', () => {
  it('[AC-001] muestra la ventana principal y la de reporte aunque no llegue ready-to-show', async () => {
    const main = await readFile(path.join(desktopDir, 'main.cjs'), 'utf8');

    expect(main).toContain('const showWhenReady = (win, timeoutMs = 3000) => {');
    expect(main).toContain("win.once('ready-to-show', show);");
    expect(main).toContain("if (process.platform === 'linux') {");
    expect(main).toContain("win.webContents.once('did-finish-load', show);");
    expect(main).toContain("win.webContents.once('did-fail-load', show);");
    expect(main).toContain('const timer = setTimeout(show, timeoutMs);');
    expect(main).toContain('if (shown || win.isDestroyed()) return;');

    expect(main).toContain('showWhenReady(mainWindow);');
    expect(main).toContain('showWhenReady(reportWindow);');
    expect(main).not.toContain("mainWindow.once('ready-to-show'");
    expect(main).not.toContain("reportWindow.once('ready-to-show'");
  });

  it('[AC-002] usa ventana opaca y render por software en máquinas virtuales Linux', async () => {
    const main = await readFile(path.join(desktopDir, 'main.cjs'), 'utf8');
    const bootstrap = await readFile(path.join(desktopDir, 'bootstrap.cjs'), 'utf8');
    const linuxVm = await readFile(path.join(desktopDir, 'linux-vm.cjs'), 'utf8');

    expect(linuxVm).toContain('app.disableHardwareAcceleration();');
    expect(linuxVm).toContain("app.commandLine.appendSwitch('ozone-platform', 'x11');");
    expect(bootstrap).toContain('prepareLinuxVirtualMachine(app);');
    const whenReadyIndex = bootstrap.search(/\n\s*\.whenReady\(\)/);
    expect(whenReadyIndex).toBeGreaterThan(-1);
    expect(bootstrap.indexOf('prepareLinuxVirtualMachine(app);')).toBeLessThan(whenReadyIndex);
    expect(main).not.toContain('app.disableHardwareAcceleration();');
    expect(main).toContain("const useTransparentWindow = process.platform !== 'linux';");
    expect(main).toContain('transparent: useTransparentWindow,');
    expect(main).toContain("backgroundColor: useTransparentWindow ? '#00000000' : '#222222',");
  });
});
