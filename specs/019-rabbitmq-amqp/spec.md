# Feature Specification: RabbitMQ (AMQP 0-9-1)

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (RabbitMQ / AMQP)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- HttpMotion solo habla HTTP con `fetch` (`apps/api/src/proxy.ts`); no conoce AMQP,
  exchanges, colas ni acknowledgements.
- `apps/api/package.json` solo depende de `express`; no existe cliente AMQP.
- El editor guarda `RequestDef` REST; no hay modelo de conexión de broker ni de mensajes
  publicados/consumidos.
- RabbitMQ usa AMQP 0-9-1 sobre TCP (puerto 5672, 5671 con TLS) y `amqps://`; el navegador no
  puede abrirlo, así que el cliente vive en el API local.
- Esta spec es independiente de 013 y de las demás specs de brokers (019–023): cada broker
  tiene su propia spec, contrato y dependencia.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar a RabbitMQ y publicar un mensaje (Priority: P1)

Como desarrollador que prueba una cola RabbitMQ local, quiero conectar con la URL AMQP,
publicar un mensaje en un exchange/routing key y ver la confirmación del broker, para probar
productores sin escribir un script.

**Why priority**: Publicar un mensaje es el mínimo viable y cubre la mitad del flujo.

**Independent Test**: Se puede probar con un RabbitMQ de prueba local (o un servidor AMQP de
prueba en `127.0.0.1`) y `amqplib`: se conecta con `amqp://guest:guest@127.0.0.1:<puerto>`,
se declara la cola `pruebas` y se publica `hola` que llega a la cola.

**Acceptance Scenarios**:

1. **AC-001** — **Given** una conexión AMQP con URL `amqp://guest:guest@127.0.0.1:<puerto>/`
   y nombre `Local`, **When** el usuario pulsa "Conectar", **Then** el API abre la conexión con
   `amqplib`, la UI muestra el estado "Conectado" con el servidor y el tiempo de conexión, y
   habilita publicar y consumir; **Given** una URL con esquema distinto de `amqp://`/`amqps://`
   o un mensaje de error del broker (`ACCESS_REFUSED`), **Then** se muestra
   `Indica una URL amqp:// o amqps://.` o `No se pudo conectar: ACCESS_REFUSED.` y el estado
   sigue "Desconectado".
2. **AC-002** — **Given** la conexión abierta, **When** el usuario publica en el exchange
   `amq.direct` con routing key `pruebas` el cuerpo `hola` (`Content-Type: text/plain`,
   persistente) y pulsa "Publicar", **Then** el API usa un canal confirmado (`confirmChannel`),
   espera la confirmación del broker y la UI muestra "Mensaje publicado." con el `deliveryTag`
   o `seq` de publicación y la duración en ms; si el broker devuelve `nack`, se muestra
   `El broker rechazó el mensaje (nack).` sin marcarlo como publicado.
3. **AC-003** — **Given** un mensaje con propiedades (`headers` `x-origen=prueba`,
   `correlationId`, `replyTo`, `expiration`, `priority`) y contenido JSON, **When** se publica,
   **Then** el consumidor de prueba recibe exactamente esas propiedades, el `content_type`
   `application/json` y el cuerpo JSON sin alterar; **Given** un cuerpo vacío en modo texto,
   **Then** se publica un mensaje de 0 bytes permitido por AMQP.

---

### User Story 2 - Consumir mensajes y hacer ack (Priority: P1)

Como desarrollador que prueba consumidores RabbitMQ, quiero suscribirme a una cola, ver los
mensajes que llegan con sus propiedades y hacer ack, nack o rechazarlos, para verificar el
comportamiento de mi consumidor y de la cola sin perder mensajes.

**Why priority**: Consumir y confirmar es la otra mitad del protocolo y lo que más errores
causa en la práctica.

**Independent Test**: Se puede probar con una cola `pruebas` que contiene un mensaje: la UI
consume con `prefetch` 1, muestra el mensaje y al pulsar "Ack" el mensaje desaparece de la
cola del broker.

