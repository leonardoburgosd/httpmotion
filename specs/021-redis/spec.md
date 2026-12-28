# Feature Specification: Redis (PUB/SUB, listas y streams)

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (Redis)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- HttpMotion solo habla HTTP con `fetch` (`apps/api/src/proxy.ts`); no entiende el protocolo
  RESP de Redis ni sus patrones de cola/eventos (`PUBLISH`/`SUBSCRIBE`, `LPUSH`/`BRPOP`,
  `XADD`/`XREAD`).
- `apps/api/package.json` solo depende de `express`; no existe cliente Redis.
- El editor guarda `RequestDef` REST; no hay modelo de conexión Redis ni de mensajes de
  canal/lista/stream.
- El navegador no puede abrir un socket TCP a Redis; el cliente vive en el API local.
- Esta spec es independiente de 013 y de las demás specs de brokers (019, 020, 022, 023).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar a Redis y publicar/consumir en un canal (PUB/SUB) (Priority: P1)

Como desarrollador que prueba eventos con Redis Pub/Sub, quiero conectar con la URL de Redis,
suscribirme a un canal y publicar mensajes para verlos en vivo, para probar publicadores y
suscriptores sin `redis-cli`.

**Why priority**: Pub/Sub es el caso más común y el mínimo viable de Redis como broker.

**Independent Test**: Se puede probar con un Redis de prueba local: se conecta con
`redis://127.0.0.1:<puerto>`, se suscribe a `eventos`, se publica `hola` en `eventos` y el
mensaje aparece en la lista con canal y hora.

**Acceptance Scenarios**:

1. **AC-001** — **Given** una conexión Redis con URL `redis://127.0.0.1:<puerto>/0` y nombre
   `Local`, **When** el usuario pulsa "Conectar", **Then** el API abre la conexión con
   `ioredis`, responde a `PING` con `PONG` y la UI muestra "Conectado" con el tiempo de
   conexión y la base seleccionada; **Given** una URL con esquema distinto de `redis://`/
   `rediss://` o un Redis caído, **Then** se muestra `Indica una URL redis:// o rediss://.` o
   `No se pudo conectar: ECONNREFUSED.` y el estado sigue "Desconectado".
2. **AC-002** — **Given** la conexión abierta, **When** el usuario se suscribe al canal
   `eventos` (y al patrón `pedidos.*`) y publica `hola` en `eventos`, **Then** la UI muestra
   "Suscrito a 2 patrones" y la lista recibe una entrada con tipo `mensaje`, patrón `eventos`,
   canal `eventos`, datos `hola`, hora ISO y tamaño; una publicación en `pedidos.nuevo` llega
   con tipo `pmessage`, patrón `pedidos.*` y canal `pedidos.nuevo`; una publicación en un canal
   no suscrito no aparece.
3. **AC-003** — **Given** el canal suscrito, **When** se publica un mensaje binario (base64) o
   muy largo, **Then** el mensaje se muestra como `binario` con base64 o truncado a 1 048 576
   bytes (1 MiB) con `Mensaje truncado: supera 1 MiB.` sin cortar la suscripción; **Given** el
   usuario pulsa "Publicar" en un canal sin suscriptores, **Then** la UI muestra
   `Publicado en 0 suscriptores.` igual que responde `PUBLISH`.

---

### User Story 2 - Listas como cola (LPUSH/BRPOP) y streams (XADD/XREAD) (Priority: P1)

Como desarrollador que prueba colas con listas Redis o streams, quiero insertar y consumir
elementos de una lista y leer/añadir entradas de un stream, para ver los mensajes tal como los
recibiría mi consumidor.

**Why priority**: Las listas y los streams son las verdaderas "colas" de Redis; sin ellos la
spec solo cubriría Pub/Sub, que no persiste.

**Independent Test**: Se puede probar con un Redis de prueba local: se hace `LPUSH cola hola`,
se consume con `BRPOP cola 5` y aparece `hola`; se hace `XADD stream * campo valor` y se lee
con `XREAD COUNT 10 STREAMS stream 0-0`.

**Acceptance Scenarios**:

