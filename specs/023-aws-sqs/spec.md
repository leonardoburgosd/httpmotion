# Feature Specification: AWS SQS (y SNS → SQS)

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (AWS SQS)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- HttpMotion solo habla HTTP con `fetch` (`apps/api/src/proxy.ts`); una petición a SQS exige
  firma AWS Signature V4, colas por URL, `ReceiveMessage` con visibility timeout y receipt
  handles, y no hay forma de hacerlo desde el editor.
- `apps/api/package.json` solo depende de `express`; no existe AWS SDK.
- El editor guarda `RequestDef` REST; no hay modelo de conexión AWS ni de mensajes SQS.
- El navegador no puede firmar peticiones AWS de forma segura (las credenciales quedarían
  expuestas); el cliente vive en el API local.
- Esta spec es independiente de 013 y de las demás specs de brokers (019–022).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar a SQS (LocalStack o AWS) y enviar un mensaje (Priority: P1)

Como desarrollador que prueba colas SQS (locales con LocalStack o en AWS), quiero conectar
con región, endpoint opcional y credenciales, ver mis colas, enviar un mensaje a una cola y
ver el `MessageId`, para probar productores sin AWS CLI.

**Why priority**: Enviar a una cola es el mínimo viable y valida credenciales, endpoint y cola.

**Independent Test**: Se puede probar con un servidor SQS de prueba local (o LocalStack) en
`127.0.0.1`: se conecta con endpoint `http://127.0.0.1:<puerto>`, región `us-east-1` y
credenciales de prueba, se crea la cola `pedidos`, se envía `{"pedido":1}` y se ve el
`MessageId`.

**Acceptance Scenarios**:

1. **AC-001** — **Given** una conexión SQS con región `us-east-1`, endpoint
   `http://127.0.0.1:<puerto>` (LocalStack o prueba) y credenciales `accessKeyId`/`secretKey`
   de prueba, **When** el usuario pulsa "Conectar", **Then** el API crea un `SQSClient` del
   AWS SDK v3 (`@aws-sdk/client-sqs`), ejecuta `ListQueues` y la UI muestra "Conectado" con las
   colas encontradas; **Given** una región vacía o inválida (`^[a-z]{2}-[a-z]+-\\d{1,2}$`), un
   endpoint que no es `http://`/`https://` o credenciales rechazadas, **Then** se muestra
   `Indica una región de AWS válida.`, `El endpoint debe empezar por http:// o https://.` o
   `No se pudo conectar: InvalidClientTokenId.` y el estado sigue "Desconectado".
2. **AC-002** — **Given** la conexión abierta con la cola `pedidos` seleccionada, **When** el
   usuario envía `{"pedido":1}` con `Content-Type: application/json`, atributos de mensaje
   `{ "origen": { "DataType": "String", "StringValue": "pruebas" } }`, `delaySeconds: 0` y
   `messageGroupId` vacío (cola estándar), **Then** el API ejecuta `SendMessage` y la UI
   muestra `Mensaje enviado.` con `MessageId`, `MD5OfMessageBody` y la duración en ms.
3. **AC-003** — **Given** una cola FIFO terminada en `.fifo`, **When** se envía un mensaje con
   `messageGroupId` `pedido-1` y `deduplicationId` `pedido-1-1`, **Then** se envían ambos campos
   y la UI muestra el `MessageId`; **Given** un mensaje FIFO sin `messageGroupId` o una cola
   estándar con `messageGroupId`, **Then** se muestra `Las colas FIFO requieren
   MessageGroupId.` o `MessageGroupId solo se usa en colas FIFO.` antes de llamar a AWS;
   **Given** un cuerpo de más de 262 144 bytes (256 KiB), **Then** se muestra
   `El mensaje supera el límite de SQS de 256 KiB.` y no se envía.

---

### User Story 2 - Recibir mensajes con visibility timeout y borrarlos (Priority: P1)