**Acceptance Scenarios**:

1. **AC-004** — **Given** la conexión abierta, **When** el usuario consume la cola `pruebas`
   con `noAck` desactivado y `prefetch` 1, **Then** la UI muestra "Consumiendo" y cada mensaje
   aparece en la lista con hora ISO, `deliveryTag`, `redelivered`, `exchange`, `routingKey`,
   `contentType`, `headers`, cuerpo decodificado (texto UTF-8, o base64 si es binario) y
   tamaño; **Given** la cola no existe, **Then** se muestra `No se pudo consumir: NOT_FOUND -
   no existe la cola "pruebas".` si `assertQueue` está desactivado, o se declara si está
   activado.
2. **AC-005** — **Given** un mensaje recibido sin ack, **When** el usuario pulsa "Ack", **Then**
   el API envía `ack(deliveryTag)` y la entrada pasa a "Confirmado"; **When** pulsa "Nack"
   (con `requeue` configurable, por defecto `true`), **Then** se envía `nack` con ese
   `requeue` y la entrada pasa a "Rechazado (requeue)" o "Rechazado (descartado)"; **When**
   pulsa "Rechazar", **Then** se envía `reject` y la entrada pasa a "Rechazado"; tras ack o
   reject la entrada no admite otra acción.
3. **AC-006** — **Given** una suscripción activa, **When** el usuario pulsa "Cancelar
   consumo", se desconecta la conexión o se cierra la app, **Then** el canal se cierra con
   `cancel`, los mensajes sin ack vuelven a la cola (`requeue`) y la UI muestra "Desconectado"
   o "Consumo cancelado."; los mensajes ya confirmados no se pierden.

---

### User Story 3 - Declaraciones, límites y guardado (Priority: P2)

Como desarrollador que prueba exchanges y colas con parámetros concretos, quiero declarar
exchange/cola con durabilidad, auto-delete y bindings, guardar conexiones y no perder
mensajes si la app se bloquea.

**Why priority**: Muchas colas reales requieren flags concretos (`durable`, `x-dead-letter-
exchange`) y binding antes de publicar; sin esto el broker rechaza o pierde mensajes.

**Independent Test**: Se puede probar declarando una cola `durable=false`, `autoDelete=true`
con `x-message-ttl=60000`, un exchange `direct` y un binding, y comprobando las propiedades en
la UI de administración del broker o con `channel.checkQueue`.

**Acceptance Scenarios**:

1. **AC-007** — **Given** el panel "Declarar", **When** el usuario declara el exchange
   `eventos` tipo `topic` (`durable` activado) y la cola `eventos.pedidos` con
   `x-message-ttl: 60000`, y crea el binding `eventos` → `eventos.pedidos` con patrón
   `pedidos.*`, **Then** el API ejecuta `assertExchange`, `assertQueue` y `bindQueue` con esos
   argumentos y la UI muestra "Exchange declarado.", "Cola declarada." y "Binding creado.";
   **Given** un tipo de exchange no soportado (`x-foo`), **Then** se muestra `El tipo de
   exchange no es válido.` sin llamar al broker.
2. **AC-008** — **Given** la conexión configurada y guardada con nombre, URL, vhost,
   exchange/routing key por defecto, cola de consumo, flags de declaración, propiedades y
   borrador del mensaje, **When** se recarga la vista y se abre, **Then** se recupera la
   configuración y la URL se muestra enmascarada (`amqp://guest:[oculto]@...`) sin exponer la
   contraseña en respuestas, logs ni fixtures; **Given** se elimina, **Then** desaparece y si
   no quedan se muestra `Aún no hay conexiones RabbitMQ guardadas.`.
