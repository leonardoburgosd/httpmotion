# Feature Specification: MQTT

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (MQTT)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- HttpMotion solo habla HTTP con `fetch` (`apps/api/src/proxy.ts`); no entiende MQTT (broker
  TCP 1883, TLS 8883, WebSocket 8083/8084), topics con comodines, QoS ni retained messages.
- `apps/api/package.json` solo depende de `express`; no existe cliente MQTT.
- El editor guarda `RequestDef` REST; no hay modelo de conexión MQTT ni de mensajes con
  topic, QoS, retain y payload.
- El navegador no puede abrir un socket MQTT nativo; el cliente vive en el API local.
- Esta spec es independiente de 013 y de las demás specs de brokers (019–021, 023).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar a un broker MQTT y publicar/recibir en temas (Priority: P1)

Como desarrollador que prueba un broker MQTT local (Mosquitto, EMQX, HiveMQ), quiero conectar
con su URL, suscribirme a un topic o comodín, publicar un mensaje y ver los recibidos con
topic, QoS, retain y payload, para depurar dispositivos y servicios sin `mosquitto_pub/sub`.

**Why priority**: Publicar y suscribirse es el mínimo viable de MQTT.

**Independent Test**: Se puede probar con un broker MQTT de prueba en `127.0.0.1` (o un
servidor MQTT en proceso): se conecta con `mqtt://127.0.0.1:<puerto>`, se suscribe a
`casa/+/temperatura` y se publica `22.5` en `casa/sala/temperatura`; el mensaje aparece en la
lista con topic, QoS y payload.

**Acceptance Scenarios**:

1. **AC-001** — **Given** una conexión MQTT con URL `mqtt://127.0.0.1:<puerto>` y nombre
   `Local`, **When** el usuario pulsa "Conectar", **Then** el API conecta con `mqtt.js`, la UI
   muestra "Conectado" con el tiempo de conexión y el `clientId` usado (o uno generado
   `httpmotion-<random>`); **Given** una URL con esquema distinto de `mqtt://`, `mqtts://`,
   `ws://`, `wss://` o un broker caído, **Then** se muestra
   `Indica una URL mqtt://, mqtts://, ws:// o wss://.` o `No se pudo conectar: ECONNREFUSED.`
   y el estado sigue "Desconectado".
2. **AC-002** — **Given** la conexión abierta, **When** el usuario publica `22.5` en
   `casa/sala/temperatura` con QoS 1 y `retain: false`, **Then** el broker de prueba lo
   entrega y la UI muestra `Mensaje publicado.` con el topic y la duración; **Given** el
   usuario se suscribe a `casa/+/temperatura` con QoS 1, **Then** la lista muestra "Suscrito a
   1 tema" y cada mensaje aparece con topic real, QoS negociado, `retain`, payload decodificado
   (texto UTF-8 o base64 si es binario), hora ISO y tamaño en bytes.
3. **AC-003** — **Given** el broker tiene un mensaje retenido en `casa/sala/temperatura`,
   **When** el usuario se suscribe a `casa/#`, **Then** el mensaje retenido se muestra con la
   etiqueta `Retenido`; **When** se publica un mensaje JSON con `retain: true`, **Then** un
   suscriptor de prueba recibe el flag `retain`; **Given** un topic de publicación con
   comodines (`casa/+/temperatura` o `casa/#`), **Then** se muestra
   `El topic de publicación no puede llevar comodines.` y no se publica.

---

### User Story 2 - QoS, will, sesión limpia y guardado (Priority: P2)

Como desarrollador que prueba dispositivos con Last Will, sesiones persistentes y QoS 0/1/2,
quiero configurar esos parámetros y guardar la conexión, para reproducir el comportamiento de
un cliente MQTT real.

**Why priority**: Will y sesión limpia son necesarios para probar dispositivos IoT; QoS 2 y
sesiones persistentes afectan la entrega de mensajes.

**Independent Test**: Se puede probar con un broker MQTT de prueba que muestra el Last Will
cuando la conexión se corta abruptamente, y con una suscripción QoS 2.

**Acceptance Scenarios**:

