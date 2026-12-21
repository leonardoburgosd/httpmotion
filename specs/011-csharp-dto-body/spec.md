# Feature Specification: Body JSON del DTO en endpoints C# con `[FromBody]`

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Cuando veo el código de un endpoint C# de tipo POST con `[FromBody]` como `CreateAdministrator([FromBody] CreateAdministratorRequest request, ...)`, en el programa el Body aparece vacío (`{}`); debería mostrarse el JSON correspondiente al DTO."

**Reference**: Capturas del usuario. En el código del proyecto C#:

```csharp
[HttpPost]
[Authorize(Policy = "administrators.create")]
[ProducesResponseType(typeof(ApiResponse<UserResponse>), StatusCodes.Status201Created)]
[ProducesResponseType(typeof(ApiResponse), StatusCodes.Status409Conflict)]
public async Task<IActionResult> CreateAdministrator([FromBody] CreateAdministratorRequest request, CancellationToken cancellationToken)
```

En HttpMotion el endpoint `Administrator.CreateAdministrator` aparece como
`POST http://localhost:3000/api/v1/Administrator` con la pestaña **Body** en modo `JSON` y el
texto `{}` exclusivamente. Falta el JSON con las propiedades de `CreateAdministratorRequest`.

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- El escáner de proyectos del API (`apps/api/src/endpoints.ts`) detecta acciones de
  controlador ASP.NET Core por sus atributos `[Http*]` y extrae ruta, verbo, controlador,
  método, cabecera `Authorization` (de `[Authorize]`) y `[FromBody]` en la firma.
- En `parseCSharp`, cuando encuentra `[FromBody]` en la firma, el endpoint se publica con
  `body: { mode: 'json', raw: '{}' }` (constante). Nunca se mira el tipo del parámetro
  (`CreateAdministratorRequest`) ni su definición, por lo que todos los endpoints C# con
  cuerpo muestran exactamente `{}`.
- El contrato de dominio ya transporta el cuerpo: `SourceEndpoint.body?: RequestBody`
  (`packages/shared/src/index.ts`), el API lo devuelve en `GET /api/projects/:projectId/endpoints`
  y la web (`App.openEndpoint` → `createEmptyRequest({ body: endpoint.body })`) lo copia al
  editor, donde `RequestBuilder` pinta `raw` en la pestaña Body. La interfaz no descarta el
  contenido: el origen del problema está en la generación del `raw` durante el escaneo.
- El escáner no tiene hoy pruebas automáticas de extracción de endpoints; esta spec debe
  cubrir el caso reportado y las reglas de generación con pruebas `[AC-XXX]`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver el JSON real del DTO al abrir un endpoint C# con `[FromBody]` (Priority: P1)

Como persona que usa la vista Proyectos para probar un API C# local, quiero que al abrir un
endpoint POST/PUT/PATCH con `[FromBody]` el editor traiga en Body un JSON con las propiedades
del DTO del parámetro, para enviar la request editando solo los valores en lugar de escribir
toda la estructura a mano.

**Why this priority**: Es el defecto reportado. Mientras el body siga en `{}` la feature no
aporta nada y el caso de la captura (un `CreateAdministratorRequest` con varios campos)
obliga a reconstruir el JSON a mano.

**Independent Test**: Se puede probar por completo creando un proyecto de ejemplo con un
controlador y un DTO en archivos `.cs` distintos, escaneando sus endpoints y comprobando que el
endpoint del controlador trae `body.mode === 'json'` y un `body.raw` que, al parsearlo, es el
objeto JSON con las propiedades del DTO; luego, en la web, abriendo ese endpoint y viendo la
pestaña Body con ese mismo JSON.

**Acceptance Scenarios**:

1. **AC-001** — **Given** un proyecto C# con el controlador `AdministratorController` (`[Route("api/v1/[controller]")]`) y la acción `[HttpPost] CreateAdministrator([FromBody] CreateAdministratorRequest request, CancellationToken cancellationToken)` y un archivo distinto que declara `public class CreateAdministratorRequest { public string Sub { get; set; } = string.Empty; public string Email { get; set; } = string.Empty; public long RoleId { get; set; } }`, **When** se obtienen los endpoints del proyecto, **Then** el endpoint `POST /api/v1/Administrator` (`Administrator.CreateAdministrator`) trae `body.mode: 'json'` y `body.raw` es JSON válido, indentado con 2 espacios y sin salto de línea final, que al parsear equivale a `{ "sub": "", "email": "", "roleId": 0 }` en ese orden.
2. **AC-002** — **Given** acciones C# con el parámetro de cuerpo anotado como `[FromBody]`, `[FromBodyAttribute]`, `[FromBody()]` o `[Microsoft.AspNetCore.Mvc.FromBody]`, con espacios o saltos de línea entre el atributo HTTP, otros atributos (`[Authorize]`, `[ProducesResponseType]`), una firma larga y el parámetro, y con el DTO declarado como `class`, `struct`, `record class` o `record struct` en el mismo archivo, en otro archivo, dentro de un namespace con o sin llaves o como tipo anidado dentro de otra clase, **When** se escanean los endpoints, **Then** todos generan el JSON del DTO; si un DTO está declarado como `partial class` en varios archivos, se combinan las propiedades de todas sus partes.
3. **AC-003** — **Given** un proyecto con ese endpoint en la vista Proyectos, **When** el usuario pulsa el endpoint y abre la pestaña Body, **Then** el editor muestra en modo JSON el mismo `raw` que devolvió el API (con `sub`, `email` y `roleId`), no `{}`; la pestaña activa inicial sigue siendo Params.
4. **AC-004** — **Given** endpoints C# sin `[FromBody]` (por ejemplo `[HttpGet]`, o un `[HttpPost]` cuyos parámetros solo usan `[FromQuery]`/`[FromRoute]`) y endpoints JavaScript/NestJS y archivos `.http`, **When** se escanean, **Then** no se les añade body por esta feature y su forma queda igual que antes (los `.http` conservan su propio body).

---

### User Story 2 - Obtener un JSON fiel a tipos, nombres y anidamientos del DTO (Priority: P2)

Como persona que prueba endpoints con DTOs reales, quiero que el JSON generado use valores y
nombres coherentes con cómo ASP.NET Core recibe y nombra los campos (camelCase, nulables,
colecciones, objetos anidados, records y herencia), para que la request sirva tal cual o con
cambios mínimos.

**Why this priority**: Un JSON con las claves equivocadas o tipos imposibles de enviar
(cadena donde va un número, objeto donde va un arreglo) haría que el usuario rehaga el body a
mano, casi como hoy. Los DTOs reales rara vez son planos.

**Independent Test**: Se puede probar con un conjunto de DTOs de prueba que cubra primitivos,
nulables, colecciones, diccionarios, objetos anidados, ciclos, records posicionales, herencia
y atributos de serialización, comprobando el objeto JSON resultante de cada endpoint.

**Acceptance Scenarios**:

1. **AC-005** — **Given** un DTO con propiedades de tipo `string`, `char`, `Guid`, `DateTime`, `DateTimeOffset`, `DateOnly`, `TimeOnly`, `TimeSpan`, `Uri`, numéricos enteros o decimales (`int`, `long`, `short`, `byte`, `float`, `double`, `decimal`), `bool` y un `enum` declarado en el proyecto, **When** se genera su JSON, **Then** las cadenas y fechas son `""`, los numéricos son `0`, los booleanos son `false` y los enums son `0`; si la propiedad es nulable (`string?`, `int?`, `DateTime?`, `MiEnum?`) el valor es `null`.
2. **AC-006** — **Given** propiedades de tipo array (`T[]`) o colección (`List<T>`, `IList<T>`, `ICollection<T>`, `IEnumerable<T>`, `IReadOnlyList<T>`, `IReadOnlyCollection<T>`, `HashSet<T>`, `ISet<T>`, `Collection<T>`), **When** se genera el JSON, **Then** su valor es `[]`; si son diccionarios (`Dictionary<K,V>`, `IDictionary<K,V>`, `IReadOnlyDictionary<K,V>`, `SortedDictionary<K,V>`) su valor es `{}`; si el propio parámetro `[FromBody]` es una colección o un diccionario, el JSON raíz es `[]` o `{}` respectivamente.
3. **AC-007** — **Given** una propiedad cuyo tipo es otro DTO declarado en el proyecto, **When** se genera el JSON, **Then** se anida como objeto con las propiedades del tipo referenciado; si el tipo se repite en un ciclo (por ejemplo `A` contiene `B` y `B` contiene `A`) o se supera una profundidad de 4 niveles de objetos contando el DTO raíz como nivel 1 (una propiedad DTO que estaría en el nivel 5), esa propiedad vale `null`; un DTO sin propiedades públicas serializables produce `{}`; una propiedad de tipo no resuelto, `object` o `dynamic` vale `null`.
4. **AC-008** — **Given** un DTO con `public string RoleId { get; set; }`, `[JsonPropertyName("full_name")] public string FullName { get; set; }`, `[JsonProperty("mail_alias")] public string MailAlias { get; set; }`, `[JsonIgnore]` o `[JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]` en una propiedad, una propiedad `static`, un campo público y una propiedad de solo lectura (`=>` o solo `get`), **When** se genera el JSON, **Then** las claves son `roleId`, `full_name` y `mail_alias`; las propiedades con `[JsonIgnore]`, la estática, el campo y la de solo lectura no aparecen; una clase derivada incluye primero las propiedades públicas serializables de su clase base declarada en el proyecto y luego las propias, respetando los mismos atributos.
5. **AC-009** — **Given** `public record CreateAdministratorRequest(string Sub, string Email);` (con o sin `class`) o `public record struct ...`, **When** se escanea la acción que lo usa como `[FromBody]`, **Then** el JSON tiene `sub` y `email` con `""`; si el record añade propiedades en el cuerpo, también se incluyen.

---

### User Story 3 - Fallar con elegancia cuando el DTO no se puede resolver (Priority: P3)

Como persona que escanea proyectos C# grandes o incompletos, quiero que la generación del body
nunca rompa el escaneo ni invente propiedades, y que ante la duda se conserve el
comportamiento anterior (`{}`), para seguir viendo todos los endpoints del proyecto.

**Why this priority**: El escáner es heurístico y convive con DTOs de ensamblados externos,
interfaces, genéricos o código a medio escribir. Una excepción o un JSON inventado sería peor
que el `{}` actual.

**Independent Test**: Se puede probar con DTOs no resueltos, duplicados entre namespaces,
comentarios que parecen declaraciones, código C# malformado y DTOs enormes, comprobando que el
escaneo devuelve todos los endpoints, con `{}` donde no se puede resolver, y que el resto de
endpoints no cambia.

**Acceptance Scenarios**:

