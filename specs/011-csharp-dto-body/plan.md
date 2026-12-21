# Implementation Plan: Body JSON del DTO en endpoints C# con `[FromBody]`

**Branch**: `main` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/011-csharp-dto-body/spec.md`

**Note**: Este plan cubre el diseño completo de la spec `011`: el contrato de dominio y la UI
no cambian; el trabajo de código vive en el escáner de endpoints del API y se valida con
pruebas de API y de la integración existente de la web.

## Summary

El escáner C# de `apps/api/src/endpoints.ts` detecta `[FromBody]` en la firma, pero siempre
publica `body: { mode: 'json', raw: '{}' }`. La solución es un generador puro y sin
dependencias nuevas (`apps/api/src/csharp-body.ts`) que, a partir de las fuentes `.cs` ya
leídas en el mismo escaneo, resuelve el DTO del parámetro y produce un JSON de ejemplo
determinista con las propiedades serializables, nombres camelCase o explícitos, marcadores
por tipo, anidamiento acotado y respaldo `{}` cuando no puede resolver el tipo. La API sigue
exponiendo el mismo `SourceEndpoint[]` en `GET /api/projects/:projectId/endpoints`, la web
sigue copiando `endpoint.body` al editor y `store.json` no cambia.

## Technical Context

**Language/Version**: TypeScript 5.9 (ES2023) sobre Node.js 24 en `apps/api`; React 19 +
Vite 7 en `apps/web` (sin cambios de UI); el proyecto escaneado es C# ASP.NET Core, que se
analiza de forma textual sin compilador ni runtime .NET.

**Primary Dependencies**: `@httpmotion/shared` y Express 5 ya existentes. No se añaden
dependencias a ningún `package.json`.

**Storage**: N/A. `apps/api/data/store.json` no cambia: los endpoints se derivan al vuelo en
cada `GET /api/projects/:projectId/endpoints` y el JSON generado no se persiste.

**Testing**: Vitest 5.1.2. Pruebas de API en `apps/api/test/csharp-body.test.ts` con
directorios temporales (`node:fs/promises`, `node:os`) y llamadas directas a `scanEndpoints`,
sin red ni proyecto C# real. Prueba web de integración en `apps/web/test/csharp-body.test.tsx`
con `@testing-library/react`, jsdom y `api` simulado.

**Target Platform**: API local Node.js y app de escritorio Electron empaquetada (Windows y
Linux, con el API compilado en `api.cjs` por esbuild).

**Project Type**: Monorepo Rush con `packages/shared`, `apps/api`, `apps/web` y
`apps/desktop`.

**Performance Goals**: Mantener los límites actuales del escáner (400 archivos, 300 KB por
archivo, profundidad 8, 1.000 endpoints) y un coste acotado por escaneo: el catálogo de DTOs
se construye una vez por solicitud y la generación de cada body tiene profundidad máxima 4 y
un tope de 20.000 caracteres. No se añade caché ni trabajo en segundo plano.

**Constraints**: JSON válido UTF-8, indentado con 2 espacios y sin salto de línea final;
respaldo `'{}'` ante tipo externo, interfaz, `abstract`, genérico, ambigüedad, error de
análisis o exceso de tamaño; no se alteran los contracts de `@httpmotion/shared`, las rutas
del API ni la UI; no se leen archivos fuera de los límites actuales del walker.

**Scale/Scope**: Proyectos locales de desarrollo con hasta 400 archivos de código fuente
escaneados; DTOs de request con decenas de propiedades y anidamientos poco profundos (máximo
4 niveles de objetos). La feature se limita a controladores C# con parámetros `[FromBody]`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cumplimiento | Evidencia |
| --------- | ------------ | --------- |
| I. Contratos compartidos | PASS | `SourceEndpoint.body?: RequestBody` y `RequestBody` en `packages/shared/src/index.ts` no cambian; no se duplican tipos en el API ni en la web. |
| II. Validación en la frontera y secretos | PASS | No hay entradas nuevas del navegador ni rutas nuevas; los errores del API siguen siendo `{ error }` en español; no se exponen rutas absolutas ni secretos. |
| III. Interfaces completas antes de implementar | PASS | `spec.md` declara contratos de dominio, HTTP, UI y persistencia; `contracts/openapi.yaml`, `contracts/ui.md` y `data-model.md` concretan el contrato antes de implementar. |
| IV. Test-first verificable | PASS | Cada `FR-*` tiene `AC-*`, prueba `[AC-XXX]` y tarea; las pruebas de API y web se escriben antes de la implementación en `tasks.md`. |
| V. Local-first y simplicidad | PASS | Generador textual puro en el API, sin servicios, sin dependencias nuevas y dentro de los límites actuales; no se toca `apps/desktop` salvo las tareas de entrega del flujo. |
| VI. Compatibilidad y evolución | PASS | Sin cambios en `store.json` (no hay migración); sin cambios incompatibles en el API; los consumidores reciben el mismo contrato con un `raw` más rico. |

**Post-diseño**: el diseño de `research.md`, `data-model.md` y `contracts/` mantiene los seis
principios en PASS; no hay violaciones que justificar en Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/011-csharp-dto-body/
├── spec.md                  # Especificación de la feature (Draft)
├── plan.md                  # Este archivo
├── research.md              # Decisiones de investigación (Fase 0)
├── data-model.md            # Entidades y restricciones (Fase 1)
├── quickstart.md            # Guía de validación manual (Fase 1)
├── contracts/
│   ├── openapi.yaml         # Contrato HTTP de GET /api/projects/:projectId/endpoints
│   └── ui.md                # Contrato de UI, estados y copy
├── checklists/
│   └── requirements.md      # Checklist de calidad de la spec
└── tasks.md                 # Tareas de implementación (generado por /speckit.tasks)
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
      endpoints.ts           # Modificado: lecturas .cs acotadas, integral csharp-body
      csharp-body.ts         # NUEVO: generador puro de body JSON desde fuentes C#
    test/
      csharp-body.test.ts    # NUEVO: pruebas [AC-001]..[AC-014] de escaneo/generación
  web/
    src/
      App.tsx                # Sin cambios: openEndpoint copia endpoint.body
      components/
        RequestBuilder.tsx   # Sin cambios: muestra draft.body.raw en Body
    test/
      csharp-body.test.tsx   # NUEVO: prueba [AC-003] de integración UI
  desktop/                   # Sin cambios de código; solo tareas de entrega (updates/ y versión si es release)
docs/
  flujo-implementacion.md    # Actualizar estado, catálogo, tabla 3.6 al cerrar
README.md                    # Actualizar descripción de la vista Proyectos para C#
```

