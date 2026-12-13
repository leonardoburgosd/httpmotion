import { useCallback, useEffect, useState } from 'react';

import type { ProjectStack, ProjectSummary, SourceEndpoint } from '@httpmotion/shared';
import { projectKindLabel } from '@httpmotion/shared';

import { api } from '../lib/client';
import { MethodBadge } from './Sidebar';
import { FolderPicker } from './FolderPicker';

interface ProjectsViewProps {
  projects: ProjectSummary[];
  loading: boolean;
  error: string | null;
  onAddProject: (folderPath: string) => void;
  onRemoveProject: (projectId: string) => void;
  onUpdateProject: (projectId: string, patch: { baseUrl?: string }) => Promise<void>;
  onOpenEndpoint: (endpoint: SourceEndpoint, baseUrl: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function StackBadges({ stack }: { stack: ProjectStack }) {
  return (
    <div className="stack-row">
      <span className="kind-badge" data-kind={stack.kind}>
        {projectKindLabel(stack.kind)}
      </span>
      {stack.languages.map((language) => (
        <span key={`lang-${language}`} className="tech-chip">
          {language}
        </span>
      ))}
      {stack.technologies.map((technology) => (
        <span key={`tech-${technology}`} className="tech-chip">
          {technology}
        </span>
      ))}
    </div>
  );
}

export function ProjectsView({
  projects,
  loading,
  error,
  onAddProject,
  onRemoveProject,
  onUpdateProject,
  onOpenEndpoint,
}: ProjectsViewProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [endpoints, setEndpoints] = useState<SourceEndpoint[]>([]);
  const [endpointsLoading, setEndpointsLoading] = useState(false);
  const [endpointsError, setEndpointsError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [baseUrlInput, setBaseUrlInput] = useState('');
  const [baseUrlError, setBaseUrlError] = useState<string | null>(null);
  const [savingBaseUrl, setSavingBaseUrl] = useState(false);

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: al cambiar de proyecto hay que descartar la edición sin guardar aunque la baseUrl sea idéntica.
  useEffect(() => {
    setBaseUrlInput(activeProject?.baseUrl ?? '');
    setBaseUrlError(null);
  }, [activeProjectId, activeProject?.baseUrl]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadToken es la señal explícita para volver a leer los endpoints.
  useEffect(() => {
    if (activeProjectId === null) {
      setEndpoints([]);
      return;
    }

    let cancelled = false;
    setEndpointsLoading(true);
    setEndpointsError(null);

    api
      .endpoints(activeProjectId)
      .then((next) => {
        if (!cancelled) setEndpoints(next);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setEndpointsError(errorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setEndpointsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId, reloadToken]);

  const saveBaseUrl = useCallback(async () => {
    if (activeProject === null) return;

    setSavingBaseUrl(true);
    setBaseUrlError(null);

    try {
      await onUpdateProject(activeProject.id, { baseUrl: baseUrlInput.trim() });
    } catch (cause) {
      setBaseUrlError(errorMessage(cause));
    } finally {
      setSavingBaseUrl(false);
    }
  }, [activeProject, baseUrlInput, onUpdateProject]);

  if (activeProject !== null) {
    const groups: Array<{ file: string; items: SourceEndpoint[] }> = [];
    for (const endpoint of endpoints) {
      const last = groups[groups.length - 1];
      if (last !== undefined && last.file === endpoint.file) {
        last.items.push(endpoint);
      } else {
        groups.push({ file: endpoint.file, items: [endpoint] });
      }
    }

    return (
      <section className="projects">
        <div className="projects-head">
          <button
            type="button"
            className="button secondary"
            onClick={() => setActiveProjectId(null)}
          >
            ← Proyectos
          </button>
          <div className="projects-head-text">
            <h1>{activeProject.name}</h1>
            <p className="projects-path" title={activeProject.rootPath}>
              {activeProject.rootPath}
            </p>
            <StackBadges stack={activeProject.stack} />
          </div>
          <button
            type="button"
            className="button secondary"
            onClick={() => setReloadToken((value) => value + 1)}
          >
            Recargar
          </button>
        </div>

        <div className="base-url-row">
          <label className="base-url-label" htmlFor="project-base-url">
            URL base
          </label>
          <input
            id="project-base-url"
            value={baseUrlInput}
            placeholder="http://localhost:5000"
            spellCheck={false}
            onChange={(event) => setBaseUrlInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void saveBaseUrl();
            }}
          />
          <button
            type="button"
            className="button secondary"
            disabled={savingBaseUrl || baseUrlInput === activeProject.baseUrl}
            onClick={() => void saveBaseUrl()}
          >
            Guardar
          </button>
        </div>
        {baseUrlError !== null ? <p className="error-text">{baseUrlError}</p> : null}

        <div className="project-pane">
          <div className="pane-head">Endpoints ({endpoints.length})</div>
          <div className="pane-body">
            {endpointsLoading ? <p className="empty-hint">Buscando endpoints en el código…</p> : null}
            {endpointsError !== null ? <p className="error-text">{endpointsError}</p> : null}
            {!endpointsLoading && endpointsError === null && endpoints.length === 0 ? (
              <p className="empty-hint">
                No se han encontrado endpoints en archivos <code>.cs</code>, <code>.ts</code> o{' '}
                <code>.js</code> (controllers <code>[HttpGet]</code>, <code>MapGet</code>,{' '}
                <code>app.get</code>, <code>router.post</code>, <code>@Get</code>…).
              </p>
            ) : null}

            {groups.map((group) => (
              <div key={group.file} className="endpoint-group">
                <div className="endpoint-file" title={group.file}>
                  {group.file}
                  <span className="file-meta">{group.items.length}</span>
                </div>
                {group.items.map((endpoint) => (
                  <button
                    key={`${endpoint.file}-${endpoint.line}-${endpoint.method}-${endpoint.path}-${endpoint.name}`}
                    type="button"
                    className="request-item endpoint-row"
                    title={`${endpoint.name} · ${endpoint.framework}`}
                    onClick={() => onOpenEndpoint(endpoint, activeProject.baseUrl)}
                  >
                    <MethodBadge method={endpoint.method} />
                    <span className="endpoint-path">{endpoint.path}</span>
                    <span className="file-meta">
                      {endpoint.name}
                      {endpoint.line > 0 ? ` · L${endpoint.line}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="projects">
      <div className="projects-head">
        <div className="projects-head-text">
          <h1>Proyectos</h1>
          <p className="projects-path">
            Endpoints encontrados en código (<code>.cs</code>, <code>.ts</code>, <code>.js</code>) o
            en archivos <code>.http</code>.
          </p>
        </div>
        <button type="button" className="button" onClick={() => setPickerOpen(true)}>
          + Añadir proyecto
        </button>
      </div>

      {error !== null ? <p className="error-text">{error}</p> : null}
      {loading ? <p className="empty-hint">Cargando proyectos…</p> : null}

      {!loading && projects.length === 0 ? (
        <div className="projects-empty">
          <h2>Todavía no hay proyectos</h2>
          <p>
            Elige una carpeta y HttpMotion leerá los endpoints de su código (.cs, .ts, .js) para
            abrirlos como requests configurables.
          </p>
          <button type="button" className="button" onClick={() => setPickerOpen(true)}>
            Elegir carpeta
          </button>
        </div>
      ) : null}

      <div className="project-grid">
        {projects.map((project) => (
          <div key={project.id} className="project-card">
            <button
              type="button"
              className="project-card-main"
              onClick={() => setActiveProjectId(project.id)}
            >
              <span className="project-icon">📂</span>
              <span className="project-name">{project.name}</span>
              <span className="projects-path" title={project.rootPath}>
                {project.rootPath}
              </span>
              <span className="project-stats">
                {project.fileCount} archivos · {project.requestCount} endpoints
              </span>
              <StackBadges stack={project.stack} />
            </button>
            <button
              type="button"
              className="icon-button"
              title="Quitar de Proyectos"
              onClick={() => {
                if (window.confirm(`¿Quitar «${project.name}» de Proyectos? La carpeta no se borra.`)) {
                  onRemoveProject(project.id);
                }
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {pickerOpen ? (
        <FolderPicker
          onCancel={() => setPickerOpen(false)}
          onSelect={(folderPath) => {
            setPickerOpen(false);
            onAddProject(folderPath);
          }}
        />
      ) : null}
    </section>
  );
}