1. **AC-004** — **Given** una conexión con `will` (`topic: dispositivos/estado`,
   `payload: offline`, `qos: 1`, `retain: true`), `cleanSession: false` y `clientId:
   httpmotion-demo`, **When** se conecta, **Then** el broker registra el will; **When** la
   conexión se corta sin `DISCONNECT` (por ejemplo desconectando el socket de prueba), **Then**
   un suscriptor de prueba recibe `offline` en `dispositivos/estado` con retain y la UI muestra
   `Conexión cerrada por el broker (ECONNRESET).`; **Given** el usuario pulsa "Desconectar"
   normalmente, **Then** se envía `DISCONNECT` y el will NO se publica.
2. **AC-005** — **Given** una suscripción y publicación con QoS 2, **When** se publica un
   mensaje, **Then** la UI muestra `Mensaje publicado (QoS 2).` y el suscriptor de prueba lo
   recibe una sola vez; **Given** `cleanSession: false` con el mismo `clientId`, **When** se
   reconecta, **Then** la sesión persiste en el broker y la UI muestra la etiqueta
   `Sesión persistente`; **Given** `cleanSession: true`, **Then** el broker descarta la sesión
   al desconectar.
3. **AC-006** — **Given** una conexión guardada con nombre, URL, usuario, contraseña,
   `clientId`, `cleanSession`, will, suscripciones, QoS y borrador, **When** se recarga la
   vista, **Then** se recupera y la contraseña se conserva solo en el API; **When** se elimina,
   **Then** desaparece y si no quedan se muestra `Aún no hay conexiones MQTT guardadas.`.

---

### User Story 3 - Autenticación, límites, comodines y errores (Priority: P3)

Como desarrollador que prueba brokers con usuario/contraseña o TLS y topics ruidosos, quiero
autenticarme, que la UI valide comodines y que la app no se bloquee.

**Why priority**: Los brokers reales suelen exigir credenciales/TLS y los límites protegen la
app frente a topics muy activos.

**Independent Test**: Se puede probar con un broker MQTT de prueba que exige usuario/contraseña
y TLS, un topic con 600 mensajes y un topic inválido.

**Acceptance Scenarios**:

1. **AC-007** — **Given** una conexión con `username`/`password` guardados, **When** se
   conecta, **Then** el API pasa las credenciales a `mqtt.js`, la contraseña nunca se devuelve
   en respuestas, logs ni fixtures (la UI muestra `hasPassword: true` y la enmascara); **Given**
   credenciales incorrectas, **Then** se muestra `No se pudo conectar: Not authorized.`; **Given**
   `mqtts://` con certificado autofirmado, **Then** `No se pudo conectar: certificado no
   válido.` y no hay opción de ignorarlo.
2. **AC-008** — **Given** el campo de suscripción, **When** el usuario escribe un topic con
   comodín válido (`casa/+/temperatura`, `casa/#`, `#`), **Then** se acepta; **When** escribe
   `casa/#/sala` (comodín `#` no al final) o un topic vacío o de más de 65 535 bytes, **Then**
   se muestra `El comodín # solo puede ir al final.` o `El topic no es válido.` sin llamar al
   broker; **Given** más de 50 suscripciones activas en una conexión, **Then** se rechaza la
   número 51 con `No se pueden tener más de 50 suscripciones.`.
3. **AC-009** — **Given** un topic muy activo, **When** la lista supera 500 mensajes recibidos,
   **Then** se conservan los 500 más recientes; **Given** un mensaje de más de 1 048 576 bytes
   (1 MiB), **Then** se descarta con `Mensaje descartado: supera 1 MiB.` sin cortar la
   suscripción; **Given** una conexión cerrada por el broker por `keepalive` (`ECONNRESET`),
   **Then** se muestra `Conexión cerrada por el broker (ECONNRESET).` y el estado vuelve a
   "Desconectado".

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista MQTT dentro de HttpMotion, quiero que la vista muestre los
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

- `ws://`/`wss://`: MQTT sobre WebSocket (path por defecto `/mqtt`, configurable en la URL
  `mqtt://host:8083/mqtt`); se pasa a `mqtt.js` con `path` si la URL lo incluye.
- `clientId` vacío: se genera uno `httpmotion-<8 hex>` y se muestra en la UI.
- Suscripción duplicada al mismo topic: se actualiza el QoS de la existente si difiere, sin
  duplicar en la lista de suscripciones.
- Payload vacío: se publica un mensaje de 0 bytes permitido por MQTT.
- `retain: true` con QoS 0: permitido, se muestra `Retenido` en los suscriptores.
- Topic con `$SYS/...`: se permite suscribirse; los mensajes solo llegan si el broker los
  publica a suscriptores normales.
