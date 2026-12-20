import type { DesktopBridge } from '@httpmotion/shared';

declare global {
  interface Window {
    httpmotionDesktop?: DesktopBridge;
  }
}

/** Devuelve el puente de escritorio si la página corre dentro de Electron. */
export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === 'undefined') return null;
  return window.httpmotionDesktop ?? null;
}