Como desarrollador que prueba consumidores SQS, quiero recibir mensajes de una cola, ver
cuerpo, atributos y `ApproximateReceiveCount`, y elegir si borrarlos o devolverlos a la cola,
para entender visibilidad y reintentos sin escribir código.

**Why priority**: Recibir y borrar es la otra mitad del protocolo y donde aparece el
comportamiento de visibility timeout.

**Independent Test**: Se puede probar con una cola `pedidos` que contiene un mensaje: la UI
recibe `{"pedido":1}` con `MessageId` y `receiptHandle`, pulsa "Borrar" y el mensaje
desaparece de la cola.

**Acceptance Scenarios**:

1. **AC-004** — **Given** la conexión abierta, **When** el usuario pulsa "Recibir mensajes" con
   `maxMessages: 10`, `waitTimeSeconds: 5` y `visibilityTimeout: 30`, **Then** el API ejecuta
   `ReceiveMessage` con `MessageSystemAttributeNames` `All` y `MessageAttributeNames` `All`, y
   la lista muestra cada mensaje con `MessageId`, hora ISO de recepción, cuerpo (texto UTF-8 o
   base64 si es binario), atributos de mensaje, `ApproximateReceiveCount`, `SentTimestamp` y
   tamaño en bytes; **Given** la cola vacía, tras 5 s se muestra `Sin mensajes en la cola
   durante 5 s.`; **Given** `maxMessages` 0 o más de 10, `waitTimeSeconds` fuera de 0–20 o
   `visibilityTimeout` fuera de 0–43200, **Then** se muestra el error de validación en español.
2. **AC-005** — **Given** un mensaje recibido con `receiptHandle`, **When** el usuario pulsa
   "Borrar", **Then** el API ejecuta `DeleteMessage` con ese `receiptHandle` y la entrada pasa a
   `Borrado`; **When** pulsa "Cambiar visibilidad" con `visibilityTimeout` 60, **Then** el API
   ejecuta `ChangeMessageVisibility` y la entrada pasa a `Visibilidad 60 s`; **Given** el
   `receiptHandle` ya no es válido (mensaje expiró o se borró), **Then** se muestra
   `No se pudo borrar: ReceiptHandleIsInvalid.` y la entrada se marca `Expirado`.
3. **AC-006** — **Given** una cola con mensajes no borrados y una suscripción SNS opcional
   (`listSubscriptionsByTopic`/cola suscrita a un topic), **When** el usuario pulsa "Recibir"
   de nuevo, **Then** los mensajes visibles tras el timeout vuelven a aparecer con
   `ApproximateReceiveCount` incrementado; **When** la política de redrive de la cola está
   configurada con DLQ, **Then** los mensajes que superan `maxReceiveCount` dejan de
   aparecer en la cola principal (comportamiento del broker; la UI solo lo muestra).

---

### User Story 3 - Colas, purga, límites, credenciales y guardado (Priority: P2)

Como desarrollador que crea y purga colas de prueba, quiero crear una cola con atributos,
purgarla con confirmación, guardar conexiones y que la app no exponga credenciales ni se
bloquee con colas muy activas.

**Why priority**: Crear y purgar colas es habitual en pruebas; la exposición de credenciales y
los límites son requisitos de seguridad y estabilidad.

**Independent Test**: Se puede probar creando una cola `pruebas` con `VisibilityTimeout: 45`
y `MessageRetentionPeriod: 600`, purgándola y comprobando que la contraseña no vuelve en
ninguna respuesta.

**Acceptance Scenarios**:

1. **AC-007** — **Given** el panel "Colas", **When** el usuario crea la cola `pruebas` con
   atributos `VisibilityTimeout=45`, `MessageRetentionPeriod=600` y `DelaySeconds=0`, **Then**
   el API ejecuta `CreateQueue` con esos atributos y la cola aparece en la lista con su URL;
   **Given** un nombre de cola no válido (1–80 caracteres `[a-zA-Z0-9_-]`, terminado en
   `.fifo` para FIFO) o una cola ya existente, **Then** se muestra `El nombre de la cola no es
   válido.` o `QueueAlreadyExists`; **When** el usuario pulsa "Purgar" con confirmación,
   **Then** el API ejecuta `PurgeQueue` y la UI muestra `Cola purgada.`.
