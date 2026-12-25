# Implementation Plan: Body de endpoints REST en cualquier lenguaje

**Branch**: `main` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Status**: Implemented

## Summary

La spec `013` extiende el escáner de Proyectos para detectar endpoints REST y generar el body
JSON de ejemplo en cualquier lenguaje/framework reconocible, no solo en C# con `[FromBody]`.
La solución separa el problema en tres capas puras dentro de `apps/api`:

1. Un modelo común de body (`apps/api/src/body-schema.ts`) con las reglas deterministas de
   marcadores, profundidad, ciclos, tamaño máximo y respaldo `{}`.
2. Utilidades de sintaxis sin dependencias (`js-syntax.ts`, `language-syntax.ts`) que enmascaran
   comentarios y strings para no inventar rutas ni propiedades.
3. Adaptadores por lenguaje/framework que traducen DTOs, esquemas, validadores y structs al
   modelo común y publican `SourceEndpoint.body` con `mode: 'json'`.

El contrato `SourceEndpoint`/`RequestBody`, la UI, las rutas del API y `store.json` no cambian.
El comportamiento C# de la spec 011 se conserva y se amplía a las minimal APIs.

## Technical Context

**Language/Version**: TypeScript 5.9 estricto (ES2023) sobre Node.js 24 en `apps/api`;
React 19 + Vite 7 en `apps/web` (sin cambios de UI). Los proyectos escaneados se analizan de
forma textual y estática, sin compiladores ni runtimes de sus lenguajes.

**Primary Dependencies**: `@httpmotion/shared` y Express 5 ya existentes. No se añaden
dependencias a ningún `package.json`.

**Storage**: N/A. `store.json` no cambia; los endpoints y sus bodies se calculan al vuelo en
cada `GET /api/projects/:projectId/endpoints` y no se persisten.

**Testing**: Vitest 5.1.2. Pruebas de API en `apps/api/test/rest-body.test.ts` con directorios
temporales (`node:fs/promises`, `node:os`) y llamadas directas a `scanEndpoints`, sin red ni
proyectos reales. Prueba web de integración en `apps/web/test/rest-body.test.tsx` con
`@testing-library/react`, jsdom y `api` simulado. La prueba existente
`apps/api/test/csharp-body.test.ts` debe seguir en verde.

**Target Platform**: API local Node.js y app de escritorio Electron empaquetada (Windows y
Linux, con el API compilado en `api.cjs` por esbuild).

**Project Type**: Monorepo Rush con `packages/shared`, `apps/api`, `apps/web` y
`apps/desktop`.

**Performance Goals**: Mantener los límites actuales del escáner (`MAX_FILES` 400,
`MAX_FILE_BYTES` 300.000, `MAX_DEPTH` 8, `MAX_ENDPOINTS` 1000) y acotar cada body a profundidad
4 (raíz = nivel 1) y 20.000 caracteres. Cada proyecto de lenguaje se construye una vez por
escaneo a partir de las fuentes ya leídas; no se añaden peticiones de red ni caché en disco.

**Constraints**: JSON válido UTF-8, indentado con 2 espacios y sin salto de línea final; `""`
para texto/fechas/UUID/URLs, `0` para números y enums numéricos, `false` para booleanos, `[]`
para arreglos, `{}` para mapas/objetos vacíos, `null` para `null` explícito, ciclos, tipos no
resueltos y nivel 5; respaldo `{}` si el tipo raíz no se resuelve o el body supera 20.000
caracteres; nunca lanzar excepciones por un archivo malformado; ignorar comentarios, strings,
tests, código generado y carpetas excluidas.

