# Data Model: Body de endpoints REST en cualquier lenguaje

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-22

Esta es la fuente canónica de las entidades, reglas y límites que la implementación y
`tasks.md` deben respetar. No se crean tipos en `packages/shared`: `SourceEndpoint` y
`RequestBody` no cambian; las entidades de análisis viven en `apps/api/src` y el resultado se
publica en el contrato existente `SourceEndpoint.body?: RequestBody`.

## Contrato de dominio existente (sin cambios)

- `SourceEndpoint`: `{ file, line, method, path, name, framework, headers?, body? }`.
- `RequestBody`: `{ mode: BodyMode; raw: string }`, con
  `BodyMode = 'none' | 'json' | 'text' | 'form'`.
- Los bodies generados por esta spec usan siempre `mode: 'json'` y `raw` con el JSON de
  ejemplo o `'{}'`.
- Los archivos `.http`, `.rest` y `.https` conservan su propio body exactamente como hoy.

## Modelo común de body (`apps/api/src/body-schema.ts`)

### `BodyType`

Unión discriminada que representa el tipo de un campo o de la raíz.

| Variante | Significado | Valor JSON por defecto |
| -------- | ----------- | ---------------------- |
| `{ kind: 'string' }` | Texto, fecha, hora, UUID, URL | `""` |
| `{ kind: 'number' }` | Enteros, decimales, enums numéricos | `0` |
| `{ kind: 'boolean' }` | Booleano | `false` |
| `{ kind: 'null' }` | `null` explícito o unión con `null` | `null` |
| `{ kind: 'unknown' }` | Tipo no resuelto, `any`, `unknown`, externo | `null` (raíz → `{}`) |
| `{ kind: 'map' }` | Diccionario u objeto sin propiedades declaradas | `{}` |
| `{ kind: 'array'; item?: BodyType }` | Arreglo o colección | `[]` |
| `{ kind: 'object'; fields: BodyField[] }` | Objeto con propiedades declaradas | Objeto en orden de declaración |
| `{ kind: 'ref'; key: string }` | Referencia a `BodyDefinition` del catálogo | Objeto/enum resuelto o `null` |
| `{ kind: 'enum'; values: JsonValue[] }` | Enum de texto o numérico | Primer valor, o `null` si está vacío |

### `BodyField`

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `name` | string | Nombre final de la clave (respetando `@Expose`, `@JsonProperty`, alias, etiquetas `json`/`serde`, etc.). Si dos campos producen la misma clave, gana el primero en orden de declaración. |
| `type` | `BodyType` | Tipo del campo; se usa si no hay `example`. |
| `example` | `JsonValue` opcional | Ejemplo o valor por defecto literal simple del código; tiene prioridad sobre `type`. No se evalúan expresiones. |
| `excluded` | boolean opcional | Si es `true`, el campo se omite del JSON (`@Exclude`, `@JsonIgnore`, propiedades estáticas/privadas, etc.). |

### `BodyDefinition`

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `key` | string | Clave única del catálogo (tipo cualificado o nombre estable). |
| `kind` | `'object' \| 'enum'` | Objeto o enum. |
| `fields` | `BodyField[]` opcional | Campos del objeto; puede estar vacío. |
| `enumValues` | `JsonValue[]` opcional | Valores del enum; el render usa el primero. |
| `base` | string opcional | Clave del tipo base cuyos campos se anteponen a los propios. |

### `BodyCatalog`

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `root` | `BodyType` | Tipo raíz del body (objeto, arreglo, primitivo, `ref`, etc.). |
| `definitions` | `Map<string, BodyDefinition>` | Definiciones referenciadas por `ref`; resolución determinista. |

### `BODY_LIMITS`

| Field | Valor | Regla |
| ----- | ----- | ----- |
| `maxDepth` | `4` | Nivel máximo de objetos contando la raíz como nivel 1; un objeto que estaría en nivel 5 vale `null`. |
| `maxChars` | `20_000` | Si `raw.length > 20_000`, se devuelve el respaldo `'{}'`. |
| `indent` | `2` | Espacios de `JSON.stringify(valor, null, 2)`, sin salto de línea final. |
| `fallbackRaw` | `'{}'` | Respaldo para tipo raíz no resoluble, error de análisis o exceso de tamaño. |

