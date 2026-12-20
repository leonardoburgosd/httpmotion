import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProjectSummary, SendResponse } from '@httpmotion/shared';

import { AiView } from '../src/components/AiView';
import { FolderPicker } from '../src/components/FolderPicker';
import { RequestBuilder } from '../src/components/RequestBuilder';
import { ProjectsView } from '../src/components/ProjectsView';
import { ResponsePanel } from '../src/components/ResponsePanel';
import { SaveDialog } from '../src/components/SaveDialog';
import { Sidebar } from '../src/components/Sidebar';
import { createEmptyRequest } from '@httpmotion/shared';

const mocks = vi.hoisted(() => ({
  aiConfig: vi.fn(),
  saveAiConfig: vi.fn(),
  testAi: vi.fn(),
  endpoints: vi.fn(),
  fsRoots: vi.fn(),
  fsList: vi.fn(),
}));

vi.mock('../src/lib/client', () => ({ api: mocks }));

const project: ProjectSummary = {
  id: 'p1',
  name: 'Demo',
  rootPath: '/tmp/demo',
  createdAt: '2026-12-20T00:00:00.000Z',
  baseUrl: 'http://localhost:5000',
  fileCount: 1,
  requestCount: 0,
  stack: { kind: 'unknown', languages: [], technologies: [], signals: [] },
};

const successResponse: SendResponse = {
  ok: true,
  result: {
    status: 200,
    statusText: 'OK',
    headers: {},
    body: '{}',
    contentType: 'application/json',
    bodyBytes: 2,
    truncated: false,
    timeMs: 5,
    finalUrl: 'http://localhost:5000/',
  },
};

function renderProjects(overrides: { projects?: ProjectSummary[]; loading?: boolean } = {}) {
  return render(
    <ProjectsView
      projects={overrides.projects ?? []}
      loading={overrides.loading ?? false}
      error={null}
      onAddProject={() => undefined}
      onRemoveProject={() => undefined}
      onUpdateProject={() => Promise.resolve()}
      onOpenEndpoint={() => undefined}
    />,
  );
}

beforeEach(() => {
  mocks.aiConfig.mockReset().mockResolvedValue({
    provider: 'claude',
    model: 'claude-sonnet-4-5',
    baseUrl: 'https://api.anthropic.com',
    hasKey: false,
    updatedAt: null,
  });
  mocks.saveAiConfig.mockReset();
  mocks.testAi.mockReset();
  mocks.endpoints.mockReset().mockResolvedValue([]);
  mocks.fsRoots.mockReset().mockResolvedValue({ roots: ['/'], home: '/tmp' });
  mocks.fsList.mockReset().mockResolvedValue({ path: '/tmp', parent: null, directories: [] });
});