1. **AC-004** — **Given** la conexión abierta, **When** el usuario envía `LPUSH` en la lista
   `cola` con el elemento `hola` (y otro `mundo`), **Then** la UI muestra la longitud resultante
   `2` y `Elemento insertado.`; **When** se consume la lista con `BRPOP cola 5` (bloqueo de
   5 s), **Then** la entrada aparece con valor `mundo` (el último en entrar), lista `cola` y
   hora; si la lista estaba vacía, tras 5 s se muestra `Sin elementos en la lista durante 5 s.`
2. **AC-005** — **Given** la conexión abierta, **When** el usuario añade al stream `eventos`
   los campos `tipo=pedido` y `id=7` con `XADD eventos * ...`, **Then** la UI muestra el `id`
   generado (`<ms>-<seq>`), y al leer el stream con `XREAD COUNT 10 STREAMS eventos 0-0` se
   muestra la entrada con ese id, campos y hora; **When** se lee con `XREAD BLOCK 5000` desde
   el último id, **Then** las entradas nuevas se añaden a medida que llegan y si no llegan en
   5 s se muestra `Sin entradas nuevas durante 5 s.`.
3. **AC-006** — **Given** la lista/stream con elementos, **When** el usuario pulsa "Limpiar
   lista" (UI), **Then** la vista queda vacía sin borrar datos en Redis (no se ejecuta `DEL`);
   **When** el usuario pulsa "Vaciar cola" (acción explícita con confirmación), **Then** el API
   ejecuta `DEL cola` y la UI muestra `Cola vaciada.` y la lista vacía.

---

### User Story 3 - Autenticación, límites, comandos rechazados y guardado (Priority: P2)

Como desarrollador que prueba Redis con contraseña o que necesita ejecutar un comando de
lectura concreto, quiero autenticarme con usuario/contraseña, ver sólo comandos permitidos,
guardar conexiones y no bloquear la app con canales ruidosos.

**Why priority**: Muchos Redis reales tienen `requirepass`/ACL y la seguridad exige no exponer
comandos arbitrarios; los límites protegen la app.

**Independent Test**: Se puede probar con un Redis de prueba con `requirepass`, un canal con
600 mensajes y un intento de comando no permitido.

**Acceptance Scenarios**:

1. **AC-007** — **Given** una conexión Redis con `username`, `password` (o solo `password`)
   guardada, **When** se conecta, **Then** el API pasa las credenciales a `ioredis`, la
   contraseña nunca se devuelve en respuestas, logs ni fixtures (la UI muestra `hasPassword:
   true` y la enmascara), y una contraseña incorrecta muestra
   `No se pudo conectar: WRONGPASS invalid username-password pair.`; **Given** `rediss://`
   con certificado autofirmado, **Then** `No se pudo conectar: certificado no válido.` y no hay
   opción de ignorarlo.
2. **AC-008** — **Given** la conexión abierta, **When** el usuario intenta ejecutar un comando
   fuera de la lista permitida (`GET`, `SET`, `DEL`, `KEYS`, `FLUSHALL`, `CONFIG`, `EVAL`,
   `SCRIPT`, `MULTI`…), **Then** el API lo rechaza con `400 { error: "El comando no está
   permitido." }` sin llamar a Redis; solo se permiten `PUBLISH`, `SUBSCRIBE`, `PSUBSCRIBE`,
   `LPUSH`, `RPUSH`, `LPOP`, `RPOP`, `BRPOP`, `LLEN`, `XADD`, `XREAD`, `XLEN`, `PING` y
   `DEL` solo desde "Vaciar cola" con confirmación.
3. **AC-009** — **Given** un canal o stream ruidoso, **When** la lista supera 500 entradas
   recibidas, **Then** se conservan las 500 más recientes; **Given** una conexión guardada con
   nombre, URL, usuario, contraseña, canal/patrón, lista, stream y borrador, **When** se
   recarga la vista, **Then** se recupera y la contraseña se conserva solo en el API; **When**
   se elimina, **Then** desaparece y si no quedan se muestra
   `Aún no hay conexiones Redis guardadas.`.

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista Redis dentro de HttpMotion, quiero que la vista muestre los
estados de carga, vacío, error, éxito y deshabilitado para saber qué está pasando y qué puedo hacer.