2. **AC-008** — **Given** una conexión guardada con nombre, región, endpoint, `accessKeyId`,
   `sessionToken` y `secretAccessKey`, **When** se recarga la vista, **Then** `accessKeyId` se
   muestra enmascarado (`AKIA…` cuatro últimos caracteres) y `secretAccessKey`/`sessionToken`
   nunca se devuelven en respuestas, logs ni fixtures (la UI muestra `hasSecret: true`); **Given**
   la app se ejecuta en EC2/ECS con rol de instancia (sin credenciales guardadas), **Then** el
   SDK usa la cadena de credenciales por defecto siempre que el usuario active "Usar credenciales
   del entorno"; **When** se elimina la conexión, **Then** desaparece y si no quedan se muestra
   `Aún no hay conexiones SQS guardadas.`.
3. **AC-009** — **Given** una cola muy activa, **When** la lista de mensajes recibidos supera
   500 entradas, **Then** se conservan las 500 más recientes mientras las antiguas quedan sin
   borrar (su visibilidad expirará sola); **Given** un mensaje de más de 1 048 576 bytes
   (1 MiB), **Then** se muestra `Mensaje descartado: supera 1 MiB.` sin borrarlo; **Given** un
   cuerpo de mensaje de SQS de más de 256 KiB, **Then** se muestra `Mensaje truncado: supera
   256 KiB.` y se puede borrar igualmente; **Given** un endpoint `http://` que no es
   `127.0.0.1`/`localhost` y no es HTTPS, **Then** se muestra `El endpoint debe usar HTTPS.`
   salvo que sea loopback.

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista SQS dentro de HttpMotion, quiero que la vista muestre los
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

- Cola con `FifoQueue: true`: los atributos `MessageGroupId`/`DeduplicationId` son obligatorios
  en el envío y se muestran en los mensajes recibidos.
- `MessageAttribute` con `DataType` `String`, `Number`, `Binary`: se envían respetando el tipo;
  binario se muestra en base64.
- Mensajes con `MessageSystemAttributeNames` vacíos: se envía `All` por defecto para mostrar
  `ApproximateReceiveCount`.
- `waitTimeSeconds: 20` (long polling máximo): permitido; la UI muestra "Esperando mensajes…"
  mientras recibe.
- `ReceiveRequestAttemptId` en colas FIFO: se genera uno por solicitud y se muestra en el
  resultado para depurar recibos repetidos.
- Endpoint LocalStack sin TLS en `http://127.0.0.1:<puerto>` o `http://localhost:<puerto>`:
  permitido.
- `PurgeQueue` solo una vez cada 60 s por cola (regla de AWS): si AWS responde
  `PurgeQueueInProgress`, se muestra `Ya hay una purga en curso para esta cola.`.
- Dos recepciones simultáneas de la misma cola: permitidas; cada una con su tarjeta.
- Cierre de la app: se destruyen los clientes SDK (`client.destroy()`) sin borrar mensajes.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST conectar a SQS desde el API local con el AWS SDK v3
  (`@aws-sdk/client-sqs`, dependencia justificada en `plan.md`), aceptando región, endpoint
  opcional (`http://` solo para loopback, `https://` en otro caso), credenciales
  `accessKeyId`/`secretAccessKey`/`sessionToken` o la cadena de credenciales del entorno.
- **FR-002**: El sistema MUST listar colas (`ListQueues`), crear colas (`CreateQueue`) con
  atributos comunes (visibility timeout, retención, delay, FIFO, DLQ) y purgar colas
  (`PurgeQueue`) con confirmación en la UI.
