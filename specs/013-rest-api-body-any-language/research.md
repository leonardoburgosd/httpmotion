# Research: Body de endpoints REST en cualquier lenguaje

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-22

Las decisiones de esta fase resuelven los puntos técnicos necesarios para implementar la
detección de endpoints y la generación del body sin ambigüedades ni dependencias nuevas. No
quedan marcadores `NEEDS CLARIFICATION`.

## R1. Modelo común y renderizador puro en `body-schema.ts`

- **Decision**: Todos los adaptadores traducen su lenguaje a un árbol `BodyType`
  (`string`, `number`, `boolean`, `null`, `unknown`, `map`, `array`, `object`, `ref`, `enum`)
  con `BodyField`/`BodyDefinition`/`BodyCatalog`. Un único renderizador
  (`bodyFromCatalog`/`bodyFromType`) aplica las reglas de marcadores, ejemplos literales,
  campos excluidos, colisión de claves (gana la primera), ciclos, profundidad máxima 4,
  `JSON.stringify(valor, null, 2)` y tope de 20.000 caracteres con respaldo `{}`.
- **Rationale**: Garantiza que NestJS, FastAPI, Spring, Laravel, etc. produzcan exactamente
  las mismas reglas (FR-007, AC-011) y que un cambio de formato se haga en un solo lugar. El
  módulo es puro y fácil de probar.
- **Alternatives considered**:
  - *Generar JSON directamente en cada adaptador*: duplicaría reglas y produciría diferencias
    entre lenguajes.
  - *Serializar manualmente*: `JSON.stringify` ya garantiza JSON válido y escapado correcto.

## R2. Enmascarado de comentarios y strings por lenguaje

- **Decision**: Antes de detectar rutas, parámetros o propiedades se enmascaran comentarios y
  el contenido de strings conservando longitud y saltos de línea. `js-syntax.ts` cubre
  `//`, `/* */`, comillas simples/dobles/backtick con escapes; `language-syntax.ts` cubre
  `#` para Python/Ruby/PHP/Elixir, `//` y `/* */` para Java/Kotlin/Go/Rust/PHP, triple comilla
  de Python/Elixir, etc. El parser genérico usa su propio enmascarado equivalente.
- **Rationale**: Evita endpoints o propiedades falsas dentro de comentarios, strings o JSX
  (AC-012, FR-010) sin depender de un parser completo.
- **Alternatives considered**:
  - *Eliminar comentarios solo con regex*: rompe strings con `//` o `/*` y puede desalinear
    posiciones/líneas.
  - *Usar parsers oficiales de cada lenguaje*: añadiría dependencias y procesos externos,
    inviable en `api.cjs`.

## R3. Resolución de tipos y DTOs en TypeScript/JavaScript

- **Decision**: `JsProject` indexa declaraciones `class`, `interface`, `type` y `enum` por
  archivo y nombre, junto con imports/reexports relativos (incluidos barrels `index.ts`).
  Resuelve:
  - Propiedades de clase (incluidas `readonly`, inicializadores, parámetros públicos de
    constructor) e interfaces/alias/literales de objeto.
  - Decoradores `class-validator` (`@IsInt`, `@IsNumber`, `@IsBoolean`, `@IsDateString`,
    `@IsEmail`, `@IsUrl`, `@IsUUID`, `@IsEnum`, `@IsObject`, `@IsArray`, `@IsString`, `@IsOptional`,
    `@ValidateNested`, `@Type`) y `class-transformer`/Swagger (`@Expose({ name })`, `@Exclude`,
    `@ApiProperty({ example/default })`).
  - Mapped types `PartialType`, `PickType`, `OmitType`, `IntersectionType` y genéricos
    cerrados (`PagedResult<UserDto>`).
  - Esquemas Zod/Joi/Yup y JSON Schema de Fastify.
  - Precedencia determinista de homónimos: import explícito, mismo archivo, misma carpeta,
    orden alfabético; si persiste ambigüedad, `{}`/`null`.
- **Rationale**: Cubre FR-002, FR-003, FR-008 y los casos reportados de NestJS y Express sin
  necesitar `node_modules` ni el compilador de TypeScript.
- **Alternatives considered**:
  - *Analizar solo el archivo del controlador*: los DTOs suelen estar en otro archivo.
  - *Usar el compilador de TypeScript*: añade dependencia y coste; además los proyectos pueden
    estar incompletos.

## R4. Rutas JS/TS y respaldo `{}`