**Why priority**: La constitución (principio III) exige que toda spec declare y la UI
implemente los cinco estados; sin este criterio no hay prueba que los cubra.

**Independent Test**: Se puede probar con `@testing-library/react`, jsdom y el API simulado:
se monta la vista, se simula carga, lista vacía, error del API, éxito y acciones
deshabilitadas, y se comprueba cada mensaje y atributo.

**Acceptance Scenarios**:

1. **AC-010** — **Given** la vista abierta, **When** está cargando, la lista está vacía, el
   API devuelve un error, una acción termina con éxito o una acción no aplica (sin conexión o
   sin datos), **Then** se muestran respectivamente los textos de `loading`, `empty`, `error`,
   `success` y `disabled` declarados en el contrato UI, los errores en un banner
   `role="alert"`, los estados con `role="status"`, el foco es visible y los botones no
   aplicables tienen `disabled`; ninguna de estas transiciones lanza errores a consola ni
   borra los datos ya cargados.

---

### Edge Cases

- URL con base `redis://host:6379/2`: se selecciona la base 2; sin base, 0.
- `SUBSCRIBE`/`PSUBSCRIBE` usan una segunda conexión de solo lectura (`duplicate()`), porque la
  conexión en modo suscripción no admite `PUBLISH` ni otros comandos.
- Patrón `PSUBSCRIBE` con `*`, `?`, `[...]`: se acepta tal cual; máximo 10 patrones.
- `LPUSH` precede y `RPUSH` añade al final; la UI muestra el valor exacto de `LLEN` tras
  insertar.
- Elementos y campos de stream vacíos: permitidos (string vacío), con tamaño 0.
- Campos de stream con nombre repetido: se muestran todos en orden, sin sobreescribir.
- Stream con `MAXLEN` no aplica: se usa `XADD key *`.
- `XREAD` sin `COUNT`: se envía `COUNT 100` por defecto.
- `PUBLISH` en un canal con 10 000 suscriptores: la respuesta (número) se muestra tal cual.
- Reconexión automática: no hay; si Redis cierra la conexión se muestra
  `Conexión cerrada por Redis.` y el estado vuelve a "Desconectado".
- Publicar sin conexión: botón deshabilitado y error `La conexión no está abierta.`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST conectar a Redis `redis://`/`rediss://` desde el API local con
  `ioredis` (dependencia justificada en `plan.md`), soportando base, usuario/contraseña, TLS con
  validación de certificados y `PING` de comprobación.
- **FR-002**: El sistema MUST suscribirse a canales (`SUBSCRIBE`) y patrones (`PSUBSCRIBE`)
  usando una conexión duplicada, y MUST entregar cada mensaje con tipo (`message`/`pmessage`),
  patrón, canal, datos y tamaño.
- **FR-003**: El sistema MUST publicar mensajes en un canal en modo texto, JSON o binario
  (base64) y MUST mostrar el número de suscriptores que devuelve `PUBLISH`.
- **FR-004**: El sistema MUST soportar listas como cola (`LPUSH`, `RPUSH`, `LPOP`, `RPOP`,
  `BRPOP` con timeout configurable 1–60 s, `LLEN`) y streams (`XADD key *`, `XREAD COUNT
  n [BLOCK ms] STREAMS key id`, `XLEN`), mostrando las entradas con id, campos y hora.
- **FR-005**: El sistema MUST permitir únicamente los comandos de la lista blanca de AC-008 y
  MUST rechazar cualquier otro antes de llamar a Redis; `DEL` solo se permite desde la acción
  explícita "Vaciar cola" con confirmación en la UI.
- **FR-006**: El sistema MUST conservar en memoria hasta 500 entradas por conexión (se
  conservan las más recientes), truncar entradas de más de 1 MiB con aviso y detener
  suscripciones y `BRPOP`/`XREAD` bloqueados al cancelar, desconectar o cerrar la app.
- **FR-007**: El sistema MUST guardar conexiones Redis (nombre, URL, usuario, contraseña,
  canal/patrón, lista, stream y borrador) en `store.json`; la contraseña nunca se devuelve al
  navegador ni aparece en logs y las entradas no se persisten.
