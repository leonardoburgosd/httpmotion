import { useCallback, useEffect, useState } from 'react';

import {
  createEmptyRequest,
  createKeyValuePair,
  suggestRequestName,
  type AppFailure,
  type BuildInfo,
  type Collection,
  type DesktopWindowState,
  type HistoryEntry,
  type KeyValue,
  type ProjectSummary,
  type RequestDef,
  type SourceEndpoint,
  type SendRequestPayload,
  type SendResponse,
} from '@httpmotion/shared';

import { AiView } from './components/AiView';
import { ProjectsView } from './components/ProjectsView';
import { ReportView } from './components/ReportView';
import { RequestBuilder, type RequestTab } from './components/RequestBuilder';
import { ResponsePanel } from './components/ResponsePanel';
import { SaveDialog } from './components/SaveDialog';
import { Sidebar } from './components/Sidebar';
import { INITIAL_WINDOW_STATE, TitleBar, type View } from './components/TitleBar';
import { api } from './lib/client';
import { getDesktopBridge } from './lib/desktop';

interface Selection {
  collectionId: string;
  requestId: string;
}

const UNTITLED = 'Request sin guardar';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function browserPlatform(): string {
  if (typeof navigator === 'undefined') return 'desconocido';
  return navigator.platform || navigator.userAgent || 'desconocido';
}

export function App() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [variables, setVariables] = useState<KeyValue[]>([]);
  const [variablesLoading, setVariablesLoading] = useState(true);
  const [variablesSaving, setVariablesSaving] = useState(false);
  const [variablesError, setVariablesError] = useState<string | null>(null);
  const [variablesDirty, setVariablesDirty] = useState(false);
  const [variablesWarning, setVariablesWarning] = useState<string | null>(null);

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
  const [reportOpen, setReportOpen] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportFailures, setReportFailures] = useState<AppFailure[]>([]);
  const [reportBuild, setReportBuild] = useState<BuildInfo>({
    version: 'desconocido',
    commit: 'desconocido',
  });
  const [windowState, setWindowState] = useState<DesktopWindowState | null>(() =>
    getDesktopBridge() ? INITIAL_WINDOW_STATE : null,
  );

  const windowMode = windowState
    ? windowState.fullscreen
      ? 'fullscreen'
      : windowState.maximized
        ? 'maximized'
        : 'restored'
    : undefined;

  const refresh = useCallback(async () => {
    const state = await api.state();
    setCollections(state.collections);
    setHistory(state.history);
  }, []);

  const loadVariables = useCallback(async () => {
    setVariablesLoading(true);
    try {
      const state = await api.state();
      setVariables(state.variables ?? []);
      setVariablesError(null);
    } catch (cause) {
      setVariablesError(errorMessage(cause));
    } finally {
      setVariablesLoading(false);
    }
  }, []);

  const saveVariables = async (next: KeyValue[]): Promise<KeyValue[]> => {
    setVariablesSaving(true);
    setVariablesError(null);
    try {
      const saved = await api.saveVariables(next);
      setVariables(saved.variables);
      setVariablesWarning(null);
      return saved.variables;
    } catch (cause) {
      setVariablesError(errorMessage(cause));
      throw cause;
    } finally {
      setVariablesSaving(false);
    }
  };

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
    void loadVariables();
  }, [refresh, loadVariables]);

  useEffect(() => {
    const reportRendererFailure = (message: string, stack?: string) => {
      if (typeof api.reportFailure !== 'function') return;
      void api
        .reportFailure({
          kind: 'renderer',
          fatal: false,
          message,
          ...(stack ? { stack } : {}),
        })
        .catch(() => undefined);
    };
    const onError = (event: ErrorEvent) => {
      const error = event.error instanceof Error ? event.error : null;
      reportRendererFailure(event.message || error?.message || 'Error no capturado', error?.stack);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const error = reason instanceof Error ? reason : null;
      reportRendererFailure(
        error?.message ?? String(reason ?? 'Promesa rechazada sin capturar'),
        error?.stack,
      );
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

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
        if (variablesDirty) setVariablesWarning('Hay cambios sin guardar en las variables.');
        void send();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [send, variablesDirty]);

  const openReport = async () => {
    setReportOpen(true);
    setReportLoading(true);
    setReportError(null);
    try {
      const snapshot = await api.diagnostics();
      setReportFailures(snapshot.failures ?? []);
      setReportBuild(snapshot.build ?? { version: 'desconocido', commit: 'desconocido' });
    } catch (cause) {
      setReportError(errorMessage(cause));
    } finally {
      setReportLoading(false);
    }
  };

  const clearReportFailures = async () => {
    await api.clearDiagnostics();
    setReportFailures([]);
  };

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
    <div
      className="app"
      data-window-state={windowMode}
      data-focused={windowState ? (windowState.focused ? 'true' : 'false') : undefined}
    >
      <TitleBar
        view={view}
        onViewChange={setView}
        onNewRequest={() => {
          startNewRequest();
          setView('editor');
        }}
        onWindowStateChange={setWindowState}
      />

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
          {variablesWarning ? (
            <div className="error-banner" role="status">
              {variablesWarning}
            </div>
          ) : null}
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
            variables={variables}
            variablesLoading={variablesLoading}
            variablesSaving={variablesSaving}
            variablesError={variablesError}
            onSaveVariables={saveVariables}
            onRetryVariables={() => void loadVariables()}
            onVariablesDirtyChange={(next) => {
              setVariablesDirty(next);
              if (!next) setVariablesWarning(null);
            }}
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

      {reportOpen ? (
        <ReportView
          failures={reportFailures}
          buildInfo={reportBuild}
          platform={browserPlatform()}
          loading={reportLoading}
          error={reportError}
          onRetry={() => void openReport()}
          onClearFailures={clearReportFailures}
          onDiscard={() => setReportOpen(false)}
        />
      ) : null}

      {!reportOpen ? (
        <button
          type="button"
          className="button secondary report-trigger"
          onClick={() => void openReport()}
        >
          Reportar un problema
        </button>
      ) : null}
    </div>
  );
}
