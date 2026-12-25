# Contrato UI y escritorio: Reporte de fallos

**Spec**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md)

## Pantalla `ReportView`

- Componente `apps/web/src/components/ReportView.tsx`, embebido en la app y empaquetado como
  página suelta en `apps/web/report.html` → `apps/desktop/web/report.html`.
- Props: `failures`, `buildInfo`, `platform`, `initialFailureId`, `autoOpen`, `loading`,
  `error`, `warning`, `onRetry`, `onClearFailures`, `onOpenExternal`, `onCopyReport`,
  `onDiscard`.
- Estados: `loading` (`Cargando fallos…`), `empty` (`No hay fallos recientes registrados.`),
  `error` con `Reintentar`, `success` (`Reporte copiado.`), `disabled` en
  `Abrir issue en GitHub` con menos de 10 caracteres o mientras guarda.
- Controles: `Qué pasó`, `Contacto (opcional)`, `Incluir detalles técnicos`, selector de
  fallo si hay más de uno, `Vista previa`, `Abrir issue en GitHub`, `Copiar reporte`,
  `Borrar fallos guardados` y `Descartar`.
- Atajos: `Ctrl/Cmd + Enter` abre el issue; `Escape` descarta.
- Avisos: `La traza se recortó para que quepa en el issue.`,
  `No se pudo abrir el navegador. Copia el reporte y pégalo en GitHub.`,
  `No se pudo guardar el fallo en el disco.`.

## Integración en la app

- Botón fijo `Reportar un problema` visible fuera de la barra de título para no alterar el
  orden de botones exigido por la spec 006.
- Errores no capturados (`window.onerror`, `unhandledrejection`) se registran vía
  `POST /api/diagnostics` como `renderer` no fatales sin abrir ventanas.

## Ventana de escritorio

- `main.cjs` abre una `BrowserWindow` de 720×760, sin menú, con preload acotado y
  `additionalArguments: ['--httpmotion-report=1']`.
- Fallos fatales (`startup`, `render-process-gone`, `uncaughtException`,
  `unhandledRejection`) registran el fallo y abren una única ventana de reporte; si el API no
  está disponible, el fallo se escribe directamente en `failures.json`.
- `preload.cjs` expone `window.httpmotionReport` solo en la ventana de reporte y
  `openExternal` en el puente de escritorio; los enlaces externos solo abren URLs `http(s)` y
  el issue solo puede abrir el prefijo del repositorio.
- `shell:open-external` se valida con `http(s)`; `report:copy-text` usa el portapapeles de
  Electron y `report:discard` cierra la ventana de reporte.