- **FR-003**: El sistema MUST enviar mensajes (`SendMessage`) con cuerpo (texto, JSON o
  binario base64), atributos de mensaje, `delaySeconds`, `messageGroupId` y
  `deduplicationId`, informando `MessageId` y `MD5OfMessageBody`.
- **FR-004**: El sistema MUST recibir mensajes (`ReceiveMessage`) con `maxMessages` 1–10,
  `waitTimeSeconds` 0–20 y `visibilityTimeout` 0–43200, entregando cuerpo, atributos de
  mensaje y de sistema (`ApproximateReceiveCount`, `SentTimestamp`, `MessageGroupId`,
  `MessageDeduplicationId`).
- **FR-005**: El sistema MUST borrar mensajes (`DeleteMessage`) y cambiar su visibilidad
  (`ChangeMessageVisibility`) usando el `receiptHandle`, con estado posterior visible
  (`Borrado`, `Visibilidad N s`, `Expirado`).
- **FR-006**: El sistema MUST validar los límites de SQS antes de llamar a AWS: cuerpo ≤
   262 144 bytes, atributos ≤ 10 y ≤ 256 KiB en total, `maxMessages`/`waitTimeSeconds`/
   `visibilityTimeout` en rango, nombres de cola válidos y FIFO coherentes.
- **FR-007**: El sistema MUST guardar conexiones SQS (nombre, región, endpoint, `accessKeyId`,
  `secretAccessKey`, `sessionToken`, `useEnvironmentCredentials`, cola por defecto, atributos
  de envío/recepción y borrador) en `store.json`; los secretos nunca se devuelven al navegador
  ni aparecen en logs y la lista de mensajes no se persiste.
- **FR-008**: El sistema MUST conservar en memoria hasta 500 mensajes recibidos por conexión
  (se conservan los más recientes, sin borrar los antiguos), descartar mensajes de más de
  1 MiB sin borrarlos y truncar a 256 KiB los cuerpos mayores.
- **FR-009**: El sistema MUST mostrar los errores de AWS con su código
  (`InvalidClientTokenId`, `SignatureDoesNotMatch`, `QueueDoesNotExist`,
  `ReceiptHandleIsInvalid`, `PurgeQueueInProgress`) en español o con el código estándar, sin
  filtrar rutas internas; la UI implementa `loading`, `empty`, `error`, `success` y `disabled`
  y toda entrada se valida campo a campo con Zod devolviendo `{ "error": string }` con 400.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/` (con un
  servidor SQS de prueba en `127.0.0.1` o LocalStack local, sin depender de AWS real),
  `apps/web/test/` y `packages/shared/test/`, y la fase de entrega obligatoria de
  `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `SqsMessageAttribute = { dataType: 'String' | 'Number' | 'Binary'; value: string }`;
  `SqsDef = { id: string; name: string; region: string; endpoint: string; accessKeyId: string;
  hasSecret: boolean; hasSessionToken: boolean; useEnvironmentCredentials: boolean;
  queueUrl: string; send: { body: string; mode: 'text' | 'json' | 'binary'; attributes:
  Record<string, SqsMessageAttribute>; delaySeconds: number; messageGroupId: string;
  deduplicationId: string }; receive: { maxMessages: number; waitTimeSeconds: number;
  visibilityTimeout: number }; createdAt: string; updatedAt: string }`; `SqsDefInput` con
  `secretAccessKey?: string`, `sessionToken?: string`, `clearSecret?: boolean`;
  `SqsQueue = { url: string; name: string; fifo: boolean }`; `SqsMessage = { id: string;
  messageId: string; at: string; body: string; bodyEncoding: 'utf8' | 'base64'; bytes: number;
  truncated: boolean; attributes: Record<string, SqsMessageAttribute>; systemAttributes:
  Record<string, string>; receiptHandle: string | null; state: 'received' | 'deleted' |
  'visibility-changed' | 'expired'; visibilityTimeout: number }`; `SqsSendResult = {
  messageId: string; md5: string; timeMs: number }`; `SqsConnectionStatus = { id: string;
  state: 'disconnected' | 'connecting' | 'connected'; connectMs: number | null; error:
  string | null }`; `AppState` añade `sqsDefs: SqsDef[]`.
