import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DesktopBridge, UpdateBridge, UpdateState } from '@httpmotion/shared';

import { TitleBar } from '../src/components/TitleBar';
import { UpdateButton } from '../src/components/UpdateButton';

const COMMIT = 'abcdef1234567890abcdef1234567890abcdef12';

function idleState(overrides: Partial<UpdateState> = {}): UpdateState {
  return { phase: 'idle', available: null, progress: null, error: null, ...overrides };
}

function availableState(): UpdateState {
  return idleState({
    phase: 'available',
    available: { commit: COMMIT, version: '0.2.0', notes: 'Variables' },
  });
}

function createUpdater(initial: UpdateState = availableState()) {
  let listener: ((state: UpdateState) => void) | null = null;
  const bridge: UpdateBridge = {
    getState: vi.fn().mockResolvedValue(initial),
    check: vi.fn().mockResolvedValue(initial),
    install: vi.fn().mockResolvedValue({ ok: true }),
    onStateChange: vi.fn((callback) => {
      listener = callback;
      return () => {
        listener = null;
      };
    }),
  };

  return {
    bridge,
    emit: (state: UpdateState) => {
      listener?.(state);
    },
  };
}

function createDesktopBridge(): DesktopBridge {
  return {
    minimize: vi.fn(),
    toggleMaximize: vi.fn(),
    close: vi.fn(),
    isMaximized: vi.fn().mockResolvedValue(false),
    onWindowStateChange: vi.fn(() => () => undefined),
  };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

afterEach(() => {
  delete window.httpmotionUpdater;
  delete window.httpmotionDesktop;
});

describe('UpdateButton', () => {
  it('[AC-002] muestra Actualizar cuando hay una versión nueva publicada', async () => {
    const { bridge } = createUpdater();
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    const button = screen.getByRole('button', { name: 'Instalar actualización' });
    expect(button).toHaveTextContent('Actualizar');
    expect(button).toHaveAttribute('title', 'Actualización disponible: abcdef1 · v0.2.0');
    expect(bridge.check).toHaveBeenCalledTimes(1);
  });

  it('[AC-003] no renderiza nada sin puente de actualizaciones (ni en navegador ni en desarrollo)', () => {
    const { container } = render(<UpdateButton />);
    expect(container).toBeEmptyDOMElement();
  });

  it('[AC-004] no muestra nada cuando está al día', async () => {
    const { bridge } = createUpdater(idleState());
    window.httpmotionUpdater = bridge;
    const { container } = render(<UpdateButton />);
    await flush();

    expect(container).toBeEmptyDOMElement();
  });

  it('[AC-005] pide confirmación y cancelar no descarga nada', async () => {
    const { bridge } = createUpdater();
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'Instalar actualización' }));
    const dialog = screen.getByRole('dialog', {
      name: '¿Instalar la actualización? La app se reiniciará.',
    });
    expect(dialog).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bridge.install).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Instalar actualización' })).toHaveTextContent(
      'Actualizar',
    );
  });

  it('[AC-005] cierra la confirmación con Escape sin instalar', async () => {
    const { bridge } = createUpdater();
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'Instalar actualización' }));
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bridge.install).not.toHaveBeenCalled();
  });

  it('[AC-006] al confirmar llama a install y muestra descarga y aplicación deshabilitadas', async () => {
    const { bridge, emit } = createUpdater();
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'Instalar actualización' }));
    fireEvent.click(screen.getByRole('button', { name: 'Instalar' }));
    expect(bridge.install).toHaveBeenCalledTimes(1);

    act(() => emit(idleState({ phase: 'downloading', progress: { done: 1, total: 3 } })));
    const downloading = screen.getByRole('button', { name: 'Instalar actualización' });
    expect(downloading).toHaveTextContent('Descargando…');
    expect(downloading).toBeDisabled();
    expect(downloading).toHaveAttribute('aria-busy', 'true');

    act(() => emit(idleState({ phase: 'applying' })));
    const applying = screen.getByRole('button', { name: 'Instalar actualización' });
    expect(applying).toHaveTextContent('Aplicando…');
    expect(applying).toBeDisabled();
    expect(applying).toHaveAttribute('aria-busy', 'true');
  });

  it('[AC-007] anuncia la actualización instalada antes de reiniciar', async () => {
    const { bridge, emit } = createUpdater();
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    act(() => emit(idleState({ phase: 'installed' })));
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Actualización instalada. Reiniciando…');
    expect(screen.queryByRole('button', { name: 'Instalar actualización' })).not.toBeInTheDocument();
  });

  it('[AC-008] muestra el error de archivo dañado y permite reintentar', async () => {
    const { bridge, emit } = createUpdater();
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    act(() =>
      emit(
        idleState({
          phase: 'error',
          available: { commit: COMMIT, version: '0.2.0', notes: 'Variables' },
          error: 'El archivo descargado está dañado. Inténtalo de nuevo.',
        }),
      ),
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'El archivo descargado está dañado. Inténtalo de nuevo.',
    );
    const retry = screen.getByRole('button', { name: 'Instalar actualización' });
    expect(retry).toHaveTextContent('Reintentar');
    fireEvent.click(retry);
    expect(bridge.install).toHaveBeenCalledTimes(1);
  });

  it('[AC-008] muestra el error de permisos', async () => {
    const { bridge, emit } = createUpdater();
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    act(() =>
      emit(
        idleState({
          phase: 'error',
          error: 'No se pudo escribir en la carpeta de la app. Reinstala HttpMotion.',
        }),
      ),
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'No se pudo escribir en la carpeta de la app. Reinstala HttpMotion.',
    );
  });

  it('[AC-008] usa el mensaje de error del resultado fallido de install', async () => {
    const { bridge } = createUpdater();
    bridge.install = vi.fn().mockResolvedValue({
      ok: false,
      error: 'No se pudo comprobar la actualización.',
    });
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'Instalar actualización' }));
    fireEvent.click(screen.getByRole('button', { name: 'Instalar' }));
    await flush();

    expect(screen.getByRole('status')).toHaveTextContent('No se pudo comprobar la actualización.');
  });

  it('[AC-010] ignora la instalación mientras descarga', async () => {
    const { bridge, emit } = createUpdater();
    window.httpmotionUpdater = bridge;
    render(<UpdateButton />);
    await flush();

    act(() => emit(idleState({ phase: 'downloading', progress: { done: 0, total: 2 } })));
    const button = screen.getByRole('button', { name: 'Instalar actualización' });
    fireEvent.click(button);
    expect(bridge.install).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('[AC-015] respeta el orden de tabulación después de Nueva request y antes de los botones de ventana', async () => {
    const { bridge } = createUpdater();
    window.httpmotionUpdater = bridge;
    window.httpmotionDesktop = createDesktopBridge();
    render(
      <TitleBar view="proyectos" onViewChange={() => undefined} onNewRequest={() => undefined} />,
    );
    await flush();

    const names = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim());
    expect(names).toEqual([
      'Proyectos',
      'Editor',
      'IA',
      '+ Nueva request',
      'Instalar actualización',
      'Minimizar',
      'Maximizar',
      'Cerrar',
    ]);
  });
});