- Will sin topic o con comodines: se muestra `El topic del Last Will no puede estar vacío ni
  llevar comodines.`.
- Reconexión automática: no hay (`reconnectPeriod: 0`); un corte muestra el error y vuelve a
  "Desconectado".
- Publicar sin conexión: botón deshabilitado y error `La conexión no está abierta.`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST conectar a brokers MQTT desde el API local con `mqtt.js`
  (dependencia justificada en `plan.md`), aceptando URLs `mqtt://`, `mqtts://`, `ws://`,
  `wss://` con ruta opcional, `clientId`, `cleanSession`, `keepalive` (10–300 s, por defecto
  60), usuario/contraseña y TLS con validación de certificados.
- **FR-002**: El sistema MUST publicar mensajes en un topic (texto, JSON o binario base64) con
  QoS 0/1/2 y `retain` booleano, validando que el topic de publicación no lleve comodines, y MUST
  informar el topic y el tiempo.
- **FR-003**: El sistema MUST suscribirse a topics y comodines (`+`, `#` con `#` solo al
  final) con QoS 0/1/2, entregar cada mensaje con topic real, QoS negociado, `retain`, payload
  (UTF-8 o base64), hora ISO y tamaño, y permitir desuscribirse.
- **FR-004**: El sistema MUST configurar Last Will (`topic`, `payload`, `qos`, `retain`) al
  conectar y MUST enviar `DISCONNECT` limpio al pulsar "Desconectar" o cerrar la app, sin
  publicar el will.
- **FR-005**: El sistema MUST soportar sesiones persistentes (`cleanSession: false`) y MUST
  informar las etiquetas `Retenido` y `Sesión persistente` en la UI.
- **FR-006**: El sistema MUST conservar en memoria hasta 500 mensajes recibidos por conexión
  (se conservan los más recientes), descartar mensajes de más de 1 MiB y limitar a 50
  suscripciones por conexión.
- **FR-007**: El sistema MUST guardar conexiones MQTT (nombre, URL, usuario, contraseña,
  `clientId`, `cleanSession`, `keepalive`, will, suscripciones, QoS y borrador) en
  `store.json`; la contraseña nunca se devuelve al navegador ni aparece en logs y los mensajes
  no se persisten.
- **FR-008**: El sistema MUST mostrar los errores del broker (`Not authorized`,
  `ECONNREFUSED`, `ECONNRESET`, cierre por `keepalive`) en español o con el nombre estándar,
  sin filtrar rutas internas.
- **FR-009**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` para conexión, publicación y suscripciones, y accesibilidad con `role="log"`
  para la lista de mensajes; toda entrada del navegador se valida campo a campo en el API con
  Zod y devuelve `{ "error": string }` con status 400.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/` (con un
  broker MQTT de prueba en `127.0.0.1`), `apps/web/test/` y `packages/shared/test/`, y la
  fase de entrega obligatoria de `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `MqttQos = 0 | 1 | 2`; `MqttSubscription = { id: string; topic: string; qos:
  MqttQos }`; `MqttWill = { enabled: boolean; topic: string; payload: string; qos: MqttQos;
  retain: boolean }`; `MqttDef = { id: string; name: string; url: string; clientId: string;
  username: string; hasPassword: boolean; cleanSession: boolean; keepaliveSeconds: number;
  will: MqttWill; subscriptions: MqttSubscription[]; publish: { topic: string; payload:
  string; mode: 'text' | 'json' | 'binary'; qos: MqttQos; retain: boolean }; createdAt:
  string; updatedAt: string }`; `MqttDefInput` con `password?: string` y `clearPassword?:
  boolean`; `MqttMessage = { seq: number; at: string; topic: string; qos: MqttQos; retain:
  boolean; payload: string; encoding: 'utf8' | 'base64'; bytes: number; truncated: boolean }`;
  `MqttConnectionStatus = { id: string; state: 'disconnected' | 'connecting' | 'connected';
  clientId: string | null; connectMs: number | null; error: string | null }`; `AppState`
  añade `mqttDefs: MqttDef[]`.
- **Validation rules**: `url` `^mqtts?://|^wss?://` con host; `clientId` 0–23 caracteres
  `[A-Za-z0-9_-]` (vacío se genera); `keepaliveSeconds` entero 10–300; `subscriptions` máximo
  50, topics 1–65 535 bytes con comodines válidos; `will.topic` sin comodines si está
  habilitado; `publish.topic` sin comodines; `publish.qos` en `0|1|2`; `payload` ≤ 1 MiB;
  `name` 1–120.
