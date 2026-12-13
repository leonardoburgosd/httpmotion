import { useState } from 'react';

import type { Collection, HistoryEntry, RequestDef } from '@httpmotion/shared';

export function MethodBadge({ method }: { method: string }) {
  return (
    <span className="badge" data-method={method}>
      {method}
    </span>
  );
}

interface SidebarProps {
  collections: Collection[];
  history: HistoryEntry[];
  activeRequestId: string | null;
  onSelectRequest: (collectionId: string, request: RequestDef) => void;
  onCreateCollection: (name: string) => void;
  onRenameCollection: (collectionId: string, name: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onAddCurrentRequest: (collectionId: string) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onSelectHistory: (entry: HistoryEntry) => void;
  onClearHistory: () => void;
}

function formatTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
}

export function Sidebar({
  collections,
  history,
  activeRequestId,
  onSelectRequest,
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
  onAddCurrentRequest,
  onDeleteRequest,
  onSelectHistory,
  onClearHistory,
}: SidebarProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const submitNewCollection = () => {
    const name = newName.trim();
    if (name !== '') onCreateCollection(name);
    setNewName('');
    setCreating(false);
  };

  const submitRename = (collection: Collection) => {
    const name = editValue.trim();
    if (name !== '' && name !== collection.name) onRenameCollection(collection.id, name);
    setEditingId(null);
    setEditValue('');
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-section">
        <div className="sidebar-head">
          <span className="sidebar-title">Colecciones</span>
          <button
            type="button"
            className="icon-button"
            title="Nueva colección"
            onClick={() => {
              setCreating(true);
              setNewName('');
            }}
          >
            +
          </button>
        </div>

        <div className="sidebar-body">
          {creating ? (
            <input
              // biome-ignore lint/a11y/noAutofocus: el campo aparece solo tras pulsar «+»; el foco inicial es intencional.
              autoFocus
              className="inline-input"
              placeholder="Nombre de la colección"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              onBlur={submitNewCollection}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitNewCollection();
                if (event.key === 'Escape') {
                  setCreating(false);
                  setNewName('');
                }
              }}
            />
          ) : null}

          {collections.length === 0 && !creating ? (
            <p className="empty-hint">
              Crea una colección (+) y guarda tus requests para reutilizarlas después.
            </p>
          ) : null}

          {collections.map((collection) => (
            <div key={collection.id} className="collection">
              <div className="collection-head">
                {editingId === collection.id ? (
                  <input
                    // biome-ignore lint/a11y/noAutofocus: el campo sustituye al título al pulsar «Renombrar»; el foco inicial es intencional.
                    autoFocus
                    className="inline-input"
                    value={editValue}
                    onChange={(event) => setEditValue(event.target.value)}
                    onBlur={() => submitRename(collection)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') submitRename(collection);
                      if (event.key === 'Escape') {
                        setEditingId(null);
                        setEditValue('');
                      }
                    }}
                  />
                ) : (
                  <>
                    <span className="collection-name" title={collection.name}>
                      {collection.name}
                    </span>
                    <span className="collection-count">
                      {collection.requests.length || ''}
                    </span>
                    <div className="collection-actions">
                      <button
                        type="button"
                        className="icon-button"
                        title="Guardar la request actual en esta colección"
                        onClick={() => onAddCurrentRequest(collection.id)}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        title="Renombrar colección"
                        onClick={() => {
                          setEditingId(collection.id);
                          setEditValue(collection.name);
                        }}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        title="Eliminar colección"
                        onClick={() => {
                          if (
                            window.confirm(
                              `¿Eliminar la colección "${collection.name}" y sus requests?`,
                            )
                          ) {
                            onDeleteCollection(collection.id);
                          }
                        }}
                      >
                        ×
                      </button>
                    </div>
                  </>
                )}
              </div>

              {collection.requests.length > 0 ? (
                <div className="request-list">
                  {collection.requests.map((request) => (
                    <button
                      key={request.id}
                      type="button"
                      className={`request-item${
                        activeRequestId === request.id ? ' selected' : ''
                      }`}
                      onClick={() => onSelectRequest(collection.id, request)}
                      title={request.url}
                    >
                      <MethodBadge method={request.method} />
                      <span className="request-item-name">{request.name}</span>
                      {/* biome-ignore lint/a11y/useSemanticElements: un <button> dentro del botón de la fila sería HTML inválido; el refactor del layout queda como deuda de accesibilidad. */}
                      <span
                        className="icon-button"
                        role="button"
                        tabIndex={0}
                        title="Eliminar request"
                        onClick={(event) => {
                          event.stopPropagation();
                          if (window.confirm(`¿Eliminar "${request.name}"?`)) {
                            onDeleteRequest(collection.id, request.id);
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.stopPropagation();
                            onDeleteRequest(collection.id, request.id);
                          }
                        }}
                      >
                        ×
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="sidebar-section">
        <div className="sidebar-head">
          <span className="sidebar-title">Historial</span>
          {history.length > 0 ? (
            <button type="button" className="text-button" onClick={onClearHistory}>
              Limpiar
            </button>
          ) : null}
        </div>

        <div className="sidebar-body">
          {history.length === 0 ? (
            <p className="empty-hint">Aquí aparecerán las últimas requests que envíes.</p>
          ) : (
            history.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="request-item"
                onClick={() => onSelectHistory(entry)}
                title={entry.url}
              >
                <MethodBadge method={entry.method} />
                <span className="request-item-name">{entry.url}</span>
                <span className="collection-count">
                  {entry.status ?? '×'} · {formatTime(entry.at)}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
