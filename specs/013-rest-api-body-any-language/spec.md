# Feature Specification: Body de endpoints REST en cualquier lenguaje (NestJS y otros)

**Feature Branch**: `main`

**Created**: 2026-12-21

**Status**: Implemented

**Input**: User description: "Revisa el flujo de Proyectos: cuando se ingresa a un proyecto en C# y se accede a un HTTP POST me muestra el body, sin embargo, cuando ingreso a un proyecto en TypeScript con NestJS no me muestra nada; debería mostrarme en cualquier lenguaje de programación mientras sea una API REST."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- El flujo de Proyectos es: `ProjectsView` pide `GET /api/projects/:projectId/endpoints`,
  el API ejecuta `scanEndpoints` (`apps/api/src/endpoints.ts`), la web agrupa los
  `SourceEndpoint` por archivo y `App.openEndpoint` copia `method`, `path`, `headers` y
  `body` al editor con `createEmptyRequest`.
- En C#, `parseCSharp` detecta controladores con `[Http*]` y, si encuentra `[FromBody]`,
  genera el JSON del DTO con `apps/api/src/csharp-body.ts` (spec 011). Ese es el único
  camino que hoy rellena un body.
- En TypeScript/JavaScript, `parseJavaScript` detecta rutas de Express/Fastify/Hono/Koa y
  decoradores de NestJS (`@Controller`, `@Get`, `@Post`, …), pero nunca publica `headers` ni
  `body`: el endpoint NestJS llega al editor sin cuerpo aunque el controlador tenga
  `@Body() dto: CreateUserDto`.
- El escáner solo lee `.cs`, `.ts`, `.js`, `.mjs` y `.cjs` (`SOURCE_EXTENSIONS`), aunque la
  detección de stack (`apps/api/src/detect.ts`) reconoce proyectos Python, Java/Kotlin, Go,
  Rust, PHP, Ruby, Elixir y Dart. Los endpoints de esos lenguajes no aparecen o aparecen sin
  body.
- La spec 011 limitó el body a controladores C# con `[FromBody]` y dejó fuera NestJS,
  Express/Fastify/Hono y otros lenguajes. Esta spec extiende el contrato a cualquier API REST
  escaneada y mantiene sin cambios el comportamiento C#, los archivos `.http` y el editor.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ver el body de un POST/PUT/PATCH de NestJS al abrir el endpoint (Priority: P1)

Como persona que usa Proyectos para probar una API NestJS local, quiero que al abrir un
endpoint con `@Body()` el editor traiga en la pestaña Body un JSON con las propiedades del DTO
o tipo declarado, para enviar la request editando solo los valores en lugar de escribir todo
el cuerpo a mano.

**Why priority**: Es el defecto reportado. Hoy un POST de NestJS no muestra ningún body y la
persona tiene que reconstruirlo aunque el controlador declare el DTO en TypeScript.

**Independent Test**: Se puede probar por completo con un proyecto NestJS temporal con un
controlador y un DTO en archivos distintos, escaneando sus endpoints y comprobando que el
endpoint trae `body.mode === 'json'` y el JSON esperado; luego en la web, abriendo el
endpoint y viendo el mismo contenido en la pestaña Body.

**Acceptance Scenarios**:

