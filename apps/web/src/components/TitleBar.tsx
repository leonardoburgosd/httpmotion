import { type MouseEvent, useEffect, useState } from 'react';

import type { DesktopWindowState } from '@httpmotion/shared';

import { getDesktopBridge } from '../lib/desktop';
import { BrandIcon } from './BrandIcon';
import { UpdateButton } from './UpdateButton';

export type View = 'proyectos' | 'editor' | 'ia';

const VIEWS: { value: View; label: string }[] = [
  { value: 'proyectos', label: 'Proyectos' },
  { value: 'editor', label: 'Editor' },
  { value: 'ia', label: 'IA' },
];

export const INITIAL_WINDOW_STATE: DesktopWindowState = {
  maximized: false,
  fullscreen: false,
  focused: true,
};

interface TitleBarProps {
  view: View;
  onViewChange: (view: View) => void;
  onNewRequest: () => void;
  onWindowStateChange?: (state: DesktopWindowState) => void;
}

export function TitleBar({ view, onViewChange, onNewRequest, onWindowStateChange }: TitleBarProps) {
  const bridge = getDesktopBridge();
  const [windowState, setWindowState] = useState<DesktopWindowState>(INITIAL_WINDOW_STATE);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!bridge) return;

    const reportWindowState = (next: DesktopWindowState) => {
      setWindowState(next);
      onWindowStateChange?.(next);
    };

    let active = true;
    let current = INITIAL_WINDOW_STATE;
    onWindowStateChange?.(current);

    bridge
      .isMaximized()
      .then((maximized) => {
        if (active) {
          setPending(false);
          current = { ...current, maximized };
          reportWindowState(current);
        }
      })
      .catch(() => undefined);

    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = bridge.onWindowStateChange((next) => {
        if (active) {
          setPending(false);
          current = next;
          reportWindowState(next);
        }
      });
    } catch {
      unsubscribe = undefined;
    }

    return () => {
      active = false;
      try {
        unsubscribe?.();
      } catch {
        // Un fallo del puente al desuscribirse no debe romper la barra.
      }
    };
  }, [bridge, onWindowStateChange]);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(false), 400);
    return () => window.clearTimeout(timer);
  }, [pending]);

  const call = (action: () => void) => {
    try {
      action();
    } catch {
      // Un fallo del puente de ventana no debe cerrar la app ni mostrar errores.
    }
  };

  const toggleMaximize = () => {
    if (!bridge || pending) return;
    setPending(true);
    call(() => bridge.toggleMaximize());
  };

  const onBarDoubleClick = (event: MouseEvent<HTMLElement>) => {
    if (!bridge) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button')) return;
    toggleMaximize();
  };

  return (
    // biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: la barra de título admite doble clic para maximizar como una barra de ventana real.
    <header
      className={`topbar${bridge ? ' desktop' : ''}`}
      role="banner"
      data-focused={windowState.focused ? 'true' : 'false'}
      data-maximized={windowState.maximized ? 'true' : 'false'}
      onDoubleClick={onBarDoubleClick}
    >
      <div className="brand">
        <BrandIcon />
        HttpMotion
      </div>

      <nav className="view-nav" aria-label="Vistas">
        {VIEWS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={view === option.value ? 'active' : ''}
            aria-current={view === option.value ? 'page' : undefined}
            onClick={() => onViewChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </nav>

      <span className="topbar-spacer" />

      <button type="button" className="button secondary" onClick={onNewRequest}>
        + Nueva request
      </button>

      <UpdateButton />

      {bridge ? (
        <div className="window-controls">
          <button
            type="button"
            className="window-control"
            aria-label="Minimizar"
            title="Minimizar"
            onClick={() => call(() => bridge.minimize())}
          >
            <span aria-hidden="true">─</span>
          </button>
          <button
            type="button"
            className="window-control"
            aria-label={windowState.maximized ? 'Restaurar' : 'Maximizar'}
            title={windowState.maximized ? 'Restaurar' : 'Maximizar'}
            disabled={pending}
            onClick={toggleMaximize}
          >
            <span aria-hidden="true">{windowState.maximized ? '❐' : '□'}</span>
          </button>
          <button
            type="button"
            className="window-control close"
            aria-label="Cerrar"
            title="Cerrar"
            onClick={() => call(() => bridge.close())}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      ) : null}
    </header>
  );
}
