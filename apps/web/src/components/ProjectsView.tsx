import { useCallback, useEffect, useState } from 'react';

import type {
  ParsedHttpFile,
  ParsedRequest,
  ProjectFile,
  ProjectStack,
  ProjectSummary,
} from '@httpmotion/shared';
import { formatBytes, projectKindLabel } from '@httpmotion/shared';

import { api } from '../lib/client';
import { MethodBadge } from './Sidebar';
import { FolderPicker } from './FolderPicker';

interface ProjectsViewProps {
  projects: ProjectSummary[];
  loading: boolean;
  error: string | null;
  onAddProject: (folderPath: string) => void;
  onRemoveProject: (projectId: string) => void;
  onOpenRequest: (request: ParsedRequest) => void;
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
  onOpenRequest,
}: ProjectsViewProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState<string | null>(null);
  const [openFile, setOpenFile] = useState<ParsedHttpFile | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [filePath, setFilePath] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? null;

  const openProjectFile = useCallback(async (projectId: string, relativePath: string) => {
    setFileLoading(true);
    setFilePath(relativePath);
    setFilesError(null);

    try {
      setOpenFile(await api.projectFile(projectId, relativePath));
    } catch (cause) {
      setOpenFile(null);
      setFilesError(errorMessage(cause));
    } finally {
      setFileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeProjectId === null) {
      setFiles([]);
      setOpenFile(null);
      setFilePath(null);
      return;
    }

    let cancelled = false;
    setFilesLoading(true);
    setFilesError(null);
    setOpenFile(null);
    setFilePath(null);

    api
      .projectFiles(activeProjectId)
      .then((next) => {
        if (cancelled) return;
        setFiles(next);
        const first = next[0]?.relativePath;
        if (first !== undefined) void openProjectFile(activeProjectId, first);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setFilesError(errorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setFilesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProjectId, openProjectFile, reloadToken]);

  if (activeProject !== null) {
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

        <div className="project-detail">
          <div className="project-pane">
            <div className="pane-head">Archivos ({files.length})</div>
            <div className="pane-body">
              {filesLoading ? <p className="empty-hint">Buscando archivos .http…</p> : null}
              {!filesLoading && files.length === 0 ? (
                <p className="empty-hint">
                  No hay archivos <code>.http</code> ni <code>.rest</code> en esta carpeta.
                </p>
              ) : null}
              {files.map((file) => (
                <button
                  key={file.relativePath}
                  type="button"
                  className={`file-row${filePath === file.relativePath ? ' selected' : ''}`}
                  onClick={() => void openProjectFile(activeProject.id, file.relativePath)}
                  title={file.relativePath}
                >
                  <span className="file-name">{file.relativePath}</span>
                  <span className="file-meta">
                    {file.requestCount} req · {formatBytes(file.size)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="project-pane">
            <div className="pane-head">
              {openFile !== null ? openFile.relativePath : 'Requests'}
            </div>
            <div className="pane-body">
              {fileLoading ? <p className="empty-hint">Abriendo archivo…</p> : null}
              {filesError !== null ? <p className="error-text">{filesError}</p> : null}
              {!fileLoading && openFile !== null && openFile.requests.length === 0 ? (
                <p className="empty-hint">
                  Este archivo no tiene requests en formato <code>MÉTODO url</code>.
                </p>
              ) : null}
              {openFile?.requests.map((request, index) => (
                <button
                  key={`${request.method}-${request.url}-${index}`}
                  type="button"
                  className="request-item project-request"
                  title={request.url}
                  onClick={() => onOpenRequest(request)}
                >
                  <MethodBadge method={request.method} />
                  <span className="request-item-name">{request.name}</span>
                  <span className="file-meta">Abrir</span>
                </button>
              ))}
            </div>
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
            Carpetas del sistema con archivos <code>.http</code> / <code>.rest</code>.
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
            Elige una carpeta del sistema y HttpMotion leerá los archivos <code>.http</code> de
            dentro para abrir sus requests en el editor.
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
                {project.fileCount} archivos · {project.requestCount} requests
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
