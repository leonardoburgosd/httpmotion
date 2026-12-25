import { useMemo } from 'react';

import { createKeyValuePair, type KeyValue } from '@httpmotion/shared';

interface KeyValueEditorProps {
  items: KeyValue[];
  onChange: (items: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  labels?: {
    enabled?: string;
    key?: string;
    value?: string;
    remove?: string;
  };
}

export function KeyValueEditor({
  items,
  onChange,
  keyPlaceholder = 'clave',
  valuePlaceholder = 'valor',
  labels,
}: KeyValueEditorProps) {
  const rows = useMemo(() => (items.length > 0 ? items : [createKeyValuePair()]), [items]);

  const updateRow = (id: string, patch: Partial<KeyValue>) => {
    let next = rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
    const last = next.at(-1);

    if (last && last.id === id && (last.key !== '' || last.value !== '')) {
      next = [...next, createKeyValuePair()];
    }

    onChange(next);
  };

  const removeRow = (id: string) => {
    const next = rows.filter((row) => row.id !== id);
    onChange(next.length > 0 ? next : [createKeyValuePair()]);
  };

  return (
    <div>
      {rows.map((row) => (
        <div key={row.id} className={`kv-row${row.enabled ? '' : ' disabled'}`}>
          <input
            type="checkbox"
            checked={row.enabled}
            aria-label={labels?.enabled ?? 'Activar par'}
            onChange={(event) => updateRow(row.id, { enabled: event.target.checked })}
          />
          <input
            type="text"
            placeholder={keyPlaceholder}
            aria-label={labels?.key ?? keyPlaceholder}
            value={row.key}
            onChange={(event) => updateRow(row.id, { key: event.target.value })}
          />
          <input
            type="text"
            placeholder={valuePlaceholder}
            aria-label={labels?.value ?? valuePlaceholder}
            value={row.value}
            onChange={(event) => updateRow(row.id, { value: event.target.value })}
          />
          <button
            type="button"
            className="icon-button"
            title={labels?.remove ?? 'Eliminar par'}
            aria-label={labels?.remove ?? 'Eliminar par'}
            onClick={() => removeRow(row.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
