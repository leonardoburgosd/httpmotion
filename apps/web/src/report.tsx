import {
  Component,
  StrictMode,
  useCallback,
  useEffect,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';

import type { BuildInfo, ReportContext } from '@httpmotion/shared';

import { ReportView } from './components/ReportView';
import { getReportBridge } from './lib/desktop';
import './styles.css';

const UNKNOWN_BUILD: BuildInfo = { version: 'desconocido', commit: 'desconocido' };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function browserPlatform(): string {
  if (typeof navigator === 'undefined') return 'desconocido';
  return navigator.platform || navigator.userAgent || 'desconocido';
}

interface ReportBoundaryState {
  error: Error | null;
  raw: string;
  copied: boolean;
}

/** Evita que un fallo dentro del propio reporte deje la ventana en blanco. */
class ReportErrorBoundary extends Component<{ children: ReactNode }, ReportBoundaryState> {
  state: ReportBoundaryState = { error: null, raw: '', copied: false };

  static getDerivedStateFromError(error: Error): Partial<ReportBoundaryState> {
    return { error, raw: error.stack ?? error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({
      error,
      raw: `${error.stack ?? error.message}\n${info.componentStack ?? ''}`,
    });
  }

  private async copyRaw(): Promise<void> {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(this.state.raw);
        this.setState({ copied: true });
      }
    } catch {
      // El contenido crudo sigue visible para copiarlo a mano.
    }
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="report-page">
        <div className="report-fallback" role="alert">
          <h1>Reportar un problema</h1>
          <p>No se pudo mostrar el reporte. Copia el contenido crudo y pégalo en GitHub.</p>
          <textarea readOnly value={this.state.raw} aria-label="Contenido crudo del reporte" />
          <button type="button" onClick={() => void this.copyRaw()}>
            {this.state.copied ? 'Reporte copiado.' : 'Copiar reporte'}
          </button>
        </div>
      </div>
    );
  }
}

function ReportPage() {
  const [context, setContext] = useState<ReportContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bridge = getReportBridge();
      if (bridge) {
        setContext(await bridge.getContext());
      } else {
        const [diagnosticsResponse, healthResponse] = await Promise.all([
          fetch('/api/diagnostics'),
          fetch('/api/health'),
        ]);
        if (!diagnosticsResponse.ok) throw new Error(`Error ${diagnosticsResponse.status}`);
        const diagnostics = (await diagnosticsResponse.json()) as {
          failures: ReportContext['failures'];
          build: BuildInfo;
        };
        let build = diagnostics.build ?? UNKNOWN_BUILD;
        if (healthResponse.ok) {
          const health = (await healthResponse.json()) as { version?: string; commit?: string };
          build = {
            version: health.version ?? build.version,
            commit: health.commit ?? build.commit,
          };
        }
        setContext({
          failures: diagnostics.failures ?? [],
          build,
          platform: browserPlatform(),
          initialFailureId: null,
          autoOpen: true,
        });
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!context) {
    return (
      <div className="report-page">
        <ReportView
          failures={[]}
          buildInfo={UNKNOWN_BUILD}
          platform={browserPlatform()}
          loading={loading}
          error={error}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  return (
    <div className="report-page">
      <ReportView
        failures={context.failures}
        buildInfo={context.build}
        platform={context.platform}
        initialFailureId={context.initialFailureId}
        autoOpen={context.autoOpen}
        loading={loading}
        error={error}
        warning={context.warning ?? null}
        onRetry={() => void load()}
      />
    </div>
  );
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('No se encontró el elemento #root.');
}

createRoot(container).render(
  <StrictMode>
    <ReportErrorBoundary>
      <ReportPage />
    </ReportErrorBoundary>
  </StrictMode>,
);
