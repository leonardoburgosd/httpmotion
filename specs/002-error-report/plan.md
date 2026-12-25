# Implementation Plan: Reporte de fallos enviado a GitHub

**Branch**: `main` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Status**: Implemented

## Summary

La spec `002` añade captura de fallos en el API y en Electron, persistencia acotada en
`failures.json`, una pantalla `ReportView` reutilizable dentro de la app y como página suelta
en la ventana de reporte, y composición determinista del issue de GitHub. Los fallos fatales
de arranque, renderizado y proceso principal abren la ventana de reporte en lugar del diálogo
genérico. La traza se redacta antes de mostrarse o guardarse y nunca se incluyen cuerpos de
request/respuesta ni la API key de IA.

## Technical Context

**Language/Version**: TypeScript 5.9 estricto, Node.js 24 en `apps/api`, React 19 + Vite 7 en
`apps/web`, Electron 38 en `apps/desktop`.

**Primary Dependencies**: `@httpmotion/shared` y Zod ya existentes; no se añaden
dependencias a ningún `package.json`.

**Storage**: `apps/api/data/failures.json` independiente de `store.json`, máximo 20
entradas, 20 KB por entrada y 200 KB totales; archivo corrupto renombrado a
`failures.corrupt.json`.

**Testing**: Vitest en `packages/shared/test/report.test.ts`,
`apps/api/test/diagnostics.test.ts`, `apps/api/test/report-desktop.test.ts`,
`apps/web/test/report.test.tsx` y `apps/web/test/report-app.test.tsx`.

**Target Platform**: API local y app de escritorio Electron empaquetada (Windows y Linux).

**Constraints**: La página de reporte se compila dentro de `apps/desktop/web/report.html`
para viajar en `updates/files/web/**` sin cambiar la allowlist del actualizador; el botón
`Reportar un problema` no altera el orden de la barra de título de la spec 006.

**Scale/Scope**: Hasta 20 fallos recientes; cuerpo del issue acotado a 7.000 caracteres.

## Constitution Check

| Principio | Cumplimiento | Evidencia |
| --------- | ------------ | --------- |
| I. Contratos compartidos | PASS | `AppFailure`, `BuildInfo`, `ReportDraft`, `ReportPayload`, `ReportContext`, `ReportBridge`, `redactSecrets`, `truncateTrace`, `mergeFailure` y `buildReport` viven en `packages/shared/src/index.ts`. |
| II. Validación en la frontera y secretos | PASS | `failureInputSchema` valida el cuerpo de `POST /api/diagnostics`; las trazas se redactan antes de guardarse o mostrarse; la API key de IA nunca se incluye. |
| III. Interfaces completas | PASS | `contracts/openapi.yaml`, `contracts/ui.md` y `data-model.md` concretan HTTP, UI, escritorio y persistencia. |
| IV. Test-first verificable | PASS | Cada `AC-*` tiene prueba `[AC-XXX]` en shared, API o web; los fallos de escritorio se prueban con mocks de Electron. |
| V. Local-first y simplicidad | PASS | Sin servicios externos ni telemetría; solo se abre el formulario de GitHub en el navegador. |
| VI. Compatibilidad y evolución | PASS | `failures.json` es un archivo nuevo; `store.json` no cambia; `GET /api/health` solo añade campos. |

## Project Structure

```text
specs/002-error-report/
  plan.md, data-model.md, contracts/openapi.yaml, contracts/ui.md, tasks.md
packages/shared/
  src/index.ts, src/schemas.ts, test/report.test.ts
apps/api/
  src/failures.ts, src/app.ts, src/desktop.ts,
  test/diagnostics.test.ts, test/report-desktop.test.ts
apps/web/
  src/App.tsx, src/components/ReportView.tsx, src/report.tsx, report.html,
  src/lib/client.ts, src/lib/desktop.ts, vite.config.ts, styles.css,
  test/report.test.tsx, test/report-app.test.tsx
apps/desktop/
  main.cjs, preload.cjs
```

## Interface Implementation Plan

1. **Dominio**: tipos de fallo/reporte/contexto, límites, redacción, truncado, agrupación y
   composición del issue en `packages/shared`; esquemas Zod en `schemas.ts`.
2. **API**: persistencia tolerante en `failures.ts`; rutas `GET/POST/DELETE /api/diagnostics`
   y datos de compilación en `GET /api/health`; registro de errores `500` en `app.ts`.
3. **Escritorio**: captura de fallos fatales y ventana de reporte en `main.cjs`; puente
   acotado `httpmotionReport` en `preload.cjs`; la página se compila a
   `apps/desktop/web/report.html`.
4. **UI**: `ReportView` con estados y vista previa exacta; `report.tsx` como entrada suelta;
   botón fijo `Reportar un problema` y captura de errores no controlados en `App.tsx`.
5. **Persistencia**: `failures.json` con migración tolerante, redacción, límites y borrado.

## Verification Plan

- `rush build`, `rush test`, `rush lint`.
- Pruebas `[AC-001]` a `[AC-018]` en shared/API/web.
- Entrega obligatoria: versión `0.7.0`, `rushx build`, `rushx pack-update`,
  `rushx verify-update`, `rushx installers` y `updates/` en el mismo commit.