- **FR-008**: El sistema MUST mostrar los errores de Redis con su nombre estándar
  (`WRONGPASS`, `NOAUTH`, `ERR wrongtype`, `BUSYGROUP`) en español o con el nombre estándar,
  sin filtrar rutas internas.
- **FR-009**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` para conexión, Pub/Sub, listas y streams; toda entrada del navegador se valida
  campo a campo en el API con Zod y devuelve `{ "error": string }` con status 400.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/` (con un
  servidor Redis de prueba en `127.0.0.1` o contenedor local, o un simulador RESP), 
  `apps/web/test/` y `packages/shared/test/`, y la fase de entrega obligatoria de
  `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `RedisDef = { id: string; name: string; url: string; username: string;
  hasPassword: boolean; channels: string[]; patterns: string[]; list: string; stream: string;
  streamFields: KeyValue[]; draft: { channel: string; message: string; mode: 'text' | 'json' |
  'binary' }; brpopTimeoutSeconds: number; createdAt: string; updatedAt: string }`;
  `RedisDefInput` con `password?: string` y `clearPassword?: boolean`; `RedisEntry = { seq:
  number; at: string; kind: 'message' | 'pmessage' | 'list' | 'stream' | 'system'; channel?:
  string; pattern?: string; list?: string; stream?: string; streamId?: string;
  fields?: Record<string, string>; data?: string; encoding?: 'utf8' | 'base64'; bytes: number;
  truncated?: boolean; message?: string }`; `RedisConnectionStatus = { id: string;
  state: 'disconnected' | 'connecting' | 'connected'; subscribed: string[]; connectMs: number |
  null; error: string | null }`; `RedisPublishResult = { receivers: number; timeMs: number }`;
  `RedisPushResult = { length: number }`; `RedisStreamAddResult = { id: string }`;
  `AppState` añade `redisDefs: RedisDef[]`.
- **Validation rules**: `url` `^rediss?://` con host y base opcional 0–15; `channels` y
  `patterns` máximo 10 cada uno, 1–200 caracteres; `list`/`stream` nombres 1–200;
  `streamFields` como `KeyValue[]` máximo 50; `brpopTimeoutSeconds` entero 1–60; `mode` en
  `text|json|binary`; `message` ≤ 1 MiB; `name` 1–120.
- **Breaking change**: no; `AppState` añade `redisDefs` con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/redis` | — | `200 RedisDef[]` (sin contraseña) | `500 { error }` |
| `POST` | `/api/redis` | `RedisDefInput` | `201 RedisDef` | `400 { error }`; `500` |
| `PUT` | `/api/redis/:redisId` | `RedisDefInput` | `200 RedisDef` | `400 { error }`; `500` |
| `DELETE` | `/api/redis/:redisId` | — | `204` | `400 { error: "Conexión Redis no encontrada." }` |
| `POST` | `/api/redis/:redisId/connect` | `{}` | `200 { status }` | `400 { error }`; `502 { error: "No se pudo conectar: ..." }` |
| `POST` | `/api/redis/:redisId/disconnect` | — | `200 { status }` | `400 { error }`; `500` |
| `POST` | `/api/redis/:redisId/subscribe` | `{ channels?: string[], patterns?: string[] }` | `200 { status }` | `400 { error }`; `409 { error: "La conexión no está abierta." }` |
| `POST` | `/api/redis/:redisId/unsubscribe` | — | `200 { status }` | `400 { error }`; `500` |
| `POST` | `/api/redis/:redisId/publish` | `{ channel, message, mode }` | `200 RedisPublishResult` | `400 { error }`; `409 { error: "La conexión no está abierta." }` |
| `POST` | `/api/redis/:redisId/list/push` | `{ key, values: string[], side: 'left' \| 'right' }` | `200 RedisPushResult` | `400 { error }`; `409 { error }` |
| `POST` | `/api/redis/:redisId/list/pop` | `{ key, side: 'left' \| 'right', timeoutSeconds?: number }` | `200 { entry }` | `400 { error }`; `404 { error: "Sin elementos en la lista durante <n> s." }`; `409 { error }` |
| `POST` | `/api/redis/:redisId/stream/add` | `{ key, fields: KeyValue[] }` | `200 RedisStreamAddResult` | `400 { error }`; `409 { error }` |
| `POST` | `/api/redis/:redisId/stream/read` | `{ key, count?, blockMs?, afterId? }` | `200 { entries }` | `400 { error }`; `404 { error: "Sin entradas nuevas durante <n> s." }`; `409 { error }` |
| `DELETE` | `/api/redis/:redisId/list/:key` | `{}` | `204` (ejecuta `DEL <key>`) | `400 { error }`; `409 { error }` |
| `GET` | `/api/redis/:redisId/entries` | `?after=<seq>` | `200 { status, entries }` | `400 { error }`; `500` |
| `DELETE` | `/api/redis/:redisId/entries` | — | `204` (solo limpia la UI) | `500 { error }` |

- El API mantiene `Map<redisId, { client, subscriber, entries, status }>` en memoria; las
  entradas se entregan a la web por polling ligero (`GET .../entries?after=<seq>` cada 300 ms)
  o SSE interno.
- Las operaciones bloqueantes (`BRPOP`, `XREAD BLOCK`) se ejecutan en la conexión principal y
  se cancelan con `AbortController`/`client.disconnect()` al desconectar o cerrar la app.
- `GET /api/redis` y mutaciones nunca incluyen la contraseña; la URL se enmascara en lectura
  (`redis://user:[oculto]@host:6379/0`).