**Structure Decision**: La lógica de generación se aísla en `apps/api/src/csharp-body.ts`
(módulo puro, sin acceso a disco ni dependencias externas) para probarla directamente y
mantener `endpoints.ts` centrado en el recorrido de archivos y la detección de rutas. No se
modifica `packages/shared` ni `apps/web`; la prueba web solo asegura que la integración
existente (`App.openEndpoint` → `RequestBuilder`) sigue mostrando el `raw` del endpoint. El
único cambio de código de ejecución está en `apps/api` y las pruebas; los artefactos de
entrega (`updates/`) se generan al finalizar según `docs/flujo-implementacion.md`.

## Interface Implementation Plan

1. **Contratos de dominio**: no hay cambios en `packages/shared/src/index.ts` ni en
   `packages/shared/src/schemas.ts`. Se verifican `SourceEndpoint.body?: RequestBody`,
   `RequestBody.mode: BodyMode` y `RequestBody.raw: string` con las pruebas existentes de
   `packages/shared/test/`.
2. **Pruebas de contrato**: se escriben primero en `apps/api/test/csharp-body.test.ts`
   (pruebas `[AC-001]` a `[AC-014]` de escaneo/generación) y en
   `apps/web/test/csharp-body.test.tsx` (`[AC-003]`). Las pruebas de AC-001, AC-002 y
   AC-005 a AC-013 deben fallar antes de implementar el generador.