3. **AC-009** — **Given** una conexión abierta y una cola que envía muchos mensajes, **When**
   la lista supera 500 mensajes recibidos, **Then** se conservan los 500 más recientes y los
   más antiguos pierden su información de UI pero NO se confirman automáticamente; **Given** un
   mensaje de más de 1 048 576 bytes (1 MiB), **Then** se confirma (ack) y se descarta con
   `Mensaje descartado: supera 1 MiB.`; **Given** 100 publicaciones en un minuto, **Then** la
   UI sigue respondiendo y muestra el último estado.

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista RabbitMQ dentro de HttpMotion, quiero que la vista muestre los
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

- Vhost distinto de `/`: la URL `amqp://user:pass@host:5672/mi-vhost` lo incluye; la UI lo
  muestra como campo `Vhost` por separado y lo compone al conectar.
- TLS con `amqps://`: se usa el certificado del sistema; un certificado autofirmado muestra
  `No se pudo conectar: certificado no válido.` y no hay opción de ignorarlo.
- Cola con `x-max-length`: los mensajes rechazados por el broker se reportan como
  `Publicación rechazada: la cola está llena.`.
- Cabeceras no string en `headers`: se convierten a string salvo `x-` numéricas declaradas en
  la UI como número; tipos no soportados muestran `La cabecera "..." no es válida.`.
- Mensaje publicado en exchange `""` (default) va directo a la cola con el routing key igual
  al nombre de la cola.
- Reconexión automática: no hay; si el broker cierra la conexión se muestra
  `Conexión cerrada por el broker (320).` y el estado vuelve a "Desconectado".
- Dos consumidores sobre el mismo `SseDef` no aplica; sobre la misma cola, solo el último
  "Consumir" queda activo y el anterior se cancela.
- Publicar sin conexión: botón deshabilitado y error `La conexión no está abierta.`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST conectar a brokers AMQP 0-9-1 `amqp://`/`amqps://` desde el API
  local con `amqplib` (dependencia justificada en `plan.md`), soportando vhost, usuario y
  contraseña en la URL y TLS con validación de certificados.
- **FR-002**: El sistema MUST publicar mensajes en un exchange con routing key usando un
  `ConfirmChannel`, propiedades (`contentType`, `headers`, `correlationId`, `replyTo`,
  `expiration`, `priority`, `persistent`) y contenido texto/JSON/binario (base64), y MUST
  informar el `nack` del broker.
- **FR-003**: El sistema MUST consumir una cola con `noAck` desactivable y `prefetch`
  configurable (1–100, por defecto 1), entregar cada mensaje con sus metadatos y cuerpo, y
  permitir `ack`, `nack` (requeue) y `reject` por mensaje con estado posterior visible.
- **FR-004**: El sistema MUST declarar exchanges (`direct`, `topic`, `fanout`, `headers`),
  colas (durable, autoDelete, arguments) y bindings, y MUST validar los tipos y argumentos
  antes de llamar al broker.
- **FR-005**: El sistema MUST conservar en memoria hasta 500 mensajes recibidos por conexión
  sin ack automático, descartar mensajes de más de 1 MiB con ack, y cancelar el consumo con
  `requeue` de los no confirmados al cancelar, desconectar o cerrar la app.
- **FR-006**: El sistema MUST guardar conexiones RabbitMQ (nombre, URL enmascarada en lectura,
  exchange/routing key, cola, flags de declaración, propiedades y borrador) en `store.json`;
  la contraseña nunca se devuelve al navegador y la lista de mensajes no se persiste.
- **FR-007**: El sistema MUST mostrar los errores del broker con código y mensaje
  (`ACCESS_REFUSED`, `NOT_FOUND`, `PRECONDITION_FAILED`, cierre 320) en español o con el nombre
  estándar AMQP, sin filtrar rutas internas.
