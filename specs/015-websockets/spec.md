# Feature Specification: WebSockets

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (WebSockets)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- El editor y el proxy (`apps/api/src/proxy.ts`) solo hacen `fetch` HTTP/HTTPS con respuesta
  completa y timeout de 30 s; no hay forma de mantener una conexión abierta.
- `apps/api/package.json` solo depende de `express`; no existe cliente ni servidor WebSocket.
- `RequestDef` no modela mensajes ni eventos: su cuerpo es un `RequestBody` único.
- `apps/desktop/main.cjs` abre el API en `127.0.0.1` con puerto efímero y la web se sirve
  desde el mismo origen; cualquier conexión WebSocket debe ir a través del API (el navegador
  no puede abrir WS a `ws://` externos sin CORS/same-origin y el proxy local evita exponer
  la red).
- Esta spec es independiente de 013: los WebSockets no son REST.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar a un WebSocket y ver los mensajes (Priority: P1)

Como desarrollador que prueba una API WebSocket (`ws://localhost:3000/chat`), quiero abrir la
conexión, enviar mensajes y ver los recibidos con dirección, hora y tamaño, para depurar el
protocolo sin escribir una página de prueba.

**Why priority**: Es el mínimo viable de un cliente WebSocket.

**Independent Test**: Se puede probar con un servidor `ws` de prueba levantado en `127.0.0.1`
que hace eco de los mensajes: la UI conecta, envía `hola` y ve la respuesta `hola` en la
línea de tiempo.

**Acceptance Scenarios**:

1. **AC-001** — **Given** un WebSocket configurado con URL `ws://127.0.0.1:<puerto>/echo`,
   **When** el usuario pulsa "Conectar", **Then** el API abre la conexión con la librería
   `ws`, la UI muestra el estado "Conectado" con el tiempo de conexión en ms y habilita el
   envío de mensajes; **Given** una URL con esquema distinto de `ws://`/`wss://` o vacía,
   **Then** se muestra `Indica una URL ws:// o wss://.` y no se intenta conectar.
2. **AC-002** — **Given** la conexión abierta, **When** el usuario escribe `hola` en modo texto y
   pulsa "Enviar", **Then** el servidor recibe exactamente `hola` como mensaje de texto y la
   línea de tiempo muestra primero una entrada `enviado` con `hola`, tipo `texto`, hora ISO y
   tamaño en bytes, y cuando llega el eco una entrada `recibido` con `hola`, tipo `texto` y
   tamaño; **Given** el servidor envía un mensaje tras conectarse sin que el usuario envíe
   nada, **Then** aparece igualmente como `recibido`.
3. **AC-003** — **Given** la conexión abierta, **When** el usuario envía `{"type":"ping","n":1}`
   en modo JSON, **Then** el servidor recibe ese JSON válido como texto y la entrada se
   muestra formateada con 2 espacios; **Given** un JSON inválido en modo JSON, **Then** se
   muestra `El mensaje no es JSON válido.` y no se envía nada; **Given** el modo binario con
   contenido `base64`, **Then** el servidor recibe un mensaje binario con esos bytes y la
   entrada indica `binario` y tamaño.

---

### User Story 2 - Cabeceras, subprotocolos y cierre controlado (Priority: P2)

Como desarrollador que prueba un WebSocket con autenticación por cabecera token o un
subprotocolo concreto (`graphql-ws`), quiero configurar cabeceras y subprotocolos al conectar
y cerrar la conexión cuando termino.

**Why priority**: Muchos servidores reales rechazan la conexión o no responden sin cabeceras o
subprotocolo; el cierre limpio evita conexiones huérfanas.

**Independent Test**: Se puede probar con un servidor `ws` de prueba que exige una cabecera
`Authorization` y un subprotocolo y responde con su código de cierre cuando se le pide cerrar.

**Acceptance Scenarios**:

1. **AC-004** — **Given** un WebSocket con cabecera `Authorization: Bearer token` activa,
   subprotocolo `graphql-ws` y las variables `{{token}}` definidas, **When** se conecta,
   **Then** el servidor de prueba recibe la cabecera resuelta y el subprotocolo ofrecido, y la
   UI muestra el subprotocolo aceptado; **Given** el servidor responde `401` o rechaza el
   subprotocolo, **Then** la UI muestra `No se pudo conectar: conexión rechazada (HTTP 401).`
   o `No se pudo conectar: subprotocolo rechazado.` y el estado vuelve a "Desconectado".
2. **AC-005** — **Given** la conexión abierta, **When** el usuario pulsa "Desconectar" o el
   servidor cierra la conexión con código 1000 y motivo `bye`, **Then** la línea de tiempo
   muestra una entrada de sistema `Conexión cerrada (1000): bye`, el estado pasa a
   "Desconectado" y no se pueden enviar mensajes; **Given** la app se cierra con una conexión
   abierta, **Then** el socket se cierra con código 1001 y se libera.
3. **AC-006** — **Given** un WebSocket guardado con URL, cabeceras, subprotocolos, modo de
   mensaje y borrador del último mensaje, **When** se recarga la vista y se abre, **Then** se
   recuperan todos los campos; la línea de tiempo de mensajes NO se guarda y al reconectar
   empieza vacía; **Given** el usuario pulsa "Limpiar", **Then** la línea de tiempo se vacía
   y muestra "Sin mensajes todavía.".

---

### User Story 3 - Límites, errores y estado de la conexión (Priority: P3)

Como desarrollador que prueba servidores inestables o que envían mensajes muy grandes, quiero
ver errores claros y límites que eviten bloquear la app.

**Why priority**: Protege la estabilidad de la app; sin límites un servidor ruidoso puede
agotar la memoria.

**Independent Test**: Se puede probar con un servidor de prueba que cierra abruptamente, no
está disponible en el puerto elegido o envía un mensaje mayor que el límite.

**Acceptance Scenarios**:

1. **AC-007** — **Given** una URL `ws://127.0.0.1:<puerto>/no-existe` sin servidor, **When**
   se intenta conectar, **Then** en menos de 5 s se muestra
   `No se pudo conectar: ECONNREFUSED.` y el estado vuelve a "Desconectado"; **Given** el
   servidor deja de responder al handshake, **Then** a los 10 s se muestra
   `No se pudo conectar: tiempo de espera agotado.` y se libera el intento.
2. **AC-008** — **Given** la conexión abierta, **When** el servidor envía un mensaje de más de
   1 048 576 bytes (1 MiB), **Then** la conexión se cierra con código 1009, se añade la entrada
   de sistema `Mensaje descartado: supera 1 MiB.` y la UI sigue respondiendo; **When** se
   acumulan más de 500 entradas en la línea de tiempo, **Then** se conservan las 500 más
   recientes; **When** el usuario pulsa "Ping", **Then** se envía un ping de protocolo y la
   entrada de sistema muestra `Pong recibido en <ms> ms.` o `Sin Pong tras 5 s.`.
3. **AC-009** — **Given** una conexión abierta y una segunda pestaña o vista que intenta
   conectar al mismo WebSocket, **When** se pulsa "Conectar", **Then** se reutiliza la
   conexión existente y no se abre un segundo socket; **Given** una conexión por cada WebSocket
   guardado, **When** se abre otro WebSocket, **Then** cada uno mantiene su propio estado y
   línea de tiempo.

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista de WebSockets dentro de HttpMotion, quiero que la vista muestre los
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

- `wss://` con certificado autofirmado: se rechaza con `No se pudo conectar: certificado no
  válido.`; no hay opción de ignorar TLS.
- La URL con query y variables `{{var}}` se resuelve con el mismo `VariableResolver` del
  editor; si falta una variable, error de variable no definida y no se conecta.
- Mensajes vacíos: el botón "Enviar" está deshabilitado si el borrador está vacío en modo texto
  o JSON; en binario, si el base64 está vacío.