- **Validation rules**: `region` `^[a-z]{2}-[a-z]+-\\d{1,2}$`; `endpoint` vacío o
  `^https?://` con host (solo `http://127.0.0.1`/`localhost`); `accessKeyId` 16–128 caracteres
  cuando no se usan credenciales del entorno; `body` ≤ 262 144 bytes en codificación UTF-8;
  `attributes` ≤ 10 y ≤ 256 KiB en total; `delaySeconds` 0–900; `maxMessages` 1–10;
  `waitTimeSeconds` 0–20; `visibilityTimeout` 0–43200; `queueUrl` URL `http(s)://`.
- **Breaking change**: no; `AppState` añade `sqsDefs` con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/sqs` | — | `200 SqsDef[]` (secretos omitidos) | `500 { error }` |
| `POST` | `/api/sqs` | `SqsDefInput` | `201 SqsDef` | `400 { error }`; `500` |
| `PUT` | `/api/sqs/:sqsId` | `SqsDefInput` | `200 SqsDef` | `400 { error }`; `500` |
| `DELETE` | `/api/sqs/:sqsId` | — | `204` | `400 { error: "Conexión SQS no encontrada." }` |
| `POST` | `/api/sqs/:sqsId/connect` | `{}` | `200 { status, queues }` | `400 { error }`; `502 { error: "No se pudo conectar: ..." }` |
| `POST` | `/api/sqs/:sqsId/disconnect` | — | `200 { status }` | `400 { error }`; `500` |
| `GET` | `/api/sqs/:sqsId/queues` | `?prefix=` | `200 { queues: SqsQueue[] }` | `400 { error }`; `409 { error: "La conexión no está abierta." }` |
| `POST` | `/api/sqs/:sqsId/queues` | `{ name, attributes }` | `201 SqsQueue` | `400 { error }`; `409 { error: "QueueAlreadyExists" }` |
| `POST` | `/api/sqs/:sqsId/queues/purge` | `{ queueUrl }` | `200 { purged: true }` | `400 { error }`; `409 { error: "Ya hay una purga en curso para esta cola." }` |
| `POST` | `/api/sqs/:sqsId/send` | `{ queueUrl, send }` | `200 SqsSendResult` | `400 { error }`; `409 { error }`; `502 { error: "QueueDoesNotExist" }` |
| `POST` | `/api/sqs/:sqsId/receive` | `{ queueUrl, receive }` | `200 { messages: SqsMessage[] }` | `400 { error }`; `409 { error }`; `502 { error: "No se pudo recibir: ..." }` |
| `POST` | `/api/sqs/:sqsId/messages/delete` | `{ queueUrl, receiptHandle }` | `200 { deleted: true }` | `400 { error }`; `502 { error: "No se pudo borrar: ReceiptHandleIsInvalid." }` |
| `POST` | `/api/sqs/:sqsId/messages/visibility` | `{ queueUrl, receiptHandle, visibilityTimeout }` | `200 { changed: true }` | `400 { error }`; `502 { error }` |
| `DELETE` | `/api/sqs/:sqsId/messages` | — | `204` (solo limpia la UI; no borra en SQS) | `500 { error }` |

- El API mantiene `Map<sqsId, { client, status, messages }>` en memoria; cada `ReceiveMessage`
  se ejecuta antes de responder (no hay stream); la lista se conserva para la UI.
- Los `receiptHandle` se exponen solo en la respuesta del API hacia la web (necesario para
  borrar/cambiar visibilidad) y no se guardan en `store.json`.
- `ListQueues`/`CreateQueue`/`PurgeQueue` usan `Admin` del mismo `SQSClient`.
- Errores de AWS: `400` validación, `502` errores del servicio con código AWS, `409` cuando la
  conexión no está abierta o hay purga en curso.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `SqsView` (`apps/web/src/components/SqsView.tsx`);
  `TitleBar.View` añade `'sqs'` con etiqueta `SQS`; nuevas entradas `api.sqs*` en
  `apps/web/src/lib/client.ts`.
- **Props/state**: sin props externas; posee la conexión seleccionada, la cola seleccionada,
  el formulario de envío, la configuración de recepción y la lista de mensajes recibidos.
- **States**: `loading` ("Cargando conexiones SQS…", "Esperando mensajes…"), `empty` ("Aún no
  hay conexiones SQS guardadas." / "Sin mensajes en la cola."), `error` (banner
  `role="alert"`), `success` ("Conectado", "Mensaje enviado.", "Cola creada.", "Cola purgada.",
  "Mensaje borrado."), `disabled` ("Enviar"/"Recibir"/"Crear cola"/"Purgar" deshabilitados sin
  conexión o sin cola; "Borrar"/"Cambiar visibilidad" deshabilitados tras borrar o expirar).
- **Interactions**: "Conectar"/"Desconectar", "Listar colas", "Crear cola", "Purgar"
  (confirmación), "Recibir mensajes", "Enviar", "Borrar", "Cambiar visibilidad", "Limpiar",
  "Guardar"; `Ctrl/Cmd + Enter` envía.
- **Accessibility**: mensajes con `<ul>` y `aria-live="polite"`, estado con `role="status"`,
  confirmación de purga con `role="alertdialog"`, campos con `<label>`, foco visible y
  contraste de la paleta actual.
- **Copy (es)**: `SQS`, `Nueva conexión SQS`, `Nombre`, `Región`, `Endpoint`, `Access Key ID`,
  `Secret Access Key`, `Session Token`, `Usar credenciales del entorno`, `Cola`, `Colas`,
  `Listar colas`, `Crear cola`, `Purgar`, `Atributos de cola (clave=valor por línea)`,
  `Enviar`, `Mensaje`, `Modo`, `Texto`, `JSON`, `Binario (base64)`, `Atributos del mensaje`,
  `Retraso (s)`, `MessageGroupId`, `DeduplicationId`, `Recibir mensajes`, `Máximo de
  mensajes`, `Espera (s)`, `Visibilidad (s)`, `Recibido`, `Borrado`, `Visibilidad N s`,
  `Expirado`, `Borrar`, `Cambiar visibilidad`, `Esperando mensajes…`, `Limpiar`, `Guardar`, `Conectado`,
  `Desconectado`, `Mensaje enviado.`, `Cola creada.`, `Cola purgada.`, `Mensaje borrado.`,
  `Sin mensajes en la cola.`, `Aún no hay conexiones SQS guardadas.`,
  `La conexión no está abierta.`, `Indica una región de AWS válida.`,
  `El endpoint debe empezar por http:// o https://.`, `El endpoint debe usar HTTPS.`,
  `El mensaje supera el límite de SQS de 256 KiB.`,
  `Las colas FIFO requieren MessageGroupId.`,
  `MessageGroupId solo se usa en colas FIFO.`,
  `Sin mensajes en la cola durante 5 s.`, `No se pudo conectar: InvalidClientTokenId.`,
  `No se pudo borrar: ReceiptHandleIsInvalid.`,
  `Ya hay una purga en curso para esta cola.`, `¿Purgar la cola "<cola>"? Se borrarán los
  mensajes.`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `sqsDefs: SqsDef[]` (secretos solo en disco; el API nunca los
  devuelve). Los mensajes recibidos, sus `receiptHandle` y el estado de conexión no se
  persisten.
