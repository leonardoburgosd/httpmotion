import { useEffect, useState } from 'react';

import type { Collection } from '@httpmotion/shared';

interface SaveDialogProps {
  collections: Collection[];
  defaultName: string;
  defaultCollectionId: string | null;
  onCancel: () => void;
  onConfirm: (selection: {
    name: string;
    collectionId: string | null;
    newCollectionName: string | null;
  }) => void;
}

const NEW_COLLECTION = '__new__';

export function SaveDialog({
  collections,
  defaultName,
  defaultCollectionId,
  onCancel,
  onConfirm,
}: SaveDialogProps) {
  const [name, setName] = useState(defaultName);
  const [target, setTarget] = useState<string>(
    defaultCollectionId ?? collections[0]?.id ?? NEW_COLLECTION,
  );
  const [newCollectionName, setNewCollectionName] = useState('Mis requests');

  // Cerrar con Escape sin depender de que el foco esté dentro del backdrop.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  const submit = () => {
    const notEmptyName = name.trim() || defaultName;
    const createsCollection = target === NEW_COLLECTION;

    onConfirm({
      name: notEmptyName,
      collectionId: createsCollection ? null : target,
      newCollectionName: createsCollection ? newCollectionName.trim() || 'Mis requests' : null,
    });
  };

  return (
    <div className="overlay">
      <button
        type="button"
        className="overlay-backdrop"
        aria-label="Cerrar"
        onClick={onCancel}
      />
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Guardar request"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h2>Guardar request</h2>
        <p>Dale un nombre y elige la colección donde quieres archivarla.</p>

        <label className="dialog-field">
          <span>Nombre</span>
          <input
            // biome-ignore lint/a11y/noAutofocus: el diálogo existe para nombrar la request; el foco inicial es intencional.
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <label className="dialog-field">
          <span>Colección</span>
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            {collections.map((collection) => (
              <option key={collection.id} value={collection.id}>
                {collection.name}
              </option>
            ))}
            <option value={NEW_COLLECTION}>Nueva colección…</option>
          </select>
        </label>

        {target === NEW_COLLECTION ? (
          <label className="dialog-field">
            <span>Nombre de la nueva colección</span>
            <input
              value={newCollectionName}
              onChange={(event) => setNewCollectionName(event.target.value)}
            />
          </label>
        ) : null}

        <div className="dialog-actions">
          <button type="button" className="button ghost" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="button primary">
            Guardar
          </button>
        </div>
      </form>
    </div>
  );
}
