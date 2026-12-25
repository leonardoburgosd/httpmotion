import type {
  AiConfig,
  AiConfigInput,
  AiTestResult,
  AppFailure,
  AppState,
  Collection,
  DiagnosticsSnapshot,
  DirectoryListing,
  FailureInput,
  KeyValue,
  ProjectSummary,
  RequestDef,
  SendRequestPayload,
  SendResponse,
  SourceEndpoint,
} from '@httpmotion/shared';

export class ApiError extends Error {}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json' },
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(payload?.error ?? `Error ${response.status} en ${url}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

function body(payload: unknown, method: string): RequestInit {
  return { method, body: JSON.stringify(payload) };
}

export const api = {
  state: () => request<AppState>('/api/state'),

  createCollection: (name: string) =>
    request<Collection>('/api/collections', body({ name }, 'POST')),

  renameCollection: (collectionId: string, name: string) =>
    request<Collection>(`/api/collections/${collectionId}`, body({ name }, 'PATCH')),

  deleteCollection: (collectionId: string) =>
    request<void>(`/api/collections/${collectionId}`, { method: 'DELETE' }),

  createRequest: (collectionId: string, requestDef: RequestDef) =>
    request<RequestDef>(`/api/collections/${collectionId}/requests`, body(requestDef, 'POST')),

  updateRequest: (collectionId: string, requestDef: RequestDef) =>
    request<RequestDef>(
      `/api/collections/${collectionId}/requests/${requestDef.id}`,
      body(requestDef, 'PUT'),
    ),

  deleteRequest: (collectionId: string, requestId: string) =>
    request<void>(`/api/collections/${collectionId}/requests/${requestId}`, {
      method: 'DELETE',
    }),

  clearHistory: () => request<void>('/api/history', { method: 'DELETE' }),

  saveVariables: (variables: KeyValue[]) =>
    request<{ variables: KeyValue[] }>('/api/variables', body({ variables }, 'PUT')),

  diagnostics: () => request<DiagnosticsSnapshot>('/api/diagnostics'),

  reportFailure: (input: FailureInput) =>
    request<{ failure: AppFailure; warning?: string }>('/api/diagnostics', body(input, 'POST')),

  clearDiagnostics: () => request<void>('/api/diagnostics', { method: 'DELETE' }),

  fsRoots: () => request<{ roots: string[]; home: string }>('/api/fs/roots'),

  fsList: (targetPath: string) =>
    request<DirectoryListing>(`/api/fs?path=${encodeURIComponent(targetPath)}`),

  projects: () => request<ProjectSummary[]>('/api/projects'),

  createProject: (rootPath: string, name?: string) =>
    request<ProjectSummary>('/api/projects', body({ rootPath, name }, 'POST')),

  deleteProject: (projectId: string) =>
    request<void>(`/api/projects/${projectId}`, { method: 'DELETE' }),

  updateProject: (projectId: string, patch: { name?: string; baseUrl?: string }) =>
    request<ProjectSummary>(`/api/projects/${projectId}`, body(patch, 'PATCH')),

  endpoints: (projectId: string) =>
    request<SourceEndpoint[]>(`/api/projects/${projectId}/endpoints`),

  aiConfig: () => request<AiConfig>('/api/ai/config'),

  saveAiConfig: (input: AiConfigInput) =>
    request<AiConfig>('/api/ai/config', body(input, 'PUT')),

  testAi: () => request<AiTestResult>('/api/ai/test', { method: 'POST' }),

  send: (payload: SendRequestPayload) => request<SendResponse>('/api/proxy', body(payload, 'POST')),
};