- **FR-008**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` para conexión, publicación y consumo.
- **FR-009**: Toda entrada del navegador MUST validarse campo a campo en el API con Zod y
  devolver `{ "error": string }` en español con status 400.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/`, sin
  depender de un broker externo en CI (broker de prueba o simulador AMQP en `127.0.0.1`),
  `apps/web/test/` y `packages/shared/test/`, y la fase de entrega obligatoria de
  `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `RabbitDef = { id: string; name: string; url: string;
  defaultExchange: string; defaultRoutingKey: string; queue: string; declare: {
  exchange: boolean; queue: boolean; durable: boolean; autoDelete: boolean; exchangeType:
  'direct' | 'topic' | 'fanout' | 'headers'; arguments: KeyValue[] }; message: {
  contentType: string; persistent: boolean; correlationId: string; replyTo: string;
  expiration: string; priority: number; headers: KeyValue[]; body: string; mode: 'text' |
  'json' | 'binary' }; draft: string; createdAt: string; updatedAt: string }`; `RabbitDefInput
  = Omit<RabbitDef, 'id' | 'createdAt' | 'updatedAt'>`; `RabbitMessage = { deliveryTag: number;
  at: string; exchange: string; routingKey: string; contentType: string | null;
  headers: Record<string, string>; correlationId: string | null; replyTo: string | null;
  redelivered: boolean; bytes: number; body: string; bodyEncoding: 'utf8' | 'base64';
  ackState: 'pending' | 'acked' | 'nacked-requeue' | 'nacked-discard' | 'rejected' }`;
  `RabbitConnectionStatus = { id: string; state: 'disconnected' | 'connecting' | 'connected';
  consuming: boolean; connectMs: number | null; error: string | null }`; `AppState` añade
  `rabbitDefs: RabbitDef[]`.
- **Validation rules**: `url` `^amqps?://` con host y vhost opcional; `exchangeType` en los 4
  tipos; `priority` entero 0–255; `expiration` dígitos o vacío; `arguments` como `KeyValue[]`;
  `message.mode` `text|json|binary`; `name` 1–120; `body` ≤ 4 MiB.
- **Breaking change**: no; `AppState` añade `rabbitDefs` con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/rabbit` | — | `200 RabbitDef[]` (URL enmascarada) | `500 { error }` |
| `POST` | `/api/rabbit` | `RabbitDefInput` | `201 RabbitDef` | `400 { error }`; `500` |
| `PUT` | `/api/rabbit/:rabbitId` | `RabbitDefInput` | `200 RabbitDef` | `400 { error }`; `500` |
| `DELETE` | `/api/rabbit/:rabbitId` | — | `204` | `400 { error: "Conexión RabbitMQ no encontrada." }` |
| `POST` | `/api/rabbit/:rabbitId/connect` | `{}` | `200 { status }` | `400 { error }`; `502 { error: "No se pudo conectar: ..." }` |
| `POST` | `/api/rabbit/:rabbitId/disconnect` | — | `200 { status }` | `400 { error }`; `500` |
| `POST` | `/api/rabbit/:rabbitId/publish` | `{ exchange, routingKey, message }` | `200 { published: true, timeMs, deliveryTag }` | `400 { error }`; `409 { error: "La conexión no está abierta." }`; `502 { error: "El broker rechazó el mensaje (nack)." }` |
| `POST` | `/api/rabbit/:rabbitId/declare` | `{ exchangeType, durable, autoDelete, arguments }` | `200 { declared: true }` | `400 { error }`; `409 { error }` |
| `POST` | `/api/rabbit/:rabbitId/bind` | `{ exchange, queue, pattern }` | `200 { bound: true }` | `400 { error }`; `409 { error }` |
| `POST` | `/api/rabbit/:rabbitId/consume` | `{ queue, prefetch, noAck }` | `200 { consuming: true }` | `400 { error }`; `409 { error }`; `502 { error: "No se pudo consumir: NOT_FOUND - ..." }` |
| `POST` | `/api/rabbit/:rabbitId/cancel` | — | `200 { consuming: false }` | `400 { error }`; `500` |
| `GET` | `/api/rabbit/:rabbitId/messages` | `?after=<deliveryTag>` | `200 { status, messages }` | `400 { error }`; `500` |
| `POST` | `/api/rabbit/:rabbitId/messages/:deliveryTag/ack` | `{ action: 'ack' \| 'nack' \| 'reject', requeue?: boolean }` | `200 RabbitMessage` | `400 { error }`; `409 { error: "El mensaje ya fue confirmado." }` |
| `DELETE` | `/api/rabbit/:rabbitId/messages` | — | `204` (solo limpia la UI; no hace ack) | `500 { error }` |

- El API mantiene `Map<rabbitId, { connection, channel, confirmChannel, messages, status }>`
  en memoria; `messages` se entrega a la web por polling ligero (`GET .../messages` cada
  300 ms) o SSE interno.
- La URL se enmascara en toda respuesta (`amqp://user:[oculto]@host:5672/`); la contraseña
  solo viaja del navegador al API al guardar.