**Scale/Scope**: Proyectos locales de desarrollo de hasta 400 archivos fuente. La matriz
cubre NestJS, Express, Fastify, Hono, Koa, ASP.NET Core, FastAPI, Flask, Django REST, Spring,
JAX-RS, Gin, Echo, Fiber, Laravel, Rails, Axum, Actix, Phoenix y un respaldo genérico para
otros lenguajes/frameworks REST (por ejemplo Dart).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cumplimiento | Evidencia |
| --------- | ------------ | --------- |
| I. Contratos compartidos | PASS | `SourceEndpoint.body?: RequestBody` y `RequestBody` en `packages/shared/src/index.ts` no cambian; el modelo interno `BodyType`/`BodyCatalog` vive en `apps/api/src/body-schema.ts` y no se duplica en la web. |
| II. Validación en la frontera y secretos | PASS | No hay entradas nuevas del navegador ni rutas nuevas; los errores del API siguen siendo `{ error }` en español; no se leen archivos fuera de los límites del walker ni se exponen secretos. |
| III. Interfaces completas antes de implementar | PASS | `spec.md` declara contratos de dominio, HTTP, UI y persistencia; `contracts/openapi.yaml`, `contracts/ui.md` y `data-model.md` concretan el contrato. |
| IV. Test-first verificable | PASS | Cada `AC-*` tiene prueba `[AC-XXX]` en `apps/api/test/rest-body.test.ts` o `apps/web/test/rest-body.test.tsx` y tarea en `tasks.md`. |
| V. Local-first y simplicidad | PASS | Analizadores textuales puros sin dependencias nuevas, sin compiladores, sin red y sin servicios externos. |
| VI. Compatibilidad y evolución | PASS | Sin cambios en `store.json`, sin cambios incompatibles en el API, sin cambios de UI ni en archivos `.http`/`.rest`/`.https`; los endpoints C# de la spec 011 se conservan. |

**Post-diseño**: el diseño de `research.md`, `data-model.md` y `contracts/` mantiene los seis
principios en PASS; no hay violaciones que justificar en Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/013-rest-api-body-any-language/
├── spec.md                  # Especificación de la feature (Implemented)
├── plan.md                  # Este archivo
├── research.md              # Decisiones de investigación (Fase 0)
├── data-model.md            # Entidades y reglas del modelo común (Fase 1)
├── contracts/
│   ├── openapi.yaml         # Contrato HTTP de GET /api/projects/:projectId/endpoints
│   └── ui.md                # Contrato de UI y prueba de integración
└── tasks.md                 # Tareas de implementación y entrega
```

### Source Code (repository root)

```text
packages/
  shared/
    src/index.ts             # Sin cambios: SourceEndpoint, RequestBody, BodyMode
    test/                    # Pruebas de contrato existentes (sin cambios)
apps/
  api/
    src/
      endpoints.ts           # Modificado: walker multi-lenguaje, adaptadores y respaldo genérico
      body-schema.ts         # NUEVO: modelo común, renderizador y límites del body
      js-syntax.ts           # NUEVO: enmascarado y literales JS/TS
      js-types.ts            # NUEVO: catálogo de tipos, DTOs, schemas y resolución de módulos JS/TS
      js-endpoints.ts        # NUEVO: NestJS, Express, Fastify, Hono y Koa
      language-syntax.ts     # NUEVO: enmascarado y utilidades para Python/JVM/Go/PHP/Ruby/Rust/Elixir
      python-endpoints.ts    # NUEVO: FastAPI, Flask y Django REST
      jvm-go-endpoints.ts    # NUEVO: Spring, JAX-RS, Gin, Echo y Fiber
      php-ruby-endpoints.ts  # NUEVO: Laravel y Rails
      rust-elixir-endpoints.ts # NUEVO: Axum, Actix y Phoenix
      csharp-body.ts         # Sin cambios: generador C# de la spec 011
    test/
      rest-body.test.ts      # NUEVO: pruebas [AC-001]..[AC-009], [AC-011]..[AC-013]
  web/
    src/
      App.tsx                # Sin cambios: openEndpoint copia endpoint.body
      components/
        RequestBuilder.tsx   # Sin cambios: muestra draft.body.raw en Body
    test/
      rest-body.test.tsx     # NUEVO: prueba [AC-010] de integración UI
  desktop/                   # Sin cambios de código; solo tareas de entrega (updates/ y versión)
docs/
  flujo-implementacion.md    # Actualizado: estado, catálogo, tabla 3.6
