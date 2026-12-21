# Research: Body JSON del DTO en endpoints C# con `[FromBody]`

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-20

Las decisiones de esta fase resuelven los puntos técnicos necesarios para implementar la
generación del body sin ambigüedades ni dependencias nuevas. No quedan marcadores
`NEEDS CLARIFICATION`.

## R1. Parser textual puro en el API, sin Roslyn ni runtime .NET

- **Decision**: Implementar el análisis de C# como un módulo TypeScript puro
  (`apps/api/src/csharp-body.ts`) que recibe las fuentes `.cs` ya leídas y devuelve el JSON
  del body. No se ejecuta `dotnet`, no se compila el proyecto del usuario y no se añade
  ninguna dependencia.
- **Rationale**: HttpMotion es local-first y el API se empaqueta con esbuild en `api.cjs`
  sin Node.js en la máquina destino; añadir Roslyn/.NET rompería la instalación portable y
  la regla FR-012. La extracción de endpoints ya es heurística textual y debe tolerar
  proyectos incompletos sin fallar.
- **Alternatives considered**:
  - *Roslyn / Microsoft.CodeAnalysis.CSharp*: precisa SDK/runtime .NET y un proceso externo,
    viola FR-012 y la constitución (nuevas dependencias/servicios).
  - *Expresiones regulares sobre todo el archivo sin lexer*: confunde llaves/comas dentro de
    comentarios, strings o genéricos; no permite anidar DTOs ni combinar `partial` con
    garantías. Se descarta como enfoque único.

## R2. Recolección acotada de fuentes `.cs` y doble pasada del escaneo

- **Decision**: En `scanEndpoints` se recorre el árbol una sola vez respetando los límites
  actuales (`MAX_FILES = 400`, `MAX_FILE_BYTES = 300_000`, profundidad 8, carpetas ignoradas
  y `MAX_ENDPOINTS = 1000`). Durante el recorrido se guardan las fuentes `.cs` leídas (ruta
  relativa POSIX + contenido, ordenadas por ruta relativa para que el resultado sea
  determinista) y, al terminar, se construye el catálogo de DTOs y se procesan los
  controladores C# con ese catálogo. Los endpoints JS/TS y `.http` se siguen extrayendo igual
  y se ordenan al final con el criterio existente.
- **Rationale**: Un DTO puede vivir en otro archivo o en otra parte del mismo proyecto; el
  parser actual procesa cada archivo aislado y no puede resolverlo. Guardar solo las fuentes
  ya leídas no amplía los límites de disco ni la superficie de lectura. Ordenar las fuentes
  por ruta relativa hace que las propiedades combinadas de `partial class` y los empates de
  nombres sean deterministas entre sistemas operativos.
- **Alternatives considered**:
  - *Buscar el tipo DTO bajo demanda releyendo archivos*: duplicaría lecturas, podría saltarse
    límites y romper el determinismo. Se descarta.
  - *Parsear solo el archivo del controlador*: no resuelve DTOs en otros archivos, que es el
    caso reportado (`CreateAdministratorRequest` suele estar en otro archivo).

## R3. Enmascarado de comentarios y strings tolerante a C# malformado

- **Decision**: Antes de buscar declaraciones, atributos y parámetros se recorre el texto
  carácter a carácter para sustituir comentarios (`//`, `/* ... */`) y el contenido de
  strings/char literals (`"..."`, `@"..."`, `"""..."""`, `'...'`) por espacios,
  conservando los saltos de línea y la longitud para no desalinear posiciones. El escáner
  está acotado por el tamaño del archivo y nunca lanza excepciones por llaves sin cerrar,
  comillas sin terminar o declaraciones incompletas; si una construcción no se puede leer,
  se ignora esa porción y se sigue con el resto del archivo y del proyecto.
- **Rationale**: El código C# puede contener comentarios que parecen declaraciones o
  atributos, y strings con `//` o corchetes; un simple `replace` de regex puede romper la
  detección. Los archivos a medio escribir son frecuentes en proyectos locales y no deben
  tumbar `GET /api/projects/:projectId/endpoints`.
- **Alternatives considered**:
  - *`stripComments` actual basado en regex*: no distingue strings ni admite bloques sin
    cerrar de forma segura y se reutiliza solo para la detección de rutas existente; se deja
    intacto para ESLint/JS y el parser C# usa el nuevo enmascarado.
  - *Lanzar error ante C# inválido*: contradice FR-010 y el comportamiento tolerante actual.

## R4. Catálogo de DTOs y regla de resolución determinista