- Servidor que envía texto no UTF-8: se muestra como binario con el aviso `codificación no
  UTF-8`.
- Cierre del servidor con código 1006 (conexión perdida): entrada de sistema
  `Conexión cerrada inesperadamente (1006).` y estado "Desconectado".
- Cabeceras con nombre inválido: validación 400 `La cabecera "X Y" no es válida.`.
- Cambio de vista (Editor/Proyectos/Webhooks) con conexión abierta: la conexión sigue abierta
  y la línea de tiempo se conserva en memoria.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST conectar a servidores WebSocket `ws://` y `wss://` desde el API
  local con la librería `ws` (justificada en `plan.md`; el navegador nunca abre el socket
  directamente), resolviendo variables `{{var}}` en URL y cabeceras.
- **FR-002**: El sistema MUST aceptar cabeceras personalizadas y subprotocolos
  (`Sec-WebSocket-Protocol`) al conectar y MUST informar el subprotocolo aceptado y el tiempo
  de conexión.
- **FR-003**: El sistema MUST enviar mensajes de texto, JSON y binarios (desde base64) y MUST
  validar que el modo JSON contiene JSON válido antes de enviar.
- **FR-004**: El sistema MUST mantener una línea de tiempo en memoria por conexión con
  `direction: 'sent' | 'received' | 'system'`, hora ISO 8601, tipo (`texto`, `binario`,
  `json`), contenido y tamaño en bytes, con máximo 500 entradas (se conservan las más
  recientes).
- **FR-005**: El sistema MUST cerrar la conexión desde la UI (código 1000), al cerrar la app
  (código 1001) y al superar un mensaje recibido 1 MiB (código 1009), y MUST mostrar errores
  de handshake, red, subprotocolo y certificado en español.
- **FR-006**: El sistema MUST aplicar timeouts de conexión de 10 s y de "Ping" de 5 s.
- **FR-007**: El sistema MUST guardar los WebSockets (URL, cabeceras, subprotocolos, modo de
  mensaje y borrador del último mensaje) en `store.json`; la línea de tiempo y el estado de
  conexión NO se persisten.
- **FR-008**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` (conectar/desconectar/enviar/ping) y accesibilidad con `role="log"` para la línea
  de tiempo.
- **FR-009**: Toda entrada del navegador MUST validarse campo a campo en el API con Zod y
  devolver `{ "error": string }` en español con status 400; los errores del servidor no
  deben filtrar rutas internas.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/` (con un
  servidor `ws` de prueba en `127.0.0.1`), `apps/web/test/` y `packages/shared/test/`, y la
  fase de entrega obligatoria de `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `WebSocketMessageMode = 'text' | 'json' | 'binary'`; `WebSocketDef = { id: string;
  name: string; url: string; headers: KeyValue[]; subprotocols: string[]; mode:
  WebSocketMessageMode; draft: string; createdAt: string; updatedAt: string }`;
  `WebSocketDefInput = Omit<WebSocketDef, 'id' | 'createdAt' | 'updatedAt'>`;
  `WebSocketTarget = { url: string; headers: KeyValue[]; subprotocols: string[] }`;
  `WebSocketTimelineEntry = { id: string; at: string; direction: 'sent' | 'received' |
  'system'; kind: 'text' | 'binary' | 'json' | 'event'; content: string; bytes: number }`;
  `WebSocketConnectionStatus = { id: string; state: 'disconnected' | 'connecting' |
  'connected'; subprotocol: string | null; connectedAt: string | null; connectMs: number |
  null }`; `AppState` añade `webSockets: WebSocketDef[]`.
- **Validation rules**: `url` obligatoria, `^wss?://` con host; `subprotocols` máximo 10,
  cada uno 1–100 caracteres de token HTTP; `headers` como `KeyValue[]`; `mode` en
  `text|json|binary`; `draft` máximo 1 000 000 de caracteres; `name` 1–120.