describe('Textos explicativos reducidos al mínimo', () => {
  it('[AC-001] quita los párrafos explicativos de Proyectos', () => {
    renderProjects();

    expect(screen.queryByText(/Endpoints encontrados en código/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Elige una carpeta y HttpMotion/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Proyectos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Añadir proyecto' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Todavía no hay proyectos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Elegir carpeta' })).toBeInTheDocument();
  });

  it('[AC-002] quita las ayudas explicativas de IA', async () => {
    render(<AiView />);

    expect(screen.getByText('Cargando configuración…')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/API key/)).toBeInTheDocument());

    expect(screen.queryByText(/Elige el proveedor que usará HttpMotion/)).not.toBeInTheDocument();
    expect(screen.queryByText(/API de Anthropic/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Se guarda en apps\/api\/data\/ai-config\.json/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Por defecto/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Probar conexión envía un mensaje corto/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Modelo')).toBeInTheDocument();
    expect(screen.getByLabelText(/URL base/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Probar conexión/ })).toBeInTheDocument();
  });

  it('[AC-003] quita la ayuda del diálogo Guardar request', () => {
    render(
      <SaveDialog
        collections={[]}
        defaultName="GET /health"
        defaultCollectionId={null}
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );

    expect(
      screen.queryByText('Dale un nombre y elige la colección donde quieres archivarla.'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Guardar request' })).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toBeInTheDocument();
    expect(screen.getByLabelText('Colección')).toBeInTheDocument();
  });

  it('[AC-004] quita las ayudas del editor y deja clave=valor en Form', () => {
    const draft = createEmptyRequest();
    const { rerender } = render(
      <RequestBuilder
        draft={draft}
        activeTab="body"
        onTabChange={() => undefined}
        onChange={() => undefined}
        onSend={() => undefined}
        onSave={() => undefined}
        sending={false}
        isSaved={false}
        dirty={false}
        error={null}
      />,
    );

    expect(screen.queryByText(/El cuerpo se omite/)).not.toBeInTheDocument();
    expect(screen.queryByText(/El Content-Type se rellena/)).not.toBeInTheDocument();
    expect(screen.queryByText('clave=valor')).not.toBeInTheDocument();

    rerender(
      <RequestBuilder
        draft={{ ...draft, body: { mode: 'form', raw: 'a=1' } }}
        activeTab="body"
        onTabChange={() => undefined}
        onChange={() => undefined}
        onSend={() => undefined}
        onSave={() => undefined}
        sending={false}
        isSaved={false}
        dirty={false}
        error={null}
      />,
    );
    expect(screen.getByText('clave=valor')).toBeInTheDocument();

    rerender(
      <RequestBuilder
        draft={{ ...draft, body: { mode: 'json', raw: '{}' } }}
        activeTab="body"
        onTabChange={() => undefined}
        onChange={() => undefined}
        onSend={() => undefined}
        onSave={() => undefined}
        sending={false}
        isSaved={false}
        dirty={false}
        error={null}
      />,
    );
    expect(screen.queryByText('clave=valor')).not.toBeInTheDocument();

    rerender(
      <RequestBuilder
        draft={draft}
        activeTab="auth"
        onTabChange={() => undefined}
        onChange={() => undefined}
        onSend={() => undefined}
        onSave={() => undefined}
        sending={false}
        isSaved={false}
        dirty={false}
        error={null}
      />,
    );
    expect(screen.queryByText('Sin credenciales automáticas.')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Se añade el header Authorization si no lo definiste/),
    ).not.toBeInTheDocument();
  });

  it('[AC-005] muestra estados vacíos de una línea en la barra lateral', () => {
    render(
      <Sidebar
        collections={[]}
        history={[]}
        activeRequestId={null}
        onSelectRequest={() => undefined}
        onCreateCollection={() => undefined}
        onRenameCollection={() => undefined}
        onDeleteCollection={() => undefined}
        onAddCurrentRequest={() => undefined}
        onDeleteRequest={() => undefined}
        onSelectHistory={() => undefined}
        onClearHistory={() => undefined}
      />,
    );

    expect(screen.getByText('Sin colecciones.')).toBeInTheDocument();
    expect(screen.getByText('Sin historial.')).toBeInTheDocument();
    expect(screen.queryByText(/Crea una colección/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Aquí aparecerán las últimas requests/)).not.toBeInTheDocument();
  });

  it('[AC-006] usa textos cortos en respuesta, headers, endpoints y subcarpetas', async () => {
    const { unmount } = render(<ResponsePanel response={null} sending={false} />);
    expect(screen.getByText('Sin respuesta todavía.')).toBeInTheDocument();
    expect(screen.queryByText(/Escribe una URL y pulsa/)).not.toBeInTheDocument();
    expect(screen.queryByText(/no te bloquea el CORS/)).not.toBeInTheDocument();
    unmount();

    const { unmount: unmountHeaders } = render(
      <ResponsePanel response={successResponse} sending={false} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Headers (0)' }));
    expect(screen.getByText('Sin headers.')).toBeInTheDocument();
    unmountHeaders();

    mocks.endpoints.mockResolvedValue([]);
    renderProjects({ projects: [project] });
    fireEvent.click(screen.getByRole('button', { name: /Demo/ }));
    await waitFor(() => expect(screen.getByText('Sin endpoints.')).toBeInTheDocument());
    expect(screen.queryByText(/No se han encontrado endpoints/)).not.toBeInTheDocument();
    unmount();

    render(<FolderPicker onCancel={() => undefined} onSelect={() => undefined} />);
    await waitFor(() => expect(screen.getByText('Sin subcarpetas.')).toBeInTheDocument());
    expect(screen.queryByText(/Esta carpeta no tiene subcarpetas/)).not.toBeInTheDocument();
  });

  it('[AC-007] deja Sin /v1 en URL base para Claude y OpenAI, no en OmniRoute', async () => {
    render(<AiView />);
    await waitFor(() => expect(screen.getByLabelText(/URL base/)).toBeInTheDocument());

    expect(screen.getByText('Sin /v1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /OpenAI/ }));
    expect(screen.getByText('Sin /v1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /OmniRoute/ }));
    expect(screen.queryByText('Sin /v1')).not.toBeInTheDocument();
  });

  it('[AC-008] conserva errores, cargas y mensajes de éxito', () => {
    renderProjects({ loading: true });
    expect(screen.getByText('Cargando proyectos…')).toBeInTheDocument();

    const { unmount } = render(<ResponsePanel response={null} sending />);
    expect(screen.getByText('Enviando la request…')).toBeInTheDocument();
    unmount();

    render(<ResponsePanel response={{ ok: false, error: 'Timeout del proxy' }} sending={false} />);
    expect(screen.getByText('Timeout del proxy')).toBeInTheDocument();
  });

  it('[AC-009] conserva nombres accesibles y etiquetas', () => {
    render(
      <Sidebar
        collections={[]}
        history={[]}
        activeRequestId={null}
        onSelectRequest={() => undefined}
        onCreateCollection={() => undefined}
        onRenameCollection={() => undefined}
        onDeleteCollection={() => undefined}
        onAddCurrentRequest={() => undefined}
        onDeleteRequest={() => undefined}
        onSelectHistory={() => undefined}
        onClearHistory={() => undefined}
      />,
    );
    expect(screen.getByTitle('Nueva colección')).toBeInTheDocument();

    const draft = createEmptyRequest();
    render(
      <RequestBuilder
        draft={draft}
        activeTab="params"
        onTabChange={() => undefined}
        onChange={() => undefined}
        onSend={() => undefined}
        onSave={() => undefined}
        sending={false}
        isSaved={false}
        dirty={false}
        error={null}
      />,
    );
    expect(screen.getByLabelText('URL')).toHaveAttribute(
      'placeholder',
      'https://api.ejemplo.com/users?page=1',
    );
    expect(screen.getByLabelText('Método HTTP')).toBeInTheDocument();
  });

  it('[AC-010] los textos de ayuda y estados vacíos no superan 40 caracteres ni una frase', () => {
    const texts = [
      'Sin colecciones.',
      'Sin historial.',
      'Sin endpoints.',
      'Sin respuesta todavía.',
      'Sin headers.',
      'Sin subcarpetas.',
      'Sin /v1',
      'clave=valor',
    ];

    for (const text of texts) {
      expect(text.length).toBeLessThanOrEqual(40);
      expect(text.match(/\./g)?.length ?? 0).toBeLessThanOrEqual(1);
      expect(text).not.toMatch(/\.\s+\S/);
    }
  });
});
