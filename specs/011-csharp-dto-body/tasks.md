# Tasks: Body JSON del DTO en endpoints C# con `[FromBody]`

**Spec**: [`spec.md`](spec.md)

**Plan**: [`plan.md`](plan.md)

**Checklist**: [`checklists/requirements.md`](checklists/requirements.md)

**Estado**: Implementada. Todas las tareas están completadas (`[x]`) y las pruebas
de cada historia se escriben antes de su implementación.

**Tests**: `apps/api/test/csharp-body.test.ts` (una prueba `[AC-XXX]` por criterio de
AC-001, AC-002 y AC-004 a AC-014) y `apps/web/test/csharp-body.test.tsx` (`[AC-003]`). Las
pruebas de API usan proyectos temporales con archivos `.cs`, sin red ni proyecto real. Las
pruebas existentes de shared, api y web deben seguir pasando.

## Formato

- `[ ]` tarea pendiente; `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas de la misma fase.
- `[US1]` a `[US3]` historia a la que pertenece la tarea.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Contratos y base (Setup)

**Purpose**: confirmar los contratos existentes y preparar las pruebas antes de tocar el
escáner. No hay cambios en `packages/shared` ni en `store.json`.

- [x] T001 [P] Confirmar que el contrato de dominio no cambia: `SourceEndpoint.body?: RequestBody`,
  `RequestBody.mode` y `RequestBody.raw` en `packages/shared/src/index.ts` y sus pruebas en
  `packages/shared/test/`; no crear tipos ni esquemas Zod nuevos (`data-model.md`
  `CSharpBodyResult.mode`/`CSharpBodyResult.raw`).
- [x] T002 [P] Verificar que `GET /api/projects/:projectId/endpoints` en
  `apps/api/src/app.ts` y la persistencia en `apps/api/src/store.ts` no requieren cambios:
  el body se recalcula al vuelo y `store.json` no cambia ni necesita migración
  (`contracts/openapi.yaml`).
- [x] T003 [P] Crear en `apps/api/test/csharp-body.test.ts` los helpers de fixture temporal
  (`mkdtemp`, escritura de archivos `.cs` con `mkdir`/`writeFile`, limpieza con `rm`) y la
  llamada a `scanEndpoints` de `apps/api/src/endpoints.ts`, sin red ni proyecto real.

---

## Phase 2: User Story 1 - Ver el JSON real del DTO al abrir un endpoint C# con `[FromBody]` (Priority: P1) → MVP

**Goal**: reemplazar el `{}` constante por el JSON del DTO para el caso reportado y las
variantes de declaración/atributo; mantener intactos los endpoints sin `[FromBody]` y la UI
que ya muestra el body.

**Independent Test**: crear un proyecto temporal con `AdministratorController` y un DTO
`CreateAdministratorRequest` en otro archivo; `scanEndpoints` devuelve
`POST /api/v1/Administrator` con `body.mode: 'json'` y el `raw` con `sub`, `email` y
`roleId`; abrir ese endpoint en `App` y ver el mismo JSON en la pestaña Body.

### Tests for User Story 1 (REQUIRED) — escribir primero y ver fallar

- [x] T004 [US1] Escribir en `apps/api/test/csharp-body.test.ts` las pruebas
  `[AC-001] genera el JSON del DTO del parametro FromBody` y
  `[AC-002] resuelve DTO en otros archivos namespaces y partial`:
  - `AdministratorController` con `[Route("api/v1/[controller]")]` y
    `CreateAdministrator([FromBody] CreateAdministratorRequest request, CancellationToken
    cancellationToken)`, DTO en otro archivo y `raw` exacto esperado (2 espacios, sin salto
    final, orden `sub`, `email`, `roleId`).
  - variantes `[FromBody]`, `[FromBodyAttribute]`, `[FromBody()]`,
    `[Microsoft.AspNetCore.Mvc.FromBody]` y `[FromBody, Required]`; atributos intermedios
    (`[Authorize]`, `[ProducesResponseType]`), saltos de línea, firma larga; DTO en el mismo
    y en otro archivo; namespace con llaves y file-scoped; tipo anidado; `partial class` en
    varios archivos; `class`, `struct`, `record class` y `record struct`.
- [x] T005 [US1] Escribir en `apps/api/test/csharp-body.test.ts` la prueba
  `[AC-004] no anade body sin FromBody`: endpoints C# solo `[HttpGet]` o `[HttpPost]` con
  `[FromQuery]`/`[FromRoute]`, endpoints JS/NestJS y archivos `.http` conservan su forma
  anterior (sin `body` añadido; los `.http` mantienen su propio body). Es prueba de
  regresión: falla si la implementación añade body donde no corresponde.
- [x] T006 [US1] Implementar la base de `apps/api/src/csharp-body.ts`: enmascarado de
  comentarios/strings, extracción de declaraciones DTO y parámetros `[FromBody]`, resolución
  del tipo por nombre simple/cualificado y generación del objeto JSON inicial con marcadores
  básicos, orden de propiedades y `raw = JSON.stringify(valor, null, 2)`; exportar el
  resultado con la forma `CSharpBodyResult` (`mode: 'json'`, `raw`, respaldo `{}`) de
  `data-model.md`, usando `CSharpDtoDecl.fullName`, `CSharpDtoProperty.typeText`,
  `CSharpDtoProperty.jsonName` y `CSharpBodyLimits.fallbackRaw`.
- [x] T007 [US1] Integrar `apps/api/src/csharp-body.ts` en `apps/api/src/endpoints.ts`:
  recolectar las fuentes `.cs` durante el `walk` ya acotado (400 archivos, 300 KB,
  profundidad 8, carpetas ignoradas) y ordenarlas por ruta relativa; leer la firma completa
  de la acción hasta `{`/`;` para detectar `[FromBody]` y su parámetro aunque haya firma
  larga; pasar namespace y archivo del controlador; asignar
  `body: { mode: 'json', raw }` solo si hay `[FromBody]`; conservar endpoints JS/NestJS,
  `.http`, `MAX_ENDPOINTS` y el orden final existente.

### Tests y verificación de UI

- [x] T008 [P] [US1] Escribir `apps/web/test/csharp-body.test.tsx` con la prueba
  `[AC-003] muestra el JSON del DTO al abrir el endpoint`: montar `App` con `api` simulado
  (`state`, `projects`, `endpoints`), abrir el proyecto y el endpoint
  `Administrator.CreateAdministrator` con `body: { mode: 'json', raw }` generado por el
  escáner, comprobar que la pestaña activa inicial es `Params`, pulsar `Body`, comprobar que
  el modo `JSON` está activo y que `<textarea class="body-textarea">` tiene exactamente
  `raw` (no `{}`).
- [x] T009 [P] [US1] Verificar en `apps/web/src/App.tsx` (`openEndpoint`) y
  `apps/web/src/components/RequestBuilder.tsx` los estados declarados en `contracts/ui.md`
  (`loading`, `empty`, `error`, `success`, `disabled`): `openEndpoint` copia `endpoint.body`
  con `createEmptyRequest`, `RequestBuilder` muestra `draft.body.raw` en Body y no hace
  falta cambiar componentes, props, estado, accesibilidad ni copy.

---

## Phase 3: User Story 2 - Obtener un JSON fiel a tipos, nombres y anidamientos del DTO (Priority: P2)

**Goal**: cubrir tipos primitivos, nulables, enums, colecciones, diccionarios, DTOs
anidados con ciclos/profundidad, atributos de serialización, herencia y records
posicionales.

**Independent Test**: escanear DTOs de prueba con cada categoría de tipo/nombre y comparar
el objeto JSON resultante y el orden de sus claves con el contrato de `data-model.md`.

### Tests for User Story 2 (REQUIRED) — escribir primero y ver fallar

- [x] T010 [US2] Escribir en `apps/api/test/csharp-body.test.ts` las pruebas
  `[AC-005] asigna marcadores por tipo primitivo y nulable`,
  `[AC-006] devuelve listas vacias y diccionarios vacios` y
  `[AC-007] anida DTO y corta ciclos y profundidad`: primitivos/fechas/Guid/Uri/`char` y
  numéricos con `""`/`0`, `bool` con `false`, `enum` con `0`, nulables con `null`; arrays y
  colecciones con `[]`, diccionarios con `{}` (incluido tipo raíz); DTO anidado con sus
  propiedades, ciclo `A`↔`B` con `null`, profundidad máxima 4 contando raíz como nivel 1
  (propiedad en nivel 5 → `null`), objeto sin propiedades `{}`, `object`/`dynamic`/tipo no
  resuelto `null`.
- [x] T011 [US2] Escribir en `apps/api/test/csharp-body.test.ts` las pruebas
  `[AC-008] respeta atributos nombres y herencia` y
  `[AC-009] incluye parametros posicionales de records`: `[JsonPropertyName("full_name")]`,
  `[JsonProperty("mail_alias")]`, `[JsonIgnore]` y
  `[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]`; exclusión de estática,
  campo público y propiedad de solo lectura (`=>` o solo `get`); camelCase con acrónimos
  (`URL` → `url`, `IPAddress` → `ipAddress`), colisión de clave normalizada (gana la
  primera); clase base declarada en el proyecto primero; record posicional normal, `record
  class` y `record struct` con propiedades adicionales en el cuerpo.

### Implementation for User Story 2

- [x] T012 [US2] Ampliar `apps/api/src/csharp-body.ts` con el mapa de valores de
  `data-model.md` sobre `CSharpDtoProperty.typeText`: nulable (`T?`) → `null`; `string`,
  `char`, `Guid`, `DateTime`, `DateTimeOffset`, `DateOnly`, `TimeOnly`, `TimeSpan`, `Uri` →
  `""`; enteros/decimales → `0`; `bool` → `false`; `enum` declarado → `0`; `object`,
  `dynamic` o no resuelto → `null`; arrays y colecciones reconocidas → `[]`; diccionarios
  reconocidos → `{}`; DTO anidado → objeto resuelto con recursión, ciclo por
  `CSharpDtoDecl.fullName` → `null`, y `CSharpBodyLimits.maxDepth` = 4 (raíz nivel 1, nivel 5
  → `null`); DTO sin propiedades → `{}`. Resolver también raíz colección/diccionario → `[]`
  o `{}`.
- [x] T013 [US2] Implementar en `apps/api/src/csharp-body.ts` la extracción de atributos y
  el filtrado de miembros según `data-model.md`: `CSharpDtoProperty.explicitName` desde
  `[JsonPropertyName]`/`[JsonProperty]`, `CSharpDtoProperty.jsonName` con precedencia
  explícita y camelCase estándar, `CSharpDtoProperty.ignored` con `[JsonIgnore]` (con o sin
  argumentos), `CSharpDtoProperty.isSerializable` (pública, instancia, `get` + `set`/`init`,
  no campo/evento/indexador, no estática, no solo lectura), `CSharpDtoProperty.order`
  (posicionales de record primero, luego cuerpo; partes `partial` por
  `CSharpSourceFile.relativePath` ascendente), colisión de claves (primera gana) y
  propiedades de `CSharpDtoDecl.baseType` resuelto declaradas en el proyecto antes de las
  propias.

---

## Phase 4: User Story 3 - Fallar con elegancia cuando el DTO no se puede resolver (Priority: P3)

**Goal**: resolver homónimos de forma determinista, caer a `{}`/`null` cuando no se puede
resolver y tolerar comentarios, C# malformado y DTOs enormes sin romper el escaneo.

**Independent Test**: escanear proyectos temporales con tipos externos, interfaces,
abstractos, genéricos, homónimos entre namespaces/archivos, comentarios, código malformado y
un DTO cuyo JSON supere 20.000 caracteres; comprobar el respaldo `{}` y que todos los demás
endpoints se devuelven igual.

### Tests for User Story 3 (REQUIRED) — escribir primero y ver fallar

- [x] T014 [US3] Escribir en `apps/api/test/csharp-body.test.ts` las pruebas
  `[AC-010] usa respaldo {} para DTO no resoluble` y
  `[AC-011] prefiere el DTO del namespace del controlador`: DTO externo (no declarado),
  interfaz, `abstract`, genérico abierto/cerrado y desconocido → `body.raw === '{}'` sin
  excepciones y conservando cantidad/orden de endpoints; homónimos en namespaces distintos
  (gana el del namespace del controlador), varios en el mismo namespace (gana el del mismo
  archivo del controlador), tipo cualificado (`Models.CreateAdministratorRequest`) que
  coincide con `fullName`, `partial` combinadas entre archivos y ambigüedad persistente →
  `'{}'`.
- [x] T015 [US3] Escribir en `apps/api/test/csharp-body.test.ts` las pruebas
  `[AC-012] ignora comentarios y tolera C# malformado` y
  `[AC-013] respeta el limite de 20000 caracteres y los limites del escaner`: propiedades y
  `[FromBody]` dentro de comentarios `//` y `/* */` no cuentan; archivo con clase sin llave
  de cierre o código que no compila no lanza excepciones y el resto de endpoints se devuelve
  con normalidad; DTO cuyo JSON supera 20.000 caracteres → `body.raw === '{}'`; se conservan
  `MAX_FILES` 400, `MAX_FILE_BYTES` 300 KB, profundidad 8 y `MAX_ENDPOINTS` 1000; no hay
  dependencias nuevas en `apps/api/package.json`.

### Implementation for User Story 3

- [x] T016 [US3] Completar en `apps/api/src/csharp-body.ts` la resolución determinista y
  los respaldos de `data-model.md`: preferencia por `CSharpDtoDecl.fullName` cualificado →
  `CSharpDtoDecl.namespace` igual al del controlador → `CSharpDtoDecl.file` igual al del
  controlador; combinación de `CSharpDtoDecl.partial` con el mismo `fullName` ordenada por
  `CSharpSourceFile.relativePath`; respaldo `CSharpBodyLimits.fallbackRaw` (`'{}'`) para
  externos, interfaces, `abstract`, genéricos, ambigüedad o errores imprevistos; tope
  `CSharpBodyLimits.maxChars` = 20.000 (`raw.length > 20_000` → `'{}'`); el parser ignora
  comentarios/strings y tolera C# malformado sin lanzar excepciones.
- [x] T017 [US3] Ajustar `apps/api/src/endpoints.ts` para aislar cualquier fallo de
  generación por endpoint con respaldo `{}` (sin perder el endpoint ni alterar el orden),
  sin rebasar los límites del escáner y sin añadir dependencias a ningún `package.json`.

---

## Phase 5: Polish y entrega

**Purpose**: cubrir AC-014, actualizar documentación y ejecutar las tareas posteriores de
`docs/flujo-implementacion.md`.

- [x] T018 Escribir en `apps/api/test/csharp-body.test.ts` la prueba
  `[AC-014] pruebas y contratos actualizados`: comprobar que existen las pruebas de
  AC-001 a AC-014 (incluida esta propia prueba) y que `docs/flujo-implementacion.md` incluye la fila `011-csharp-dto-body` y el
  estado actualizado, que `README.md` describe el body JSON derivado del DTO en C#, que
  `specs/011-csharp-dto-body/spec.md` está en estado `Implemented`, que
  `data-model.md`/`contracts/` existen y que `apps/api/package.json` no añade dependencias.
- [x] T019 Actualizar `docs/flujo-implementacion.md` (estado de specs implementadas,
  catálogo con la fila `011-csharp-dto-body`, tabla de la sección 3.6) y `README.md`
  (descripción de la vista Proyectos para C#: body JSON derivado del DTO en `[FromBody]`);
  cambiar `specs/011-csharp-dto-body/spec.md` a **Status**: `Implemented` al cerrar.
- [x] T020 Ejecutar `rush build`, `rush test` y `rush lint` en verde (incluye typecheck de
  pruebas y todas las pruebas `[AC-XXX]`); corregir cualquier fallo antes de continuar.
- [x] T021 Ejecutar `cd apps/desktop && rushx build` y
  `cd apps/desktop && rushx pack-update`; incluir `updates/latest.json` y
  `updates/files/**` en el mismo commit que la spec. Si se entrega como release, subir la
  versión en `apps/desktop/package.json` y ejecutar `rushx installers` en la plataforma
  actual (no versionar `installers/` ni `apps/api/data/`).
- [x] T022 Marcar las tareas de `specs/011-csharp-dto-body/tasks.md` como `[x]` al
  finalizar y revisar el diff sin secretos, datos de usuario ni artefactos de build;
  commit en español con alcance (p. ej.
  `feat(api): generar body JSON desde DTO C# con FromBody`).

---

## Dependencies & Execution Order

- **Fase 1** debe completarse antes de las historias; T001 y T002 son verificaciones sin
  escritura y T003 crea el archivo de pruebas del API, por lo que pueden ejecutarse en
  paralelo.
- **US1 (P1)** es el MVP: T004 y T005 deben escribirse y fallar antes de T006 y T007; T008 y
  T009 verifican la integración UI existente y pueden ejecutarse en paralelo con T004/T005.
- **US2 (P2)** depende de la base de US1 (T006/T007): T010 y T011 se escriben y fallan
  antes de T012 y T013.
- **US3 (P3)** depende de US1 y US2: T014 y T015 se escriben y fallan antes de T016 y T017.
- **Polish** va después de que todas las historias estén implementadas. T019 actualiza docs
  y estado; T020 ejecuta las tres puertas; T021 genera/versiona `updates/`; T022 cierra
  tasks.md y revisa el diff. T018 (prueba AC-014) se escribe antes de T019 y debe pasar tras
  T019 y antes de T020.

## Parallel Opportunities

- Fase 1: T001, T002 y T003 en paralelo (T001 y T002 son verificaciones sin escritura; T003 crea el archivo de pruebas del API).
- US1: T004 y T005 van en secuencia porque escriben el mismo archivo de pruebas; T008 (archivo web) y T009 (verificación de UI sin cambios) pueden ir en paralelo con ellos y con T006/T007.
- US2: T010 y T011 van en secuencia (mismo archivo de pruebas); T012 y T013 comparten `apps/api/src/csharp-body.ts` y deben ir en secuencia.
- US3: T014 y T015 van en secuencia (mismo archivo de pruebas); T016 y T017 comparten la integración del escáner y van en secuencia.
- Polish: T019 actualiza docs y README (archivos distintos de la prueba T018, que se
  escribe antes); T021 se ejecuta después de T020 y T022 después de T021.

## Implementation Strategy

1. **MVP (US1)**: confirmar contratos, escribir pruebas de AC-001/002/004/003 y construir el
   generador base + integración en `endpoints.ts`; validar que el caso reportado ya muestra
   el JSON del DTO en Body.
2. **Incremento 2 (US2)**: añadir fidelidad de tipos, atributos, herencia y records; validar
   AC-005 a AC-009.
3. **Incremento 3 (US3)**: cerrar determinismo, respaldos, tolerancia y límites; validar
   AC-010 a AC-013.
4. **Cierre**: actualizar docs/README, pasar `rush build`/`test`/`lint`, regenerar
   `updates/` con `rushx pack-update`, completar `tasks.md` y commitear la spec con los
   artefactos de actualización.

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba |
| -- | --------- | -------- | ------ |
| AC-001 | FR-001, FR-009 | T004, T006, T007 | `[AC-001] genera el JSON del DTO del parametro FromBody` |
| AC-002 | FR-002, FR-007 | T004, T006, T007 | `[AC-002] resuelve DTO en otros archivos namespaces y partial` |
| AC-003 | FR-011 | T008, T009 | `[AC-003] muestra el JSON del DTO al abrir el endpoint` |
| AC-004 | FR-007 | T005, T007 | `[AC-004] no anade body sin FromBody` |
| AC-005 | FR-005 | T010, T012 | `[AC-005] asigna marcadores por tipo primitivo y nulable` |
| AC-006 | FR-005 | T010, T012 | `[AC-006] devuelve listas vacias y diccionarios vacios` |
| AC-007 | FR-005, FR-006 | T010, T012 | `[AC-007] anida DTO y corta ciclos y profundidad` |
| AC-008 | FR-003, FR-004 | T011, T013 | `[AC-008] respeta atributos nombres y herencia` |
| AC-009 | FR-002, FR-003, FR-004 | T011, T013 | `[AC-009] incluye parametros posicionales de records` |
| AC-010 | FR-008 | T014, T016, T017 | `[AC-010] usa respaldo {} para DTO no resoluble` |
| AC-011 | FR-008 | T014, T016 | `[AC-011] prefiere el DTO del namespace del controlador` |
| AC-012 | FR-010 | T015, T016, T017 | `[AC-012] ignora comentarios y tolera C# malformado` |
| AC-013 | FR-009, FR-012 | T015, T016, T017 | `[AC-013] respeta el limite de 20000 caracteres y los limites del escaner` |
| AC-014 | FR-013, FR-014 | T018, T019, T020, T021, T022 | `[AC-014] pruebas y contratos actualizados` |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-001 | T004, T006, T007 |
| FR-002 | AC-002, AC-009 | T004, T006, T011, T013 |
| FR-003 | AC-008, AC-009 | T011, T013 |
| FR-004 | AC-008, AC-009 | T011, T013 |
| FR-005 | AC-005, AC-006, AC-007 | T010, T012 |
| FR-006 | AC-007 | T010, T012 |
| FR-007 | AC-002, AC-004 | T004, T005, T007 |
| FR-008 | AC-010, AC-011 | T014, T016, T017 |
| FR-009 | AC-001, AC-013 | T004, T006, T015, T016 |
| FR-010 | AC-012 | T015, T016, T017 |
| FR-011 | AC-003 | T008, T009 |
| FR-012 | AC-013 | T002, T007, T015, T017 |
| FR-013 | AC-014 | T004, T005, T008, T010, T011, T014, T015, T018, T020 |
| FR-014 | AC-014 | T018, T019, T020, T021, T022 |

## Notas

- **Sin tarea de persistencia/migración**: `store.json` y `AppState` no cambian (T002); el
  body se deriva al vuelo en cada solicitud.
- **Sin cambios de dominio**: T001 confirma `SourceEndpoint`/`RequestBody`/`BodyMode`; no se
  toca `packages/shared`.
- **Sin E2E de navegador nuevo**: la prueba web con API simulada (T008) cubre el flujo
  Proyectos → endpoint → Body; el escaneo real se prueba en API con fixtures temporales.
- **Dependencias**: ninguna nueva en ningún `package.json` (FR-012, AC-013).
