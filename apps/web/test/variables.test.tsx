import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { createKeyValuePair, type KeyValue } from '@httpmotion/shared';

import { VariablesPanel } from '../src/components/VariablesPanel';

const saved: KeyValue[] = [
  { id: 'v1', key: 'baseUrl', value: 'http://localhost:4000', enabled: true },
];

describe('Panel de variables', () => {
  it('[AC-015] anuncia el estado del guardado y deshabilita sin cambios', async () => {
    const onSave = vi.fn(async (items: KeyValue[]) => items);
    render(
      <VariablesPanel
        variables={saved}
        loading={false}
        saving={false}
        error={null}
        onSave={onSave}
      />,
    );

    const saveButton = screen.getByRole('button', { name: 'Guardar variables' });
    expect(saveButton).toBeDisabled();

    const keys = screen.getAllByLabelText('Clave');
    const values = screen.getAllByLabelText('Valor');
    fireEvent.change(keys[0]!, { target: { value: 'apiHost' } });
    fireEvent.change(values[0]!, { target: { value: 'http://localhost:4010' } });
    expect(saveButton).not.toBeDisabled();

    fireEvent.click(saveButton);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({ key: 'apiHost', value: 'http://localhost:4010' }),
    ]);
    expect(await screen.findByText('Variables guardadas.')).toBeInTheDocument();
    expect(saveButton).toBeDisabled();
  });

  it('[AC-015] muestra estados loading, empty, error y reintento', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <VariablesPanel
        variables={[]}
        loading
        saving={false}
        error={null}
        onSave={() => undefined}
      />,
    );
    expect(screen.getByText('Cargando variables…')).toBeInTheDocument();

    rerender(
      <VariablesPanel
        variables={[]}
        loading={false}
        saving={false}
        error={null}
        onSave={() => undefined}
      />,
    );
    expect(
      screen.getByText('Todavía no hay variables. Crea una para reutilizarla en tus requests.'),
    ).toBeInTheDocument();

    rerender(
      <VariablesPanel
        variables={[]}
        loading={false}
        saving={false}
        error="La variable &quot;token&quot; está duplicada."
        onSave={() => undefined}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('token');
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('marca cambios sin guardar y permite deshabilitar una variable', async () => {
    const onSave = vi.fn(async (items: KeyValue[]) => items);
    render(
      <VariablesPanel
        variables={[{ ...createKeyValuePair('token', 'abc'), enabled: true }]}
        loading={false}
        saving={false}
        error={null}
        onSave={onSave}
      />,
    );

    const checkbox = screen.getByLabelText('Habilitada');
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar variables' }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0]?.[0]?.[0]).toMatchObject({ key: 'token', enabled: false });
  });
});