- **Breaking change**: no; `AppState` añade `webSockets` con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/websockets` | — | `200 WebSocketDef[]` | `500 { error }` |
| `POST` | `/api/websockets` | `WebSocketDefInput` | `201 WebSocketDef` | `400 { error }`; `500` |
| `PUT` | `/api/websockets/:webSocketId` | `WebSocketDefInput` | `200 WebSocketDef` | `400 { error }`; `500` |
| `DELETE` | `/api/websockets/:webSocketId` | — | `204` | `400 { error: "WebSocket no encontrado." }` |
| `POST` | `/api/websockets/:webSocketId/connect` | — | `200 { status, timeline }` | `400 { error }`; `502 { error: "No se pudo conectar: ..." }` |
| `POST` | `/api/websockets/:webSocketId/disconnect` | `{ code?: number, reason?: string }` | `200 { status }` | `400 { error }`; `500` |
| `POST` | `/api/websockets/:webSocketId/send` | `{ mode, content }` | `200 { entry }` | `400 { error }`; `409 { error: "El WebSocket no está conectado." }` |
| `POST` | `/api/websockets/:webSocketId/ping` | — | `200 { ms }` | `409 { error }`; `504 { error: "Sin Pong tras 5 s." }` |
| `GET` | `/api/websockets/:webSocketId/timeline` | `?after=<id>` | `200 { status, entries }` | `400 { error }` |
| `DELETE` | `/api/websockets/:webSocketId/timeline` | — | `204` | `500 { error }` |

- La línea de tiempo se consulta por polling ligero (`GET .../timeline` cada 300 ms mientras la
  vista está abierta y la conexión activa) o por un SSE interno; el contrato es el mismo.
- El API mantiene un mapa `Map<webSocketId, { socket, status, timeline, lastPong }>` en
  memoria; un `connect` con conexión existente devuelve el estado actual sin abrir otra.
- Errores de conexión: `502` con `{ "error": "No se pudo conectar: <detalle>." }` y el socket
  se descarta.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `WebSocketsView`
  (`apps/web/src/components/WebSocketsView.tsx`); `TitleBar.View` añade `'websockets'` con
  etiqueta `WebSockets`; nuevas entradas `api.webSockets*` en `apps/web/src/lib/client.ts`.
- **Props/state**: sin props externas salvo `onNotify`; posee la lista de WebSockets
  guardados, el seleccionado, el borrador del mensaje, el estado de conexión y la línea de
  tiempo (se refresca por polling mientras la vista está abierta).
- **States**: `loading` ("Cargando WebSockets…"), `empty` ("Aún no hay WebSockets guardados."
  / "Sin mensajes todavía."), `error` (banner `role="alert"` y entrada de sistema),
  `success` ("Conectado", "Mensaje enviado."), `disabled` ("Enviar" deshabilitado si no hay
  conexión o el borrador está vacío; "Conectar" deshabilitado mientras conecta o ya conectado).
- **Interactions**: "Conectar"/"Desconectar"/"Enviar"/"Ping"/"Limpiar"; `Ctrl/Cmd + Enter`
  envía el mensaje; selector de modo `Texto`/`JSON`/`Binario (base64)`; "Guardar".
- **Accessibility**: línea de tiempo con `role="log"` y `aria-live="polite"`, entradas con
  `aria-label` "Enviado"/"Recibido"/"Sistema", estado de conexión con `role="status"`, campos
  con `<label>`, foco visible y contraste de la paleta actual.
- **Copy (es)**: `WebSockets`, `Nuevo WebSocket`, `Nombre`, `URL`, `Cabeceras`,
  `Subprotocolos`, `Modo`, `Texto`, `JSON`, `Binario (base64)`, `Mensaje`, `Conectar`,
  `Desconectar`, `Enviar`, `Ping`, `Limpiar`, `Guardar`, `Desconectado`, `Conectando…`,
  `Conectado`, `Enviado`, `Recibido`, `Sistema`, `Sin mensajes todavía.`,
  `Aún no hay WebSockets guardados.`, `Indica una URL ws:// o wss://.`,
  `El mensaje no es JSON válido.`, `El WebSocket no está conectado.`,
  `No se pudo conectar: tiempo de espera agotado.`,
  `No se pudo conectar: conexión rechazada (HTTP 401).`,
  `No se pudo conectar: subprotocolo rechazado.`,
  `Mensaje descartado: supera 1 MiB.`, `Pong recibido en <ms> ms.`, `Sin Pong tras 5 s.`,
  `Conexión cerrada (1000): bye`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `webSockets: WebSocketDef[]`. No se guardan líneas de tiempo ni
  estado de conexión.