1. **AC-001** — **Given** un proyecto NestJS con `@Controller('users')`, `@Post() create(@Body() dto: CreateUserDto)` en `users.controller.ts` y `CreateUserDto` en `create-user.dto.ts` con `@IsString() @IsNotEmpty() name!: string`, `@IsEmail() email!: string`, `@IsInt() @Min(1) age!: number`, `@IsBoolean() active!: boolean`, `@IsOptional() @IsString() phone?: string` y `@IsArray() @IsString({ each: true }) roles!: string[]`, **When** se obtienen los endpoints del proyecto, **Then** aparece `POST /users` (`UsersController.create`, framework `NestJS`) con `body.mode: 'json'` y `body.raw` igual a JSON válido, indentado con 2 espacios y sin salto de línea final, que al parsear equivale a `{ "name": "", "email": "", "age": 0, "active": false, "phone": "", "roles": [] }` en el orden declarado.
2. **AC-002** — **Given** controladores NestJS con DTOs declarados como `class`, `interface`, `type` o tipo literal de objeto; DTOs importados con rutas relativas desde otro archivo o carpeta; propiedades anidadas con `@ValidateNested()` y `@Type(() => AddressDto)`, arreglos de DTOs con `@ValidateNested({ each: true })`, `Date`, `string`, `number`, `boolean`, enums numéricos y de texto, uniones con `null` (`string | null`), campos con inicializador, decoradores `class-validator` (`@IsInt`, `@IsNumber`, `@IsBoolean`, `@IsDateString`, `@IsEmail`, `@IsUrl`, `@IsUUID`, `@IsEnum`, `@IsObject`, `@IsArray`) y `class-transformer`/Swagger (`@Expose({ name: 'full_name' })`, `@Exclude()`, `@ApiProperty({ example: 'x' })`, `@ApiProperty({ default: 5 })`), **When** se escanean, **Then** todos generan un JSON determinista con las claves declaradas o renombradas, los ejemplos/valores por defecto literales cuando existen, los objetos anidados y arreglos vacíos correspondientes, las propiedades `@Exclude` omitidas y los tipos `Date`/texto como `""`, números como `0`, booleanos como `false`, enums numéricos como `0` y enums de texto con su primer valor.
3. **AC-003** — **Given** DTOs NestJS de `@nestjs/mapped-types` (`PartialType`, `PickType`, `OmitType`, `IntersectionType`) o genéricos cerrados (`PagedResult<UserDto>`), **When** se resuelven desde `@Body()`, **Then** se combinan o sustituyen las propiedades del tipo base en el orden declarado; si un tipo es `PartialType`, todas sus propiedades se mantienen con el marcador de su tipo; si el tipo no se puede resolver (paquete externo, genérico abierto, `any`, `unknown` o `@Body()` sin tipo), **Then** el endpoint conserva `body: { mode: 'json', raw: '{}' }` y no se pierde ni se duplica el endpoint.

---

### User Story 2 - Mostrar el body en cualquier API REST, no solo en NestJS o C# (Priority: P1)

Como persona que prueba APIs locales de distintos lenguajes y frameworks, quiero que Proyectos
detecte los endpoints y genere el body JSON de ejemplo para cada framework REST común, con las
mismas reglas y sin depender del lenguaje, para usar el mismo flujo con NestJS, Express,
FastAPI, Spring, Laravel, Rails, Go, Rust, Phoenix o cualquier API REST reconocible.

**Why priority**: Es el requisito central del reporte: hoy el body solo funciona en C# y en
NestJS/TypeScript no aparece nada; limitarlo a un lenguaje deja el flujo incompleto para el
resto de proyectos.

**Independent Test**: Se pueden escanear proyectos temporales pequeños, uno por framework y
lenguaje, y comprobar que todos devuelven los endpoints esperados con un `body` JSON válido y
determinista; en la web, abrir cualquiera de ellos y ver el body en el editor.

**Acceptance Scenarios**:

