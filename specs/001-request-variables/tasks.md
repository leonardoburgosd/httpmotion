# Tasks: Variables reutilizables en requests

**Spec**: [`spec.md`](spec.md) | **Plan**: [`plan.md`](plan.md) | **Estado**: Implementada

**Tests**: `packages/shared/test/variables.test.ts`, `apps/api/test/variables.test.ts` y
`apps/web/test/variables.test.tsx`.

## Phase 1: Contratos compartidos

- [x] T001 [US1] Añadir `AppState.variables`, `VARIABLE_LIMITS`, `resolveVariables`,
  `missingVariablesMessage` y `normalizeVariables` en `packages/shared/src/index.ts`
- [x] T002 [US1] Aplicar resolución en una sola pasada en `composeRequest` sobre URL, params,
  headers, body y auth
- [x] T003 [US3] Añadir `variablesPayloadSchema` en `packages/shared/src/schemas.ts`
- [x] T004 [US1] Pruebas `[AC-001]` a `[AC-010]` y `[AC-011]` a `[AC-014]` en
  `packages/shared/test/variables.test.ts`

## Phase 2: API y persistencia

- [x] T005 [US3] Migración tolerante de `variables` en `apps/api/src/store.ts`
- [x] T006 [US2] Implementar `executeRequest(payload, variables)` y errores
  `ValidationError`/`RequestError` en `apps/api/src/proxy.ts`
- [x] T007 [US1] Exponer `PUT /api/variables` y resolver variables en `POST /api/proxy` en
  `apps/api/src/app.ts`
- [x] T008 [US1] Pruebas `[AC-001]` a `[AC-014]` de API en `apps/api/test/variables.test.ts`

## Phase 3: UI

- [x] T009 [US1] Añadir métodos de variables en `apps/web/src/lib/client.ts`
- [x] T010 [US3] Crear `VariablesPanel` con estados loading/empty/error/success/disabled en
  `apps/web/src/components/VariablesPanel.tsx`
- [x] T011 [US1] Añadir pestaña **Variables** en `apps/web/src/components/RequestBuilder.tsx`
  y etiquetas accesibles en `KeyValueEditor.tsx`
- [x] T012 [US3] Gestionar carga, guardado, error y aviso de cambios sin guardar en
  `apps/web/src/App.tsx` y estilos en `apps/web/src/styles.css`
- [x] T013 [US3] Pruebas `[AC-015]` y estados del panel en
  `apps/web/test/variables.test.tsx`

## Phase 4: Documentación y calidad

- [x] T014 Actualizar `spec.md` a `Implemented`, crear `plan.md`, `data-model.md`,
  `contracts/openapi.yaml`, `contracts/ui.md` y este `tasks.md`
- [x] T015 Actualizar `README.md`, `docs/flujo-implementacion.md` y `AGENTS.md`
- [x] T016 Ejecutar `rush build`, `rush test` y `rush lint`

## Phase 5: Entrega obligatoria (agrupada en versión 0.7.0 con 002 y 013)

- [x] T017 Subir `apps/desktop/package.json` a `0.7.0` y ejecutar
  `cd apps/desktop && rushx build`
- [x] T018 Ejecutar `cd apps/desktop && rushx pack-update` y `rushx verify-update` con
  `updates/` incluido en el mismo commit
- [x] T019 Ejecutar `cd apps/desktop && rushx installers` y verificar el instalador de la
  plataforma actual; dejar Linux al workflow `Installers`
