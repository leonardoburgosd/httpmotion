# Tasks: Body de endpoints REST en cualquier lenguaje

**Spec**: [`spec.md`](spec.md) | **Plan**: [`plan.md`](plan.md) | **Estado**: Implementada

**Tests**: `apps/api/test/rest-body.test.ts` (pruebas `[AC-001]` a `[AC-009]`, `[AC-011]` a
`[AC-013]`) y `apps/web/test/rest-body.test.tsx` (`[AC-010]`). Las pruebas de API usan
proyectos temporales con archivos de cada lenguaje, sin red ni proyectos reales. Las pruebas
existentes de shared, api y web (incluida `csharp-body.test.ts`) deben seguir pasando.

## Formato

- `[ ]` tarea pendiente; `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas de la misma fase.
- `[US1]` a `[US3]` historia a la que pertenece la tarea.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Contratos y base (Setup)

**Purpose**: confirmar el contrato existente y crear el modelo común de body y las pruebas
antes de tocar el escáner. No hay cambios en `packages/shared` ni en `store.json`.

- [x] T001 [P] Confirmar que el contrato de dominio no cambia: `SourceEndpoint.body?: RequestBody`,
  `RequestBody.mode` y `RequestBody.raw` en `packages/shared/src/index.ts` y sus pruebas en
  `packages/shared/test/`; no crear tipos ni esquemas Zod nuevos.
- [x] T002 [P] Crear `apps/api/src/body-schema.ts` con `BodyType`, `BodyField`,
  `BodyDefinition`, `BodyCatalog`, `BODY_LIMITS` (profundidad 4, 20.000 caracteres, indent 2,
  respaldo `{}`), el renderizador común `bodyFromCatalog`/`bodyFromType` y utilidades puras
  (`parseLiteralValue`, `normalizeTypeText`, `splitTopLevel`, `matchingDelimiter`,
  `lineNumberAt`, `joinRoutePath`).
- [x] T003 [P] Crear en `apps/api/test/rest-body.test.ts` los helpers de fixture temporal
  (`mkdtemp`, `mkdir`/`writeFile`, limpieza con `rm`), `scanEndpoints` y las aserciones
  `findEndpoint`/`expectJsonBody`, sin red ni proyecto real.

---

## Phase 2: User Story 1 - Ver el body de un POST/PUT/PATCH de NestJS al abrir el endpoint (Priority: P1) → MVP

**Goal**: resolver DTOs TypeScript/JavaScript de NestJS y publicar `body: { mode: 'json', raw }`
en el endpoint, conservando el flujo de la web sin cambios de componentes.

**Independent Test**: crear un proyecto temporal NestJS con controlador y DTO en archivos
distintos; `scanEndpoints` devuelve `POST /users` con el JSON esperado; abrir el endpoint en
`App` y ver el mismo `raw` en la pestaña Body.

### Tests for User Story 1 (REQUIRED) — escribir primero y ver fallar

- [x] T004 [US1] Escribir en `apps/api/test/rest-body.test.ts` las pruebas
  `[AC-001] genera el body JSON de un DTO NestJS`,
  `[AC-002] resuelve DTOs anidados mapped types y aliases` y
  `[AC-003] combina mapped types y usa respaldo {}`: DTO con validadores y decoradores,
  propiedades anidadas/arreglos/enums/uniones/`@Expose`/`@Exclude`/`@ApiProperty`, DTOs en
  otros archivos/carpetas, mapped types, genéricos cerrados, tipos externos/`any`/`unknown` y
  `@Body()` sin tipo con respaldo `{}` sin duplicar el endpoint.
- [x] T005 [US1] Escribir `apps/web/test/rest-body.test.tsx` con la prueba
  `[AC-010] muestra el body del endpoint en el editor`: montar `App` con `api` simulado,
  abrir el proyecto y el endpoint NestJS, comprobar que la pestaña inicial es `Params`, pulsar
  `Body` y verificar modo `JSON` y `<textarea class="body-textarea">` con exactamente el `raw`
  devuelto por el API.

### Implementation for User Story 1

- [x] T006 [US1] Crear `apps/api/src/js-syntax.ts`: `stripJsComments`, `maskJsStrings`,
  `parseLiteralAt`, `parseJsValue`, `parseObjectPropertyTexts`, `skipValue`, `objectBodyAt`,
  `splitCallArguments` y `callArgumentsAt`, tolerantes a escapes y código malformado.
- [x] T007 [US1] Crear `apps/api/src/js-types.ts` con `JsProject`: indexación de `class`,
  `interface`, `type` y `enum`, imports/reexports/módulos relativos, resolución de propiedades
  y decoradores, mapped types (`PartialType`, `PickType`, `OmitType`, `IntersectionType`),
  genéricos cerrados, Zod/Joi/Yup y JSON Schema, con respaldo `{}`/`null`.
- [x] T008 [US1] Crear `apps/api/src/js-endpoints.ts`: detección NestJS (`@Controller` +
  `@Get/@Post/@Put/@Patch/@Delete/@Head/@Options` y `@Body()`) y rutas
  Express/Fastify/Hono/Koa; extracción de esquema/tipo del cuerpo y `{}` cuando solo se detecta
  consumo.
- [x] T009 [US1] Integrar `parseJsFileEndpoints` en `apps/api/src/endpoints.ts`: recolectar
  fuentes JS/TS durante el `walk` acotado, construir `JsProject` una vez por escaneo y publicar
  `body` sin alterar rutas, orden ni archivos `.http`.

---

## Phase 3: User Story 2 - Mostrar el body en cualquier API REST, no solo en NestJS o C# (Priority: P1)

**Goal**: cubrir Express/Fastify/Hono/Koa, C# + minimal APIs, Python, Java/Kotlin, Go, PHP,
Ruby, Rust, Elixir y un respaldo genérico con las mismas reglas de body.

**Independent Test**: escanear proyectos temporales pequeños, uno por framework/lenguaje, y
comprobar que todos devuelven los endpoints esperados con un `body` JSON válido y determinista
(o `{}` si no hay tipo resoluble).

### Tests for User Story 2 (REQUIRED) — escribir primero y ver fallar

- [x] T010 [US2] Escribir en `apps/api/test/rest-body.test.ts` las pruebas
  `[AC-004] Express Fastify Hono y Koa`,
  `[AC-005] conserva C# y cubre minimal APIs`,
  `[AC-006] FastAPI y Python`,
  `[AC-007] Spring y Go`,
  `[AC-008] Laravel Rails Axum y Phoenix` y
  `[AC-009] respaldo generico para frameworks no listados`: rutas, verbos, frameworks y bodies
  exactos o `{}`; GET/HEAD sin body; minimal APIs con DTO y sin body cuando solo hay
  ruta/query; respaldo genérico para Dart/rutas propias sin inventar endpoints desde
  comentarios/strings y tolerando archivos malformados.