README.md                    # Actualizado: Proyectos y body JSON en cualquier lenguaje REST
```

**Structure Decision**: La lógica de análisis y generación se aísla en módulos puros dentro de
`apps/api/src`, sin acceso a disco ni dependencias externas, para probarlos de forma directa y
mantener `endpoints.ts` centrado en el recorrido acotado y la orquestación. No se modifica
`packages/shared` ni `apps/web`; la prueba web asegura que la integración existente
(`App.openEndpoint` → `RequestBuilder`) sigue mostrando el `raw` del endpoint.

## Interface Implementation Plan

1. **Contratos de dominio**: no hay cambios en `packages/shared/src/index.ts` ni en
   `packages/shared/src/schemas.ts`. Se verifican `SourceEndpoint.body?: RequestBody`,
   `RequestBody.mode: BodyMode` y `RequestBody.raw: string` con las pruebas existentes.
2. **Pruebas de contrato**: se escriben en `apps/api/test/rest-body.test.ts` (AC-001 a
   AC-009 y AC-011 a AC-013) y en `apps/web/test/rest-body.test.tsx` (AC-010), con fixtures
   temporales y sin red.
3. **Modelo común**: `body-schema.ts` define `BodyType`, `BodyField`, `BodyDefinition`,
   `BodyCatalog` y `BODY_LIMITS`, y renderiza cualquier árbol al `RequestBody` final con las
   reglas de `data-model.md`.
4. **Adaptadores**: cada módulo de lenguaje enmascara comentarios/strings, detecta rutas y
   parámetros de cuerpo, resuelve sus DTOs/esquemas/structs y llama al renderizador común. Un
   fallo en un archivo se aísla con `try/catch` por archivo y nunca interrumpe el escaneo.
5. **Respaldo genérico**: para extensiones sin adaptador específico se detectan patrones de
   ruta comunes y señales de consumo de cuerpo; si hay señal se publica `{}`, si no hay señal
   `body` queda ausente.
6. **UI**: sin cambios de componentes. Se verifica en `apps/web/test/rest-body.test.tsx` que
   `ProjectsView` → `App.openEndpoint` → `RequestBuilder` conserva los estados de
   `contracts/ui.md` y muestra el `raw` del endpoint NestJS en la pestaña Body con modo JSON y
   pestaña inicial Params.
7. **Persistencia**: no aplica; `store.json` no cambia y no hay migración. El body se recalcula
   en cada solicitud.
8. **E2E**: no hay un E2E de navegador nuevo; la prueba web con API simulada cubre el flujo
   Proyectos → endpoint → Body y las pruebas de API usan proyectos temporales en disco.

| Interface | Contract source | Files | Tests |
| --------- | --------------- | ----- | ----- |
| Domain | `spec.md#interface-contracts` (Domain) y `data-model.md` | `packages/shared/src/index.ts` (sin cambios) | `packages/shared/test/compose.test.ts`, `packages/shared/test/schemas.test.ts` |
| HTTP | `contracts/openapi.yaml` | `apps/api/src/endpoints.ts` y módulos de análisis | `apps/api/test/rest-body.test.ts`, `apps/api/test/csharp-body.test.ts` |
| UI | `contracts/ui.md` | `apps/web/src/App.tsx`, `apps/web/src/components/RequestBuilder.tsx` (sin cambios) | `apps/web/test/rest-body.test.tsx` |
| Persistence | `spec.md#interface-contracts` (Persistence) | `apps/api/data/store.json` (sin cambios) | Pruebas existentes de store; no hay migración |

## Verification Plan

- `rush build` en verde (compila API, web, shared y escritorio; incluye typecheck de pruebas).
- `rush test` en verde: `apps/api/test/rest-body.test.ts` (AC-001 a AC-009, AC-011 a
  AC-013), `apps/web/test/rest-body.test.tsx` (AC-010), `apps/api/test/csharp-body.test.ts`
  (regresión C#) y el resto de pruebas existentes de shared, api y web.
- `rush lint` en verde (Biome, sin reglas desactivadas globalmente).
- Validación manual sugerida: abrir un proyecto NestJS con un `@Post()` y `@Body()` y
  comprobar que la pestaña Body trae el JSON del DTO; repetir con un proyecto de otro lenguaje
  de la matriz.
- Entrega obligatoria según `docs/flujo-implementacion.md`: subir la versión en
  `apps/desktop/package.json` (agrupada en `0.7.0` con 001 y 002), ejecutar
  `cd apps/desktop && rushx build`, `rushx pack-update`, `rushx verify-update` y
  `rushx installers`; incluir `updates/latest.json` y `updates/files/**` en el mismo commit y
  dejar Linux al workflow `Installers`.
- Revisar que el diff no incluya secretos, `apps/api/data/`, `installers/`,
  `apps/desktop/release/` ni artefactos de build no versionados.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --------- | ---------- | ------------------------------------ |
| Ninguna | No hay violaciones constitucionales; el diseño son módulos puros adicionales dentro de `apps/api` sin dependencias nuevas. | N/A |
