import type { AuthMode, BodyMode, KeyValue, RequestDef } from '@httpmotion/shared';

import { KeyValueEditor } from './KeyValueEditor';
import { MethodSelect } from './MethodSelect';
import { VariablesPanel } from './VariablesPanel';

export type RequestTab = 'params' | 'headers' | 'body' | 'auth' | 'variables';

const BODY_MODES: { value: BodyMode; label: string }[] = [
  { value: 'none', label: 'none' },
  { value: 'json', label: 'JSON' },
  { value: 'text', label: 'Texto' },
  { value: 'form', label: 'Form' },
];

const AUTH_MODES: { value: AuthMode; label: string }[] = [
  { value: 'none', label: 'Sin auth' },
  { value: 'bearer', label: 'Bearer' },
  { value: 'basic', label: 'Basic' },
];

function enabledCount(items: KeyValue[]): number {
  return items.filter((item) => item.enabled && item.key.trim() !== '').length;
}

interface RequestBuilderProps {
  draft: RequestDef;
  activeTab: RequestTab;
  onTabChange: (tab: RequestTab) => void;
  onChange: (patch: Partial<RequestDef>) => void;
  onSend: () => void;
  onSave: () => void;
  sending: boolean;
  isSaved: boolean;
  dirty: boolean;
  error: string | null;
  variables?: KeyValue[];
  variablesLoading?: boolean;
  variablesSaving?: boolean;
  variablesError?: string | null;
  onSaveVariables?: (variables: KeyValue[]) => Promise<KeyValue[] | void> | void;
  onRetryVariables?: () => void;
  onVariablesDirtyChange?: (dirty: boolean) => void;
}

export function RequestBuilder({
  draft,
  activeTab,
  onTabChange,
  onChange,
  onSend,
  onSave,
  sending,
  isSaved,
  dirty,
  error,
  variables = [],
  variablesLoading = false,
  variablesSaving = false,
  variablesError = null,
  onSaveVariables,
  onRetryVariables,
  onVariablesDirtyChange,
}: RequestBuilderProps) {
  const paramsCount = enabledCount(draft.params);
  const headersCount = enabledCount(draft.headers);

  const tabs: { key: RequestTab; label: string; count?: number }[] = [
    { key: 'params', label: 'Params', count: paramsCount },
    { key: 'headers', label: 'Headers', count: headersCount },
    { key: 'body', label: 'Body' },
    { key: 'auth', label: 'Auth' },
    { key: 'variables', label: 'Variables' },
  ];

  return (
    <section className="request-pane">
      <div className="request-bar">
        <MethodSelect value={draft.method} onChange={(method) => onChange({ method })} />

        <input
          className="url-input"
          placeholder="https://api.ejemplo.com/users?page=1"
          value={draft.url}
          spellCheck={false}
          onChange={(event) => onChange({ url: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              onSend();
            }
          }}
          aria-label="URL"
        />

        <button
          type="button"
          className="button primary"
          onClick={onSend}
          disabled={sending}
          title="Ctrl/Cmd + Enter"
        >
          {sending ? 'Enviando…' : 'Enviar'}
        </button>

        <button type="button" className="button secondary" onClick={onSave}>
          {!isSaved ? 'Guardar' : dirty ? 'Guardar cambios' : 'Guardado'}
        </button>
      </div>

      {error ? <div className="error-banner">{error}</div> : null}

      <div className="request-meta">
        <span className="request-name">{draft.name}</span>
        {isSaved ? (
          dirty ? (
            <>
              <span className="dirty-dot" />
              <span className="request-name">cambios sin guardar</span>
            </>
          ) : null
        ) : (
          <span className="request-name">· request sin guardar</span>
        )}
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`tab${activeTab === tab.key ? ' active' : ''}`}
            onClick={() => onTabChange(tab.key)}
          >
            {tab.label}
            {tab.count ? <span className="tab-count">{tab.count}</span> : null}
          </button>
        ))}
      </div>

      <div className="tab-panel">
        {activeTab === 'params' ? (
          <KeyValueEditor
            items={draft.params}
            onChange={(params) => onChange({ params })}
            keyPlaceholder="page"
            valuePlaceholder="1"
          />
        ) : null}

        {activeTab === 'headers' ? (
          <KeyValueEditor
            items={draft.headers}
            onChange={(headers) => onChange({ headers })}
            keyPlaceholder="Content-Type"
            valuePlaceholder="application/json"
          />
        ) : null}

        {activeTab === 'body' ? (
          <div>
            <div className="segmented">
              {BODY_MODES.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  className={draft.body.mode === mode.value ? 'active' : ''}
                  onClick={() => onChange({ body: { ...draft.body, mode: mode.value } })}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <div style={{ height: 10 }} />

            <textarea
              className="body-textarea"
              placeholder={
                draft.body.mode === 'json'
                  ? '{ "email": "ana@ejemplo.com" }'
                  : draft.body.mode === 'form'
                    ? 'email=ana@ejemplo.com\npassword=secreto'
                    : 'Escribe el cuerpo de la petición…'
              }
              value={draft.body.raw}
              spellCheck={false}
              disabled={draft.body.mode === 'none'}
              onChange={(event) =>
                onChange({ body: { ...draft.body, raw: event.target.value } })
              }
            />

            {draft.body.mode === 'form' ? <p className="editor-hint">clave=valor</p> : null}
          </div>
        ) : null}

        {activeTab === 'auth' ? (
          <div className="form-grid">
            <div className="segmented">
              {AUTH_MODES.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  className={draft.auth.mode === mode.value ? 'active' : ''}
                  onClick={() => onChange({ auth: { ...draft.auth, mode: mode.value } })}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {draft.auth.mode === 'bearer' ? (
              <label className="dialog-field">
                <span>Token</span>
                <input
                  value={draft.auth.token}
                  spellCheck={false}
                  placeholder="eyJhbGciOi…"
                  onChange={(event) =>
                    onChange({ auth: { ...draft.auth, token: event.target.value } })
                  }
                />
              </label>
            ) : null}

            {draft.auth.mode === 'basic' ? (
              <>
                <label className="dialog-field">
                  <span>Usuario</span>
                  <input
                    value={draft.auth.username}
                    onChange={(event) =>
                      onChange({ auth: { ...draft.auth, username: event.target.value } })
                    }
                  />
                </label>
                <label className="dialog-field">
                  <span>Contraseña</span>
                  <input
                    type="password"
                    value={draft.auth.password}
                    onChange={(event) =>
                      onChange({ auth: { ...draft.auth, password: event.target.value } })
                    }
                  />
                </label>
              </>
            ) : null}

          </div>
        ) : null}

        {activeTab === 'variables' ? (
          <VariablesPanel
            variables={variables}
            loading={variablesLoading}
            saving={variablesSaving}
            error={variablesError}
            onSave={onSaveVariables ?? (() => undefined)}
            onRetry={onRetryVariables}
            onDirtyChange={onVariablesDirtyChange}
          />
        ) : null}
      </div>
    </section>
  );
}