- Errores de broker: `502` o `409` según si la conexión sigue abierta; el mensaje conserva el
  nombre estándar AMQP.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `RabbitView` (`apps/web/src/components/RabbitView.tsx`);
  `TitleBar.View` añade `'rabbit'` con etiqueta `RabbitMQ`; nuevas entradas `api.rabbit*` en
  `apps/web/src/lib/client.ts`.
- **Props/state**: sin props externas; posee la conexión seleccionada, el formulario de
  publicación, la cola de consumo, los mensajes recibidos y su estado de ack.
- **States**: `loading` ("Cargando conexiones RabbitMQ…"), `empty` ("Aún no hay conexiones
  RabbitMQ guardadas." / "Sin mensajes todavía."), `error` (banner `role="alert"`),
  `success` ("Conectado", "Mensaje publicado.", "Consumiendo"), `disabled` ("Publicar" y
  "Declarar"/"Crear binding" deshabilitados sin conexión; "Consumir" deshabilitado sin cola o
  ya consumiendo; acciones de ack deshabilitadas tras confirmar).
- **Interactions**: "Conectar"/"Desconectar", "Publicar", "Declarar", "Crear binding",
  "Consumir"/"Cancelar consumo", "Ack"/"Nack"/"Rechazar", "Guardar"; `Ctrl/Cmd + Enter`
  publica.
- **Accessibility**: mensajes con `<ul>` y `aria-live="polite"`, estado con `role="status"`,
  botones de ack con `aria-label` "Ack del mensaje <deliveryTag>", campos con `<label>`, foco
  visible y contraste de la paleta actual.
- **Copy (es)**: `RabbitMQ`, `Nueva conexión RabbitMQ`, `Nombre`, `URL`, `Vhost`, `Exchange`,
  `Routing key`, `Cola`, `Declarar`, `Tipo de exchange`, `Durable`, `Auto-delete`,
  `Argumentos`, `Bindings`, `Patrón`, `Crear binding`, `Publicar`, `Mensaje`, `Modo`,
  `Texto`, `JSON`, `Binario (base64)`, `Propiedades`, `Persistente`, `Correlation ID`,
  `Reply-to`, `Expiración (ms)`, `Prioridad`, `Cabeceras`, `Prefetch`, `noAck`,
  `Consumir`, `Cancelar consumo`, `Ack`, `Nack`, `Rechazar`, `Reencolar`, `Guardar`,
  `Conectado`, `Desconectado`, `Consumiendo`, `Mensaje publicado.`, `Exchange declarado.`,
  `Cola declarada.`, `Binding creado.`, `Confirmado`, `Rechazado`, `Rechazado (requeue)`,
  `Rechazado (descartado)`, `Sin mensajes todavía.`, `La conexión no está abierta.`,
  `La conexión no está abierta.`, `El broker rechazó el mensaje (nack).`,
  `No se pudo conectar: ACCESS_REFUSED.`, `Conexión cerrada por el broker (320).`,
  `Mensaje descartado: supera 1 MiB.`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `rabbitDefs: RabbitDef[]` (incluye la URL con credenciales solo
  en disco; se enmascara en lectura por el API). Los mensajes y el estado de conexión no se
  persisten.
- **Migration**: `load()` tolera ausencia de `rabbitDefs` y lo crea como `[]`; entradas
  inválidas se descartan.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **RabbitDef**: conexión guardada a RabbitMQ, con declaración y propiedades de mensaje.
- **RabbitMessage**: mensaje recibido con su estado de ack.
- **RabbitConnectionStatus**: estado efímero de conexión y consumo.

### Non-Goals *(mandatory)*

- Otros protocolos de broker (Kafka, Redis, MQTT, SQS, NATS, ActiveMQ, STOMP): cada uno tiene
  su propia spec (020–023).
- Interfaz de administración completa del broker (listar/purgar/borrar colas y exchanges
  existentes, usuarios, políticas, dead-letter queues); solo `assert`/`bind`/`publish`/
  `consume`.
- Streams AMQP 1.0 (protocolo distinto), RabbitMQ Streams (`stream` plugin) ni MQTT en RabbitMQ.
- Reconexión automática, recuperación de mensajes no confirmados tras cerrar la app ni
  consumidores concurrentes múltiples por conexión.
- Garantías exactly-once, gestión de dead-letter/shovel ni sagas.
- Publicar lotes (batching), programar mensajes ni transformar el cuerpo.
- Modificar `/api/proxy` o la detección de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un mensaje publicado con AC-002 llega a la cola de prueba con el cuerpo y las
  propiedades exactas en el 100 % de las ejecuciones.
- **SC-002**: Los mensajes consumidos sin ack vuelven a la cola al cancelar; tras ack/reject no
  vuelven; comprobado en el 100 % de las pruebas de AC-005 y AC-006.
- **SC-003**: El 100 % de las URLs, tipos de exchange, prioridades y cabeceras inválidas
  devuelve 400 en español sin llamar al broker, y las credenciales nunca aparecen en
  respuestas ni logs.
- **SC-004**: La lista de mensajes nunca supera 500 entradas sin ack automático y los mensajes
  > 1 MiB se confirman y descartan.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, con pruebas `[AC-XXX]` para
  AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] conexión AMQP con URL amqp://guest:guest@127.0.0.1:<` |