- **Decision**: El catálogo indexa declaraciones `class`, `record`, `record class`,
  `record struct`, `struct`, `interface` y `enum` con su nombre simple, nombre completo
  (namespace + tipos contenedores + nombre), archivo, `partial`, `abstract`, genérico,
  tipo base y miembros. La resolución de un parámetro `[FromBody]` sigue este orden:
  1. Si el tipo del parámetro viene calificado (`Models.CreateAdministratorRequest`), se
     prefieren las declaraciones cuyo `fullName` coincide exactamente.
  2. Entre las candidatas restantes, si hay declaraciones en el namespace del controlador,
     se restringe a ellas.
  3. Si sigue habiendo más de una declaración (o varias en el mismo namespace), se prefiere
     la que está en el mismo archivo que el controlador.
  4. Las partes `partial` con el mismo `fullName` se combinan (propiedades de todas las
     partes, ordenadas por ruta de archivo ascendente y luego orden de declaración).
  5. Si persiste más de un `fullName` distinto, o el tipo es externo, interfaz, `abstract` o
     genérico (abierto o cerrado en la firma), se usa el respaldo `body: { mode: 'json', raw: '{}' }`.
  Los empates dentro de un mismo namespace se resuelven siempre con esta misma secuencia, sin
  depender del orden del sistema de archivos.
- **Rationale**: Es exactamente la trazabilidad de FR-002 y FR-008, permite DTOs con el
  mismo nombre en proyectos grandes y hace que el resultado sea reproducible. Los genéricos
  no se sustituyen porque el parser no es un compilador y la spec los excluye (FR-008 y
  supuestos).
- **Alternatives considered**:
  - *Elegir la primera declaración encontrada*: no es determinista y resolvería mal
    homónimos entre namespaces.
  - *Intentar resolver genéricos con sustitución de argumentos*: aumenta complejidad y queda
    fuera del alcance de la spec.

## R5. Extracción de propiedades, atributos y herencia

- **Decision**: Para cada DTO se leen solo propiedades públicas de instancia con `get` y
  `set`/`init` (más los parámetros posicionales de records, que se añaden primero en orden
  de firma) y se excluyen campos, eventos, indexadores, propiedades estáticas o no públicas,
  propiedades de solo lectura (`get` sin `set`/`init` o `=>`) y propiedades con
  `[JsonIgnore]`/`[JsonIgnore(...)]`. Se respetan `[JsonPropertyName("...")]` y
  `[JsonProperty("...")]` para el nombre de la clave; si no existen, se aplica camelCase
  estándar de `System.Text.Json`. La clase base declarada en el proyecto se procesa primero
  y sus propiedades se anteponen a las de la clase derivada, con la misma regla de atributos
  y nombres. Las claves duplicadas tras normalizar conservan la primera en orden.
- **Rationale**: Cubre FR-003, FR-004, AC-008 y AC-009 y evita que miembros que
  `System.Text.Json` no serializa aparezcan en el body de ejemplo. No se intentan interpretar
  DataAnnotations ni inicializadores porque la spec los excluye explícitamente.
- **Alternatives considered**:
  - *Incluir campos públicos y propiedades de solo lectura*: `System.Text.Json` por defecto
    no los incluye sin `[JsonInclude]`, que queda fuera del alcance.
  - *Usar el nombre de la propiedad sin camelCase*: ASP.NET Core/System.Text.Json usan
    camelCase por defecto; AC-001 espera `sub`, `email` y `roleId`.

## R6. Mapa de valores, anidamiento, ciclos y profundidad

- **Decision**: El valor de cada propiedad se decide por su tipo, con precedencia:
  1. Tipo nulable (`T?`, incluye referencia anulable y `Nullable<T>`) → `null`.
  2. `string`, `char`, `Guid`, `DateTime`, `DateTimeOffset`, `DateOnly`, `TimeOnly`,
     `TimeSpan`, `Uri` → `""`.
  3. Enteros y decimales (`int`, `long`, `short`, `byte`, `float`, `double`, `decimal`,
     `uint`, `ulong`, `ushort`, `sbyte`) → `0`.
  4. `bool` → `false`.
  5. `enum` declarado en el proyecto → `0`; `object`, `dynamic` o tipo no resuelto → `null`.
  6. Arrays (`T[]`, `T[,]`) y colecciones genéricas reconocidas (`List<T>`, `IList<T>`,
     `ICollection<T>`, `IEnumerable<T>`, `IReadOnlyList<T>`, `IReadOnlyCollection<T>`,
     `HashSet<T>`, `ISet<T>`, `Collection<T>`) → `[]`; diccionarios (`Dictionary<K,V>`,
     `IDictionary<K,V>`, `IReadOnlyDictionary<K,V>`, `SortedDictionary<K,V>`) → `{}`.
  7. DTO declarado en el proyecto → objeto con sus propiedades serializables, recursivo.
     El DTO raíz es el nivel 1; si un DTO anidado estaría en el nivel 5 o se repite un tipo
     en el camino actual (ciclo), la propiedad vale `null`. Un DTO sin propiedades produce
     `{}`.
  Si el propio tipo raíz es una colección o diccionario, el JSON raíz es `[]` o `{}`; si es
  un DTO sin propiedades resoluble, `{}`; si no se puede resolver, respaldo `{}`.