1. **AC-004** — **Given** un proyecto Fastify con `fastify.post('/users', { schema: { body: { type: 'object', properties: { name: { type: 'string' }, age: { type: 'integer' }, tags: { type: 'array', items: { type: 'string' } }, address: { type: 'object', properties: { city: { type: 'string' } } } }, required: ['name'] } } }, handler)`, **When** se escanea, **Then** el endpoint `POST /users` trae `body.raw` con `{ "name": "", "age": 0, "tags": [], "address": { "city": "" } }`; Given Express, Hono o Koa con un esquema Zod/Joi/Yup o un tipado TypeScript del cuerpo (`Request<{}, {}, CreateUserDto>` o `req.body as CreateUserDto`), **Then** el body se deriva del esquema o tipo; si el handler usa `req.body`/`c.req.json()` sin esquema ni tipo resoluble, **Then** el endpoint trae `body: { mode: 'json', raw: '{}' }`.
2. **AC-005** — **Given** endpoints C# existentes de la spec 011 (controladores `[Http*]` con `[FromBody]`), **When** se escanean, **Then** conservan exactamente su ruta, verbo, nombre, framework, headers y body JSON; además, las minimal APIs `app.MapPost`, `MapPut`, `MapPatch` y `MapDelete` con un parámetro DTO (`(CreateUserDto dto) => …` o `[FromBody]`) generan el body del DTO con las mismas reglas y respaldo `{}`, y las que solo usan parámetros de ruta/query no reciben body.
3. **AC-006** — **Given** un proyecto Python con FastAPI (`@app.post('/users')` o `@router.post`, parámetro `payload: CreateUser` con `BaseModel`, `Field(default=..., example=...)`, `Optional`, `List`, modelos anidados, alias) y rutas Flask (`@app.post('/users')` con `request.get_json()`/`request.json`) o Django REST Framework (`Serializer` con campos declarados), **When** se escanean, **Then** FastAPI genera el JSON del `BaseModel`; Flask/Django REST generan el JSON del esquema declarado si existe o `{}` si solo consumen el cuerpo; los endpoints con verbo GET/HEAD sin cuerpo declarado no reciben body.
4. **AC-007** — **Given** proyectos Java o Kotlin con Spring (`@PostMapping`/`@PutMapping`/`@PatchMapping` + `@RequestBody` sobre una clase, record o data class, con anotaciones de validación y `@JsonProperty`) y proyectos Go con Gin, Echo o Fiber (`ShouldBindJSON`, `c.Bind`, `c.BodyParser` sobre un struct con etiquetas `json:"name"`), **When** se escanean, **Then** el endpoint generado trae el JSON con los campos de la clase/struct, respetando nombres de `@JsonProperty` o etiquetas `json`, marcadores por tipo y `{}` cuando el tipo no está en el proyecto.
5. **AC-008** — **Given** proyectos PHP con Laravel (`FormRequest` con `rules()` o `$request->validate([...])`), Ruby con Rails (`params.require(:user).permit(:name, :age)` en el controlador), Rust con Axum o Actix (`Json<CreateUser>` sobre un struct con `serde`/`rename`) y Elixir con Phoenix (`def create(conn, %{...})` con esquema/cambios), **When** se escanean, **Then** cada framework devuelve sus endpoints POST/PUT/PATCH con un body JSON derivado del esquema, reglas o struct, o `{}` si solo se reconoce que consume un cuerpo; los endpoints sin cuerpo no lo reciben.
6. **AC-009** — **Given** un proyecto de un lenguaje o framework REST fuera de la matriz de AC-004 a AC-008 (por ejemplo Dart o un framework propio con rutas `METHOD /ruta` y acceso a cuerpo JSON) o un endpoint NestJS/Express con `@Body()`, `req.body` o `c.req.json()` sin DTO resoluble, **When** se escanean sus archivos, **Then** se listan los endpoints reconocibles y, si el endpoint consume un cuerpo, se publica `body: { mode: 'json', raw: '{}' }` (nunca se omite el endpoint ni se lanza una excepción); si no hay señal de cuerpo, `body` queda ausente.

---

### User Story 3 - Flujo coherente en Proyectos, editor y límites del escáner (Priority: P2)

Como persona que revisa distintos proyectos en Proyectos, quiero que el body generado para
cualquier lenguaje llegue igual al editor y que el escaneo siga siendo rápido, acotado y
tolerante a fallos, para no perder endpoints ni romper la app al analizar proyectos grandes,
incompletos o con comentarios.

**Why priority**: El valor se pierde si el endpoint aparece pero el body no se copia al
editor, si un archivo roto tumba el escaneo o si un proyecto grande deja de responder. El
enlace entre el escáner y la UI ya existe; esta historia garantiza que se respete para todos
los lenguajes.

**Independent Test**: Se puede probar con un proyecto NestJS abierto desde la web (botón del
proyecto → endpoint → pestaña Body), con archivos con comentarios/strings que simulan rutas y
DTOs, con código malformado, con un DTO que supera los 20.000 caracteres y con un proyecto en
el límite de archivos/profundidad; se comprueba el body en el editor y que el resto de
endpoints se conserva.

**Acceptance Scenarios**:

1. **AC-010** — **Given** un proyecto NestJS en la vista Proyectos, **When** el usuario pulsa un endpoint `POST` con `@Body() dto: CreateUserDto` y abre la pestaña Body, **Then** el editor muestra en modo `JSON` el mismo `raw` que devolvió `GET /api/projects/:projectId/endpoints`, la pestaña inicial sigue siendo Params y no se añaden componentes ni textos nuevos; el contrato `SourceEndpoint`/`RequestBody` no cambia.
2. **AC-011** — **Given** cualquier endpoint con body de cualquier lenguaje/framework soportado, **When** se genera el JSON, **Then** se aplican las mismas reglas en todos: indentación de 2 espacios, sin salto de línea final, JSON UTF-8 válido, `""` para cadenas, fechas, horas, UUID y URLs, `0` para números y enums numéricos, `false` para booleanos, `[]` para arreglos, `{}` para diccionarios/objetos vacíos, objeto anidado para tipos resueltos, `null` para `null` explícito/union con `null`, ciclos, tipos no resueltos y nivel 5 de anidamiento (máximo 4 niveles contando la raíz como nivel 1); las propiedades opcionales conservan el marcador de su tipo y los nombres siguen la convención declarada/renombrada del framework; la misma entrada produce exactamente la misma salida.
3. **AC-012** — **Given** archivos con rutas, parámetros `@Body`, propiedades o esquemas dentro de comentarios (`//`, `/* */`, `#`, `<!-- -->`, etc.) o dentro de strings, un archivo malformado, un archivo de más de 300 KB, una carpeta ignorada (`node_modules`, `dist`, `bin`, `obj`, `vendor`, `target`, `build`, …), más de 400 archivos o una profundidad mayor que 8, **When** se escanea el proyecto, **Then** los comentarios/strings no generan endpoints ni propiedades, el archivo malformado no lanza excepciones y no interrumpe el resto, se respetan `MAX_FILES` 400, `MAX_FILE_BYTES` 300.000, `MAX_DEPTH` 8 y `MAX_ENDPOINTS` 1000, un body que supera 20.000 caracteres vuelve a `{}` y no se añaden dependencias nuevas a ningún `package.json` ni se hace ninguna petición de red.
4. **AC-013** — **Given** la implementación de esta spec, **When** se revisa la entrega, **Then** existen pruebas automáticas `[AC-XXX]` en `apps/api/test/` para AC-001 a AC-009 y AC-011 a AC-012 sin red ni proyectos reales, y en `apps/web/test/` para AC-010; `rush build`, `rush test` y `rush lint` pasan; se actualizan `README.md`, `docs/flujo-implementacion.md` (catálogo y tabla de la sección 3.6), `specs/013-rest-api-body-any-language/spec.md` (estado `Implemented`) y `tasks.md`; se ejecutan las tareas posteriores del flujo (`rushx build` y `rushx pack-update` en `apps/desktop` antes del commit, con `updates/` en el mismo commit) y, si se entrega como release, se sube la versión en `apps/desktop/package.json` (mayor que la publicada) antes de regenerar `updates/` y se siguen los pasos de instaladores de `docs/flujo-implementacion.md`.

---

### Edge Cases

