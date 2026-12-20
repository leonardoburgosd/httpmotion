import { useEffect, useState } from 'react';

import type { UpdateState } from '@httpmotion/shared';

import { getUpdateBridge } from '../lib/updater';

const INITIAL_STATE: UpdateState = {
  phase: 'idle',
  available: null,
  progress: null,
  error: null,
};

const NETWORK_ERROR = 'No se pudo comprobar la actualización.';

export function UpdateButton() {
  const bridge = getUpdateBridge();
  const [state, setState] = useState<UpdateState>(INITIAL_STATE);
  const [confirming, setConfirming] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!bridge) return;

    let active = true;
    bridge
      .getState()
      .then((next) => {
        if (active) setState(next);
      })
      .catch(() => undefined);

    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = bridge.onStateChange((next) => {
        if (active) {
          setState(next);
          if (next.phase !== 'error') setLocalError(null);
        }
      });
    } catch {
      unsubscribe = undefined;
    }

    bridge.check().catch(() => undefined);

    return () => {
      active = false;
      try {
        unsubscribe?.();
      } catch {
        // Un fallo del puente al desuscribirse no debe romper el botón.
      }
    };
  }, [bridge]);

  useEffect(() => {
    if (!confirming) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirming(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirming]);

  if (!bridge) return null;

  const install = async () => {
    setConfirming(false);
    setLocalError(null);
    try {
      const result = await bridge.install();
      if (!result.ok) setLocalError(result.error ?? NETWORK_ERROR);
    } catch {
      setLocalError(NETWORK_ERROR);
    }
  };

  if (state.phase === 'installed') {
    return (
      <div className="update-slot">
        <span className="update-status" role="status">
          Actualización instalada. Reiniciando…
        </span>
      </div>
    );
  }

  if (state.phase === 'idle' || state.phase === 'checking') return null;

  const busy = state.phase === 'downloading' || state.phase === 'applying';
  const label =
    state.phase === 'available'
      ? 'Actualizar'
      : state.phase === 'downloading'
        ? 'Descargando…'
        : state.phase === 'applying'
          ? 'Aplicando…'
          : 'Reintentar';
  const errorText = state.error ?? localError;
  const shortCommit = state.available?.commit.slice(0, 7) ?? '';
  const title =
    state.phase === 'available' && state.available
      ? `Actualización disponible: ${shortCommit} · v${state.available.version}`
      : undefined;

  return (
    <div className="update-slot">
      <button
        type="button"
        className="button secondary update-button"
        aria-label="Instalar actualización"
        title={title}
        disabled={busy}
        aria-busy={busy ? 'true' : undefined}
        onClick={() => {
          if (state.phase === 'available') setConfirming(true);
          else if (state.phase === 'error') void install();
        }}
      >
        {label}
      </button>

      {errorText ? (
        <span className="update-error" role="status">
          {errorText}
        </span>
      ) : null}

      {confirming ? (
        <div className="overlay">
          <button
            type="button"
            className="overlay-backdrop"
            aria-label="Cerrar"
            onClick={() => setConfirming(false)}
          />
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="update-confirm-title"
          >
            <h2 id="update-confirm-title">¿Instalar la actualización? La app se reiniciará.</h2>
            <div className="dialog-actions">
              <button
                type="button"
                className="button ghost"
                onClick={() => setConfirming(false)}
              >
                Cancelar
              </button>
              <button type="button" className="button primary" onClick={() => void install()}>
                Instalar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