3. **API**: en `apps/api/src/csharp-body.ts` se implementa el catálogo de DTOs, el
   enmascarado de comentarios/strings, la extracción de propiedades/parámetros y la
   generación del JSON; en `apps/api/src/endpoints.ts` se recolectan las fuentes `.cs` del
   walk acotado, se localiza el parámetro `[FromBody]` con su tipo y se asigna
   `body: { mode: 'json', raw }` solo cuando corresponde. Sin rutas nuevas ni validación de
   entrada nueva; los errores de lectura del proyecto mantienen `{ error }` en español.
4. **UI**: sin cambios de componentes. Se verifica en `apps/web/test/csharp-body.test.tsx`
   que `ProjectsView` → `App.openEndpoint` → `RequestBuilder` conserva todos los estados de
   `contracts/ui.md` (loading, empty, error, success, disabled) y muestra `endpoint.body.raw`
   en la pestaña Body con modo JSON y pestaña inicial Params.
5. **Persistencia**: no aplica: `store.json` no cambia y no hay migración. El body se
   recalcula en cada `GET /api/projects/:projectId/endpoints`.
6. **E2E**: no hay un E2E de navegador nuevo; la prueba web con API simulada cubre el flujo
   Proyectos → endpoint → Body y las pruebas de API usan un proyecto temporal real en disco.

| Interface | Contract source | Files | Tests |
| --------- | --------------- | ----- | ----- |
| Domain | `spec.md#interface-contracts` (Domain) y `data-model.md` | `packages/shared/src/index.ts` (sin cambios) | `packages/shared/test/compose.test.ts`, `packages/shared/test/schemas.test.ts` |
| HTTP | `contracts/openapi.yaml` | `apps/api/src/endpoints.ts`, `apps/api/src/csharp-body.ts` | `apps/api/test/csharp-body.test.ts` |
| UI | `contracts/ui.md` | `apps/web/src/App.tsx`, `apps/web/src/components/RequestBuilder.tsx` (sin cambios) | `apps/web/test/csharp-body.test.tsx` |
| Persistence | `spec.md#interface-contracts` (Persistence) | `apps/api/data/store.json` (sin cambios) | Pruebas existentes de store; no hay migración |

## Verification Plan

- `rush build` en verde (compila API, web, shared y escritorio; incluye typecheck de pruebas).
- `rush test` en verde: `apps/api/test/csharp-body.test.ts` (AC-001, AC-002 y AC-004 a
  AC-014) y `apps/web/test/csharp-body.test.tsx` (AC-003), más las pruebas existentes de
  shared, api y web.
- `rush lint` en verde (Biome, sin reglas desactivadas globalmente).
- Validación manual de `quickstart.md`: crear un proyecto C# temporal con un controlador
  `AdministratorController` y un DTO `CreateAdministratorRequest`; abrir el proyecto en
  HttpMotion, pulsar `POST /api/v1/Administrator`, abrir la pestaña Body y comprobar el JSON
  con `sub`, `email` y `roleId`.
- Entrega según `docs/flujo-implementacion.md`: antes del commit de la spec, ejecutar
  `cd apps/desktop && rushx build` y `rushx pack-update` e incluir `updates/latest.json` y
  `updates/files/**` en el mismo commit; si se entrega como release, subir la versión en
  `apps/desktop/package.json` y generar instaladores con `rushx installers` en la plataforma
  actual.
- Revisar que el diff no incluya secretos, `apps/api/data/`, `installers/`,
  `apps/desktop/release/` ni artefactos de build no versionados.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --------- | ---------- | ------------------------------------ |
| Ninguna | No hay violaciones constitucionales; el diseño es un módulo puro adicional dentro de `apps/api` sin dependencias nuevas. | N/A |
