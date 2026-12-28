# Feature Specification: Apache Kafka

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (Kafka)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- HttpMotion solo habla HTTP con `fetch` (`apps/api/src/proxy.ts`); no conoce brokers Kafka,
  topics, particiones, consumer groups ni offsets.
- `apps/api/package.json` solo depende de `express`; no existe cliente Kafka.
- El editor guarda `RequestDef` REST; no hay modelo de conexión Kafka ni de mensajes con
  clave/valor/headers.
- Kafka usa su propio protocolo binario sobre TCP (puerto 9092, 9093 con TLS, SASL
  PLAIN/SCRAM); el navegador no puede abrirlo, así que el cliente vive en el API local.
- Esta spec es independiente de 013 y de las demás specs de brokers (019, 021–023); cada
  broker tiene su propia spec, contrato y dependencia.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar a Kafka y producir un mensaje (Priority: P1)

Como desarrollador que prueba un topic Kafka local, quiero conectar con los brokers, producir
un mensaje con clave, valor y headers en un topic, y ver la partición y el offset asignados,
para probar productores sin escribir código.

**Why priority**: Producir es el mínimo viable y da confirmación inmediata de partición/offset.

**Independent Test**: Se puede probar con un Kafka de prueba local (o un broker Kafka en
contenedor): se conecta con `127.0.0.1:<puerto>`, se produce `{ "pedido": 1 }` en el topic
`pedidos` con clave `pedido-1` y se recibe la confirmación `partition`/`offset`.

**Acceptance Scenarios**:

1. **AC-001** — **Given** una conexión Kafka con `clientId` `httpmotion`, brokers
   `127.0.0.1:<puerto>`, sin SASL ni TLS, **When** el usuario pulsa "Conectar", **Then** el
   API crea un `Kafka`/`Admin` de `kafkajs`, comprueba la conexión con `admin.connect()`, la UI
   muestra "Conectado" con el tiempo de conexión y lista los topics si el usuario pulsa
   "Listar topics"; **Given** brokers con formato inválido (`hola`) o un broker caído, **Then**
   se muestra `Indica brokers con formato host:puerto separados por coma.` o
   `No se pudo conectar: ECONNREFUSED.` y el estado sigue "Desconectado".
2. **AC-002** — **Given** la conexión abierta, **When** el usuario produce en el topic
   `pedidos` con clave `pedido-1`, valor JSON `{"pedido":1}`, acks `all` y headers
   `x-origen: pruebas`, **Then** el API usa `producer.send` con `acks: -1`, `key`, `value`,
   `headers` y `contentType: application/json`, y la UI muestra `Mensaje producido.` con
   `partition`, `offset`, `timestamp` y duración en ms; **Given** el topic no existe y
   `createTopic` está desactivado, **Then** se muestra el error del broker
   `UNKNOWN_TOPIC_OR_PARTITION`; si está activado, se crea el topic con `numPartitions` y
   `replicationFactor` configurados y se produce.
3. **AC-003** — **Given** un mensaje con clave vacía, valor binario (base64) y headers
   `trace: abc`, **When** se produce, **Then** el consumidor de prueba recibe `key: null`, el
   valor con los bytes exactos y el header `trace` con valor `abc`; **Given** el valor supera
   1 048 576 bytes (1 MiB), **Then** se muestra `El mensaje supera 1 MiB.` y no se produce
   (límite por defecto de Kafka).

---

### User Story 2 - Consumir un topic desde un grupo (Priority: P1)

Como desarrollador que prueba consumidores Kafka, quiero consumir un topic eligiendo grupo,
desde el inicio o desde el final, ver los mensajes con partición, offset, clave y headers, y
decidir si confirmo el offset, para depurar el consumo sin tocar `kafka-console-consumer`.

**Why priority**: Consumir con control de offsets es la otra mitad del protocolo y lo que más
dudas genera.

**Independent Test**: Se puede probar con un topic `pedidos` con un mensaje: la UI se
suscribe con grupo `httpmotion-ui` y `fromBeginning: true`, muestra el mensaje y confirma el
offset.

**Acceptance Scenarios**:

