import { useCallback, useEffect, useState } from 'react';

import type { DirectoryListing } from '@httpmotion/shared';

import { api } from '../lib/client';

interface FolderPickerProps {
  onCancel: () => void;
  onSelect: (folderPath: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function FolderPicker({ onCancel, onSelect }: FolderPickerProps) {
  const [listing, setListing] = useState<DirectoryListing | null>(null);
  const [location, setLocation] = useState('');
  const [roots, setRoots] = useState<string[]>([]);
  const [home, setHome] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const open = useCallback(async (targetPath: string) => {
    setLoading(true);
    setError(null);

    try {
      const next = await api.fsList(targetPath);
      setListing(next);
      setLocation(next.path);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const start = async () => {
      try {
        const info = await api.fsRoots();
        if (cancelled) return;
        setRoots(info.roots);
        setHome(info.home);
        await open(info.home || info.roots[0] || '/');
      } catch (cause) {
        if (!cancelled) {
          setError(errorMessage(cause));
          setLoading(false);
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Elegir carpeta">
      <div className="dialog folder-picker">
        <div className="dialog-head">
          <h2>Elegir carpeta del sistema</h2>
          <button type="button" className="icon-button" title="Cerrar" onClick={onCancel}>
            ×
          </button>
        </div>

        <form
          className="folder-path-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (location.trim() !== '') void open(location.trim());
          }}
        >
          <input
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            spellCheck={false}
            placeholder="C:\ruta\de\la\carpeta"
          />
          <button type="submit" className="button secondary">
            Ir
          </button>
        </form>

        <div className="folder-shortcuts">
          {home !== '' ? (
            <button type="button" className="chip" onClick={() => void open(home)}>
              Inicio
            </button>
          ) : null}
          {roots.map((root) => (
            <button key={root} type="button" className="chip" onClick={() => void open(root)}>
              {root}
            </button>
          ))}
          {listing?.parent ? (
            <button
              type="button"
              className="chip"
              title={listing.parent}
              onClick={() => void open(listing.parent ?? '')}
            >
              ↑ Subir
            </button>
          ) : null}
        </div>

        <div className="folder-list">
          {loading ? <p className="empty-hint">Leyendo carpeta…</p> : null}

          {!loading && error !== null ? <p className="error-text">{error}</p> : null}

          {!loading && listing !== null && listing.directories.length === 0 ? (
            <p className="empty-hint">Esta carpeta no tiene subcarpetas.</p>
          ) : null}

          {!loading
            ? listing?.directories.map((directory) => (
                <button
                  key={directory.path}
                  type="button"
                  className="folder-row"
                  onClick={() => void open(directory.path)}
                  title={directory.path}
                >
                  <span className="folder-icon">📁</span>
                  {directory.name}
                </button>
              ))
            : null}
        </div>

        <div className="dialog-actions folder-actions">
          <span className="folder-current" title={listing?.path ?? ''}>
            {listing?.path ?? ''}
          </span>
          <button type="button" className="button secondary" onClick={onCancel}>
            Cancelar
          </button>
          <button
            type="button"
            className="button"
            disabled={listing === null || loading}
            onClick={() => {
              if (listing !== null) onSelect(listing.path);
            }}
          >
            Usar esta carpeta
          </button>
        </div>
      </div>
    </div>
  );
}