- **Rationale**: Aplica FR-005, FR-006 y AC-005 a AC-007 con marcadores editables y
  deterministas. El límite de profundidad y el corte de ciclos evitan explosiones de tamaño
  y recursión infinita en DTOs reales.
- **Alternatives considered**:
  - *Generar un elemento de ejemplo dentro de las colecciones*: la spec pide `[]` para
    colecciones; añadir elementos complicaría el contrato y no es lo solicitado.
  - *Contar la profundidad desde 0*: se define explícitamente raíz = nivel 1 para que las
    pruebas y la implementación coincidan sin ambigüedad.

## R7. Serialización JSON, tope de tamaño y respaldo `{}`

- **Decision**: El valor generado se serializa con `JSON.stringify(value, null, 2)`, que
  produce JSON válido, indentado con 2 espacios, sin salto de línea final y en UTF-8 al
  servirse por Express. Si la longitud de `raw` supera 20.000 (comparación `raw.length >
  20_000`), o si cualquier paso de resolución/análisis falla de forma inesperada, se devuelve
  `raw: '{}'` manteniendo `mode: 'json'`. El orden de claves sigue la inserción del objeto
  (orden de declaración de propiedades; en records posicionales primero sus parámetros). El
  escaneo se ejecuta bajo demanda y no se cachea.
- **Rationale**: Cumple FR-009 y AC-013, mantiene el comportamiento actual como red de
  seguridad y evita que un DTO enorme genere una respuesta inmanejable en la UI. La
  serialización nativa de JavaScript es suficiente y no requiere dependencias.
- **Alternatives considered**:
  - *Serializador JSON manual*: más código y riesgo de escapar mal caracteres; `JSON.stringify`
    ya garantiza JSON válido.
  - *Truncar el JSON por la mitad*: produciría JSON inválido; el respaldo `{}` es el
    comportamiento anterior y es válido.

## R8. Pruebas sin red y validación de la interfaz

- **Decision**: Las pruebas de API crean un directorio temporal por escenario con archivos
  `.cs` (controlador, DTOs, archivos JS/TS y `.http` cuando aplica), llaman a `scanEndpoints`
  y comprueban `SourceEndpoint[]` (método, ruta, nombre, `body.mode`, `body.raw` parseado y
  texto exacto cuando corresponde). No se usa red, no se necesita un proyecto C# real y no se
  leen datos de usuario del repositorio. La prueba web monta `App` con `api` simulado que
  devuelve un proyecto y un endpoint con `body.raw` generado por la spec, pulsa el proyecto y
  el endpoint, verifica que la pestaña inicial es Params y que al abrir Body el `<textarea
  class="body-textarea">` contiene ese `raw` (no `{}`). Se ejecutan `rush build`, `rush test`
  y `rush lint`.
- **Rationale**: Reproduce el caso reportado y los bordes de la spec en pruebas rápidas y
  herméticas, y demuestra que la UI existente ya transporta el `raw` sin cambios de
  componentes. La prueba web falla si se pierde la copia de `endpoint.body` o se cambia el
  modo del body.
- **Alternatives considered**:
  - *Probar solo funciones puras sin `scanEndpoints`*: no cubriría la integración entre el
    walker, la detección de rutas C# y el body; se combinan ambas (las pruebas de AC usan el
    escáner completo con fixtures temporales).
  - *Levantar el servidor real y llamar al endpoint HTTP en todas las pruebas*: añade puertos
    y estado global; basta con `scanEndpoints` para el escáner y la prueba web simulada para
    la UI, dejando la ruta HTTP sin cambios.

## R9. Entrega y documentación

- **Decision**: Al implementar se actualizan `docs/flujo-implementacion.md` (estado de la
  spec, catálogo con la fila `011-csharp-dto-body` y tabla 3.6) y `README.md` (descriptor de
  la vista Proyectos para C#). Antes del commit se ejecutan `rushx build` y
  `rushx pack-update` en `apps/desktop` para regenerar `updates/latest.json` y
  `updates/files/**`, que van en el mismo commit que la spec; si se entrega como release se
  sube la versión en `apps/desktop/package.json` y se generan instaladores en la plataforma
  actual. No se versionan `installers/`, `apps/desktop/release/` ni `apps/api/data/`.
- **Rationale**: Es el flujo operativo documentado en `docs/flujo-implementacion.md` y
  mantiene la app instalada actualizable con el mismo commit.
- **Alternatives considered**:
  - *Omitir `updates/`*: CI en `main` rechazaría el push por no corresponder a la
    compilación actual.
  - *Incluir instaladores en Git*: están ignorados por diseño y se generan por plataforma.