- **Migration**: `load()` tolera ausencia de `sqsDefs` y lo crea como `[]`; entradas
  inválidas se descartan.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **SqsDef**: conexión guardada a SQS (región, endpoint, credenciales, cola y opciones de
  envío/recepción).
- **SqsQueue**: cola listada o creada (URL, nombre, FIFO).
- **SqsMessage**: mensaje recibido con atributos, `receiptHandle` y estado de borrado.
- **SqsSendResult / SqsConnectionStatus**: resultados y estado efímero.

### Non-Goals *(mandatory)*

- Otros servicios AWS (SNS, S3, Lambda, EventBridge, DynamoDB Streams, Kinesis): cada uno
  tendría su propia spec si se pide.
- Otros brokers (RabbitMQ, Kafka, Redis, MQTT, NATS): cada uno tiene su propia spec (019–022).
- Autenticación por SSO/perfil (`AWS_PROFILE`, `credential_process`), asumir roles STS o
  SAML/WebIdentity más allá de la cadena por defecto del SDK con
  `useEnvironmentCredentials`.
- Escribir la política de redrive/DLQ, etiquetas de cola, KMS, `ListDeadLetterSourceQueues`
  ni mover mensajes entre DLQs.
- Consumidores con Lambda triggers, colas de fan-out desde SNS (la suscripción se configura en
  AWS; la UI solo muestra los mensajes de la cola suscrita).