### Implementation for User Story 2

- [x] T011 [US2] Ampliar `apps/api/src/endpoints.ts` para las minimal APIs C#
  (`MapPost`/`MapPut`/`MapPatch`/`MapDelete`) con parámetro DTO o `[FromBody]`, conservando
  exactamente el comportamiento de controladores `[Http*]` de la spec 011 y usando el catálogo
  `csharp-body.ts`.
- [x] T012 [US2] Crear `apps/api/src/language-syntax.ts` (enmascarado y literales para
  Python/Java/Kotlin/Go/PHP/Ruby/Rust/Elixir) y `apps/api/src/python-endpoints.ts` con
  `PythonProject`: FastAPI (`BaseModel`, `Field`, `Optional`, `List`, alias), Flask
  (`request.get_json()`/`request.json`) y Django REST (`Serializer`, `APIView`, `urls.py`).
- [x] T013 [US2] Crear `apps/api/src/jvm-go-endpoints.ts` con `JvmProject` (Spring y JAX-RS,
  clases/records/data classes, `@RequestBody`, `@JsonProperty`) y `GoProject` (Gin/Echo/Fiber,
  structs con etiquetas `json`, binding de cuerpo).
- [x] T014 [US2] Crear `apps/api/src/php-ruby-endpoints.ts` con `PhpProject` (Laravel:
  `Route::*`, `FormRequest`/`rules()`, `$request->validate`) y `RubyProject` (Rails:
  `routes.rb`, `params.require/permit`, `db/schema.rb`).
