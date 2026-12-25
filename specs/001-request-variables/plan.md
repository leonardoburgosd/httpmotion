# Implementation Plan: Variables reutilizables en requests

**Branch**: `main` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Status**: Implemented

## Summary

La spec `001` añade una lista global de variables (`AppState.variables`) persistida en
`store.json` y resuelta en el API al enviar cada request. `packages/shared` concentra el
contrato (`VARIABLE_LIMITS`, `resolveVariables`, `normalizeVariables`,
`missingVariablesMessage`) y `composeRequest` aplica la sustitución en una sola pasada sobre
URL, params, headers, body y auth. El API expone `PUT /api/variables`, valida la entrada con
Zod y bloquea el envío con `400 { ok: false, error }` cuando falta una variable. La web añade
la pestaña **Variables** con estados explícitos y aviso de cambios sin guardar.

## Technical Context

**Language/Version**: TypeScript 5.9 estricto, Node.js 24 en `apps/api`, React 19 + Vite 7 en
`apps/web`.

**Primary Dependencies**: `@httpmotion/shared` y Zod ya existentes; no se añaden
dependencias a ningún `package.json`.

**Storage**: `apps/api/data/store.json` gana `variables: KeyValue[]` con migración tolerante
(ausencia o entradas inválidas → lista vacía).

**Testing**: Vitest en `packages/shared/test/variables.test.ts`,
`apps/api/test/variables.test.ts` y `apps/web/test/variables.test.tsx`.

**Target Platform**: API local y app de escritorio Electron empaquetada (Windows y Linux).

**Performance Goals**: Resolución lineal en una pasada; límites de 100 variables, 120
caracteres de clave y 4.000 de valor.

**Constraints**: La sustitución ocurre solo en el API; la web nunca recibe valores resueltos
de un envío. Referencias inválidas se conservan literales; no hay expansión recursiva.

**Scale/Scope**: Lista global única por espacio de trabajo; sin entornos, secretos cifrados
ni importación/exportación.

## Constitution Check

| Principio | Cumplimiento | Evidencia |
| --------- | ------------ | --------- |
| I. Contratos compartidos | PASS | Tipos y funciones viven en `packages/shared/src/index.ts`; `variablesPayloadSchema` en `schemas.ts`. |
| II. Validación en la frontera y secretos | PASS | `PUT /api/variables` valida campo a campo con Zod y normaliza; errores `{ error }` en español. |
| III. Interfaces completas | PASS | `contracts/openapi.yaml`, `contracts/ui.md` y `data-model.md` concretan dominio, HTTP, UI y persistencia. |
| IV. Test-first verificable | PASS | Cada `AC-*` tiene prueba `[AC-XXX]` en shared, API o web. |
| V. Local-first y simplicidad | PASS | Sin dependencias nuevas ni servicios externos. |
| VI. Compatibilidad y evolución | PASS | `store.json` migra de forma tolerante; el campo `variables` es aditivo. |

## Project Structure

```text
specs/001-request-variables/
  plan.md, data-model.md, contracts/openapi.yaml, contracts/ui.md, tasks.md
packages/shared/
  src/index.ts, src/schemas.ts, test/variables.test.ts
apps/api/
  src/store.ts, src/proxy.ts, src/app.ts, test/variables.test.ts
apps/web/
  src/App.tsx, src/components/VariablesPanel.tsx, src/components/RequestBuilder.tsx,
  src/components/KeyValueEditor.tsx, src/lib/client.ts, src/styles.css,
  test/variables.test.tsx
```

## Interface Implementation Plan

1. **Dominio**: `AppState.variables`, `VARIABLE_LIMITS`, `resolveVariables`,
   `normalizeVariables`, `missingVariablesMessage` y resolución dentro de `composeRequest`.
2. **Pruebas**: shared (`resolveVariables`/`normalizeVariables`), API (store, proxy, rutas) y
   web (panel, estados, cambios sin guardar).
3. **API**: migración tolerante en `store.ts`; `executeRequest(payload, variables)` en
   `proxy.ts`; `PUT /api/variables` y lectura de variables en `POST /api/proxy` en `app.ts`.
4. **UI**: `VariablesPanel` y pestaña **Variables** en `RequestBuilder`; estado y guardado en
   `App`; aviso al enviar con `Ctrl/Cmd + Enter` si hay cambios pendientes.
5. **Persistencia**: `store.json` con `variables`; ausencia del campo → `[]`; entradas
   inválidas descartadas.

## Verification Plan

- `rush build`, `rush test`, `rush lint`.
- Pruebas `[AC-001]` a `[AC-015]` en shared/API/web.
- Entrega obligatoria: subir versión en `apps/desktop/package.json` antes de regenerar
  `updates/` con `rushx pack-update` y `rushx verify-update`, generar instaladores con
  `rushx installers` e incluir `updates/` en el mismo commit.