1. **AC-004** — **Given** la conexión abierta, **When** el usuario consume el topic `pedidos`
   con grupo `httpmotion-ui`, `fromBeginning` activado y `autoCommit` desactivado, **Then** la
   UI muestra "Consumiendo" y cada mensaje aparece con topic, partición, offset, hora ISO,
   clave (texto o base64), valor decodificado (UTF-8 o base64 si es binario), headers y tamaño
   en bytes; **Given** el topic no existe, **Then** se muestra `No se pudo consumir:
   UNKNOWN_TOPIC_OR_PARTITION.` y el estado sigue "Desconectado".
2. **AC-005** — **Given** un mensaje consumido sin confirmar, **When** el usuario pulsa
   "Confirmar offset", **Then** el API envía `commitOffsets` para esa partición/offset y la
   entrada pasa a "Confirmado"; **When** pulsa "Saltar", **Then** avanza el offset sin marcar
   el mensaje como confirmado y lo muestra como "Omitido"; **Given** `autoCommit` activado,
   **Then** las entradas se muestran como "Confirmado (auto)" y no hay botones por mensaje.
3. **AC-006** — **Given** una suscripción activa, **When** el usuario pulsa "Detener consumo",
   se desconecta o se cierra la app, **Then** el API llama `consumer.disconnect()` (y
   `consumerGroup` sigue existiendo con sus offsets confirmados), los mensajes no confirmados se
   vuelven a entregar al reconectar con el mismo grupo y la UI muestra "Consumo detenido.".

---

### User Story 3 - SASL/TLS, topics, límites y guardado (Priority: P2)

Como desarrollador que prueba Kafka con autenticación SASL o TLS, o que necesita crear topics
de prueba, quiero configurar SASL PLAIN/SCRAM y TLS, crear o listar topics, guardar conexiones
y que la app no se bloquee con topics ruidosos.

**Why priority**: La mayoría de clústeres reales exigen SASL/TLS y crear topics de prueba;
sin esto la prueba queda limitada a Kafka local sin auth.

**Independent Test**: Se puede probar con un Kafka de prueba con SASL PLAIN (o SCRAM-SHA-256),
un topic `pruebas` creado desde la UI y un topic con 600 mensajes.

**Acceptance Scenarios**:

1. **AC-007** — **Given** una conexión con SASL `PLAIN` (usuario `admin`, contraseña
   guardada), TLS activado y `rejectUnauthorized: true`, **When** se conecta, **Then** el API
   pasa `sasl` y `ssl` a `kafkajs`, la contraseña nunca se devuelve en respuestas, logs ni
   fixtures (se muestra `hasPassword: true` y la UI la enmascara), y una contraseña incorrecta
   muestra `No se pudo conectar: SASL Authentication Failed.`; **Given** SASL `SCRAM-SHA-256`
   o `SCRAM-SHA-512`, **Then** se configuran igual; **Given** TLS con certificado autofirmado,
   **Then** `No se pudo conectar: certificado no válido.` y no hay opción de ignorarlo.
2. **AC-008** — **Given** la conexión abierta, **When** el usuario pulsa "Listar topics",
   **Then** la UI muestra los topics (excluyendo los internos `__consumer_offsets` y `__txn`
   salvo que se active "Mostrar internos"); **When** crea el topic `pruebas` con 3 particiones
   y factor de réplica 1, **Then** el API ejecuta `admin.createTopics` y el topic aparece en la
   lista; **Given** un nombre de topic inválido (caracteres fuera de `[a-zA-Z0-9._-]`, más de
   249 caracteres o `.`/`..`), **Then** se muestra `El nombre del topic no es válido.` sin
   llamar al broker.
3. **AC-009** — **Given** un topic que entrega mensajes sin parar, **When** la lista supera 500
   mensajes recibidos, **Then** se conservan los 500 más recientes y los antiguos se descartan
   sin confirmar su offset; **Given** la UI muestra un mensaje de más de 1 MiB, **Then** se
   marca `Mensaje descartado: supera 1 MiB.` y no se confirma; **Given** una conexión guardada
   con nombre, brokers, clientId, SASL, TLS, topic, grupo, `fromBeginning`, `autoCommit` y
   borrador, **When** se recarga la vista, **Then** se recupera y la contraseña se conserva
   solo en el API; **When** se elimina, **Then** desaparece y si no quedan se muestra
   `Aún no hay conexiones Kafka guardadas.`.

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista Kafka dentro de HttpMotion, quiero que la vista muestre los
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

