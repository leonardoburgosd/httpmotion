import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppFailure, AppState, DiagnosticsSnapshot } from '@httpmotion/shared';

const apiMock = vi.hoisted(() => ({
  state: vi.fn(),
  projects: vi.fn(),
  diagnostics: vi.fn(),
  reportFailure: vi.fn(),
  clearDiagnostics: vi.fn(),
  saveVariables: vi.fn(),
}));

vi.mock('../src/lib/client', () => ({ api: apiMock }));

import { App } from '../src/App';

const emptyState: AppState = {
  collections: [],
  history: [],
  projects: [],
  variables: [],
};

const failure: AppFailure = {
  id: 'f1',
  sequence: 1,
  at: '2026-12-20T10:00:00.000Z',
  kind: 'renderer',
  fatal: false,
  message: 'Error capturado',
  stack: 'Error: Error capturado\n    at App (app.tsx:1:1)',
  context: 'log de prueba',
  count: 1,
  lastAt: '2026-12-20T10:00:00.000Z',
};

const snapshot: DiagnosticsSnapshot = {
  failures: [failure],
  build: { version: '0.7.0', commit: 'c0ffee1' },
};

beforeEach(() => {
  apiMock.state.mockReset().mockResolvedValue(emptyState);
  apiMock.projects.mockReset().mockResolvedValue([]);
  apiMock.diagnostics.mockReset().mockResolvedValue(snapshot);
  apiMock.reportFailure.mockReset().mockResolvedValue({ failure });
  apiMock.clearDiagnostics.mockReset().mockResolvedValue(undefined);
  apiMock.saveVariables.mockReset().mockResolvedValue({ variables: [] });
});

describe('Reporte de fallos en la aplicación', () => {
  it('[AC-008] registra errores no capturados como fallos no fatales sin abrir ventanas', async () => {
    render(<App />);
    await waitFor(() => expect(apiMock.state).toHaveBeenCalled());

    window.dispatchEvent(
      new ErrorEvent('error', {
        message: 'Fallo no capturado',
        error: new Error('Fallo no capturado'),
      }),
    );

    await waitFor(() =>
      expect(apiMock.reportFailure).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'renderer',
          fatal: false,
          message: 'Fallo no capturado',
        }),
      ),
    );
    expect(screen.queryByRole('dialog', { name: 'Reportar un problema' })).not.toBeInTheDocument();

    const rejection = new Event('unhandledrejection');
    Object.defineProperty(rejection, 'reason', { value: new Error('Promesa rechazada') });
    window.dispatchEvent(rejection);

    await waitFor(() =>
      expect(apiMock.reportFailure).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'renderer',
          fatal: false,
          message: 'Promesa rechazada',
        }),
      ),
    );
  });

  it('[AC-001] abre la pantalla de reporte desde Reportar un problema con el último fallo', async () => {
    render(<App />);
    await waitFor(() => expect(apiMock.projects).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: 'Reportar un problema' }));

    const dialog = await screen.findByRole('dialog', { name: 'Reportar un problema' });
    expect(dialog).toBeInTheDocument();
    expect(await screen.findByText(/Error capturado/)).toBeInTheDocument();
    expect(screen.getByLabelText('Qué pasó')).toHaveValue('');
  });
});
