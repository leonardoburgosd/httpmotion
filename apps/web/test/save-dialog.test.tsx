import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Collection } from '@httpmotion/shared';

import { SaveDialog } from '../src/components/SaveDialog';

const collections: Collection[] = [
  {
    id: 'col-1',
    name: 'Backend',
    requests: [],
  },
];

function setup() {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();

  render(
    <SaveDialog
      collections={collections}
      defaultName="GET /health"
      defaultCollectionId="col-1"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );

  return { onCancel, onConfirm };
}

describe('SaveDialog', () => {
  it('prefills the request name and confirms the selection', () => {
    const { onConfirm } = setup();

    expect(screen.getByRole('dialog', { name: 'Guardar request' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toHaveValue('GET /health');

    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(onConfirm).toHaveBeenCalledWith({
      name: 'GET /health',
      collectionId: 'col-1',
      newCollectionName: null,
    });
  });

  it('creates a collection when the new-collection option is chosen', () => {
    const { onConfirm } = setup();

    fireEvent.change(screen.getByLabelText('Colección'), { target: { value: '__new__' } });
    fireEvent.change(screen.getByLabelText('Nombre de la nueva colección'), {
      target: { value: 'Nueva' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(onConfirm).toHaveBeenCalledWith({
      name: 'GET /health',
      collectionId: null,
      newCollectionName: 'Nueva',
    });
  });

  it('closes with Escape', () => {
    const { onCancel } = setup();

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('closes when the backdrop button is activated', () => {
    const { onCancel } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
