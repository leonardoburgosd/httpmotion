import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DesktopBridge, DesktopWindowState } from '@httpmotion/shared';

import { TitleBar, type View } from '../src/components/TitleBar';

function createBridge(overrides: Partial<DesktopBridge> = {}) {
  let listener: ((state: DesktopWindowState) => void) | null = null;
  const bridge: DesktopBridge = {
    minimize: vi.fn(),
    toggleMaximize: vi.fn(),
    close: vi.fn(),
    isMaximized: vi.fn().mockResolvedValue(false),
    onWindowStateChange: vi.fn((callback) => {
      listener = callback;
      return () => {
        listener = null;
      };
    }),
    ...overrides,
  };

  return {
    bridge,
    emit: (state: DesktopWindowState) => {
      listener?.(state);
    },
  };
}

function renderBar(
  options: { view?: View; bridge?: DesktopBridge; onViewChange?: (view: View) => void } = {},
) {
  const onViewChange = options.onViewChange ?? vi.fn();
  const onNewRequest = vi.fn();
  if (options.bridge) window.httpmotionDesktop = options.bridge;

  render(
    <TitleBar view={options.view ?? 'proyectos'} onViewChange={onViewChange} onNewRequest={onNewRequest} />,
  );

  return { onViewChange, onNewRequest };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

afterEach(() => {
  delete window.httpmotionDesktop;
});

describe('TitleBar', () => {
  it('[AC-002] muestra icono, nombre y botones de ventana en orden', async () => {
    const { bridge } = createBridge();
    renderBar({ bridge });
    await flush();

    const bar = screen.getByRole('banner');
    expect(bar).toHaveClass('topbar', 'desktop');
    expect(bar.querySelector('img[src="/icon.png"]')).not.toBeNull();
    expect(bar).toHaveTextContent('HttpMotion');

    const labels = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent);
    expect(labels.slice(-3)).toEqual(['Minimizar', 'Maximizar', 'Cerrar']);
  });

  it('[AC-003] minimiza, maximiza, restaura y cierra la ventana', async () => {
    const { bridge, emit } = createBridge();
    renderBar({ bridge });
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'Minimizar' }));
    expect(bridge.minimize).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(bridge.close).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Maximizar' }));
    expect(bridge.toggleMaximize).toHaveBeenCalledTimes(1);

    act(() => emit({ maximized: true, fullscreen: false, focused: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Restaurar' }));
    expect(bridge.toggleMaximize).toHaveBeenCalledTimes(2);
  });

  it('[AC-004] maximiza con doble clic en la zona vacía y no en un tab', async () => {
    const { bridge } = createBridge();
    const { onViewChange } = renderBar({ bridge });
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'Editor' }));
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Editor' }));
    expect(bridge.toggleMaximize).not.toHaveBeenCalled();
    expect(onViewChange).toHaveBeenCalledWith('editor');
  });

  it('[AC-004] el doble clic en el fondo de la barra alterna maximizado', async () => {
    const { bridge } = createBridge();
    renderBar({ bridge });
    await flush();

    fireEvent.doubleClick(screen.getByRole('banner'));
    expect(bridge.toggleMaximize).toHaveBeenCalledTimes(1);
  });

  it('[AC-005] no muestra el texto descriptivo de la cabecera', () => {
    renderBar();
    expect(screen.queryByText(/Cliente HTTP para probar endpoints/)).not.toBeInTheDocument();
  });

  it('[AC-006] coloca los tabs a la izquierda y Nueva request a la derecha', () => {
    const { bridge } = createBridge();
    renderBar({ bridge });

    const bar = screen.getByRole('banner');
    const children = Array.from(bar.children);
    expect(children[0]).toHaveClass('brand');
    expect(children[1]).toHaveClass('view-nav');
    expect(children[2]).toHaveClass('topbar-spacer');
    expect(children[3]).toHaveTextContent('+ Nueva request');
    expect(children[4]).toHaveClass('window-controls');

    const tabs = screen
      .getByRole('navigation', { name: 'Vistas' })
      .querySelectorAll('button');
    expect(Array.from(tabs).map((tab) => tab.textContent)).toEqual(['Proyectos', 'Editor', 'IA']);
  });

  it('[AC-007] oculta los controles de ventana en el navegador', () => {
    renderBar();

    const bar = screen.getByRole('banner');
    expect(bar).toHaveClass('topbar');
    expect(bar).not.toHaveClass('desktop');
    expect(screen.queryByRole('button', { name: 'Minimizar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Maximizar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cerrar' })).not.toBeInTheDocument();
    expect(bar.querySelector('.window-controls')).toBeNull();
    expect(screen.getByRole('button', { name: '+ Nueva request' })).toBeInTheDocument();
  });

  it('[AC-008] tolera fallos del puente de ventana sin romper la app', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { bridge } = createBridge({
      minimize: vi.fn(() => {
        throw new Error('puente caído');
      }),
      toggleMaximize: vi.fn(() => {
        throw new Error('puente caído');
      }),
      close: vi.fn(() => {
        throw new Error('puente caído');
      }),
      isMaximized: vi.fn().mockRejectedValue(new Error('puente caído')),
      onWindowStateChange: vi.fn(() => {
        throw new Error('puente caído');
      }),
    });
    renderBar({ bridge });
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'Minimizar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Maximizar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByText('HttpMotion')).toBeInTheDocument();
    expect(screen.queryByText(/puente caído/)).not.toBeInTheDocument();
    consoleError.mockRestore();
  });

  it('[AC-009] expone nombres accesibles y orden de foco visual', async () => {
    const { bridge } = createBridge();
    renderBar({ bridge });
    await flush();

    const names = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim());
    expect(names).toEqual([
      'Proyectos',
      'Editor',
      'IA',
      '+ Nueva request',
      'Minimizar',
      'Maximizar',
      'Cerrar',
    ]);
  });

  it('[AC-010] actualiza el botón cuando el estado cambia por fuera', async () => {
    const { bridge, emit } = createBridge();
    renderBar({ bridge });
    await flush();

    act(() => emit({ maximized: true, fullscreen: false, focused: true }));
    expect(screen.getByRole('button', { name: 'Restaurar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Maximizar' })).not.toBeInTheDocument();

    act(() => emit({ maximized: false, fullscreen: false, focused: true }));
    expect(screen.getByRole('button', { name: 'Maximizar' })).toBeInTheDocument();
  });

  it('[AC-012] marca la barra como inactiva al perder el foco', async () => {
    const { bridge, emit } = createBridge();
    renderBar({ bridge });
    await flush();

    const bar = screen.getByRole('banner');
    expect(bar).toHaveAttribute('data-focused', 'true');

    act(() => emit({ maximized: false, fullscreen: false, focused: false }));
    expect(bar).toHaveAttribute('data-focused', 'false');

    act(() => emit({ maximized: false, fullscreen: false, focused: true }));
    expect(bar).toHaveAttribute('data-focused', 'true');
  });
});
