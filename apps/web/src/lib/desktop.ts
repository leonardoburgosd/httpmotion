import type { DesktopBridge, ReportBridge } from '@httpmotion/shared';

declare global {
  interface Window {
    httpmotionDesktop?: DesktopBridge;
    httpmotionReport?: ReportBridge;
  }
}

/** Devuelve el puente de escritorio si la página corre dentro de Electron. */
export function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === 'undefined') return null;
  return window.httpmotionDesktop ?? null;
}

/** Devuelve el puente de la página de reporte si corre en su propia ventana. */
export function getReportBridge(): ReportBridge | null {
  if (typeof window === 'undefined') return null;
  return window.httpmotionReport ?? null;
}