#### UI (`apps/web`)

- **Screen/component**: nueva vista `RedisView` (`apps/web/src/components/RedisView.tsx`);
  `TitleBar.View` añade `'redis'` con etiqueta `Redis`; nuevas entradas `api.redis*` en
  `apps/web/src/lib/client.ts`.
- **Props/state**: sin props externas; posee la conexión seleccionada, las pestañas
  `Pub/Sub`, `Listas`, `Streams`, los borradores y la lista de entradas.
- **States**: `loading` ("Cargando conexiones Redis…"), `empty` ("Aún no hay conexiones Redis
  guardadas." / "Sin entradas todavía."), `error` (banner `role="alert"`), `success`
  ("Conectado", "Suscrito a N patrones.", "Publicado en N suscriptores.", "Elemento
  insertado.", "Cola vaciada."), `disabled` ("Publicar"/"Insertar"/"Consumir" deshabilitados
  sin conexión; "Desuscribir" solo suscrito; "Vaciar cola" requiere confirmación).
- **Interactions**: "Conectar"/"Desconectar", "Suscribir"/"Desuscribir", "Publicar",
  "LPUSH"/"RPUSH"/"LPOP"/"RPOP"/"BRPOP", "Añadir al stream"/"Leer stream", "Limpiar lista",
  "Vaciar cola", "Guardar"; `Ctrl/Cmd + Enter` publica en Pub/Sub.
- **Accessibility**: entradas con `<ul>` y `aria-live="polite"`, estado con `role="status"`,
  confirmación de "Vaciar cola" con `role="alertdialog"`, campos con `<label>`, foco visible y
  contraste de la paleta actual.
- **Copy (es)**: `Redis`, `Nueva conexión Redis`, `Nombre`, `URL`, `Usuario`, `Contraseña`,
  `Canales`, `Patrones`, `Lista`, `Stream`, `Campos`, `Canal`, `Mensaje`, `Modo`, `Texto`,
  `JSON`, `Binario (base64)`, `Publicar`, `Suscribir`, `Desuscribir`, `LPUSH`, `RPUSH`,
  `LPOP`, `RPOP`, `BRPOP`, `Bloqueo (s)`, `Añadir al stream`, `Leer stream`, `Id`,
  `Limpiar lista`, `Vaciar cola`, `Guardar`, `Conectado`, `Desconectado`,
  `Suscrito a N patrones.`, `Publicado en N suscriptores.`, `Elemento insertado.`,
  `Cola vaciada.`, `Sin entradas todavía.`, `Sin elementos en la lista durante 5 s.`,
  `Sin entradas nuevas durante 5 s.`, `Mensaje truncado: supera 1 MiB.`,
  `La conexión no está abierta.`, `El comando no está permitido.`,
  `No se pudo conectar: WRONGPASS invalid username-password pair.`,
  `¿Vaciar la cola "<key>" en Redis?`, `Aún no hay conexiones Redis guardadas.`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `redisDefs: RedisDef[]` (contraseña solo en disco; el API nunca
  la devuelve). Las entradas y el estado de conexión no se persisten.
- **Migration**: `load()` tolera ausencia de `redisDefs` y lo crea como `[]`; entradas
  inválidas se descartan.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **RedisDef**: conexión guardada a Redis con canales, patrones, lista, stream y borrador.
- **RedisEntry**: mensaje de Pub/Sub, elemento de lista, entrada de stream o aviso de sistema.
- **RedisConnectionStatus / RedisPublishResult / RedisPushResult / RedisStreamAddResult**:
  estado y resultados efímeros.

### Non-Goals *(mandatory)*

- Otros brokers (RabbitMQ, Kafka, MQTT, SQS, NATS): cada uno tiene su propia spec (019, 020,
  022, 023).
- Consola Redis genérica (`GET`/`SET`/`KEYS`/`EVAL`/`MULTI`), scripts Lua, transacciones,
  pipelines, keyspace notifications, Redis Streams consumer groups (`XGROUP`/`XREADGROUP`/
  `XACK`) y `XAUTOCLAIM`.
- Redis Cluster, Sentinel, réplicas, pub/sub sharded (`SSUBSCRIBE`) ni ACL management.
- Interfaz de administración (listar claves, borrar claves distintas de "Vaciar cola",
  `INFO`, `CONFIG`, `MONITOR`).
- Reconexión automática, resubscripción tras reconectar ni consumidores concurrentes múltiples
  por conexión.
- Modificar `/api/proxy` o la detección de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un mensaje publicado en un canal suscrito aparece con tipo `message` o
  `pmessage`, canal, patrón, datos y tamaño en el 100 % de las ejecuciones de prueba.
- **SC-002**: `LPUSH`/`RPUSH`/`LPOP`/`RPOP`/`BRPOP` y `XADD`/`XREAD` devuelven los valores y
  campos exactos, incluidos los mensajes bloqueantes con timeout, en el 100 % de las pruebas.
- **SC-003**: El 100 % de los comandos fuera de la lista permitida se rechaza con 400 en
  español sin llegar a Redis, y las credenciales nunca aparecen en respuestas ni logs.
- **SC-004**: Las listas nunca superan 500 entradas por conexión y las entradas > 1 MiB se
  truncan con aviso sin cortar la suscripción.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, con pruebas `[AC-XXX]` para
  AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] conexión Redis con URL redis://127.0.0.1:<puerto>/0` |
