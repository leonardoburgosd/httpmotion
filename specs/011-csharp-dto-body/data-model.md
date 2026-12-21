# Data Model: Body JSON de DTOs C# con `[FromBody]`

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-20

Esta es la fuente canónica de las entidades y restricciones de campos que la implementación
y `tasks.md` deben respetar. No crea tipos en `packages/shared`: todas las entidades son
estructuras internas de análisis del generador `apps/api/src/csharp-body.ts` y el resultado
se publica en el contrato ya existente `SourceEndpoint.body?: RequestBody`.

## Entidades

### `CSharpSourceFile`

Fuente `.cs` leída durante un escaneo del proyecto.

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `relativePath` | string | Obligatorio, no vacío; ruta relativa POSIX al `rootPath` del proyecto. Único por escaneo. Es la fuente de orden determinista de partes `partial` (orden ascendente). |
| `content` | string | Contenido UTF-8 del archivo leído; tamaño en disco `<= 300_000` bytes; solo se incluye si el archivo supera los filtros existentes (extensiones de fuente, no test, no carpeta ignorada, profundidad `<= 8`, total `<= 400` archivos). |

### `CSharpDtoDecl`

Declaración de un tipo C# potencialmente usado como DTO de request.

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `name` | string | Nombre simple del tipo (`CreateAdministratorRequest`), sin genéricos ni namespace. No vacío. |
| `fullName` | string | `namespace` + tipos contenedores (si es anidado) + `name`, unidos por `.`; `namespace` vacío permitido. Clave para coincidencia cualificada y combinación de `partial`. |
| `kind` | `'class' \| 'struct' \| 'record' \| 'record class' \| 'record struct' \| 'interface'` | Se reconocen las seis formas; `interface` nunca genera objeto y se trata como no resoluble. `enum` se indexa aparte como tipo de valor. |
| `namespace` | string | Namespace declarado (con llaves o file-scoped), vacío si es global. Usado para el desempate por namespace del controlador. |
| `file` | string | `CSharpSourceFile.relativePath` del archivo de la declaración. Usado para el desempate por mismo archivo. |
| `partial` | boolean | `true` si la declaración incluye el modificador `partial`; las declaraciones con el mismo `fullName` y `partial: true` se combinan en orden de `file` ascendente. |
| `abstract` | boolean | `true` si incluye el modificador `abstract`; un DTO raíz `abstract` cae al respaldo `{}` y una propiedad de ese tipo vale `null`. |
| `openGeneric` | boolean | `true` si la declaración tiene parámetros de tipo (`<T>`); todo uso de un tipo genérico en la firma o propiedad se considera no resoluble (`{}` en raíz, `null` en propiedad). |
| `baseType` | string \| null | Nombre de tipo base tal como se escribe (puede estar cualificado), o `null`. Si se resuelve a un DTO declarado en el proyecto, sus propiedades se anteponen a las de esta declaración. |
| `positionalParameters` | `CSharpDtoProperty[]` | Para `record`, `record class` y `record struct`: parámetros posicionales en orden de firma, tratados como propiedades serializables con su nombre y tipo. Vacío para clases/structs ordinarios. |
| `properties` | `CSharpDtoProperty[]` | Propiedades de cuerpo en orden de declaración; las de `positionalParameters` se consideran primero en el orden final. |

### `CSharpDtoProperty`

Miembro de un DTO que puede aportar una clave al JSON generado.

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `declaredName` | string | Identificador C# tal como se declara, no vacío. |
| `typeText` | string | Tipo tal como se escribe, sin el nombre de la propiedad ni modificadores (`required`, `public`), con cualificaciones, genéricos, `?` y `[]` preservados y espacios normalizados. |
| `visibility` | `'public' \| 'other'` | Solo `public` es serializable; el resto se descarta. |
| `isStatic` | boolean | Si es `true`, se descarta. |
| `hasGetter` | boolean | Debe ser `true` para ser serializable. `get` sin cuerpo o con cuerpo cuenta; `=>` (expresión sin bloque de acceso) no cuenta. |
| `hasSetter` | boolean | Debe ser `true` para ser serializable (`set` o `init`). Una propiedad con solo `get` se descarta. |
| `isFieldOrEventOrIndexer` | boolean | Campos públicos, eventos e indexadores se descartan; solo cuentan propiedades de instancia con bloque de acceso. |
| `explicitName` | string \| null | Argumento string de `[JsonPropertyName("...")]` o `[JsonProperty("...")]`, o `null`. Si existe, tiene prioridad sobre `declaredName`. |
| `jsonName` | string | `explicitName` si no es `null`; si no, camelCase estándar de `declaredName` (`RoleId` → `roleId`, `URL` → `url`, `IPAddress` → `ipAddress`). Si dos propiedades producen la misma clave, se conserva la primera en el orden final y la posterior se descarta. |
| `ignored` | boolean | `true` si tiene `[JsonIgnore]` o `[JsonIgnore(...)]` (simple o cualificado); la propiedad se descarta. |
| `isSerializable` | boolean | `visibility === 'public' && !isStatic && hasGetter && hasSetter && !isFieldOrEventOrIndexer && !ignored && kind !== 'interface'`. Solo las propiedades con `isSerializable: true` se emiten. |
| `order` | integer | Posición entera no negativa en el orden final: primero `positionalParameters` de la declaración en orden de firma, luego `properties` en orden de declaración; las partes `partial` se ordenan por `CSharpSourceFile.relativePath` ascendente y después por posición dentro del archivo. |