- **Migration**: `load()` tolera ausencia de `webSockets` y lo crea como `[]`; entradas
  inválidas se descartan sin perder el resto.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **WebSocketDef**: configuración guardada de un WebSocket (URL, cabeceras, subprotocolos,
  modo y borrador).
- **WebSocketConnectionStatus**: estado efímero de la conexión por WebSocket.
- **WebSocketTimelineEntry**: mensaje enviado, recibido o evento de sistema.

### Non-Goals *(mandatory)*

- Servidor WebSocket propio (endpoint `ws://` local que acepte conexiones): esta spec es solo
  cliente; el receptor de webhooks (spec 014) es HTTP.
- Reconexión automática, reintentos con backoff ni reconexión tras error.
- Persistir la línea de tiempo o el estado de conexión tras cerrar la app o recargar.
- Socket.IO, STOMP, MQTT sobre WebSocket (van en la spec 019) ni GraphQL subscriptions.
- Comprimir extensiones (`permessage-deflate`) ni ignorar TLS no válido.
- Compartir la conexión entre varias ventanas de la app.
- Modificar `/api/proxy` o la detección de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un mensaje de texto enviado con AC-002 aparece como `enviado` y su eco como
  `recibido` en el 100 % de las ejecuciones de prueba.
- **SC-002**: El 100 % de los errores de handshake, subprotocolo, certificado, tiempo de espera
  y mensaje > 1 MiB produce el mensaje esperado sin cerrar la app ni dejar sockets huérfanos.
- **SC-003**: Tras cerrar la app o la vista, ningún WebSocket abierto por HttpMotion queda
  registrado en el servidor de prueba (cierre 1001 desde la app).
- **SC-004**: La línea de tiempo nunca supera 500 entradas y la UI sigue respondiendo con
  mensajes grandes.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, con pruebas `[AC-XXX]` para
  AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] WebSocket configurado con URL` |
| FR-002 | AC-004 | `[AC-004] WebSocket con cabecera Authorization: Bearer token` |
| FR-003 | AC-002, AC-003 | `[AC-002] conexión abierta`; `[AC-003] conexión abierta` |
| FR-004 | AC-002, AC-008 | `[AC-002] conexión abierta`; `[AC-008] conexión abierta` |
| FR-005 | AC-005, AC-007 | `[AC-005] conexión abierta`; `[AC-007] URL ws://127.0.0.1:<puerto>/no-existe sin` |
| FR-006 | AC-007, AC-008 | `[AC-007] URL ws://127.0.0.1:<puerto>/no-existe sin`; `[AC-008] conexión abierta` |
| FR-007 | AC-006, AC-009 | `[AC-006] WebSocket guardado con URL, cabeceras`; `[AC-009] conexión abierta y una segunda pestaña o vista que` |
| FR-008 | AC-010 | `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-001, AC-004, AC-010 | `[AC-001] WebSocket configurado con URL`; `[AC-004] WebSocket con cabecera Authorization: Bearer token`; `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El servidor WebSocket de destino acepta `Sec-WebSocket-Protocol` y cabeceras HTTP en el
  handshake (estándar `ws`).
- La app recibe actualizaciones de mensajes por polling ligero o SSE interno del API; no hay
  conexión directa del navegador al servidor WebSocket de destino.
- La dependencia `ws` (y `@types/ws` en dev) se justifica en `plan.md` como cliente WebSocket
  estándar, compatible con el bundle de escritorio.
- La entrega sigue `docs/flujo-implementacion.md`.
