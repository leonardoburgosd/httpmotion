import { useCallback, useEffect, useState } from 'react';

import {
  createEmptyRequest,
  createKeyValuePair,
  suggestRequestName,
  type Collection,
  type HistoryEntry,
  type ProjectSummary,
  type RequestDef,
  type SourceEndpoint,
  type SendRequestPayload,
  type SendResponse,
} from '@httpmotion/shared';

import { AiView } from './components/AiView';
import { ProjectsView } from './components/ProjectsView';
import { RequestBuilder, type RequestTab } from './components/RequestBuilder';
import { ResponsePanel } from './components/ResponsePanel';
import { SaveDialog } from './components/SaveDialog';
import { Sidebar } from './components/Sidebar';
import { api } from './lib/client';

interface Selection {
  collectionId: string;
  requestId: string;
}

type View = 'proyectos' | 'editor' | 'ia';

const UNTITLED = 'Request sin guardar';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function App() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const [view, setView] = useState<View>('proyectos');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);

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

  const loadProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      setProjects(await api.projects());
      setProjectsError(null);
    } catch (cause) {
      setProjectsError(errorMessage(cause));
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh().catch((cause: unknown) => setError(errorMessage(cause)));
  }, [refresh]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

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

  const addProject = async (folderPath: string) => {
    try {
      await api.createProject(folderPath);
      setProjectsError(null);
      await loadProjects();
    } catch (cause) {
      setProjectsError(errorMessage(cause));
    }
  };

  const removeProject = async (projectId: string) => {
    try {
      await api.deleteProject(projectId);
      setProjectsError(null);
      await loadProjects();
    } catch (cause) {
      setProjectsError(errorMessage(cause));
    }
  };

  const updateProject = async (projectId: string, patch: { baseUrl?: string }) => {
    await api.updateProject(projectId, patch);
    await loadProjects();
  };

  const openEndpoint = (endpoint: SourceEndpoint, baseUrl: string) => {
    const absolute = /^https?:\/\//i.test(endpoint.path);
    const prefix = baseUrl.trim().replace(/\/+$/, '');
    const path = endpoint.path.startsWith('/') ? endpoint.path : `/${endpoint.path}`;

    resetEditor(
      createEmptyRequest({
        name: endpoint.name,
        method: endpoint.method,
        url: absolute ? endpoint.path : `${prefix}${path}`,
        headers: endpoint.headers ? structuredClone(endpoint.headers) : [createKeyValuePair()],
        body: endpoint.body ? { ...endpoint.body } : { mode: 'none', raw: '' },
      }),
      null,
    );
    setActiveTab('params');
    setView('editor');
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
        <nav className="view-nav">
          <button
            type="button"
            className={view === 'proyectos' ? 'active' : ''}
            onClick={() => setView('proyectos')}
          >
            Proyectos
          </button>
          <button
            type="button"
            className={view === 'editor' ? 'active' : ''}
            onClick={() => setView('editor')}
          >
            Editor
          </button>
          <button
            type="button"
            className={view === 'ia' ? 'active' : ''}
            onClick={() => setView('ia')}
          >
            IA
          </button>
        </nav>
        <span className="topbar-spacer" />
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            startNewRequest();
            setView('editor');
          }}
        >
          + Nueva request
        </button>
      </header>

      {view === 'proyectos' ? (
        <ProjectsView
          projects={projects}
          loading={projectsLoading}
          error={projectsError}
          onAddProject={(folderPath) => void addProject(folderPath)}
          onRemoveProject={(projectId) => void removeProject(projectId)}
          onUpdateProject={updateProject}
          onOpenEndpoint={openEndpoint}
        />
      ) : null}

      {view === 'ia' ? <AiView /> : null}

      {view === 'editor' ? (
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
      ) : null}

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
