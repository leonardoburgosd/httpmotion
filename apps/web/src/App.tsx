import { useCallback, useEffect, useState } from 'react';

import {
  createEmptyRequest,
  suggestRequestName,
  type Collection,
  type HistoryEntry,
  type RequestDef,
  type SendRequestPayload,
  type SendResponse,
} from '@httpmotion/shared';

import { RequestBuilder, type RequestTab } from './components/RequestBuilder';
import { ResponsePanel } from './components/ResponsePanel';
import { SaveDialog } from './components/SaveDialog';
import { Sidebar } from './components/Sidebar';
import { api } from './lib/client';

interface Selection {
  collectionId: string;
  requestId: string;
}

const UNTITLED = 'Request sin guardar';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function App() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const [draft, setDraft] = useState<RequestDef>(() => createEmptyRequest({ name: UNTITLED }));
  const [selection, setSelection] = useState<Selection | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);

  const [response, setResponse] = useState<SendResponse | null>(null);
  const [sending, setSending] = useState(false);
  const [activeTab, setActiveTab] = useState<RequestTab>('params');
  const [error, setError] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);

  const refresh = useCallback(async () => {
    const state = await api.state();
    setCollections(state.collections);
    setHistory(state.history);
  }, []);

  useEffect(() => {
    refresh().catch((cause: unknown) => setError(errorMessage(cause)));
  }, [refresh]);

  const updateDraft = (patch: Partial<RequestDef>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const resetEditor = (request: RequestDef, nextSelection: Selection | null) => {
    setDraft(request);
    setSelection(nextSelection);
    setSavedSnapshot(nextSelection ? JSON.stringify(request) : null);
    setResponse(null);
    setError(null);
  };

  const startNewRequest = () => resetEditor(createEmptyRequest({ name: UNTITLED }), null);

  const loadRequest = (collectionId: string, request: RequestDef) => {
    const copy = structuredClone(request);
    resetEditor(copy, { collectionId, requestId: request.id });
    setActiveTab('params');
  };

  const effectiveName = (): string =>
    draft.name === UNTITLED ? suggestRequestName(draft.method, draft.url) : draft.name;

  const send = useCallback(async () => {
    if (sending) return;

    if (draft.url.trim() === '') {
      setError('Escribe una URL antes de enviar la request.');
      return;
    }

    const payload: SendRequestPayload = {
      method: draft.method,
      url: draft.url,
      params: draft.params,
      headers: draft.headers,
      body: draft.body,
      auth: draft.auth,
    };

    setSending(true);
    setError(null);

    try {
      const result = await api.send(payload);
      setResponse(result);
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSending(false);
    }
  }, [draft, refresh, sending]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void send();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [send]);

  const saveExisting = async () => {
    if (!selection) return;

    try {
      const saved = await api.updateRequest(selection.collectionId, draft);
      setDraft(saved);
      setSavedSnapshot(JSON.stringify(saved));
      setError(null);
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const handleSaveClick = () => {
    if (selection) {
      void saveExisting();
      return;
    }
    setSaveOpen(true);
  };

  const handleConfirmSave = async (options: {
    name: string;
    collectionId: string | null;
    newCollectionName: string | null;
  }) => {
    try {
      let targetId = options.collectionId;

      if (options.newCollectionName !== null) {
        const created = await api.createCollection(options.newCollectionName);
        targetId = created.id;
      }

      if (targetId === null) throw new Error('Selecciona una colección.');

      const saved = await api.createRequest(targetId, { ...draft, name: options.name });
      resetEditor(saved, { collectionId: targetId, requestId: saved.id });
      setSaveOpen(false);
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
      setSaveOpen(false);
    }
  };

  const addCurrentRequest = async (collectionId: string) => {
    try {
      const saved = await api.createRequest(collectionId, { ...draft, name: effectiveName() });
      resetEditor(saved, { collectionId, requestId: saved.id });
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const createCollection = async (name: string) => {
    try {
      await api.createCollection(name);
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const renameCollection = async (collectionId: string, name: string) => {
    try {
      await api.renameCollection(collectionId, name);
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const deleteCollection = async (collectionId: string) => {
    try {
      await api.deleteCollection(collectionId);
      if (selection?.collectionId === collectionId) startNewRequest();
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const deleteRequest = async (collectionId: string, requestId: string) => {
    try {
      await api.deleteRequest(collectionId, requestId);
      if (selection?.requestId === requestId) startNewRequest();
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const clearHistory = async () => {
    try {
      await api.clearHistory();
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const selectHistory = (entry: HistoryEntry) => {
    resetEditor(
      createEmptyRequest({
        method: entry.method,
        url: entry.url,
        name: suggestRequestName(entry.method, entry.url),
      }),
      null,
    );
    setActiveTab('params');
  };

  const dirty = savedSnapshot !== null && JSON.stringify(draft) !== savedSnapshot;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">⇄</span>
          HttpMotion
        </div>
        <span className="brand-sub">Cliente HTTP para probar endpoints</span>
        <span className="topbar-spacer" />
        <button type="button" className="button secondary" onClick={startNewRequest}>
          + Nueva request
        </button>
      </header>

      <div className="layout">
        <Sidebar
          collections={collections}
          history={history}
          activeRequestId={selection?.requestId ?? null}
          onSelectRequest={loadRequest}
          onCreateCollection={(name) => void createCollection(name)}
          onRenameCollection={(collectionId, name) => void renameCollection(collectionId, name)}
          onDeleteCollection={(collectionId) => void deleteCollection(collectionId)}
          onAddCurrentRequest={(collectionId) => void addCurrentRequest(collectionId)}
          onDeleteRequest={(collectionId, requestId) => void deleteRequest(collectionId, requestId)}
          onSelectHistory={selectHistory}
          onClearHistory={() => void clearHistory()}
        />

        <div className="workspace">
          <RequestBuilder
            draft={draft}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            onChange={updateDraft}
            onSend={() => void send()}
            onSave={handleSaveClick}
            sending={sending}
            isSaved={selection !== null}
            dirty={dirty}
            error={error}
          />
          <ResponsePanel response={response} sending={sending} />
        </div>
      </div>

      {saveOpen ? (
        <SaveDialog
          collections={collections}
          defaultName={effectiveName()}
          defaultCollectionId={selection?.collectionId ?? null}
          onCancel={() => setSaveOpen(false)}
          onConfirm={(options) => void handleConfirmSave(options)}
        />
      ) : null}
    </div>
  );
}