## Reglas de renderizado

1. Si `level > maxDepth` → `null`.
2. Primitivos: `string` → `""`, `number` → `0`, `boolean` → `false`, `null` → `null`.
3. `unknown` → `undefined` en propiedades (se convierte en `null`); si es la raíz → `{}`.
4. `map` → `{}`; `array` → `[]`; `enum` → primer valor o `null`.
5. `object`: recorre `fields` en orden; omite `excluded === true`; ignora claves repetidas
   (gana la primera); usa `example` si existe; si no, renderiza `type` con `level + 1` y
   convierte `undefined` en `null`.
6. `ref`: si no existe la definición → `undefined` (propiedad `null`, raíz `{}`); si es enum →
   primer valor; si el `key` ya está en el camino actual (ciclo) → `null`; si `level > maxDepth`
   → `null`; si el objeto no tiene campos → `{}` en raíz y `null` en propiedad; si tiene `base`,
   sus campos van primero.
7. El objeto raíz vacío es `{}`; un objeto anidado sin propiedades resolubles es `null`.
8. `JSON.stringify` debe producir un string; si falla, supera `maxChars` o cualquier paso
   lanza una excepción → `{ mode: 'json', raw: '{}' }`.
9. Misma entrada → misma salida (orden de campos y resolución determinista).

## Entidades de análisis por lenguaje

### `LanguageSourceFile`

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `relativePath` | string | Ruta relativa POSIX al `rootPath`; única por escaneo. |
| `content` | string | Contenido UTF-8 leído dentro de los límites del walker (`<= 300_000` bytes, no test/generado). |

Se reutiliza para Python, JVM (Java/Kotlin), Go, PHP, Ruby, Rust, Elixir y el respaldo
genérico.

### `JsSourceFile`

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `relativePath` | string | Ruta relativa POSIX. |
| `content` | string | Contenido UTF-8 dentro de los límites. |

`JsProject` indexa declaraciones (`class`, `interface`, `type`, `enum`), imports/reexports,
módulos relativos y esquemas Zod/Joi/Yup/JSON Schema a partir de las fuentes ya leídas.

### Catálogo C# existente

`CSharpSourceFile`, `CSharpDtoDecl`, `CSharpDtoProperty`, `CSharpCatalog` y
`CSharpBodyResult` de `apps/api/src/csharp-body.ts` se mantienen sin cambios de forma. El
escaneo los reutiliza para controladores `[Http*]` con `[FromBody]` y para minimal APIs con
parámetro DTO.

### Proyectos por lenguaje

| Clase | Archivo | Lenguaje/frameworks | Responsabilidad |
| ----- | ------- | ------------------- | --------------- |
| `JsProject` | `js-types.ts` | TypeScript/JavaScript: NestJS, Express, Fastify, Hono, Koa | Declaraciones, imports/reexports, mapped types, validadores, Zod/Joi/Yup y JSON Schema. |
| `PythonProject` | `python-endpoints.ts` | Python: FastAPI, Flask, Django REST | Pydantic `BaseModel`, serializers, rutas y `urls.py`. |
| `JvmProject` | `jvm-go-endpoints.ts` | Java/Kotlin: Spring, JAX-RS | Clases, records, data classes, `@RequestBody`, `@JsonProperty`. |
| `GoProject` | `jvm-go-endpoints.ts` | Go: Gin, Echo, Fiber | Structs con etiquetas `json`, binding de cuerpo. |
| `PhpProject` | `php-ruby-endpoints.ts` | PHP: Laravel | Rutas, `FormRequest`/`rules()`, `validate()`. |
| `RubyProject` | `php-ruby-endpoints.ts` | Ruby: Rails | `routes.rb`, `params.permit`, `db/schema.rb`. |
| `RustProject` | `rust-elixir-endpoints.ts` | Rust: Axum, Actix | `.route(...)`, atributos `#[post]`, structs `serde`. |
| `ElixirProject` | `rust-elixir-endpoints.ts` | Elixir: Phoenix | Router, controladores, `Ecto.Schema`. |