- Recepción en segundo plano, long polling continuo ni batches mayores de 10.
- Modificar `/api/proxy` o la detección de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un mensaje enviado con AC-002 llega a la cola de prueba con cuerpo y atributos
  exactos y devuelve `MessageId`/`MD5OfMessageBody` en el 100 % de las ejecuciones.
- **SC-002**: El ciclo recibir → borrar elimina el mensaje de la cola, y cambiar visibilidad
  permite que el mensaje reaparezca al expirar con `ApproximateReceiveCount` incrementado, en
  el 100 % de las pruebas de AC-004 a AC-006.
- **SC-003**: El 100 % de regiones, endpoints, colas, tamaños, FIFO coherentes y parámetros de
  recepción inválidos devuelve 400 en español sin llamar a SQS, y `secretAccessKey`/
  `sessionToken` nunca aparecen en respuestas ni logs.
- **SC-004**: La lista nunca supera 500 mensajes y los mensajes > 1 MiB se descartan sin
  borrar; los cuerpos > 256 KiB se truncan con aviso.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, con pruebas `[AC-XXX]` para
  AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] conexión SQS con región us-east-1, endpoint` |
| FR-002 | AC-007 | `[AC-007] panel Colas` |
| FR-003 | AC-002, AC-003 | `[AC-002] conexión abierta con la cola pedidos`; `[AC-003] cola FIFO terminada en .fifo` |
| FR-004 | AC-004 | `[AC-004] conexión abierta` |
| FR-005 | AC-005 | `[AC-005] mensaje recibido con receiptHandle` |
| FR-006 | AC-003, AC-004, AC-007 | `[AC-003] cola FIFO terminada en .fifo`; `[AC-004] conexión abierta`; `[AC-007] panel Colas` |
| FR-007 | AC-008 | `[AC-008] conexión guardada con nombre, región, endpoint` |
| FR-008 | AC-009, AC-010 | `[AC-009] cola muy activa`; `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-006, AC-010 | `[AC-006] cola con mensajes no borrados y una suscripción`; `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El usuario tiene acceso a SQS local (LocalStack) o a una cuenta AWS con credenciales
  válidas; las pruebas usan un servidor SQS de prueba en `127.0.0.1` o LocalStack local, sin
  depender de AWS real.
- Las dependencias `@aws-sdk/client-sqs` se justifican en `plan.md` como cliente oficial
  SQS v3 en JavaScript puro, empaquetable con esbuild en `api.cjs`.
- Los secretos AWS se guardan en `store.json` del directorio de datos del usuario, igual que
  la API key de IA.
- La entrega sigue `docs/flujo-implementacion.md`.