- **Breaking change**: no; `AppState` añade `mqttDefs` con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/mqtt` | — | `200 MqttDef[]` (sin contraseña) | `500 { error }` |
| `POST` | `/api/mqtt` | `MqttDefInput` | `201 MqttDef` | `400 { error }`; `500` |
| `PUT` | `/api/mqtt/:mqttId` | `MqttDefInput` | `200 MqttDef` | `400 { error }`; `500` |
| `DELETE` | `/api/mqtt/:mqttId` | — | `204` | `400 { error: "Conexión MQTT no encontrada." }` |
| `POST` | `/api/mqtt/:mqttId/connect` | `{}` | `200 { status }` | `400 { error }`; `502 { error: "No se pudo conectar: ..." }` |
| `POST` | `/api/mqtt/:mqttId/disconnect` | — | `200 { status }` | `400 { error }`; `500` |
| `POST` | `/api/mqtt/:mqttId/subscribe` | `{ topic, qos }` | `200 { subscriptions }` | `400 { error }`; `409 { error: "La conexión no está abierta." }`; `422 { error: "El comodín # solo puede ir al final." }` |
| `POST` | `/api/mqtt/:mqttId/unsubscribe` | `{ topic }` | `200 { subscriptions }` | `400 { error }`; `409 { error }` |
| `POST` | `/api/mqtt/:mqttId/publish` | `{ topic, payload, mode, qos, retain }` | `200 { published: true, timeMs }` | `400 { error }`; `409 { error: "La conexión no está abierta." }` |
| `GET` | `/api/mqtt/:mqttId/messages` | `?after=<seq>` | `200 { status, messages }` | `400 { error }`; `500` |
| `DELETE` | `/api/mqtt/:mqttId/messages` | — | `204` (solo limpia la UI) | `500 { error }` |

- El API mantiene `Map<mqttId, { client, messages, status, subscriptions }>` en memoria;
  `messages` se entrega a la web por polling ligero (`GET .../messages?after=<seq>` cada
  300 ms) o SSE interno.
- `mqtt.js` se configura con `reconnectPeriod: 0`, `connectTimeout: 10_000`, `will` si está
  habilitado y `rejectUnauthorized: true` para TLS.
- Errores del broker: `502` o `409` según si la conexión sigue abierta; el mensaje conserva el
  nombre estándar MQTT.js.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `MqttView` (`apps/web/src/components/MqttView.tsx`);
  `TitleBar.View` añade `'mqtt'` con etiqueta `MQTT`; nuevas entradas `api.mqtt*` en
  `apps/web/src/lib/client.ts`.
- **Props/state**: sin props externas; posee la conexión seleccionada, el formulario de
  publicación, las suscripciones activas, el Last Will y la lista de mensajes.
- **States**: `loading` ("Cargando conexiones MQTT…"), `empty` ("Aún no hay conexiones MQTT
  guardadas." / "Sin mensajes todavía." / "Sin suscripciones."), `error` (banner
  `role="alert"`), `success` ("Conectado", "Mensaje publicado.", "Suscrito a N temas."),
  `disabled` ("Publicar"/"Suscribir" deshabilitados sin conexión; "Publicar" deshabilitado sin
  topic; "Desconectar" solo conectado).
- **Interactions**: "Conectar"/"Desconectar", "Suscribir"/"Desuscribir", "Publicar",
  "Limpiar", "Guardar"; `Ctrl/Cmd + Enter` publica.
- **Accessibility**: mensajes con `role="log"` y `aria-live="polite"`, estado con
  `role="status"`, listas de suscripciones con `<ul>`, campos con `<label>`, foco visible y
  contraste de la paleta actual.
- **Copy (es)**: `MQTT`, `Nueva conexión MQTT`, `Nombre`, `URL`, `Client ID`, `Usuario`,
  `Contraseña`, `Sesión limpia`, `Keepalive (s)`, `Last Will`, `Topic del will`,
  `Payload del will`, `Retain del will`, `Suscripciones`, `Topic`, `QoS`, `Suscribir`,
  `Desuscribir`, `Publicar`, `Payload`, `Modo`, `Texto`, `JSON`, `Binario (base64)`,
  `Retain`, `Limpiar`, `Guardar`, `Conectado`, `Desconectado`, `Conectando…`,
  `Suscrito a N temas.`, `Mensaje publicado.`, `Mensaje publicado (QoS 2).`, `Retenido`,
  `Sesión persistente`, `Sin mensajes todavía.`, `Sin suscripciones.`,
  `La conexión no está abierta.`, `El comodín # solo puede ir al final.`,
  `El topic no es válido.`, `El topic de publicación no puede llevar comodines.`,
  `No se pueden tener más de 50 suscripciones.`,
  `No se pudo conectar: Not authorized.`,
  `Conexión cerrada por el broker (ECONNRESET).`,
  `Mensaje descartado: supera 1 MiB.`, `Aún no hay conexiones MQTT guardadas.`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `mqttDefs: MqttDef[]` (contraseña solo en disco; el API nunca la
  devuelve). Los mensajes y el estado de conexión no se persisten.
