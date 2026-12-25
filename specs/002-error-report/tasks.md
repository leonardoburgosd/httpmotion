# Tasks: Reporte de fallos enviado a GitHub

**Spec**: [`spec.md`](spec.md) | **Plan**: [`plan.md`](plan.md) | **Estado**: Implementada

**Tests**: `packages/shared/test/report.test.ts`, `apps/api/test/diagnostics.test.ts`,
`apps/api/test/report-desktop.test.ts`, `apps/web/test/report.test.tsx` y
`apps/web/test/report-app.test.tsx`.

## Phase 1: Contratos compartidos

- [x] T001 [US1] Añadir tipos `BuildInfo`, `AppFailure`, `FailureInput`, `ReportDraft`,
  `ReportPayload`, `ReportContext` y `ReportBridge` en `packages/shared/src/index.ts`
- [x] T002 [US3] Implementar `redactSecrets`, `truncateTrace`, `mergeFailure` y `buildReport`
  con límites y neutralización de markdown en `packages/shared/src/index.ts`
- [x] T003 [US2] Añadir `failureKindSchema`, `failureInputSchema` y `reportDraftSchema` en
  `packages/shared/src/schemas.ts`
- [x] T004 [US1] Pruebas `[AC-003]`, `[AC-010]`, `[AC-011]`, `[AC-013]`, `[AC-016]`,
  `[AC-017]` y `[AC-018]` en `packages/shared/test/report.test.ts`

## Phase 2: API y persistencia

- [x] T005 [US2] Crear `apps/api/src/failures.ts` con lectura tolerante, redacción, límites,
  agrupación, renombrado a `failures.corrupt.json` y aviso de error de disco
- [x] T006 [US1] Exponer `GET/POST/DELETE /api/diagnostics` y versión/commit en
  `GET /api/health` en `apps/api/src/app.ts`
- [x] T007 [US2] Registrar fallos `api` en el manejador de errores 500 y errores de
  renderizado enviados por la web
- [x] T008 [US2] Exportar helpers de fallos y `dataDir` desde `apps/api/src/desktop.ts`
- [x] T009 [US1] Pruebas `[AC-001]`, `[AC-008]`, `[AC-009]`, `[AC-010]`, `[AC-013]`,
  `[AC-014]`, `[AC-017]` y `[AC-018]` en `apps/api/test/diagnostics.test.ts`

## Phase 3: Escritorio

- [x] T010 [US2] Reemplazar el diálogo de error por ventana de reporte en
  `apps/desktop/main.cjs`, con captura de fallos fatales y lectura directa de `failures.json`
- [x] T011 [US1] Exponer `httpmotionReport` y `openExternal` con validaciones en
  `apps/desktop/preload.cjs`
- [x] T012 [US2] Pruebas `[AC-006]`, `[AC-007]`, ventana de reporte, preload y empaquetado
  de `report.html` en `apps/api/test/report-desktop.test.ts`

## Phase 4: UI web

- [x] T013 [US1] Crear `ReportView` con estados, vista previa exacta, atajos y acciones en
  `apps/web/src/components/ReportView.tsx`
- [x] T014 [US1] Crear entrada `apps/web/src/report.tsx`, `apps/web/report.html` y
  configuración multi-entrada en `apps/web/vite.config.ts`
- [x] T015 [US1] Integrar botón fijo `Reportar un problema`, carga de diagnóstico, borrado y
  captura de errores no capturados en `apps/web/src/App.tsx`
- [x] T016 [US1] Añadir métodos de diagnóstico y puentes en `apps/web/src/lib/client.ts`,
  `apps/web/src/lib/desktop.ts` y estilos en `apps/web/src/styles.css`
- [x] T017 [US1] Pruebas `[AC-001]` a `[AC-005]`, `[AC-011]`, `[AC-012]`, `[AC-014]` a
  `[AC-017]` en `apps/web/test/report.test.tsx` y `[AC-001]`/`[AC-008]` en
  `apps/web/test/report-app.test.tsx`

## Phase 5: Documentación y calidad

- [x] T018 Actualizar `spec.md` a `Implemented` y crear `plan.md`, `data-model.md`,
  `contracts/openapi.yaml`, `contracts/ui.md` y este `tasks.md`
- [x] T019 Actualizar `README.md`, `docs/flujo-implementacion.md` y `AGENTS.md`
- [x] T020 Ejecutar `rush build`, `rush test` y `rush lint`

## Phase 6: Entrega obligatoria (agrupada en versión 0.7.0 con 001 y 013)

- [x] T021 Subir `apps/desktop/package.json` a `0.7.0` y ejecutar
  `cd apps/desktop && rushx build`
- [x] T022 Ejecutar `cd apps/desktop && rushx pack-update` y `rushx verify-update` con
  `updates/` incluido en el mismo commit
- [x] T023 Ejecutar `cd apps/desktop && rushx installers` y verificar el instalador de la
  plataforma actual; dejar Linux al workflow `Installers`