- Varios brokers (`host1:9092,host2:9092`): se aceptan separados por coma sin espacios o con
  espacios recortados.
- `fromBeginning` y grupo con offset confirmado: `fromBeginning` solo se aplica si el grupo no
  tiene offset confirmado para la partición (comportamiento estándar de Kafka).
- `key` no UTF-8: se muestra en base64 con la etiqueta `binario`.
- Headers con valores binarios: se muestran como base64 si no son UTF-8 válidos.
- Topic con compactación (`cleanup.policy=compact`): se trata como cualquier otro topic.
- Mensaje con `timestamp` del productor distinto del `timestampType`: se muestra el
  `timestamp` que entrega el broker y `timestampType`.
- Consumo de varias particiones: los mensajes llegan intercalados; cada entrada lleva su
  partición y offset para ordenar mentalmente.
- Reconexión automática: no hay; si el broker cierra la sesión se muestra
  `No se pudo conectar: conexión cerrada por el broker.` y el estado vuelve a "Desconectado".
- Producir sin conexión: botón deshabilitado y error `La conexión no está abierta.`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST conectar a clústeres Kafka desde el API local con `kafkajs`
  (dependencia justificada en `plan.md`), aceptando lista de brokers `host:puerto`, `clientId`,
  y opcionalmente SASL `PLAIN`/`SCRAM-SHA-256`/`SCRAM-SHA-512` y TLS con validación de
  certificados.
- **FR-002**: El sistema MUST producir mensajes en un topic con clave opcional (texto o
  binaria), valor (texto, JSON o binario base64), headers y `acks` configurable
  (`all`/`1`/`0`), informando `partition`, `offset`, `timestamp` y tiempo; MUST crear el topic
  si está configurado y validar el nombre.
- **FR-003**: El sistema MUST consumir un topic con un consumer group (`groupId`),
  `fromBeginning` y `autoCommit` configurables, y MUST entregar cada mensaje con topic,
  partición, offset, timestamp, clave, valor (UTF-8 o base64), headers y tamaño.
- **FR-004**: El sistema MUST permitir confirmar el offset o saltar un mensaje cuando
  `autoCommit` está desactivado, con estado posterior visible (`Confirmado`, `Omitido`,
  `Confirmado (auto)`).
- **FR-005**: El sistema MUST listar topics, crear topics con particiones y factor de réplica,
  y ocultar topics internos salvo que se pida mostrarlos.
- **FR-006**: El sistema MUST conservar en memoria hasta 500 mensajes recibidos por
  conexión/topic sin confirmar automáticamente los descartados, descartar mensajes de más de
  1 MiB sin confirmar, y detener el consumo al pedirlo, desconectar o cerrar la app.
- **FR-007**: El sistema MUST guardar conexiones Kafka (nombre, brokers, clientId, SASL
  usuario/contraseña, TLS, topic, grupo, `fromBeginning`, `autoCommit`, `createTopic` y
  borrador) en `store.json`; la contraseña nunca se devuelve al navegador ni aparece en logs y
  la lista de mensajes no se persiste.
- **FR-008**: El sistema MUST mostrar los errores de Kafka con su nombre estándar
  (`UNKNOWN_TOPIC_OR_PARTITION`, `SASL Authentication Failed`, `TOPIC_ALREADY_EXISTS`,
  `INVALID_TOPIC_EXCEPTION`) en español o con el nombre estándar, sin filtrar rutas internas.
