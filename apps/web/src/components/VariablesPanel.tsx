import { useEffect, useRef, useState } from 'react';

import type { KeyValue } from '@httpmotion/shared';

import { KeyValueEditor } from './KeyValueEditor';

interface VariablesPanelProps {
  variables: KeyValue[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  onSave: (variables: KeyValue[]) => Promise<KeyValue[] | void> | void;
  onRetry?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export function VariablesPanel({
  variables,
  loading,
  saving,
  error,
  onSave,
  onRetry,
  onDirtyChange,
}: VariablesPanelProps) {
  const [items, setItems] = useState<KeyValue[]>(variables);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    if (!dirtyRef.current) {
      setItems(variables);
    }
  }, [variables]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const updateItems = (next: KeyValue[]) => {
    setItems(next);
    setDirty(true);
    setNotice(null);
  };

  const save = async () => {
    if (!dirty || saving || loading) return;
    const payload = items.filter((item) => !(item.key.trim() === '' && item.value === ''));
    try {
      const saved = await onSave(payload);
      if (Array.isArray(saved)) setItems(saved);
      setDirty(false);
      setNotice('Variables guardadas.');
    } catch {
      // El error del último guardado llega por props desde App.
    }
  };

  return (
    <div className="variables-panel">
      {loading ? (
        <p className="editor-hint" role="status">
          Cargando variables…
        </p>
      ) : (
        <>
          {error ? (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              {onRetry ? (
                <button type="button" className="button secondary" onClick={onRetry}>
                  Reintentar
                </button>
              ) : null}
            </div>
          ) : null}

          {items.length === 0 ? (
            <p className="editor-hint">
              Todavía no hay variables. Crea una para reutilizarla en tus requests.
            </p>
          ) : null}

          <KeyValueEditor
            items={items}
            onChange={updateItems}
            keyPlaceholder="baseUrl"
            valuePlaceholder="http://localhost:3000"
            labels={{
              enabled: 'Habilitada',
              key: 'Clave',
              value: 'Valor',
              remove: 'Eliminar variable',
            }}
          />

          <div className="variables-actions">
            <button
              type="button"
              className="button primary"
              onClick={() => void save()}
              disabled={!dirty || saving || loading}
            >
              Guardar variables
            </button>
          </div>
        </>
      )}

      <div role="status" className="editor-hint">
        {dirty ? 'Hay cambios sin guardar en las variables.' : notice}
      </div>
    </div>
  );
}