- DTO NestJS declarado como clase con propiedades `readonly`, `constructor` con `public` parameters o inicializadores; se incluyen las propiedades de instancia declaradas y los parámetros públicos del constructor.
- Decoradores y tipos en varias líneas, con imports `import type`, alias de módulo o `index.ts` barrel: se resuelven declaraciones del mismo proyecto dentro de los límites; si no, `{}`/`null` sin fallar.
- DTO con propiedades con el mismo nombre tras serializar o renombrar: se emite una sola clave y gana la primera en orden de declaración.
- Contratos circulares (`A` contiene `B` y `B` contiene `A`) y estructuras muy profundas: se corta con `null` en el ciclo y en el nivel 5, sin desbordar la pila.
- Tipos `any`, `unknown`, `object`, genéricos abiertos, interfaces sin propiedades, tipos externos de `node_modules` o paquetes de terceros: `null` en la propiedad o `{}` si es el tipo raíz; nunca se inventan propiedades.
- Endpoints que reciben un cuerpo primitivo o un arreglo en la raíz (FastAPI `Body(...)`, Fastify `schema.body` tipo `array`, NestJS `@Body() items: ItemDto[]`): el JSON raíz es `[]` para arreglos y `{}`/valor marcador para primitivos cuando el framework lo permita.
- Endpoints con verbo GET/HEAD o con parámetros solo de ruta/query: no reciben body añadido por esta spec.
- Endpoints con `@Res()`, streaming, descargas o cuerpo `multipart/form-data`/`application/x-www-form-urlencoded`: si hay esquema JSON se muestra; si no, `body` ausente o `{}` según la detección, sin romper el listado.
- Archivos de test (`*.spec.ts`, `*.test.ts`, `*.test.cs`, etc.), `*.d.ts`, código generado y carpetas ignoradas: no aportan endpoints ni DTOs.
- Un proyecto con dos DTOs homónimos en archivos/módulos distintos: se prefiere el importado explícitamente por el controlador, luego el del mismo archivo/carpeta, luego el orden alfabético determinista; si persiste la ambigüedad, `{}`.
- Comentarios de documentación NestJS/Swagger dentro de un DTO (`/** ... */`) no cuentan como propiedades; los ejemplos literales de `@ApiProperty`/`Field` solo se usan si son constantes simples.
- El cuerpo generado supera 20.000 caracteres o el archivo/DTO está fuera de los límites del escáner: respaldo `{}` sin afectar a los demás endpoints.
- Los archivos `.http`, `.rest` y `.https` conservan su propio body exactamente como hoy.
- Un proyecto que no se reconoce como API REST (frontend, librería, script) no debe inventar endpoints ni bodies falsos.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El escáner de Proyectos MUST detectar endpoints REST y generar el body JSON de ejemplo en **cualquier lenguaje de programación** soportado por la detección de proyectos (al menos TypeScript/JavaScript, C#, Python, Java/Kotlin, Go, PHP, Ruby, Rust y Elixir; los lenguajes sin adaptador usan el respaldo genérico), mediante adaptadores por lenguaje/framework con una salida común `SourceEndpoint`.
- **FR-002**: Para NestJS, el sistema MUST detectar `@Controller`, `@Get`/`@Post`/`@Put`/`@Patch`/`@Delete`/`@Head`/`@Options` y el parámetro `@Body()` de la acción, resolver su tipo contra clases, interfaces, alias de tipo, tipos literales, mapped types (`PartialType`, `PickType`, `OmitType`, `IntersectionType`) y genéricos cerrados declarados en el proyecto (mismo archivo o importados con rutas relativas) y publicar `body: { mode: 'json', raw }`.
- **FR-003**: Para TypeScript/JavaScript no NestJS, el sistema MUST detectar rutas de Express, Fastify, Hono y Koa y obtener el body del esquema JSON de Fastify, del esquema Zod/Joi/Yup o del tipo TypeScript del cuerpo; si solo se detecta consumo de `req.body`/`c.req.json()` sin esquema ni tipo, MUST publicar `body: { mode: 'json', raw: '{}' }`.
- **FR-004**: El sistema MUST mantener sin cambios el comportamiento C# de la spec 011 y MUST ampliar las minimal APIs ASP.NET Core (`MapPost`/`MapPut`/`MapPatch`/`MapDelete`) para generar el body del parámetro DTO o `[FromBody]`, con `{}` como respaldo.
- **FR-005**: El sistema MUST detectar endpoints y body en al menos los frameworks REST de Python (FastAPI con `BaseModel`, Flask y Django REST), Java/Kotlin (Spring `@RequestBody`, JAX-RS), Go (Gin/Echo/Fiber con binding a struct), PHP (Laravel `FormRequest`/`validate`), Ruby (Rails `params.permit`), Rust (Axum/Actix `Json<T>` con `serde`) y Elixir (Phoenix con esquema/campos), usando las declaraciones, reglas, etiquetas o esquemas del proyecto.
- **FR-006**: Cualquier framework o lenguaje REST no cubierto por un adaptador específico MUST usar un respaldo genérico: detectar rutas por patrones comunes del lenguaje y, si reconoce consumo de cuerpo JSON, publicar `body: { mode: 'json', raw: '{}' }`; MUST NOT lanzar excepciones ni inventar endpoints o propiedades sin evidencia.
- **FR-007**: El sistema MUST aplicar a todos los lenguajes una generación de body común y determinista: JSON UTF-8 válido indentado con 2 espacios y sin salto de línea final; `""` para texto, fechas, horas, UUID y URLs; `0` para números y enums numéricos; `false` para booleanos; `[]` para arreglos; `{}` para diccionarios/objetos vacíos; objeto anidado para tipos resueltos; `null` para `null` explícito, unión con `null`, ciclos, tipos no resueltos y nivel 5; enums de texto con su primer valor; propiedades opcionales con el marcador de su tipo; profundidad máxima 4 niveles contando la raíz como nivel 1; máximo 20.000 caracteres (`> 20_000` → `{}`).
- **FR-008**: El sistema MUST respetar los nombres y metadatos declarados en cada lenguaje/framework: nombres de propiedad declarados en NestJS/TypeScript, `@Expose({ name })`/`@Exclude`, `@ApiProperty`/`Field`/`@JsonProperty`/etiquetas `serde`/`json`/alias Pydantic/rules de Laravel; MUST usar ejemplos o valores por defecto literales cuando existan y MUST omitir propiedades excluidas, estáticas, privadas o no serializables; MUST resolver homónimos de forma determinista (import/archivo/módulo/namespace y luego orden estable) y caer a `{}`/`null` ante ambigüedad.
- **FR-009**: El sistema MUST publicar `body` solo cuando el endpoint acepta o consume un cuerpo (por ejemplo `@Body()`, `[FromBody]`, `@RequestBody`, `Json<T>`, `req.body`, `request.get_json()`, `schema.body`, binding de struct/FormRequest); si no hay señal de cuerpo, `body` MUST quedar ausente; si hay señal pero el tipo no se puede resolver, MUST publicar `{}` en lugar de omitirlo.
- **FR-010**: El escáner MUST leer los archivos fuente de los lenguajes soportados dentro de los límites actuales (`MAX_FILES` 400, `MAX_FILE_BYTES` 300.000, `MAX_DEPTH` 8, `MAX_ENDPOINTS` 1000), ignorar carpetas y archivos de test/generados, ignorar comentarios y strings al buscar rutas/DTOs/propiedades, y tolerar archivos malformados sin interrumpir el resto del escaneo; MUST NOT añadir dependencias nuevas a ningún `package.json` ni hacer peticiones de red.
- **FR-011**: El sistema MUST mantener sin cambios el contrato de dominio `SourceEndpoint`/`RequestBody`, la forma de `store.json`, las rutas y respuestas del API, y los componentes de la web; `App.openEndpoint` sigue copiando `endpoint.body` al editor y `RequestBuilder` sigue mostrando `draft.body.raw` en la pestaña Body.
- **FR-012**: La implementación MUST incluir pruebas automáticas `[AC-XXX]` para cada criterio de aceptación (escaneo en `apps/api/test/` y flujo visual en `apps/web/test/`), dejar `rush build`, `rush test` y `rush lint` en verde, actualizar `README.md`, `docs/flujo-implementacion.md` (estado, catálogo y sección 3.6), la propia `spec.md` y `tasks.md`, y ejecutar las tareas posteriores de `docs/flujo-implementacion.md` (`rushx build` y `rushx pack-update` en `apps/desktop` antes del commit, con `updates/` en el mismo commit; versión nueva en `apps/desktop/package.json` e instaladores si se entrega como release).

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: sin cambios. `SourceEndpoint` mantiene `body?: RequestBody` con `RequestBody = { mode: BodyMode; raw: string }` y `BodyMode` sigue siendo `'none' | 'json' | 'text' | 'form'`.
- **Semántica**: `body.mode` es `'json'` para los cuerpos generados por esta spec y `body.raw` contiene el JSON de ejemplo o `'{}'`. `framework` identifica el framework detectado (`NestJS`, `Express`, `Fastify`, `Hono`, `Koa`, `ASP.NET Core`, `FastAPI`, `Flask`, `Django REST`, `Spring`, `Gin`, `Echo`, `Fiber`, `Laravel`, `Rails`, `Axum`, `Actix`, `Phoenix`, `REST` genérico) sin añadir campos nuevos a `SourceEndpoint`.
- **Validation rules**: no aplica validación Zod nueva; el JSON generado cumple FR-007 y cualquier `raw` sigue siendo texto libre para el editor.
- **Breaking change**: no. Consumidores de `GET /api/projects/:projectId/endpoints` y `App.openEndpoint` reciben el mismo tipo con `body` más completo para más lenguajes.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/projects/:projectId/endpoints` | — | `200 SourceEndpoint[]`; los endpoints REST con cuerpo reconocido traen `body: { mode: "json", raw: "<JSON>" }`, también en NestJS y otros lenguajes | `400 { error: "Proyecto no encontrado." }`; `500 { error }` por fallo de lectura |

- Sin rutas nuevas ni cambios de parámetros. La detección y generación viven en el escáner de `apps/api/src/endpoints.ts` y módulos puros sin dependencias externas (por ejemplo `apps/api/src/csharp-body.ts` y nuevos módulos para TypeScript/JavaScript y el resto de lenguajes), para probarlos de forma aislada.
- Reglas del escáner por framework (contrato funcional):
  - **NestJS**: decoradores `@Controller` + `@Get`/`@Post`/`@Put`/`@Patch`/`@Delete`/`@Head`/`@Options`, parámetro `@Body()`, resolución de tipos TS/JS y DTOs, mapped types y validadores; body ausente si no hay `@Body()`; `{}` si el tipo no se resuelve.
  - **Express/Fastify/Hono/Koa**: rutas `.get/.post/...`; esquema JSON de Fastify o Zod/Joi/Yup o tipo TS del cuerpo; `{}` si solo hay acceso a `req.body`.
  - **ASP.NET Core**: comportamiento de la spec 011 + minimal APIs con parámetro DTO/`[FromBody]`.
  - **Python/Java/Kotlin/Go/PHP/Ruby/Rust/Elixir**: rutas y parámetros de cuerpo propios de cada framework, derivando del modelo/serializer/struct/reglas del proyecto.
  - **Genérico**: patrones de ruta y consumo de cuerpo; `{}` sin esquema.
  - **Común**: formato, marcadores, nombres, límites y respaldos de FR-007 a FR-010.

#### UI (`apps/web`)

- **Screen/component**: sin componentes nuevos. `ProjectsView` sigue listando los endpoints devueltos por el API; `App.openEndpoint` sigue copiando `endpoint.body` al borrador; `RequestBuilder` sigue mostrando `draft.body.raw` en la pestaña Body.
- **Props/state**: sin cambios de props ni estado.
- **States**: sin cambios (`loading`, `empty`, `error`, `success`, `disabled`). Al abrir un endpoint NestJS o de otro lenguaje con body, la pestaña Body muestra el JSON y la pestaña inicial sigue siendo `Params`.
- **Interactions**: abrir un endpoint desde Proyectos carga método, URL, headers y body como hasta hoy; no se añaden acciones ni confirmaciones.
- **Accessibility**: sin cambios; no se modifican etiquetas, roles ni atajos.
- **Copy (es)**: sin textos nuevos ni cambios de copy.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: sin cambios. Los endpoints y sus bodies se calculan al vuelo en cada `GET /api/projects/:projectId/endpoints`; no se guarda ningún body generado en disco.
- **Migration**: no aplica; un `store.json` existente sigue funcionando.
- **Backward compatibility**: total; no se escribe nada nuevo ni se altera la forma de `Project` o `ProjectSummary`.

### Key Entities *(include if feature involves data)*

- **Adaptador de lenguaje/framework**: módulo del escáner que reconoce rutas HTTP y parámetros de cuerpo de un lenguaje/framework y los convierte en `SourceEndpoint` con el cuerpo resuelto o su respaldo.
- **DTO/Modelo de cuerpo**: declaración del proyecto (clase, interface, type, record, struct, `BaseModel`, serializer, FormRequest, data class, etc.) que describe las propiedades del cuerpo.
- **Campo de cuerpo**: propiedad o regla con nombre, tipo, si es opcional/nulable/excluida, alias o ejemplo literal.
- **Body del endpoint**: `RequestBody` con `mode: 'json'` y `raw` igual al JSON de ejemplo o `'{}'`.
- **Respuesta de escaneo**: `SourceEndpoint[]` ordenada por archivo, línea, ruta y nombre, con `framework` y `body` opcional.

### Non-Goals *(mandatory)*

- Obtener OpenAPI/Swagger, GraphQL, documentación remota o consultar el servidor en ejecución; el escaneo es estático y local.
- Ejecutar el proyecto, compilar TypeScript/Java/Go/Rust, resolver tipos de `node_modules`, ensamblados externos, paquetes NuGet o genéricos abiertos; esos casos usan `{}`/`null`.
- Analizar GraphQL, gRPC, WebSockets, SOAP o protocolos que no sean REST HTTP.
- Inferir todos los cuerpos dinámicos construidos en tiempo de ejecución (variables, spreads, `Object.assign`, consultas a base de datos); si no hay esquema o tipo, se usa `{}`.
- Cambiar la interfaz de usuario, añadir avisos/pestañas/insignias o cambiar el inicio en la pestaña Params.
- Extraer headers de autenticación o parámetros de consulta nuevos fuera del comportamiento ya existente; el foco es la detección de endpoints y el body JSON.
- Generar valores realistas, aleatorios o secretos; solo marcadores deterministas y ejemplos/valores por defecto literales del código.
- Alterar `store.json`, el formato de `updates/` o el flujo de instaladores más allá de las tareas normales de entrega de `docs/flujo-implementacion.md`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En el caso reportado (proyecto NestJS con `@Post()` y `@Body() dto: CreateUserDto`), abrir el endpoint desde Proyectos y ver la pestaña Body muestra el JSON del DTO en el 100 % de las aperturas, sin escribir propiedades a mano.
- **SC-002**: El 100 % de los frameworks de AC-004 a AC-009 genera endpoints con `body` JSON válido y determinista para los esquemas de ejemplo, y no omite el endpoint cuando el tipo no se puede resolver (publica `{}`).
- **SC-003**: El 100 % de los casos no resolubles, comentarios, código malformado y límites de AC-005 y AC-011 a AC-012 mantiene el número y orden de endpoints existentes sin lanzar excepciones y sin añadir dependencias.
- **SC-004**: El escaneo de un proyecto de hasta 400 archivos se mantiene dentro de los límites actuales (400 archivos, 300 KB por archivo, profundidad 8, 1.000 endpoints) y no hace peticiones de red.
- **SC-005**: La entrega sigue `docs/flujo-implementacion.md`: `rush build`, `rush test` y `rush lint` en verde, pruebas `[AC-XXX]` para los 13 criterios, documentación actualizada y `updates/` regenerado con una versión nueva en el commit de la spec.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001, AC-004 a AC-009 | `[AC-001] genera el body JSON de un DTO NestJS`; `[AC-006] FastAPI y Python`; `[AC-009] respaldo generico para frameworks no listados` |
| FR-002 | AC-001, AC-002, AC-003 | `[AC-002] resuelve DTOs anidados mapped types y aliases`; `[AC-003] combina mapped types y usa respaldo {}` |
| FR-003 | AC-004 | `[AC-004] Express Fastify Hono y Koa` |
| FR-004 | AC-005 | `[AC-005] conserva C# y cubre minimal APIs` |
| FR-005 | AC-006, AC-007, AC-008 | `[AC-006] FastAPI y Python`; `[AC-007] Spring y Go`; `[AC-008] Laravel Rails Axum y Phoenix` |
| FR-006 | AC-009 | `[AC-009] respaldo generico para frameworks no listados` |
| FR-007 | AC-001, AC-002, AC-011 | `[AC-011] reglas comunes de formato valores y profundidad` |
| FR-008 | AC-002, AC-007, AC-008 | `[AC-002] resuelve DTOs anidados mapped types y aliases`; `[AC-007] Spring y Go` |
| FR-009 | AC-003, AC-004, AC-005, AC-009 | `[AC-003] combina mapped types y usa respaldo {}`; `[AC-005] conserva C# y cubre minimal APIs` |
| FR-010 | AC-012 | `[AC-012] ignora comentarios tolera fallos y respeta limites` |
| FR-011 | AC-010 | `[AC-010] muestra el body del endpoint en el editor` |
| FR-012 | AC-013 | `[AC-013] pruebas y contratos actualizados` |

## Assumptions

- Los proyectos apuntados tienen el código fuente accesible en la carpeta elegida y siguen las convenciones comunes de su framework REST (NestJS con decoradores, FastAPI con `BaseModel`, Spring con `@RequestBody`, etc.).
- El escaneo es heurístico y estático: no se necesita un compilador ni un `node_modules` completo; si un tipo o esquema no está en los archivos leídos dentro de los límites, se usa `{}`/`null` sin bloquear el resto.
- Los proyectos NestJS usan nombres de propiedad tal como se declaran en el DTO (o los renombres de `@Expose`/Swagger); no se aplica una política global de camelCase distinta.
- Los ejemplos/valores por defecto solo se usan si son literales simples en el código; no se evalúan expresiones.
- `apps/api/src/csharp-body.ts` y los demás generadores pueden compartir utilidades puras de marcadores/JSON/limitación sin añadir dependencias a `package.json`.
- La entrega sigue `docs/flujo-implementacion.md`: `updates/` es la vía de actualización de la app (spec 006), la versión se sube en `apps/desktop/package.json` antes de `rushx pack-update` si se publica una versión nueva y los instaladores se generan solo en la plataforma correspondiente (spec 008).