| FR-002 | AC-002, AC-003 | `[AC-002] conexión abierta`; `[AC-003] canal suscrito` |
| FR-003 | AC-002, AC-003 | `[AC-002] conexión abierta`; `[AC-003] canal suscrito` |
| FR-004 | AC-004, AC-005 | `[AC-004] conexión abierta`; `[AC-005] conexión abierta` |
| FR-005 | AC-006, AC-008 | `[AC-006] lista/stream con elementos`; `[AC-008] conexión abierta` |
| FR-006 | AC-003, AC-009 | `[AC-003] canal suscrito`; `[AC-009] canal o stream ruidoso` |
| FR-007 | AC-007, AC-009 | `[AC-007] conexión Redis con username, password (o solo`; `[AC-009] canal o stream ruidoso` |
| FR-008 | AC-001, AC-007, AC-010 | `[AC-001] conexión Redis con URL redis://127.0.0.1:<puerto>/0`; `[AC-007] conexión Redis con username, password (o solo`; `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-010 | `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El usuario tiene un Redis accesible (local o de desarrollo) con permisos para Pub/Sub y
  listas/streams; las pruebas levantan un Redis de prueba en contenedor local o un simulador
  RESP en `127.0.0.1`, sin depender de la nube.
- La dependencia `ioredis` se justifica en `plan.md` como cliente Redis en JavaScript puro sin
  dependencias nativas, empaquetable con esbuild en `api.cjs`.
- La contraseña Redis se guarda en `store.json` del directorio de datos del usuario, igual que
  la API key de IA.
- La entrega sigue `docs/flujo-implementacion.md`.