- **FR-009**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` para conexión, producción, consumo y topics; toda entrada del navegador se valida
  campo a campo en el API con Zod y devuelve `{ "error": string }` con status 400.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/` (con un
  broker Kafka de prueba en contenedor local o un simulador del protocolo en `127.0.0.1`, sin
  depender de la nube), `apps/web/test/` y `packages/shared/test/`, y la fase de entrega
  obligatoria de `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `KafkaSaslMechanism = 'none' | 'plain' | 'scram-sha-256' | 'scram-sha-512'`;
  `KafkaDef = { id: string; name: string; brokers: string; clientId: string; sasl: {
  mechanism: KafkaSaslMechanism; username: string; hasPassword: boolean }; tls: boolean;
  topic: string; groupId: string; fromBeginning: boolean; autoCommit: boolean; createTopic: {
  enabled: boolean; numPartitions: number; replicationFactor: number }; acks: 'all' | '1' |
  '0'; draft: { key: string; value: string; mode: 'text' | 'json' | 'binary'; headers:
  KeyValue[] }; createdAt: string; updatedAt: string }`; `KafkaDefInput` con `password?:
  string` y `clearPassword?: boolean`; `KafkaMessage = { id: string; topic: string;
  partition: number; offset: string; timestamp: string | null; timestampType: string | null;
  key: string | null; keyEncoding: 'utf8' | 'base64'; value: string; valueEncoding: 'utf8' |
  'base64'; headers: Record<string, string>; bytes: number; ackState: 'pending' | 'committed'
  | 'skipped' | 'auto-committed' }`; `KafkaProduceResult = { topic: string; partition: number;
  offset: string; timestamp: string; timeMs: number }`; `KafkaConnectionStatus = { id: string;
  state: 'disconnected' | 'connecting' | 'connected'; consuming: boolean; connectMs: number |
  null; error: string | null }`; `KafkaTopic = { name: string; partitions: number;
  replicationFactor: number; internal: boolean }`; `AppState` añade `kafkaDefs:
  KafkaDef[]`.
- **Validation rules**: `brokers` lista separada por coma de `host:puerto` válidos (1–10);
  `clientId` 1–120; `sasl.mechanism` en la lista; usuario/contraseña 1–256 cuando el mecanismo
  no es `none`; `groupId` 1–249 y válido; `topic` nombre Kafka válido; `numPartitions` entero
  1–1000; `replicationFactor` entero 1–10; `acks` en `all|1|0`; `draft.value` ≤ 1 MiB;
  `draft.mode` en `text|json|binary`; `name` 1–120.
- **Breaking change**: no; `AppState` añade `kafkaDefs` con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/kafka` | — | `200 KafkaDef[]` (sin contraseña) | `500 { error }` |
| `POST` | `/api/kafka` | `KafkaDefInput` | `201 KafkaDef` | `400 { error }`; `500` |
| `PUT` | `/api/kafka/:kafkaId` | `KafkaDefInput` | `200 KafkaDef` | `400 { error }`; `500` |
| `DELETE` | `/api/kafka/:kafkaId` | — | `204` | `400 { error: "Conexión Kafka no encontrada." }` |
| `POST` | `/api/kafka/:kafkaId/connect` | `{}` | `200 { status }` | `400 { error }`; `502 { error: "No se pudo conectar: ..." }` |
| `POST` | `/api/kafka/:kafkaId/disconnect` | — | `200 { status }` | `400 { error }`; `500` |
| `GET` | `/api/kafka/:kafkaId/topics` | `?includeInternal=true` | `200 { topics: KafkaTopic[] }` | `400 { error }`; `409 { error: "La conexión no está abierta." }` |
| `POST` | `/api/kafka/:kafkaId/topics` | `{ name, numPartitions, replicationFactor }` | `201 KafkaTopic` | `400 { error }`; `409 { error: "TOPIC_ALREADY_EXISTS" }` |
| `POST` | `/api/kafka/:kafkaId/produce` | `{ topic, key, value, mode, headers, acks }` | `200 KafkaProduceResult` | `400 { error }`; `409 { error: "La conexión no está abierta." }`; `502 { error: "UNKNOWN_TOPIC_OR_PARTITION" }` |
| `POST` | `/api/kafka/:kafkaId/consume` | `{ topic, groupId, fromBeginning, autoCommit }` | `200 { consuming: true }` | `400 { error }`; `409 { error }`; `502 { error: "No se pudo consumir: ..." }` |
| `POST` | `/api/kafka/:kafkaId/stop` | — | `200 { consuming: false }` | `400 { error }`; `500` |
| `GET` | `/api/kafka/:kafkaId/messages` | `?after=<seq>` | `200 { status, messages }` | `400 { error }`; `500` |
| `POST` | `/api/kafka/:kafkaId/messages/:messageId/commit` | `{ action: 'commit' \| 'skip' }` | `200 KafkaMessage` | `400 { error }`; `409 { error: "La conexión no está abierta." }` |
| `DELETE` | `/api/kafka/:kafkaId/messages` | — | `204` (solo limpia la UI; no confirma offsets) | `500 { error }` |

