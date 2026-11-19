import { useState } from 'react';

import { formatBytes, prettyPrintBody, type SendResponse } from '@httpmotion/shared';

interface ResponsePanelProps {
  response: SendResponse | null;
  sending: boolean;
}

function statusClass(status: number): string {
  if (status < 300) return 'ok';
  if (status < 400) return 'warn';
  return 'err';
}

export function ResponsePanel({ response, sending }: ResponsePanelProps) {
  const [tab, setTab] = useState<'body' | 'headers'>('body');
  const [showRaw, setShowRaw] = useState(false);
  const [copied, setCopied] = useState(false);

  const result = response?.ok ? response.result : null;
  const errorMessage = response && !response.ok ? response.error : null;

  const pretty = result ? prettyPrintBody(result.body, result.contentType) : '';
  const canFormat = result ? pretty !== result.body : false;
  const headerEntries = result ? Object.entries(result.headers) : [];

  const copy = async () => {
    if (!result) return;
    const text =
      tab === 'headers'
        ? headerEntries.map(([key, value]) => `${key}: ${value}`).join('\n')
        : result.body;

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="response-pane">
      <div className="response-head">
        <span className="response-title">Respuesta</span>

        {result ? (
          <>
            <span className={`status-pill ${statusClass(result.status)}`}>
              {result.status} {result.statusText || ''}
            </span>
            <span className="meta-item">{result.timeMs} ms</span>
            <span className="meta-item">{formatBytes(result.bodyBytes)}</span>
            {result.truncated ? <span className="meta-item">truncada</span> : null}
          </>
        ) : null}

        {errorMessage ? <span className="status-pill err">falló</span> : null}

        <span style={{ flex: 1 }} />

        {result ? (
          <>
            <div className="segmented">
              <button
                type="button"
                className={tab === 'body' ? 'active' : ''}
                onClick={() => setTab('body')}
              >
                Body
              </button>
              <button
                type="button"
                className={tab === 'headers' ? 'active' : ''}
                onClick={() => setTab('headers')}
              >
                Headers ({headerEntries.length})
              </button>
            </div>

            {tab === 'body' && canFormat ? (
              <button type="button" className="text-button" onClick={() => setShowRaw(!showRaw)}>
                {showRaw ? 'Formatear' : 'Raw'}
              </button>
            ) : null}

            <button type="button" className="text-button" onClick={copy}>
              {copied ? 'Copiado ✓' : 'Copiar'}
            </button>
          </>
        ) : null}
      </div>

      {result ? <div className="response-url">{result.finalUrl}</div> : null}

      {sending ? <div className="response-empty">Enviando la request…</div> : null}

      {!sending && errorMessage ? <div className="response-error">{errorMessage}</div> : null}

      {!sending && !response ? (
        <div className="response-empty">
          <div>
            Aún no hay respuesta.
            <br />
            Escribe una URL y pulsa <strong>Enviar</strong> (o Ctrl/Cmd + Enter).
            <br />
            El proxy local ejecuta la request, así que no te bloquea el CORS.
          </div>
        </div>
      ) : null}

      {!sending && result && tab === 'body' ? (
        <pre className="response-body">
          {result.body === '' ? '— sin cuerpo —' : showRaw || !canFormat ? result.body : pretty}
        </pre>
      ) : null}

      {!sending && result && tab === 'headers' ? (
        <div className="headers-table" style={{ marginBottom: 14, overflow: 'auto' }}>
          {headerEntries.length === 0 ? (
            <div>
              <span className="header-key">—</span>
              <span className="header-value">La respuesta no trae headers.</span>
            </div>
          ) : (
            headerEntries.map(([key, value]) => (
              <div key={key}>
                <span className="header-key">{key}</span>
                <span className="header-value">{value}</span>
              </div>
            ))
          )}
        </div>
      ) : null}
    </section>
  );
}