1. **AC-010** — **Given** un parámetro `[FromBody]` cuyo tipo no está declarado en ningún `.cs` leído del proyecto (ensamblado externo), es `interface`, `abstract`, genérico (abierto o cerrado) o desconocido, **When** se escanea, **Then** el endpoint se devuelve igual con `body: { mode: 'json', raw: '{}' }`, sin errores ni excepciones y con el mismo orden y cantidad de endpoints que antes de la feature.
2. **AC-011** — **Given** dos o más declaraciones del mismo nombre de DTO en namespaces distintos, **When** se resuelve el parámetro de un controlador, **Then** se elige la declaración en el mismo namespace del controlador; si sigue habiendo más de una (o varias en el mismo namespace) se elige la del mismo archivo que el controlador; si la ambigüedad persiste el body es `{}`. Con un tipo calificado (`Models.CreateAdministratorRequest`) se prefiere la declaración cuyo nombre completo coincide.
3. **AC-012** — **Given** un archivo `.cs` con propiedades o atributos dentro de comentarios (`//`, `/* */`), un `[FromBody]` comentado, una clase sin llaves de cierre o código que no compila, **When** se escanea el proyecto, **Then** los comentarios no aportan propiedades ni activan el body, el archivo malformado no lanza excepciones y los demás endpoints del proyecto se devuelven con normalidad.
4. **AC-013** — **Given** un DTO cuyo JSON generado supera 20.000 caracteres, **When** se escanea la acción, **Then** el body vuelve al respaldo `{}`; el escáner mantiene los límites actuales (400 archivos, 300 KB por archivo, profundidad 8, 1.000 endpoints) y no se añaden dependencias nuevas a `package.json`.
5. **AC-014** — **Given** la implementación de esta spec, **When** se revisa la entrega, **Then** existen pruebas `[AC-XXX]` en `apps/api/test/` para AC-001, AC-002 y AC-004 a AC-014 sin red ni proyecto real, y en `apps/web/test/` para AC-003; `rush build`, `rush test` y `rush lint` pasan; `specs/011-csharp-dto-body/spec.md` queda en `Implemented` y `tasks.md` completo; `docs/flujo-implementacion.md` actualizado (estado, catálogo con la fila `011-csharp-dto-body` y tabla de la sección 3.6) y `README.md` menciona el body JSON derivado del DTO en C#; y se ejecutan las tareas posteriores de `docs/flujo-implementacion.md` (sección 3): `cd apps/desktop && rushx build` y `rushx pack-update` antes del commit, con `updates/latest.json` y `updates/files/**` en el mismo commit que la spec; si se entrega como release, versión nueva en `apps/desktop/package.json` e instaladores según la sección 3.4.

---

### Edge Cases