- El API mantiene `Map<kafkaId, { kafka, admin, producer, consumer, messages, status }>` en
  memoria; `messages` se entrega a la web por polling ligero (`GET .../messages` cada 300 ms)
  o SSE interno.
- Los offsets propios (`fromBeginning`, commit/skip) se llevan con `consumer.commitOffsets`
  y `consumer.seek` sobre la partición del mensaje; `offset` se serializa como string (Kafka
  usa 64 bits).
- Errores del broker: se devuelve `502` con el nombre estándar cuando la conexión sigue
  abierta y el mensaje conserva el código Kafka.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `KafkaView` (`apps/web/src/components/KafkaView.tsx`);
  `TitleBar.View` añade `'kafka'` con etiqueta `Kafka`; nuevas entradas `api.kafka*` en
  `apps/web/src/lib/client.ts`.
- **Props/state**: sin props externas; posee la conexión seleccionada, el formulario de
  producción, la configuración de consumo, la lista de topics y los mensajes recibidos.
- **States**: `loading` ("Cargando conexiones Kafka…", "Cargando topics…"), `empty` ("Aún no
  hay conexiones Kafka guardadas." / "Sin mensajes todavía."), `error` (banner
  `role="alert"`), `success` ("Conectado", "Mensaje producido.", "Consumiendo"),
  `disabled` ("Producir"/"Listar topics"/"Crear topic" deshabilitados sin conexión; "Consumir"
  deshabilitado sin topic o ya consumiendo; "Confirmar offset"/"Saltar" solo sin `autoCommit`
  y en mensajes pendientes).
- **Interactions**: "Conectar"/"Desconectar", "Producir", "Listar topics", "Crear topic",
  "Consumir"/"Detener consumo", "Confirmar offset"/"Saltar", "Guardar"; `Ctrl/Cmd + Enter`
  produce.
- **Accessibility**: mensajes con `<ul>` y `aria-live="polite"`, estado con `role="status"`,
  botones de offset con `aria-label` "Confirmar offset de la partición <p> en <offset>",
  campos con `<label>`, foco visible y contraste de la paleta actual.
- **Copy (es)**: `Kafka`, `Nueva conexión Kafka`, `Nombre`, `Brokers`, `Client ID`, `SASL`,
  `Ninguno`, `PLAIN`, `SCRAM-SHA-256`, `SCRAM-SHA-512`, `Usuario`, `Contraseña`, `TLS`,
  `Topic`, `Grupo`, `Desde el inicio`, `Auto-commit`, `Crear topic si no existe`,
  `Particiones`, `Factor de réplica`, `Acks`, `Clave`, `Valor`, `Modo`, `Texto`, `JSON`,
  `Binario (base64)`, `Cabeceras`, `Producir`, `Listar topics`, `Mostrar internos`,
  `Crear topic`, `Consumir`, `Detener consumo`, `Confirmar offset`, `Saltar`, `Guardar`,
  `Conectado`, `Desconectado`, `Consumiendo`, `Mensaje producido.`, `Confirmado`, `Omitido`,
  `Confirmado (auto)`, `Sin mensajes todavía.`, `Aún no hay conexiones Kafka guardadas.`,
  `La conexión no está abierta.`, `El mensaje supera 1 MiB.`,
  `El nombre del topic no es válido.`, `No se pudo conectar: SASL Authentication Failed.`,
  `No se pudo consumir: UNKNOWN_TOPIC_OR_PARTITION.`,
  `Indica brokers con formato host:puerto separados por coma.`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `kafkaDefs: KafkaDef[]` (la contraseña SASL se guarda solo en
  disco; el API nunca la devuelve). Los mensajes y el estado de conexión no se persisten.
