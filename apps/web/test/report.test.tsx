import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { AppFailure, BuildInfo } from '@httpmotion/shared';

import { ReportView } from '../src/components/ReportView';

const buildInfo: BuildInfo = { version: '0.7.0', commit: 'c0ffee1' };

function failure(overrides: Partial<AppFailure> = {}): AppFailure {
  return {
    id: 'f1',
    sequence: 1,
    at: '2026-12-20T10:00:00.000Z',
    kind: 'renderer',
    fatal: false,
    message: 'Error de prueba',
    stack: 'Error: Error de prueba\n    at App (app.tsx:1:1)',
    context: 'ultima linea de log',
    count: 1,
    lastAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

function renderView(overrides: Partial<Parameters<typeof ReportView>[0]> = {}) {
  const props = {
    failures: [failure()],
    buildInfo,
    platform: 'win32',
    autoOpen: true,
    onOpenExternal: vi.fn().mockResolvedValue(true),
    onCopyReport: vi.fn().mockResolvedValue(true),
    onClearFailures: vi.fn().mockResolvedValue(undefined),
    onDiscard: vi.fn(),
    ...overrides,
  };
  render(<ReportView {...props} />);
  return props;
}

describe('Pantalla de reporte de fallos', () => {
  it('[AC-001] muestra la descripción vacía y la traza del último fallo en la vista previa', () => {
    renderView();

    expect(screen.getByRole('dialog', { name: 'Reportar un problema' })).toBeInTheDocument();
    expect(screen.getByLabelText('Qué pasó')).toHaveValue('');
    const preview = screen.getByText(/Error: Error de prueba/);
    expect(preview).toBeInTheDocument();
    expect(preview.textContent).toContain('ultima linea de log');
    expect(screen.getByLabelText('Qué pasó')).toHaveFocus();
  });

  it('[AC-002] deshabilita Abrir issue con menos de 10 caracteres y muestra la ayuda', () => {
    renderView();
    const button = screen.getByRole('button', { name: 'Abrir issue en GitHub' });
    const description = screen.getByLabelText('Qué pasó');

    expect(button).toBeDisabled();
    expect(
      screen.getByText('Cuenta qué estabas haciendo cuando falló (mínimo 10 caracteres).'),
    ).toBeInTheDocument();
    expect(description).toHaveAttribute('aria-required', 'true');
    expect(description).toHaveAttribute('aria-describedby', 'report-help');

    fireEvent.change(description, { target: { value: 'corto' } });
    expect(button).toBeDisabled();

    fireEvent.change(description, { target: { value: 'Esto ya tiene diez caracteres' } });
    expect(button).not.toBeDisabled();
  });

  it('[AC-003] abre el issue del repositorio con título y cuerpo del contrato', async () => {
    const onOpenExternal = vi.fn().mockResolvedValue(true);
    renderView({ onOpenExternal });

    fireEvent.change(screen.getByLabelText('Qué pasó'), {
      target: { value: 'Falló al enviar la request de usuarios' },
    });
    fireEvent.change(screen.getByLabelText('Contacto (opcional)'), {
      target: { value: 'ana@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir issue en GitHub' }));

    await waitFor(() => expect(onOpenExternal).toHaveBeenCalledTimes(1));
    const url = onOpenExternal.mock.calls[0]?.[0] as string;
    expect(url.startsWith('https://github.com/leonardoburgosd/httpmotion/issues/new?')).toBe(true);
    expect(url).toContain(`title=${encodeURIComponent('[Reporte] Error de prueba')}`);
    expect(url).toContain('labels=bug');
    expect(url).toContain(encodeURIComponent('Falló al enviar la request de usuarios'));
    expect(url).toContain(encodeURIComponent('ana@example.com'));
  });

  it('[AC-004] sin fallos muestra el estado vacío y permite reportar con los datos del entorno', async () => {
    const onOpenExternal = vi.fn().mockResolvedValue(true);
    renderView({ failures: [], onOpenExternal });

    expect(screen.getByText('No hay fallos recientes registrados.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Qué pasó'), {
      target: { value: 'No aparece la ventana al abrir la aplicación' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir issue en GitHub' }));

    await waitFor(() => expect(onOpenExternal).toHaveBeenCalledTimes(1));
    const url = onOpenExternal.mock.calls[0]?.[0] as string;
    expect(decodeURIComponent(url)).toContain('0.7.0');
    expect(decodeURIComponent(url)).toContain('c0ffee1');
    expect(decodeURIComponent(url)).toContain('win32');
  });

  it('[AC-005] muestra el error si no se puede abrir el navegador y deja Copiar reporte disponible', async () => {
    const onOpenExternal = vi.fn().mockResolvedValue(false);
    const onCopyReport = vi.fn().mockResolvedValue(true);
    renderView({ onOpenExternal, onCopyReport });

    fireEvent.change(screen.getByLabelText('Qué pasó'), {
      target: { value: 'Falló al abrir el navegador externo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Abrir issue en GitHub' }));

    expect(
      await screen.findByText('No se pudo abrir el navegador. Copia el reporte y pégalo en GitHub.'),
    ).toBeInTheDocument();
    const copy = screen.getByRole('button', { name: 'Copiar reporte' });
    expect(copy).not.toBeDisabled();
    fireEvent.click(copy);
    await waitFor(() => expect(onCopyReport).toHaveBeenCalledTimes(1));
  });

  it('[AC-011] excluye los detalles técnicos cuando el interruptor está desmarcado', async () => {
    const onCopyReport = vi.fn().mockResolvedValue(true);
    renderView({ onCopyReport });

    fireEvent.change(screen.getByLabelText('Qué pasó'), {
      target: { value: 'La app se quedó colgada al guardar' },
    });
    fireEvent.click(screen.getByLabelText('Incluir detalles técnicos'));
    fireEvent.click(screen.getByRole('button', { name: 'Copiar reporte' }));

    await waitFor(() => expect(onCopyReport).toHaveBeenCalledTimes(1));
    const body = onCopyReport.mock.calls[0]?.[0] as string;
    expect(body).toContain('La app se quedó colgada al guardar');
    expect(body).not.toContain('0.7.0');
    expect(body).not.toContain('c0ffee1');
    expect(body).not.toContain('win32');
    expect(body).not.toContain('Error: Error de prueba');
    expect(body).not.toContain('### Detalles técnicos');
  });

  it('[AC-012] la vista previa coincide carácter a carácter con el cuerpo copiado', async () => {
    const onCopyReport = vi.fn().mockResolvedValue(true);
    renderView({ onCopyReport });

    fireEvent.change(screen.getByLabelText('Qué pasó'), {
      target: { value: 'Falla con **markdown** y <b>html</b>' },
    });
    fireEvent.change(screen.getByLabelText('Contacto (opcional)'), {
      target: { value: 'leo@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Copiar reporte' }));
    await waitFor(() => expect(onCopyReport).toHaveBeenCalledTimes(1));

    const preview = document.querySelector('.report-preview pre');
    expect(preview?.textContent).toBe(onCopyReport.mock.calls[0]?.[0]);
    expect(preview?.textContent).not.toContain('<b>html</b>');
  });

  it('[AC-014] borra los fallos guardados y vuelve al estado vacío', async () => {
    const onClearFailures = vi.fn().mockResolvedValue(undefined);
    renderView({ onClearFailures });

    fireEvent.click(screen.getByRole('button', { name: 'Borrar fallos guardados' }));

    await waitFor(() => expect(onClearFailures).toHaveBeenCalledTimes(1));
    expect(screen.getByText('No hay fallos recientes registrados.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Borrar fallos guardados' })).toBeDisabled();
  });

  it('[AC-015] copia el cuerpo y anuncia Reporte copiado.', async () => {
    const onCopyReport = vi.fn().mockResolvedValue(true);
    renderView({ onCopyReport });

    fireEvent.change(screen.getByLabelText('Qué pasó'), {
      target: { value: 'Error al copiar el reporte de prueba' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Copiar reporte' }));

    expect(await screen.findByText('Reporte copiado.')).toBeInTheDocument();
    expect(onCopyReport).toHaveBeenCalledTimes(1);
  });

  it('[AC-016] avisa cuando la traza se recorta para caber en el issue', () => {
    const stack = Array.from({ length: 200 }, (_, index) => `at frame ${index} ${'x'.repeat(120)}`).join(
      '\n',
    );
    const context = Array.from({ length: 500 }, (_, index) => `log ${index} ${'y'.repeat(120)}`).join(
      '\n',
    );
    renderView({ failures: [failure({ stack, context })] });

    expect(
      screen.getByText('La traza se recortó para que quepa en el issue.'),
    ).toBeInTheDocument();
  });

  it('[AC-017] muestra el contador y la hora del último fallo agrupado', () => {
    const lastAt = '2026-12-20T12:34:56.000Z';
    renderView({ failures: [failure({ count: 5, lastAt })] });

    const hint = screen.getByText(/5 veces/);
    expect(hint.textContent).toContain(lastAt);
    expect(hint.textContent).toContain('renderer');
  });

  it('muestra estados loading, error con Reintentar, warning y Descartar', () => {
    const onRetry = vi.fn();
    const onDiscard = vi.fn();
    const { rerender } = render(
      <ReportView
        failures={[]}
        buildInfo={buildInfo}
        platform="win32"
        loading
        error="Error de lectura"
        warning="No se pudo guardar el fallo en el disco."
        onRetry={onRetry}
        onDiscard={onDiscard}
      />,
    );

    expect(screen.getByText('Cargando fallos…')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Error de lectura');
    expect(screen.getByText('No se pudo guardar el fallo en el disco.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(onDiscard).toHaveBeenCalledTimes(1);

    rerender(
      <ReportView
        failures={[failure()]}
        buildInfo={buildInfo}
        platform="win32"
        loading={false}
        error={null}
        onDiscard={onDiscard}
      />,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDiscard).toHaveBeenCalledTimes(2);
  });

  it('abre el issue con Ctrl+Enter y ofrece selector cuando hay varios fallos', async () => {
    const onOpenExternal = vi.fn().mockResolvedValue(true);
    renderView({
      failures: [failure(), failure({ id: 'f2', message: 'Segundo fallo', stack: 'stack 2' })],
      onOpenExternal,
    });

    fireEvent.change(screen.getByLabelText('Qué pasó'), {
      target: { value: 'Descripción suficientemente larga' },
    });
    fireEvent.change(screen.getByLabelText('Fallo'), { target: { value: 'f2' } });
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });

    await waitFor(() => expect(onOpenExternal).toHaveBeenCalledTimes(1));
    expect(decodeURIComponent(onOpenExternal.mock.calls[0]?.[0] as string)).toContain(
      'Segundo fallo',
    );
  });

  it('redacta credenciales en la vista previa y el cuerpo', async () => {
    const onCopyReport = vi.fn().mockResolvedValue(true);
    renderView({
      failures: [
        failure({
          stack: 'Authorization: Bearer abc123\nclave sk-live-123',
          context: 'apiKey=valor',
        }),
      ],
      onCopyReport,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Copiar reporte' }));
    await waitFor(() => expect(onCopyReport).toHaveBeenCalledTimes(1));
    const body = onCopyReport.mock.calls[0]?.[0] as string;
    expect(body).not.toContain('abc123');
    expect(body).not.toContain('sk-live-123');
    expect(body).not.toContain('valor');
    expect(body).toContain('[oculto]');
  });
});