- [x] T015 [US2] Crear `apps/api/src/rust-elixir-endpoints.ts` con `RustProject` (Axum/Actix:
  `.route(...)`, atributos, structs `serde`/`rename`) y `ElixirProject` (Phoenix: router,
  controladores, patrones de parámetros, `Ecto.Schema`).
- [x] T016 [US2] Ampliar `apps/api/src/endpoints.ts`: extensiones fuente de todos los lenguajes,
  filtros de test/generados/carpetas ignoradas, construcción de proyectos por lenguaje,
  procesamiento por archivo con `try/catch` y `parseGenericEndpoints` con enmascarado,
  patrones de ruta comunes, arreglos `['POST', '/ruta']`, rutas `METHOD /ruta` y señal de
  consumo de cuerpo para publicar `{}` solo cuando corresponde.

---

## Phase 4: User Story 3 - Flujo coherente en Proyectos, editor y límites del escáner (Priority: P2)

**Goal**: aplicar las mismas reglas de formato/valores/profundidad en todos los lenguajes,
respetar los límites del escáner y tolerar comentarios, strings y código malformado.

**Independent Test**: escanear fixtures con ciclos, profundidad 5, comentarios/strings con
rutas y propiedades falsas, archivo malformado, archivo > 300 KB, carpetas ignoradas, > 400
archivos, profundidad > 8 y un DTO > 20.000 caracteres; comprobar bodies y límites.

### Tests for User Story 3 (REQUIRED) — escribir primero y ver fallar

- [x] T017 [US3] Escribir en `apps/api/test/rest-body.test.ts` las pruebas
  `[AC-011] reglas comunes de formato valores y profundidad`,
  `[AC-012] ignora comentarios tolera fallos y respeta limites` y
  `[AC-012] respaldo {} cuando el body supera 20000 caracteres`: marcadores por tipo,
  opcionales, enums, ciclos, nivel 5, determinismo, comentarios/strings/JSX sin endpoints ni
  propiedades falsas, archivo roto, archivo grande, carpetas ignoradas, 400 archivos,
  profundidad 8, 1000 endpoints, body > 20.000 → `{}` y ausencia de dependencias nuevas.
- [x] T020 [US3] Escribir en `apps/api/test/rest-body.test.ts` la prueba
  `[AC-013] pruebas y contratos actualizados`: comprobar las pruebas `[AC-XXX]` de API/web,
  `spec.md` en `Implemented`, `README.md`, `docs/flujo-implementacion.md` (catálogo y tabla
  3.6), existencia de `plan.md`/`research.md`/`data-model.md`/`contracts/`, `tasks.md` con la
  entrega obligatoria y que `apps/api/package.json` no añade dependencias.

### Implementation for User Story 3

- [x] T018 [US3] Aplicar en `apps/api/src/body-schema.ts` todas las reglas de `data-model.md`:
  marcadores por tipo, ejemplos literales, exclusión, colisión de claves (gana la primera),
  ciclos, profundidad máxima 4 (raíz nivel 1), objeto vacío `{}` en raíz y `null` en anidados,
  `JSON.stringify(..., null, 2)` sin salto final, tope `raw.length > 20_000` → `{}` y
  `try/catch` con respaldo `{}`.
- [x] T019 [US3] Revisar y ajustar los adaptadores y el escáner para ignorar comentarios y
  strings en todas las búsquedas, tolerar archivos malformados sin interrumpir el resto,
  mantener `MAX_FILES` 400, `MAX_FILE_BYTES` 300.000, `MAX_DEPTH` 8 y `MAX_ENDPOINTS` 1000,
  ordenar fuentes por ruta relativa y no hacer peticiones de red ni añadir dependencias.