## Pipeline de escaneo (`endpoints.ts`)

1. **Recorrido acotado**: `walk` respeta `MAX_FILES = 400`, `MAX_FILE_BYTES = 300_000`,
   `MAX_DEPTH = 8` y `MAX_ENDPOINTS = 1000`; ignora carpetas de dependencias/build
   (`node_modules`, `dist`, `build`, `out`, `target`, `bin`, `obj`, `coverage`, `vendor`, `venv`,
   `.next`, etc.) y archivos de test/generados. Lee `.http/.rest/.https` y extensiones fuente:
   `.cs`, `.ts/.tsx/.js/.jsx/.mjs/.cjs`, `.py`, `.java/.kt/.kts`, `.go`, `.php`, `.rb`, `.rs`,
   `.ex/.exs`, `.dart`, `.swift`, `.scala`, `.groovy`, `.lua`, `.pl/.pm`, `.fs`, `.vb`.
2. **Recolección**: guarda las fuentes por lenguaje y las ordena por ruta relativa.
3. **Proyectos**: construye una vez por escaneo `CSharpCatalog`, `JsProject`,
   `PythonProject`, `JvmProject`, `GoProject`, `PhpProject`, `RubyProject`, `RustProject` y
   `ElixirProject`.
4. **Procesamiento**: cada archivo se procesa en su adaptador dentro de `try/catch`; si un
   archivo falla, se continúa con el resto. Los `.http` se agregan tal cual.
5. **Respaldo genérico**: extensiones sin adaptador usan `parseGenericEndpoints`; solo publica
   `body: { mode: 'json', raw: '{}' }` si hay señal de cuerpo y el verbo no es GET/HEAD.
6. **Publicación**: `SourceEndpoint[]` ordenada por archivo, línea, ruta y nombre, con
   `framework` del adaptador y `body` opcional.

## Matriz de frameworks y señales de cuerpo

| Framework | `framework` | Señal de body | Fuente del esquema |
| --------- | ----------- | ------------- | ------------------ |
| NestJS | `NestJS` | `@Body()` | DTO/interface/type/mapped type/validador |
| Express | `Express` | `req.body`, tipo de `Request` | Zod/Joi/Yup/tipo TS/`{}` |
| Fastify | `Fastify` | `schema.body`, handler | JSON Schema/`{}` |
| Hono | `Hono` | `c.req.json()` | `{}` |
| Koa | `Koa` | `ctx.request.body` | `{}` |
| ASP.NET Core | `ASP.NET Core` / `ASP.NET Core (minimal API)` | `[FromBody]`, parámetro DTO | DTO C# |
| FastAPI | `FastAPI` | parámetro `BaseModel`/`Body(...)` | Pydantic |
| Flask | `Flask` | `request.get_json()`/`request.json` | `{}` |
| Django REST | `Django REST` | método `post/put/patch` | `Serializer`/`{}` |
| Spring | `Spring` | `@RequestBody` | clase/record/data class |
| JAX-RS | `JAX-RS` | `@POST/@PUT/@PATCH` | clase/record |
| Gin/Echo/Fiber | `Gin`/`Echo`/`Fiber` | `ShouldBindJSON`/`Bind`/`BodyParser` | struct con etiquetas `json`/`{}` |
| Laravel | `Laravel` | ruta + `FormRequest`/`validate` | reglas |
| Rails | `Rails` | ruta + `params.permit` | campos permitidos/schema |
| Axum/Actix | `Axum`/`Actix` | `Json<T>`/handler | struct `serde`/`{}` |
| Phoenix | `Phoenix` | ruta + patrón de parámetros/changeset | `Ecto.Schema`/campos |
| Genérico | `REST` | patrón de ruta + consumo de cuerpo | `{}` |

## Persistencia

No hay cambios en `apps/api/data/store.json` ni en `AppState`/`Data`. `SourceEndpoint` se
calcula al vuelo en cada `GET /api/projects/:projectId/endpoints`; no se persiste ningún `raw`
generado ni existe migración.
