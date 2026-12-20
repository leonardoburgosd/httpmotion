import type { UpdateBridge } from '@httpmotion/shared';

declare global {
  interface Window {
    httpmotionUpdater?: UpdateBridge;
  }
}

/** Devuelve el puente de actualizaciones si la página corre en escritorio empaquetado. */
export function getUpdateBridge(): UpdateBridge | null {
  if (typeof window === 'undefined') return null;
  return window.httpmotionUpdater ?? null;
}