- **Decision**: `parseJsFileEndpoints` detecta NestJS (`@Controller` + `@Get/@Post/@Put/@Patch/
  @Delete/@Head/@Options` y `@Body()`), y Express/Fastify/Hono/Koa (`.get/.post/...`). En
  NestJS, sin `@Body()` no hay `body`; con `@Body()` sin tipo resoluble se publica `{}`. En
  Express/Fastify/Hono/Koa se usa el esquema JSON de Fastify, Zod/Joi/Yup, tipo del genérico
  `Request<{}, {}, Body>` o `req.body as Tipo`; si solo hay `req.body`/`c.req.json()` sin
  esquema ni tipo, `{}`; si no hay señal de cuerpo, `body` ausente.
- **Rationale**: Cubre AC-001 a AC-004 y AC-009, y conserva el comportamiento previo de
  detección de rutas.
- **Alternatives considered**:
  - *Omitir endpoints sin tipo*: contradice FR-009/AC-003/AC-009.
  - *Inventar propiedades desde el nombre del handler*: prohibido por FR-006/FR-008.

## R5. C# existente y minimal APIs

- **Decision**: Se conserva `csharp-body.ts` y el parseo de controladores `[Http*]` de la spec
  011 sin cambios de comportamiento. Se amplía `parseCSharp` para `MapPost`/`MapPut`/`MapPatch`/
  `MapDelete` con parámetro DTO o `[FromBody]`, generando el body con el catálogo C#; los
  parámetros solo de ruta/query o tipos primitivos no reciben body.
- **Rationale**: Cumple AC-005 y FR-004 sin romper las pruebas existentes de `csharp-body`.
- **Alternatives considered**:
  - *Reescribir el parser C# en el modelo común*: riesgo de regresión en AC-005 y en la spec
    011; se mantiene el generador probado y se conecta al nuevo escaneo.

## R6. Python: FastAPI, Flask y Django REST

- **Decision**: `PythonProject` detecta decoradores `@app.post`/`@router.post` (FastAPI y
  Flask), `@api_view` y vistas/ViewSets de Django REST, y `urls.py` (`path`, `re_path`). En
  FastAPI resuelve parámetros tipados `BaseModel`/`Body(...)` con `Field(default=..., example=...)`,
  `Optional`, `List`, alias y modelos anidados. En Flask, `request.get_json()`/`request.json`
  publica `{}` si no hay esquema. En Django REST usa `serializer_class` o
  `Serializer(data=request.data)` con campos declarados (`CharField`, `IntegerField`,
  `DecimalField`, `BooleanField`, etc.). GET/HEAD sin cuerpo declarado no reciben body.
- **Rationale**: Cubre AC-006 y FR-005 con modelos Pydantic y serializers habituales.
- **Alternatives considered**:
  - *Ejecutar Python para inspeccionar modelos*: inviable sin runtime y contradice local-first.

## R7. Java/Kotlin y Go

- **Decision**: `JvmProject` detecta Spring (`@RestController`/`@Controller`, `@RequestMapping`,
  `@GetMapping`/`@PostMapping`/`@PutMapping`/`@PatchMapping`, `@RequestBody` sobre clase,
  record o data class) y JAX-RS (`@Path`, `@POST`/`@PUT`/`@PATCH`, parámetro sin anotación o
  `@Consumes`), respetando `@JsonProperty` y anotaciones de validación. `GoProject` detecta
  Gin/Echo/Fiber por imports y métodos (`POST`, `PUT`, `PATCH`, `ShouldBindJSON`, `c.Bind`,
  `c.BodyParser`, `json.NewDecoder`) sobre structs con etiquetas `json:"..."`; si el tipo no
  está en el proyecto, `{}`; sin señal de cuerpo, `body` ausente.
- **Rationale**: Cubre AC-007 y FR-005 con los frameworks más comunes de JVM y Go.
- **Alternatives considered**:
  - *Parsear bytecode/compilados*: fuera de alcance y no disponible en el proyecto local.

## R8. PHP, Ruby, Rust y Elixir