### `CSharpBodyResult`

Salida de generar el body para un parámetro `[FromBody]`. Se mapea al contrato existente
`RequestBody` (`mode: BodyMode`, `raw: string`).

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `mode` | `'json'` | Siempre `'json'` cuando la acción tiene parámetro `[FromBody]`; si no hay `[FromBody]`, no se crea `body`. |
| `raw` | string | JSON válido, UTF-8, indentado con 2 espacios y sin salto de línea final (`JSON.stringify(valor, null, 2)`). Debe ser `'{}'` si el tipo raíz no se puede resolver (externo, interfaz, `abstract`, genérico, ambiguo, inexistente, error de análisis) o si `raw.length > 20_000`. Si el DTO resuelve sin propiedades o todas son no serializables, `raw` es `'{}'` (JSON válido, no error). |

### `CSharpBodyLimits`

Constantes del generador que no deben alterarse sin actualizar la spec.

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `maxDepth` | literal `4` | Niveles máximos de objetos contando el DTO raíz como nivel 1; una propiedad DTO que estaría en el nivel 5 vale `null`. |
| `maxChars` | literal `20_000` | Tope de longitud de `raw`; si `raw.length > maxChars`, se devuelve el respaldo `{}`. |
| `fallbackRaw` | literal `'{}'` | Respaldo para cualquier caso no resoluble o no soportado. |
| `indent` | literal `2` | Espacios de indentación de `JSON.stringify`. |

## Reglas de valores JSON

Precedencia por propiedad (el primer caso que coincida gana):

| Caso de `CSharpDtoProperty.typeText` | Valor JSON |
| ------------------------------------ | ---------- |
| Termina en `?` (nulable: `T?`, `Nullable<T>`, referencia anulable) | `null` |
| `string`, `char`, `Guid`, `DateTime`, `DateTimeOffset`, `DateOnly`, `TimeOnly`, `TimeSpan`, `Uri` (con o sin cualificación de namespace) | `""` |
| Enteros y decimales: `int`, `long`, `short`, `byte`, `uint`, `ulong`, `ushort`, `sbyte`, `float`, `double`, `decimal` | `0` |
| `bool` / `Boolean` | `false` |
| `enum` declarado en el proyecto (por nombre simple o cualificado) | `0` |
| `object`, `dynamic` o cualquier tipo no resuelto en el proyecto | `null` |
| Array (`T[]`, `T[,]`, etc.) o colección genérica reconocida: `List<T>`, `IList<T>`, `ICollection<T>`, `IEnumerable<T>`, `IReadOnlyList<T>`, `IReadOnlyCollection<T>`, `HashSet<T>`, `ISet<T>`, `Collection<T>` | `[]` |
| Diccionario genérico reconocido: `Dictionary<K,V>`, `IDictionary<K,V>`, `IReadOnlyDictionary<K,V>`, `SortedDictionary<K,V>` | `{}` |
| DTO resoluble no genérico, no `abstract`, no `interface` | Objeto con sus `isSerializable: true` en orden `order`; si nivel actual `>= 4` → `null`; si `fullName` repite un ancestro del camino → `null`. |

Reglas para el tipo raíz (parámetro `[FromBody]`):

- DTO resoluble → objeto JSON (aunque quede `{}` si no tiene propiedades serializables).
- Colección o diccionario → `[]` o `{}` respectivamente.
- Cualquier tipo no resoluble, genérico, interfaz, `abstract`, ambiguo o externo → respaldo
  `'{}'`.
- `raw.length > 20_000` → respaldo `'{}'`.

## Resolución de tipo y estados

1. **Recolectar**: se leen las fuentes `.cs` dentro de los límites del escáner y se indexan
   declaraciones (incluidas `partial` y tipos anidados).
2. **Resolver parámetro**: se detecta `[FromBody]` en la lista de parámetros y su tipo
   (simple o cualificado, con nulabilidad/array/genéricos). Se filtra por candidatos:
   - nombre completo exacto si el parámetro viene cualificado;
   - luego mismo `namespace` que el controlador;
   - luego mismo `file` que el controlador;
   - si persiste más de un `fullName`, o hay genérico/interfaz/`abstract`/externo →
     estado `fallback` (`'{}'`).
3. **Combinar `partial`**: si el `fullName` elegido tiene varias declaraciones `partial`, se
   combinan sus propiedades en orden de `file` ascendente y luego `order`.
4. **Generar**: se construye el árbol de valores con `maxDepth`/ciclos; si supera
   `maxChars` o cualquier paso falla → `fallbackRaw`.
5. **Publicar**: `body: { mode: 'json', raw }` en el `SourceEndpoint`; sin body si la acción
   no tiene `[FromBody]`.

## Persistencia

No hay cambios en `apps/api/data/store.json` ni en `AppState`/`Data`. `SourceEndpoint` se
calcula al vuelo en cada `GET /api/projects/:projectId/endpoints`; no se persiste ningún
`raw` generado ni existe migración.