- **Migration**: `load()` tolera ausencia de `mqttDefs` y lo crea como `[]`; entradas
  inválidas se descartan.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **MqttDef**: conexión guardada a un broker MQTT con suscripciones, will y publicación.
- **MqttMessage**: mensaje recibido con topic, QoS, retain, payload y tamaño.
- **MqttConnectionStatus / MqttSubscription / MqttWill**: estado y configuración efímera o
  persistida.

### Non-Goals *(mandatory)*

- Otros brokers (RabbitMQ, Kafka, Redis, SQS, NATS): cada uno tiene su propia spec (019–021,
  023).
- MQTT 5 features (propiedades de usuario, `topic-alias`, `message-expiry`, `receive-maximum`,
  `session-expiry`, shared subscriptions `$share/...`): solo MQTT 3.1.1.
- Servidor/broker MQTT embebido en la app.
- Interfaz de administración del broker (listar clientes, `$SYS` dashboard, ACLs).
- Reconexión automática, cola offline de mensajes QoS 1/2 entre reconexiones ni persistencia
  de la sesión en la app.
- Bridge MQTT-SN, MQTT sobre QUIC ni autenticación con certificado de cliente (mTLS).
- Modificar `/api/proxy` o la detección de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un mensaje publicado con AC-002 llega al suscriptor de prueba con topic real,
  QoS negociado, retain y payload exactos en el 100 % de las ejecuciones.
- **SC-002**: El Last Will se publica al cortar la conexión sin `DISCONNECT` y no se publica al
  desconectar limpiamente, comprobado en el 100 % de las pruebas de AC-004.
- **SC-003**: El 100 % de las URLs, topics, comodines, QoS, keepalive y will inválidos devuelve
  400/422 en español sin llamar al broker, y la contraseña nunca aparece en respuestas ni logs.
- **SC-004**: La lista de mensajes nunca supera 500 entradas, las suscripciones nunca superan
  50 y los mensajes > 1 MiB se descartan con aviso.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, con pruebas `[AC-XXX]` para
  AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] conexión MQTT con URL mqtt://127.0.0.1:<puerto> y` |
| FR-002 | AC-002, AC-003 | `[AC-002] conexión abierta`; `[AC-003] broker tiene un mensaje retenido en` |
| FR-003 | AC-002, AC-003 | `[AC-002] conexión abierta`; `[AC-003] broker tiene un mensaje retenido en` |
| FR-004 | AC-004 | `[AC-004] conexión con will (topic: dispositivos/estado` |
| FR-005 | AC-003, AC-005 | `[AC-003] broker tiene un mensaje retenido en`; `[AC-005] suscripción y publicación con QoS` |
| FR-006 | AC-008, AC-009 | `[AC-008] campo de suscripción`; `[AC-009] topic muy activo` |
| FR-007 | AC-006 | `[AC-006] conexión guardada con nombre, URL, usuario` |
| FR-008 | AC-001, AC-007, AC-010 | `[AC-001] conexión MQTT con URL mqtt://127.0.0.1:<puerto> y`; `[AC-007] conexión con username/password`; `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-010 | `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El usuario tiene un broker MQTT accesible (Mosquitto, EMQX, HiveMQ, etc., MQTT 3.1.1);
  las pruebas levantan un broker MQTT de prueba en `127.0.0.1`, sin depender de la nube.
- La dependencia `mqtt` se justifica en `plan.md` como cliente MQTT.js sin dependencias
  nativas, empaquetable con esbuild en `api.cjs`.
- La contraseña MQTT se guarda en `store.json` del directorio de datos del usuario, igual que
  la API key de IA.
- La entrega sigue `docs/flujo-implementacion.md`.