- **Decision**:
  - Laravel: rutas `Route::get/post/put/patch` y controladores; `FormRequest` con `rules()` o
    `$request->validate([...])` con reglas string/array (`required`, `string`, `integer`,
    `boolean`, `array`, `numeric`, etc.).
  - Rails: `config/routes.rb` (`resources`, `resource`, `get/post/put/patch`) y controladores
    con `params.require(:x).permit(:a, :b)`; tipos desde `db/schema.rb` si existen.
  - Rust: `Router::new().route("/ruta", post(handler))` (Axum) y `#[post("/ruta")]`/Actix;
    structs con `serde`/`#[serde(rename = "...")]`.
  - Phoenix: `scope`/`get`/`post` en `router.ex` y controladores con patrones `%{"campo" => ...}`,
    `changeset` o `cast`; `Ecto.Schema` con `field :nombre, :tipo`.
- **Rationale**: Cubre AC-008 y FR-005 con los frameworks REST más habituales de cada lenguaje.
- **Alternatives considered**:
  - *Limitarse a lenguajes con parser de tipos completo*: dejaría fuera PHP/Ruby/Rust/Elixir,
    que la spec exige explícitamente.

## R9. Respaldo genérico y no inventar endpoints

- **Decision**: Para extensiones sin adaptador (Dart, Swift, Scala, Groovy, Lua, Perl, F#, VB,
  etc.) `parseGenericEndpoints` busca patrones de ruta comunes: decoradores `@Get/@Post...`,
  llamadas `receiver.get/post...` (excluyendo clientes HTTP como `http`, `axios`, `dio`,
  `fetch`), `route/add/handle('POST', '/ruta')`, arreglos `['POST', '/ruta']`, rutas
  `POST /ruta` y cadenas de método. Solo publica body `{}` si el verbo no es GET/HEAD y hay
  señal de consumo de cuerpo (`req.body`, `request.json()`, `jsonDecode`, `ShouldBind...`,
  `@Body`, etc.). Los archivos de frontend/JSX sin rutas de servidor y los comentarios/strings
  no generan endpoints.
- **Rationale**: Cumple AC-009, FR-006 y el edge case de no inventar endpoints en frontend o
  librerías.
- **Alternatives considered**:
  - *Aceptar cualquier mención de método HTTP*: produciría falsos positivos en clientes y
    documentación; se excluyen receptores de cliente y se exige ruta con `/`.

## R10. Límites, tolerancia y determinismo

- **Decision**: Se mantienen `MAX_FILES` 400, `MAX_FILE_BYTES` 300.000, `MAX_DEPTH` 8 y
  `MAX_ENDPOINTS` 1000, y se amplían las extensiones fuente y los filtros de tests/generados
  (`*.spec.ts`, `*.test.ts`, `test_*.py`, `*_test.go`, `*.generated.*`, `*.min.js`, etc.).
  Cada archivo se procesa dentro de `try/catch` con respaldo `{}` si falla el adaptador; un
  archivo malformado no interrumpe el resto. Las fuentes se ordenan por ruta relativa para que
  la salida sea determinista. Un body > 20.000 caracteres vuelve a `{}`.
- **Rationale**: Cumple AC-011, AC-012 y FR-007/FR-010, y mantiene el escaneo rápido y acotado.
- **Alternatives considered**:
  - *Lanzar error ante un archivo roto*: tumbaría el listado completo del proyecto.
  - *Truncar el JSON a 20.000 caracteres*: produciría JSON inválido; el respaldo `{}` es el
    contrato.

## R11. Pruebas y entrega

- **Decision**: Las pruebas de API usan directorios temporales con archivos de cada lenguaje y
  llaman a `scanEndpoints`, comprobando método, ruta, nombre, framework y `body.raw` exacto o
  parseado, sin red ni proyectos reales. La prueba web monta `App` con API simulada y comprueba
  que el endpoint NestJS abre Body con el JSON y que la pestaña inicial sigue siendo Params.
  La prueba `[AC-013]` verifica la existencia de las pruebas `[AC-XXX]`, la documentación
  actualizada, el estado `Implemented`, `tasks.md` y que `apps/api/package.json` no añade
  dependencias. La entrega ejecuta `rush build`, `rush test`, `rush lint` y las tareas
  posteriores de `docs/flujo-implementacion.md` (`rushx build`, `rushx pack-update`,
  `rushx verify-update`, `rushx installers` y `updates/` en el mismo commit).
- **Rationale**: Reproduce el caso reportado y todos los AC de forma hermética, y asegura que
  la app instalada recibe el cambio por la vía de actualizaciones.
- **Alternatives considered**:
  - *Probar solo con proyectos reales en disco*: lento, no determinista y con datos de usuario.
  - *Omitir `updates/`*: CI rechaza el push por no corresponder a la compilación actual.
