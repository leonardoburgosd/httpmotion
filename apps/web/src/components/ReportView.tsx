import { useEffect, useMemo, useRef, useState } from 'react';

import {
  REPORT_LIMITS,
  buildReport,
  type AppFailure,
  type BuildInfo,
} from '@httpmotion/shared';

import { getDesktopBridge, getReportBridge } from '../lib/desktop';

interface ReportViewProps {
  failures: AppFailure[];
  buildInfo: BuildInfo;
  platform: string;
  initialFailureId?: string | null;
  autoOpen?: boolean;
  loading?: boolean;
  error?: string | null;
  warning?: string | null;
  onRetry?: () => void;
  onClearFailures?: () => Promise<void> | void;
  onOpenExternal?: (url: string) => Promise<boolean | void> | boolean | void;
  onCopyReport?: (body: string) => Promise<boolean | void> | boolean | void;
  onDiscard?: () => void;
}

function failureLabel(failure: AppFailure): string {
  const count = failure.count > 1 ? ` · ${failure.count} veces` : '';
  return `${failure.kind} · ${failure.message.slice(0, 80)}${count}`;
}

export function ReportView({
  failures,
  buildInfo,
  platform,
  initialFailureId = null,
  autoOpen = true,
  loading = false,
  error: externalError = null,
  warning = null,
  onRetry,
  onClearFailures,
  onOpenExternal,
  onCopyReport,
  onDiscard,
}: ReportViewProps) {
  const [localFailures, setLocalFailures] = useState<AppFailure[]>(failures);
  const [description, setDescription] = useState('');
  const [contact, setContact] = useState('');
  const [includeTrace, setIncludeTrace] = useState(true);
  const [selectedFailureId, setSelectedFailureId] = useState<string | null>(
    initialFailureId ?? failures[0]?.id ?? null,
  );
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setLocalFailures(failures);
    setSelectedFailureId((current) => {
      if (current && failures.some((failure) => failure.id === current)) return current;
      return initialFailureId ?? failures[0]?.id ?? null;
    });
  }, [failures, initialFailureId]);

  useEffect(() => {
    if (autoOpen) descriptionRef.current?.focus();
  }, [autoOpen]);

  const selectedFailure =
    localFailures.find((failure) => failure.id === selectedFailureId) ??
    localFailures[0] ??
    null;

  const report = useMemo(
    () =>
      buildReport(
        {
          description,
          contact,
          includeTrace,
          failureId: selectedFailureId,
        },
        localFailures,
        buildInfo,
        platform,
      ),
    [buildInfo, contact, description, includeTrace, localFailures, platform, selectedFailureId],
  );

  const canOpen = description.trim().length >= REPORT_LIMITS.minDescription && !saving;
  const visibleError = localError ?? externalError;

  const discard = () => {
    if (onDiscard) {
      onDiscard();
      return;
    }
    getReportBridge()?.discard();
  };

  const openIssue = async () => {
    if (!canOpen) return;
    setSaving(true);
    setLocalError(null);
    try {
      let opened: boolean | void = undefined;
      if (onOpenExternal) {
        opened = await onOpenExternal(report.url);
      } else {
        const reportBridge = getReportBridge();
        const desktopBridge = getDesktopBridge();
        if (reportBridge) {
          opened = await reportBridge.openExternal(report.url);
        } else if (desktopBridge?.openExternal) {
          opened = await desktopBridge.openExternal(report.url);
        } else {
          const win = window.open(report.url, '_blank', 'noopener,noreferrer');
          opened = win !== null;
        }
      }
      if (opened === false) {
        setLocalError('No se pudo abrir el navegador. Copia el reporte y pégalo en GitHub.');
      }
    } catch {
      setLocalError('No se pudo abrir el navegador. Copia el reporte y pégalo en GitHub.');
    } finally {
      setSaving(false);
    }
  };

  const copyReport = async () => {
    setLocalError(null);
    try {
      let copied: boolean | void = undefined;
      if (onCopyReport) {
        copied = await onCopyReport(report.body);
      } else {
        const reportBridge = getReportBridge();
        if (reportBridge) {
          copied = await reportBridge.copyText(report.body);
        } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(report.body);
          copied = true;
        } else {
          const area = document.createElement('textarea');
          area.value = report.body;
          document.body.appendChild(area);
          area.select();
          const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
          area.remove();
          copied = ok;
        }
      }
      if (copied === false) throw new Error('copy failed');
      setNotice('Reporte copiado.');
    } catch {
      setLocalError('No se pudo copiar el reporte.');
    }
  };

  const clearFailures = async () => {
    setSaving(true);
    setLocalError(null);
    try {
      if (onClearFailures) {
        await onClearFailures();
      } else {
        const reportBridge = getReportBridge();
        if (reportBridge) {
          const context = await reportBridge.clearFailures();
          setLocalFailures(context.failures);
        } else {
          const response = await fetch('/api/diagnostics', { method: 'DELETE' });
          if (!response.ok) throw new Error('clear failed');
        }
      }
      setLocalFailures([]);
      setSelectedFailureId(null);
    } catch {
      setLocalError('No se pudieron borrar los fallos guardados.');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        discard();
      } else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void openIssue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="report-backdrop">
      <section
        className="report-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
      >
        <h2 id="report-title">Reportar un problema</h2>

        {loading ? <p role="status">Cargando fallos…</p> : null}

        {warning ? <p role="status">{warning}</p> : null}

        {visibleError ? (
          <div className="error-banner" role="alert">
            <span>{visibleError}</span>
            {onRetry ? (
              <button type="button" className="button secondary" onClick={onRetry}>
                Reintentar
              </button>
            ) : null}
          </div>
        ) : null}

        <label className="dialog-field">
          <span>Qué pasó</span>
          <textarea
            ref={descriptionRef}
            rows={4}
            value={description}
            aria-required="true"
            aria-describedby="report-help"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <p id="report-help" className="editor-hint">
          Cuenta qué estabas haciendo cuando falló (mínimo 10 caracteres).
        </p>

        <label className="dialog-field">
          <span>Contacto (opcional)</span>
          <input value={contact} onChange={(event) => setContact(event.target.value)} />
        </label>

        <label className="report-check">
          <input
            type="checkbox"
            checked={includeTrace}
            onChange={(event) => setIncludeTrace(event.target.checked)}
          />
          <span>Incluir detalles técnicos</span>
        </label>

        {localFailures.length === 0 ? (
          <p>No hay fallos recientes registrados.</p>
        ) : localFailures.length > 1 ? (
          <label className="dialog-field">
            <span>Fallo</span>
            <select
              value={selectedFailureId ?? ''}
              onChange={(event) => setSelectedFailureId(event.target.value || null)}
            >
              {localFailures.map((failure) => (
                <option key={failure.id} value={failure.id}>
                  {failureLabel(failure)}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {selectedFailure ? (
          <p className="editor-hint">
            {selectedFailure.kind} · {selectedFailure.lastAt}
            {selectedFailure.count > 1 ? ` · ${selectedFailure.count} veces` : ''}
          </p>
        ) : null}

        {report.truncated ? (
          <p role="status">La traza se recortó para que quepa en el issue.</p>
        ) : null}

        <div className="report-preview">
          <button
            type="button"
            className="button secondary"
            aria-expanded={previewOpen}
            onClick={() => setPreviewOpen((open) => !open)}
          >
            Vista previa
          </button>
          {previewOpen ? <pre>{report.body}</pre> : null}
        </div>

        <div role="status" className="editor-hint">
          {notice}
        </div>

        <div className="dialog-actions">
          <button
            type="button"
            className="button primary"
            onClick={() => void openIssue()}
            disabled={!canOpen}
          >
            Abrir issue en GitHub
          </button>
          <button type="button" className="button secondary" onClick={() => void copyReport()}>
            Copiar reporte
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => void clearFailures()}
            disabled={saving || localFailures.length === 0}
          >
            Borrar fallos guardados
          </button>
          <button type="button" className="button secondary" onClick={discard}>
            Descartar
          </button>
        </div>
      </section>
    </div>
  );
}