- **Migration**: `load()` tolera ausencia de `kafkaDefs` y lo crea como `[]`; entradas
  inválidas se descartan.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **KafkaDef**: conexión guardada a Kafka (brokers, SASL/TLS, topic, grupo, opciones de
  consumo/producción y borrador).
- **KafkaMessage**: mensaje consumido con partición, offset, clave, valor, headers y estado de
  offset.
- **KafkaProduceResult / KafkaTopic / KafkaConnectionStatus**: resultados y estado efímero.

### Non-Goals *(mandatory)*

- Otros brokers (RabbitMQ, Redis, MQTT, SQS, NATS, Pulsar): cada uno tiene su propia spec
  (019, 021–023).
- Kafka Connect, Kafka Streams, Schema Registry/Avro/Protobuf/JSON Schema, transacciones,
  exactly-once ni idempotent producer.
- Interfaz de administración completa (borrar topics, alterar particiones/configuraciones,
  ACLs, consumer groups listados por API): solo listar/crear topics y consumir.
- Control de acceso por ACL ni Kerberos/SASL/GSSAPI.
- Reconexión automática, rebalanceo manual de particiones ni consumidores concurrentes
  múltiples por conexión.
- Producir lotes (batching), programar mensajes ni transformar el cuerpo/headers.
- Modificar `/api/proxy` o la detección de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un mensaje producido con AC-002 se confirma con `partition`, `offset` y
  `timestamp`, y el consumidor de prueba lo recibe con clave, valor y headers exactos en el
  100 % de las ejecuciones.
- **SC-002**: Los mensajes no confirmados se reentregan tras reconectar con el mismo grupo, y
  los confirmados no, comprobado en el 100 % de las pruebas de AC-005 y AC-006.
- **SC-003**: El 100 % de brokers, topic, grupo, acks, particiones y mensajes inválidos
  devuelve 400 en español sin llamar al broker, y la contraseña SASL nunca aparece en
  respuestas, logs ni fixtures.
- **SC-004**: La lista de mensajes nunca supera 500 entradas sin confirmar offsets
  automáticamente y los mensajes > 1 MiB se descartan sin confirmar.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, con pruebas `[AC-XXX]` para
  AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001, AC-007 | `[AC-001] conexión Kafka con clientId httpmotion, brokers`; `[AC-007] conexión con SASL PLAIN (usuario admin, contraseña` |
| FR-002 | AC-002, AC-003 | `[AC-002] conexión abierta`; `[AC-003] mensaje con clave vacía, valor binario (base64) y` |
| FR-003 | AC-004 | `[AC-004] conexión abierta` |
| FR-004 | AC-005 | `[AC-005] mensaje consumido sin confirmar` |
| FR-005 | AC-008 | `[AC-008] conexión abierta` |
| FR-006 | AC-006, AC-009 | `[AC-006] suscripción activa`; `[AC-009] topic que entrega mensajes sin` |
| FR-007 | AC-007, AC-009 | `[AC-007] conexión con SASL PLAIN (usuario admin, contraseña`; `[AC-009] topic que entrega mensajes sin` |
| FR-008 | AC-001, AC-004, AC-010 | `[AC-001] conexión Kafka con clientId httpmotion, brokers`; `[AC-004] conexión abierta`; `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-010 | `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El usuario tiene un Kafka accesible (local o de desarrollo) con un topic o permisos para
  crearlo; las pruebas usan un broker Kafka de prueba en contenedor local o un simulador del
  protocolo en `127.0.0.1`, sin depender de la nube.
- La dependencia `kafkajs` se justifica en `plan.md` como cliente Kafka en JavaScript puro sin
  dependencias nativas, empaquetable con esbuild en `api.cjs`.
- La contraseña SASL se guarda en `store.json` del directorio de datos del usuario, igual que
  la API key de IA.
- La entrega sigue `docs/flujo-implementacion.md`.