---

## Phase 5: Documentación y calidad

- [x] T021 Actualizar `README.md` (Proyectos y body JSON en cualquier lenguaje REST),
  `docs/flujo-implementacion.md` (estado, catálogo y tabla de la sección 3.6),
  `specs/013-rest-api-body-any-language/spec.md` (estado `Implemented`), `plan.md`,
  `research.md`, `data-model.md`, `contracts/` y este `tasks.md`.
- [x] T022 Ejecutar `rush build`, `rush test` y `rush lint` en verde (incluye typecheck de
  pruebas, todas las pruebas `[AC-XXX]` y la regresión de `csharp-body.test.ts`); corregir
  cualquier fallo antes de continuar.

---

## Phase 6: Entrega obligatoria (agrupada en versión 0.7.0 con 001 y 002)

**Purpose**: publicar la spec según `docs/flujo-implementacion.md`; no se puede cerrar sin
esta fase porque la app instalada solo recibe cambios por `updates/` con versión nueva.

- [x] T023 Subir `apps/desktop/package.json` a `0.7.0` (mayor que `0.6.0` publicada) y ejecutar
  `rush build` y `cd apps/desktop && rushx build` para regenerar `api.cjs`, `web/` y
  `build-info.json`.
- [x] T024 Ejecutar `cd apps/desktop && rushx pack-update` y `rushx verify-update`; incluir
  `updates/latest.json` y `updates/files/**` en el mismo commit que la spec.
- [x] T025 Ejecutar `cd apps/desktop && rushx installers` en la plataforma actual y verificar
  el instalador y `SHA256SUMS.txt`; dejar Linux al workflow `Installers` (artefacto
  `HttpMotion-installers-0.7.0`).
- [x] T026 Marcar las tareas como `[x]`, revisar que el diff no incluye secretos,
  `apps/api/data/`, `installers/`, `apps/desktop/release/` ni artefactos no versionados, y
  confirmar que `updates/` coincide con la compilación actual.

---

## Dependencies & Execution Order

- **Fase 1** debe completarse antes de las historias; T001 y T002 pueden ejecutarse en
  paralelo y T003 crea el archivo de pruebas del API.
- **US1 (P1)** es el MVP: T004 y T005 se escriben antes de T006–T009; T006 → T007 → T008 →
  T009 van en secuencia porque comparten utilidades y el catálogo JS/TS.
- **US2 (P1)** depende del modelo común y del escáner de US1: T010 se escribe antes de
  T011–T016; los adaptadores de distintos lenguajes pueden ir en paralelo salvo la integración
  final en `endpoints.ts` (T016).
- **US3 (P2)** depende de US1 y US2: T017 y T020 se escriben antes de cerrar T018/T019; la
  prueba `[AC-013]` valida la documentación de T021 y el cierre de T022.
- **Fase 5** va después de las historias; **Fase 6** es la última y obligatoria antes del
  commit.

## Parallel Opportunities

- Fase 1: T001, T002 y T003 en paralelo (T001 es verificación sin escritura).
- US1: T004 (API) y T005 (web) en archivos distintos; T006–T009 en secuencia.
- US2: T011–T015 tocan archivos de lenguajes distintos y pueden ir en paralelo tras T010;
  T016 integra todos en `endpoints.ts` al final.
- US3: T017 y T020 escriben en `rest-body.test.ts` (en secuencia); T018 y T019 pueden ir en
  paralelo si no comparten archivo, aunque T019 revisa los adaptadores.

## Implementation Strategy

1. **MVP (US1)**: confirmar contratos, crear el modelo común y las pruebas NestJS; construir
   `js-syntax`, `js-types`, `js-endpoints` e integrarlos en `endpoints.ts`; validar AC-001 a
   AC-003 y AC-010.
