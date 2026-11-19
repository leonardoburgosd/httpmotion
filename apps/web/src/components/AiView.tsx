import { useEffect, useState } from 'react';

import {
  AI_PROVIDERS,
  type AiConfig,
  type AiConfigInput,
  type AiProvider,
  type AiProviderId,
} from '@httpmotion/shared';

import { api } from '../lib/client';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function providerInfo(id: AiProviderId): AiProvider {
  const found = AI_PROVIDERS.find((provider) => provider.id === id);
  const fallback = AI_PROVIDERS[0];
  if (found) return found;
  if (!fallback) throw new Error('No hay proveedores de IA disponibles.');
  return fallback;
}

type Busy = 'save' | 'test' | 'key' | null;

export function AiView() {
  const [config, setConfig] = useState<AiConfig | null>(null);
  const [provider, setProvider] = useState<AiProviderId>('claude');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Busy>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;

    api
      .aiConfig()
      .then((saved) => {
        if (cancelled) return;
        setConfig(saved);
        setProvider(saved.provider);
        setModel(saved.model);
        setBaseUrl(saved.baseUrl);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setStatus({ kind: 'error', text: errorMessage(cause) });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const info = providerInfo(provider);
  const keyStored = config !== null && config.provider === provider && config.hasKey;

  const chooseProvider = (id: AiProviderId) => {
    if (id === provider) return;

    const previous = providerInfo(provider);
    const next = providerInfo(id);

    setModel((current) =>
      current.trim() === '' || current === previous.defaultModel ? next.defaultModel : current,
    );
    setBaseUrl((current) =>
      current.trim() === '' || current === previous.defaultBaseUrl
        ? next.defaultBaseUrl
        : current,
    );
    setApiKey('');
    setProvider(id);
    setStatus(null);
  };

  const save = async (overrides: Partial<AiConfigInput> = {}): Promise<AiConfig> => {
    const saved = await api.saveAiConfig({ provider, model, baseUrl, apiKey, ...overrides });
    setConfig(saved);
    setApiKey('');
    return saved;
  };

  const handleSave = async () => {
    setBusy('save');
    setStatus(null);

    try {
      await save();
      setStatus({ kind: 'ok', text: 'Configuración guardada.' });
    } catch (cause) {
      setStatus({ kind: 'error', text: errorMessage(cause) });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    setBusy('test');
    setStatus(null);

    try {
      await save();
      const result = await api.testAi();
      const reply = result.reply.length > 120 ? `${result.reply.slice(0, 120)}…` : result.reply;
      setStatus({
        kind: 'ok',
        text: `Conexión correcta · ${providerInfo(result.provider).label} · ${result.model} · ${result.latencyMs} ms — «${reply}»`,
      });
    } catch (cause) {
      setStatus({ kind: 'error', text: errorMessage(cause) });
    } finally {
      setBusy(null);
    }
  };

  const handleRemoveKey = async () => {
    setBusy('key');
    setStatus(null);

    try {
      await save({ clearKey: true });
      setStatus({ kind: 'ok', text: 'Clave eliminada de este equipo.' });
    } catch (cause) {
      setStatus({ kind: 'error', text: errorMessage(cause) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="projects">
      <div className="projects-head">
        <div className="projects-head-text">
          <h1>IA</h1>
          <p className="projects-path">
            Elige el proveedor que usará HttpMotion. Las llamadas salen del API local, así que la
            clave nunca llega al navegador ni a otros equipos.
          </p>
        </div>
      </div>

      {loading ? <p className="empty-hint">Cargando configuración…</p> : null}

      <div className="ai-providers">
        {AI_PROVIDERS.map((option) => {
          const active = option.id === provider;
          return (
            <button
              key={option.id}
              type="button"
              className="ai-provider"
              aria-pressed={active}
              onClick={() => chooseProvider(option.id)}
            >
              <span className="ai-provider-head">
                <span className="ai-provider-name">{option.label}</span>
                <span className="ai-chip">{active ? 'activo' : option.defaultModel}</span>
              </span>
              <span className="ai-provider-desc">{option.description}</span>
              <span className="ai-provider-url">{option.defaultBaseUrl}</span>
            </button>
          );
        })}
      </div>

      <div className="ai-form">
        <label className="ai-field">
          <span className="ai-label">
            API key {keyStored ? <em>· guardada en este equipo</em> : null}
          </span>
          <div className="ai-key-row">
            <input
              type="password"
              value={apiKey}
              autoComplete="off"
              spellCheck={false}
              placeholder={keyStored ? '•••••••• (guardada)' : 'Pega aquí la API key'}
              onChange={(event) => setApiKey(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void handleSave();
              }}
            />
            {keyStored ? (
              <button
                type="button"
                className="button ghost"
                disabled={busy !== null}
                onClick={() => void handleRemoveKey()}
              >
                Quitar
              </button>
            ) : null}
          </div>
          <small>
            {provider === 'omniroute'
              ? 'La clave se genera en el dashboard de OmniRoute (localhost:20128).'
              : `Se guarda en apps/api/data/ai-config.json y solo la usa el API local.`}
          </small>
        </label>

        <label className="ai-field">
          <span className="ai-label">Modelo</span>
          <input
            value={model}
            spellCheck={false}
            placeholder={info.defaultModel}
            onChange={(event) => setModel(event.target.value)}
          />
          <small>
            {provider === 'omniroute'
              ? 'Acepta alias del gateway como auto, auto/best-coding o provider/modelo.'
              : `Por defecto ${info.defaultModel}.`}
          </small>
        </label>

        <label className="ai-field">
          <span className="ai-label">URL base</span>
          <input
            value={baseUrl}
            spellCheck={false}
            placeholder={info.defaultBaseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
          />
          <small>
            {provider === 'claude'
              ? 'Sin /v1; el API añade /v1/messages.'
              : provider === 'openai'
                ? 'Sin /v1; el API añade /v1/chat/completions.'
                : `El gateway por defecto es http://localhost:20128 (sin /v1).`}
          </small>
        </label>

        <div className="ai-actions">
          <button
            type="button"
            className="button primary"
            disabled={busy !== null}
            onClick={() => void handleSave()}
          >
            {busy === 'save' ? 'Guardando…' : 'Guardar'}
          </button>
          <button
            type="button"
            className="button secondary"
            disabled={busy !== null}
            onClick={() => void handleTest()}
          >
            {busy === 'test' ? 'Probando…' : 'Probar conexión'}
          </button>
          <a className="ai-link" href={info.docsUrl} target="_blank" rel="noreferrer">
            Documentación de {info.label} ↗
          </a>
        </div>

        {status !== null ? (
          <p className={status.kind === 'ok' ? 'ai-status ok' : 'ai-status error'}>{status.text}</p>
        ) : null}

        <p className="ai-note">
          Probar conexión envía un mensaje corto al modelo y requiere una API key guardada. La
          configuración se guarda en <code>apps/api/data/ai-config.json</code>, fuera del control de
          versiones.
        </p>
      </div>
    </section>
  );
}