| FR-002 | AC-002, AC-003 | `[AC-002] conexión abierta`; `[AC-003] mensaje con propiedades (headers x-origen=prueba` |
| FR-003 | AC-004, AC-005 | `[AC-004] conexión abierta`; `[AC-005] mensaje recibido sin ack` |
| FR-004 | AC-007 | `[AC-007] panel Declarar` |
| FR-005 | AC-006, AC-009 | `[AC-006] suscripción activa`; `[AC-009] conexión abierta y una cola que envía muchos` |
| FR-006 | AC-008 | `[AC-008] conexión configurada y guardada con nombre, URL` |
| FR-007 | AC-001, AC-004 | `[AC-001] conexión AMQP con URL amqp://guest:guest@127.0.0.1:<`; `[AC-004] conexión abierta` |
| FR-008 | AC-010 | `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-001, AC-007, AC-010 | `[AC-001] conexión AMQP con URL amqp://guest:guest@127.0.0.1:<`; `[AC-007] panel Declarar`; `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El usuario tiene un RabbitMQ accesible (local o de desarrollo) con credenciales y permisos
  sobre el vhost; las pruebas levantan un servidor AMQP de prueba en `127.0.0.1` o usan un
  contenedor RabbitMQ en CI/local, sin depender de la nube.
- La dependencia `amqplib` (y `@types/amqplib` en dev) se justifica en `plan.md` como cliente
  AMQP 0-9-1 estándar en Node.js, empaquetable con esbuild en `api.cjs`.
- La contraseña del broker se guarda en `store.json` del directorio de datos del usuario,
  igual que la API key de IA.
- La entrega sigue `docs/flujo-implementacion.md`.