2. **Incremento 2 (US2)**: añadir minimal APIs C#, Python, JVM/Go, PHP/Ruby, Rust/Elixir y el
   respaldo genérico; validar AC-004 a AC-009.
3. **Incremento 3 (US3)**: cerrar reglas comunes, tolerancia y límites; validar AC-011 a
   AC-012.
4. **Cierre**: actualizar docs/README, pasar `rush build`/`test`/`lint`, subir versión y
   regenerar `updates/` con `rushx pack-update`, generar instaladores, completar `tasks.md` y
   dejar el commit con `updates/` incluido.

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba |
| -- | --------- | -------- | ------ |
| AC-001 | FR-001, FR-002, FR-007 | T004, T006, T007, T008, T009 | `[AC-001] genera el body JSON de un DTO NestJS` |
| AC-002 | FR-002, FR-007, FR-008 | T004, T006, T007, T008 | `[AC-002] resuelve DTOs anidados mapped types y aliases` |
| AC-003 | FR-002, FR-009 | T004, T007, T008 | `[AC-003] combina mapped types y usa respaldo {}` |
| AC-004 | FR-001, FR-003, FR-009 | T010, T008, T009 | `[AC-004] Express Fastify Hono y Koa` |
| AC-005 | FR-004, FR-009 | T010, T011 | `[AC-005] conserva C# y cubre minimal APIs` |
| AC-006 | FR-001, FR-005, FR-009 | T010, T012 | `[AC-006] FastAPI y Python` |
| AC-007 | FR-005, FR-008, FR-009 | T010, T013 | `[AC-007] Spring y Go` |
| AC-008 | FR-005, FR-008, FR-009 | T010, T014, T015 | `[AC-008] Laravel Rails Axum y Phoenix` |
| AC-009 | FR-001, FR-006, FR-009 | T010, T016 | `[AC-009] respaldo generico para frameworks no listados` |
| AC-010 | FR-011 | T005, T021 | `[AC-010] muestra el body del endpoint en el editor` |
| AC-011 | FR-007, FR-008 | T017, T018 | `[AC-011] reglas comunes de formato valores y profundidad` |
| AC-012 | FR-010 | T017, T019, T020 | `[AC-012] ignora comentarios tolera fallos y respeta limites`; `[AC-012] respaldo {} cuando el body supera 20000 caracteres` |
| AC-013 | FR-012 | T020, T021, T022, T023, T024, T025, T026 | `[AC-013] pruebas y contratos actualizados` |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-001, AC-004, AC-006, AC-007, AC-008, AC-009 | T006–T016 |
| FR-002 | AC-001, AC-002, AC-003 | T006–T009 |
| FR-003 | AC-004 | T008, T009 |
| FR-004 | AC-005 | T011 |
| FR-005 | AC-006, AC-007, AC-008 | T012–T015 |
| FR-006 | AC-009 | T016 |
| FR-007 | AC-001, AC-002, AC-011 | T002, T018 |
| FR-008 | AC-002, AC-007, AC-008, AC-011 | T007, T013–T015, T018 |
| FR-009 | AC-003, AC-004, AC-005, AC-006, AC-007, AC-008, AC-009 | T008, T011–T016 |
| FR-010 | AC-012 | T003, T006, T012, T016, T019 |
| FR-011 | AC-010 | T001, T005, T009 |
| FR-012 | AC-013 | T020–T026 |

## Notas

- **Sin tarea de persistencia/migración**: `store.json` y `AppState` no cambian; el body se
  deriva al vuelo en cada solicitud.
- **Sin cambios de dominio ni UI**: `SourceEndpoint`/`RequestBody`/`BodyMode` no cambian y la
  web no necesita componentes nuevos (T001, T005).
- **Sin E2E de navegador nuevo**: la prueba web con API simulada (T005) cubre el flujo
  Proyectos → endpoint → Body; el escaneo real se prueba en API con fixtures temporales.
- **Dependencias**: ninguna nueva en ningún `package.json` (FR-010, AC-012).