- `[FromBody]` dentro de una lista de atributos del parámetro (`[FromBody, Required]`): se detecta igual.
- Varios parámetros `[FromBody]` en la misma acción (inválido en ASP.NET Core): se usa el primero por orden de firma.
- Parámetro `[FromBody] CreateAdministratorRequest? request` o con tipo calificado (`Models.Dto.CreateAdministratorRequest`): se resuelve por el nombre simple o completo y la nulabilidad del parámetro no cambia el objeto generado.
- DTO genérico cerrado en la firma (`PagedRequest<UserFilter>`) o DTO con propiedades de tipo genérico: no se sustituyen argumentos; el tipo no resuelto vale `null` y si es el DTO raíz el body es `{}`.
- DTO con propiedades inicializadas (`= "x"`, `= 5`) o DataAnnotations (`[Required]`, `[MaxLength]`): los valores generados son los del tipo, no los inicializadores ni validaciones.
- Propiedades con el mismo nombre tras normalizar a camelCase (`URL` y `url`): se emite una sola clave; gana la primera en orden de declaración.
- DTO solo con propiedades ignoradas o no serializables: `{}` (es un JSON válido, no el fallback de error).
- `[FromBody]` en un verbo habitualmente sin cuerpo (por ejemplo `[HttpDelete]` o `[HttpHead]`): se genera el JSON igual que en `POST`, sin casos especiales.
- DTO definido con `namespace X;` (file-scoped) frente a `namespace X { ... }`: ambos se leen.
- Archivo `.cs` del DTO fuera de los límites del escáner (más de 400 archivos, más de 300 KB, profundidad mayor que 8 o carpeta ignorada como `bin`/`obj`/`node_modules`): se comporta como tipo no resuelto (`{}`).
- Nombres de propiedad con acrónimos (`URL`, `IPAddress`): se convierten a camelCase estándar (`url`, `ipAddress`).
- Un endpoint C# con `[FromBody]` cuyo DTO sea `List<T>` o un diccionario en la raíz: el JSON raíz es `[]` o `{}` respectivamente.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Al escanear una acción de controlador C# con atributo `[Http*]` y un parámetro anotado `[FromBody]`, el sistema MUST publicar el endpoint con `body: { mode: 'json', raw }`, donde `raw` es un JSON generado a partir del tipo del parámetro.
- **FR-002**: El sistema MUST resolver el tipo del parámetro contra las declaraciones C# leídas en el mismo escaneo del proyecto (`class`, `record`, `record class`, `record struct`, `struct`), estén en el mismo archivo o en otro, con namespace con llaves o file-scoped, como tipo anidado o como `partial class` repartida en varios archivos (propiedades combinadas).
- **FR-003**: El sistema MUST incluir como propiedades del JSON las propiedades públicas de instancia con `get` y `set`/`init` (más los parámetros de un record posicional) en orden de declaración, y MUST excluir estáticas, campos, propiedades no públicas, propiedades de solo lectura (`get` sin `set`/`init` o `=>`) y las anotadas con `[JsonIgnore]` (con o sin argumentos).
- **FR-004**: El sistema MUST nombrar cada propiedad con el valor de `[JsonPropertyName("…")]` o `[JsonProperty("…")]` si existe; si no, en camelCase estándar de System.Text.Json (por ejemplo `RoleId` → `roleId`, `URL` → `url`), y MUST incluir primero las propiedades de la clase base declarada en el proyecto.
- **FR-005**: El sistema MUST asignar valores por tipo: `""` para `string`, `char`, `Guid`, `DateTime`, `DateTimeOffset`, `DateOnly`, `TimeOnly`, `TimeSpan` y `Uri`; `0` para enteros y decimales; `0` para enums; `false` para `bool`; `null` para tipos nulables (`T?`), `object`, `dynamic` y tipos de propiedad no resueltos; `[]` para arrays y colecciones; `{}` para diccionarios; y objetos anidados con las propiedades del tipo referenciado. Si el propio tipo raíz es una colección o un diccionario, el JSON raíz es `[]` o `{}`.
- **FR-006**: El sistema MUST resolver los objetos anidados recursivamente con un máximo de 4 niveles de objetos contando el DTO raíz como nivel 1, usando `null` en ciclos y en una propiedad DTO que estaría en el nivel 5; un objeto sin propiedades publica `{}`.
- **FR-007**: El sistema MUST detectar `[FromBody]` en cualquier posición de la lista de parámetros y en sus variantes (`[FromBodyAttribute]`, `[FromBody()]`, `[Microsoft.AspNetCore.Mvc.FromBody]`, dentro de una lista `[FromBody, …]`), aunque haya otros atributos, saltos de línea o una firma larga entre el atributo HTTP y el parámetro; si no está, MUST NOT añadir body.
- **FR-008**: El sistema MUST resolver homónimos de forma determinista: primero por nombre completo si el parámetro viene calificado, luego por mismo namespace que el controlador, luego mismo archivo, luego `partial` combinadas; si la ambigüedad persiste o el tipo es externo, interfaz, `abstract` o genérico (abierto o cerrado), MUST usar el respaldo `body: { mode: 'json', raw: '{}' }` sin lanzar errores.
- **FR-009**: El sistema MUST emitir un JSON válido, UTF-8, indentado con 2 espacios y sin salto de línea final; si el texto supera 20.000 caracteres, MUST volver al respaldo `{}`.
- **FR-010**: El sistema MUST ignorar comentarios (`//`, `/* */`) al buscar acciones, parámetros y propiedades, y MUST tolerar archivos C# malformados sin interrumpir el escaneo del resto de archivos y endpoints.
- **FR-011**: El sistema MUST mantener sin cambios el contrato `SourceEndpoint`/`RequestBody` de `@httpmotion/shared`, la forma de `store.json`, las rutas y respuestas del API y los componentes de la web: el editor sigue mostrando `endpoint.body.raw` en la pestaña Body en modo JSON.
- **FR-012**: El sistema MUST mantener los límites y el orden actuales del escáner y MUST NOT añadir dependencias nuevas a los `package.json`.
- **FR-013**: La implementación MUST incluir pruebas automáticas `[AC-XXX]` para cada criterio de aceptación (escaneo en `apps/api/test/` y visualización en `apps/web/test/`) y dejar `rush build`, `rush test` y `rush lint` en verde.
- **FR-014**: Al cerrar la implementación, se MUST actualizar `docs/flujo-implementacion.md` (estado, catálogo, sección 3.6), `README.md` (descripción de la vista Proyectos para C#) y la propia `spec.md` (estado `Implemented`), completar `tasks.md` y ejecutar las tareas posteriores del flujo (`rushx build` y `rushx pack-update` en `apps/desktop` antes del commit, `updates/` incluido en el mismo commit; versión e instaladores si se entrega como release).

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: sin cambios. `SourceEndpoint.body?: RequestBody` con `RequestBody = { mode: BodyMode; raw: string }`; `BodyMode` sigue siendo `'none' | 'json' | 'text' | 'form'`.
- **Semántica**: para endpoints C# con `[FromBody]`, `body.mode` es `'json'` y `body.raw` contiene el JSON del DTO (o `'{}'` como respaldo). `SourceEndpoint` no gana campos: el origen del valor y el motivo del respaldo no se exponen en el contrato.
- **Validation rules**: no aplica validación Zod nueva; el JSON generado cumple las reglas de FR-003 a FR-009 y cualquier `raw` sigue siendo texto libre para el editor.
- **Breaking change**: no. Consumidores existentes (`GET /api/projects/:projectId/endpoints`, `App.openEndpoint`) reciben el mismo tipo con un `raw` más rico.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/projects/:projectId/endpoints` | — | `200 SourceEndpoint[]`; los endpoints C# con `[FromBody]` traen `body: { mode: "json", raw: "<JSON del DTO>" }` | `400 { error: "Proyecto no encontrado." }`; `500 { error }` por fallo de lectura |

- Sin rutas nuevas ni cambios de parámetros. La generación vive en el escáner de `apps/api/src/endpoints.ts` (puede extraerse a un módulo puro sin dependencias, por ejemplo `apps/api/src/csharp-body.ts`, para probarlo de forma aislada).
- Reglas de generación del body (contrato funcional, no de algoritmo):
  - **Entrada**: firma de la acción C# y el conjunto de archivos `.cs` leídos en el escaneo.
  - **Salida**: objeto JSON con las propiedades serializables del tipo del parámetro `[FromBody]`; respaldo `'{}'` si no se puede resolver o supera 20.000 caracteres.
  - **Nombres**: `[JsonPropertyName]`/`[JsonProperty]` si existe; si no camelCase (`Sub`→`sub`, `RoleId`→`roleId`, `URL`→`url`, `IPAddress`→`ipAddress`).
  - **Valores**: `""` (texto, `char`, fechas, horas, `Guid`, `Uri`, `TimeSpan`), `0` (numéricos y enums), `false` (bool), `null` (nulables, `object`, `dynamic`, tipo no resuelto, ciclo o profundidad superada), `[]` (arrays y colecciones), `{}` (diccionarios), objeto anidado (DTO resuelto); si el tipo raíz es colección o diccionario, `[]` o `{}`.
  - **Límites**: profundidad máxima 4 niveles de objetos contando el DTO raíz como nivel 1 (nivel 5 → `null`), JSON máximo 20.000 caracteres (`raw.length > 20_000`); resto de límites del escáner sin cambios.
  - **Determinismo**: mismo proyecto y mismos archivos producen exactamente el mismo `raw`.

#### UI (`apps/web`)

- **Screen/component**: sin componentes nuevos. `App.openEndpoint` (`apps/web/src/App.tsx`) sigue copiando `endpoint.body` al borrador con `createEmptyRequest`, y `RequestBuilder` (`apps/web/src/components/RequestBuilder.tsx`) muestra `draft.body.raw` en el `<textarea>` de la pestaña Body cuando `mode === 'json'`.
- **Props/state**: sin cambios de props ni estado; `draft.body` ya existía.
- **States**: sin cambios (`loading`, `empty` de proyectos, `error`, `success`, `disabled` del envío). El editor muestra el JSON generado en `Body` y mantiene la pestaña inicial `Params` al abrir un endpoint.
- **Interactions**: abrir un endpoint desde Proyectos carga el body en modo `json`; el usuario puede editar el JSON, guardar o enviar como cualquier request. `Ctrl/Cmd + Enter` y el resto de atajos no cambian.
- **Accessibility**: sin cambios; no se añaden ni modifican etiquetas, roles, ni el placeholder/comportamiento del `<textarea class="body-textarea">` del editor.
- **Copy (es)**: sin textos nuevos ni cambios de copy.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: sin cambios. El body del endpoint no se persiste: `SourceEndpoint` se calcula en cada `GET /api/projects/:projectId/endpoints` leyendo los archivos del proyecto.
- **Migration**: no aplica; no hay campos nuevos en `store.json` ni en `Data`.
- **Backward compatibility**: total. Un `store.json` existente sigue funcionando; los endpoints vuelven a derivarse al vuelo y no se guarda ningún JSON generado en disco.

### Key Entities *(include if feature involves data)*

- **DTO de request**: tipo C# (`class`, `struct`, `record`, `record class`, `record struct`) usado como parámetro `[FromBody]` de una acción; aporta el nombre y tipo de cada propiedad.
- **Propiedad serializable**: propiedad pública de instancia del DTO con `get` y `set`/`init` (o parámetro de record posicional), opcionalmente renombrada o excluida por atributos de serialización.
- **Body del endpoint**: `RequestBody` con `mode: 'json'` y `raw` igual al JSON de ejemplo del DTO o al respaldo `{}`.

### Non-Goals *(mandatory)*

- Generar valores realistas, aleatorios, inicializadores de C# o derivados de DataAnnotations; los valores son marcadores deterministas por tipo.
- Resolver DTOs de ensamblados externos, paquetes NuGet, interfaces, clases abstractas o genéricos abiertos (se usa `{}`/`null`).
- Cuerpos de endpoints de minimal APIs (`MapPost`/`MapPut`…), NestJS, Express/Fastify/Hono u otros lenguajes: esta spec se limita a controladores C# con `[FromBody]`.
- Cambiar la interfaz: no se añaden pestañas, avisos, insignias ni acciones nuevas en el editor o en Proyectos.
- Alterar el formato de `store.json`, de `updates/` o el flujo de instaladores; solo aplican las tareas de entrega ya definidas en `docs/flujo-implementacion.md`.
- Resolver `[FromForm]`, `[FromQuery]`, `[FromRoute]`, `[FromHeader]` ni combinar varios parámetros en un objeto.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En el caso reportado (`CreateAdministrator` con `[FromBody] CreateAdministratorRequest`), abrir el endpoint desde Proyectos y ver la pestaña Body muestra un JSON con todas las propiedades públicas del DTO en el 100 % de las aperturas, sin escribir nada a mano.
- **SC-002**: El 100 % de los endpoints C# con `[FromBody]` de los DTOs soportados (casos de AC-001 a AC-009) recibe un JSON que parsea sin error y cuyas claves coinciden con el contrato de nombres.
- **SC-003**: El 100 % de los casos no resolubles (AC-010 a AC-013) devuelve `{}` o `null` según el contrato sin lanzar errores y sin reducir la cantidad de endpoints encontrados.
- **SC-004**: El escaneo de un proyecto de 400 archivos se mantiene dentro de los límites actuales y no incorpora dependencias nuevas (0 paquetes añadidos).
- **SC-005**: La entrega sigue `docs/flujo-implementacion.md`: 3 puertas de calidad en verde (`rush build`, `rush test`, `rush lint`), pruebas `[AC-XXX]` para los 14 criterios y `updates/` regenerado en el commit de la spec.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] genera el JSON del DTO del parametro FromBody` |
| FR-002 | AC-002, AC-009 | `[AC-002] resuelve DTO en otros archivos namespaces y partial`; `[AC-009] incluye parametros posicionales de records` |
| FR-003 | AC-008, AC-009 | `[AC-008] respeta atributos nombres y herencia`; `[AC-009] incluye parametros posicionales de records` |
| FR-004 | AC-008, AC-009 | `[AC-008] respeta atributos nombres y herencia`; `[AC-009] incluye parametros posicionales de records` |
| FR-005 | AC-005, AC-006, AC-007 | `[AC-005] asigna marcadores por tipo primitivo y nulable`; `[AC-006] devuelve listas vacias y diccionarios vacios`; `[AC-007] anida DTO y corta ciclos y profundidad` |
| FR-006 | AC-007 | `[AC-007] anida DTO y corta ciclos y profundidad` |
| FR-007 | AC-002, AC-004 | `[AC-002] resuelve DTO en otros archivos namespaces y partial`; `[AC-004] no anade body sin FromBody` |
| FR-008 | AC-010, AC-011 | `[AC-010] usa respaldo {} para DTO no resoluble`; `[AC-011] prefiere el DTO del namespace del controlador` |
| FR-009 | AC-001, AC-013 | `[AC-001] genera el JSON del DTO del parametro FromBody`; `[AC-013] respeta el limite de 20000 caracteres y los limites del escaner` |
| FR-010 | AC-012 | `[AC-012] ignora comentarios y tolera C# malformado` |
| FR-011 | AC-003 | `[AC-003] muestra el JSON del DTO al abrir el endpoint` |
| FR-012 | AC-013 | `[AC-013] respeta el limite de 20000 caracteres y los limites del escaner` |
| FR-013 | AC-014 | `[AC-014] pruebas y contratos actualizados` |
| FR-014 | AC-014 | `[AC-014] pruebas y contratos actualizados` |

## Assumptions

- Los proyectos C# apuntados siguen los valores por defecto de ASP.NET Core con `System.Text.Json` (nombres camelCase, enums numéricos). Si un proyecto configura otra política de nombres o `JsonStringEnumConverter`, el JSON generado puede no coincidir en nombres/valores; ajustarlo queda fuera de esta spec.
- Los DTOs de request viven en archivos `.cs` del mismo proyecto/árbol escaneado. Los tipos de ensamblados externos, interfaces o genéricos abiertos caen al respaldo `{}` (o `null` en propiedades), que es el comportamiento actual para todo endpoint.
- El valor `0` para enums asume la serialización numérica por defecto de `System.Text.Json`.
- El usuario espera un JSON de ejemplo editable con marcadores por tipo, no datos inventados a partir del nombre de la propiedad ni valores de negocio.
- `[JsonProperty]` y `[JsonPropertyName]` son las únicas anotaciones de nombre que se respetan, y `[JsonIgnore]` la única de exclusión; el resto de atributos se ignoran.
- El escaneo de endpoints se ejecuta bajo demanda en cada petición de la vista Proyectos y no se cachea; generar el JSON de los DTOs dentro de los límites actuales (400 archivos, 300 KB, profundidad 8) no requiere caché nueva.
- Se puede exportar la lógica de generación como función pura en el API para probarla sin levantar el servidor, siguiendo el patrón de otras pruebas del repositorio.
- La entrega sigue `docs/flujo-implementacion.md`: `updates/` es la vía de actualización de la app (spec 006) y los instaladores se generan solo en la plataforma correspondiente (spec 008); la versión en `apps/desktop/package.json` (hoy `0.2.0`) se sube si esta spec se entrega como release nueva.
