# Feature Specification: Server-Sent Events (SSE)

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (Server-Sent Events)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- El proxy (`apps/api/src/proxy.ts`) hace `fetch` y espera `response.text()` completo con
  timeout de 30 s; un endpoint `text/event-stream` nunca termina, así que la petición muere
  por timeout y no se ve ningún evento.
- El editor no tiene una vista de eventos: `SendResult` devuelve solo `body` completo.
- El navegador tiene `EventSource` pero no permite cabeceras personalizadas ni `POST`, y la
  app va contra el API local; el stream debe leerlo el API con `fetch` + `ReadableStream` y
  entregar los eventos a la web.
- `apps/api/package.json` no necesita dependencias nuevas para SSE: `fetch` de Node 24 y un
  parser de texto bastan.
- Esta spec es independiente de 013: los SSE no son REST con cuerpo único.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Conectar a un endpoint SSE y ver eventos en vivo (Priority: P1)

Como desarrollador que prueba una API que emite eventos (`text/event-stream`), quiero abrir la
conexión y ver cada evento (`id`, `event`, `data`, `retry`) a medida que llega, con su hora,
para depurar sin `curl` ni DevTools.

**Why priority**: Es el valor central de SSE y el mínimo viable.

**Independent Test**: Se puede probar con un servidor HTTP de prueba local que responde
`Content-Type: text/event-stream` y envía `id: 1\nevent: saludo\ndata: hola\n\n` y un evento
multilínea; se conecta y los dos eventos aparecen en la lista.

**Acceptance Scenarios**:

1. **AC-001** — **Given** una URL `http://127.0.0.1:<puerto>/eventos` configurada con método
   `GET` y cabecera `Accept: text/event-stream`, **When** el usuario pulsa "Conectar", **Then**
   el API abre el stream con `fetch`, la UI muestra el estado "Conectado" con el estado HTTP
   `200` y el `Content-Type`, y habilita "Desconectar"; **Given** una URL vacía o que no es
   `http://`/`https://`, **Then** se muestra `Indica una URL http:// o https:// para SSE.` y no
   se conecta.
2. **AC-002** — **Given** el stream abierto que envía `id: 1`, `event: saludo`, `data: hola`,
   `retry: 3000` y un bloque vacío, **When** llegan los eventos, **Then** la lista muestra una
   entrada con id `1`, evento `saludo`, datos `hola`, hora ISO 8601 y orden de llegada; un
   evento con dos líneas `data:` se muestra como datos unidos por `\n`; una línea de
   comentario `: keep-alive` no crea evento y solo actualiza el estado "Última actividad";
   un `event:` ausente se muestra como `message`.
3. **AC-003** — **Given** el stream abierto que envía `data: [DONE]\n\n` y luego cierra la
   respuesta, **When** el servidor cierra, **Then** la UI muestra la entrada `[DONE]`, un
   evento de sistema `Stream finalizado por el servidor.` y el estado "Desconectado"; los
   eventos anteriores se conservan en la lista.

---

### User Story 2 - Cabeceras, `Last-Event-ID`, reconexión manual y guardado (Priority: P2)

Como desarrollador que prueba streams que exigen `Authorization` o reanudan desde un
`Last-Event-ID`, quiero configurar cabeceras y variables, reconectar desde el último id recibido
y guardar la conexión.

**Why priority**: Los streams reales exigen autenticación y reanudación; sin esto no se pueden
probar.

**Independent Test**: Se puede probar con un servidor de prueba que exige una cabecera y
responde con el `Last-Event-ID` recibido como primer evento.

**Acceptance Scenarios**:

1. **AC-004** — **Given** un SSE con cabecera `Authorization: Bearer {{token}}` (variable
   definida) y `Last-Event-ID` activado, **When** se conecta y luego se pulsa "Reconectar",
   **Then** la segunda petición incluye `Authorization` resuelta y `Last-Event-ID` con el
   último `id` recibido; **Given** una variable no definida, **Then** se muestra
   `La variable "<nombre>" no está definida o está deshabilitada.` y no se conecta.
2. **AC-005** — **Given** una configuración SSE guardada con nombre, URL, método `GET`/`POST`,
   cabeceras, cuerpo (para `POST`), `Last-Event-ID` activado y borrador, **When** se recarga la
   vista y se abre, **Then** se recupera completa; la lista de eventos NO se guarda y al
   reconectar empieza vacía; **When** se elimina, **Then** desaparece y si no quedan se
   muestra `Aún no hay conexiones SSE guardadas.`.
3. **AC-006** — **Given** un SSE guardado o un evento recibido, **When** el usuario pulsa
   "Copiar evento" o "Copiar como petición", **Then** el portapapeles recibe el JSON del evento
   (`id`, `event`, `data`, `retry`, `at`) o una petición `RequestDef` `GET` a la URL con las
   cabeceras configuradas, y la UI confirma "Copiado.".

---

### User Story 3 - Errores, límites y cancelación (Priority: P3)

Como desarrollador que prueba endpoints SSE que fallan, no terminan o envían demasiado, quiero
ver errores claros, cancelar la conexión y que la app siga respondiendo.

**Why priority**: Un stream infinito o ruidoso puede bloquear la app o agotar la memoria.

**Independent Test**: Se puede probar con un servidor de prueba que responde `500` o
`Content-Type: application/json`, que no envía nada durante 35 s, que envía un evento de más de
1 MiB o más de 500 eventos.

**Acceptance Scenarios**:

1. **AC-007** — **Given** una URL que responde `500` con `Content-Type: text/event-stream`,
   **When** se conecta, **Then** se muestra `El servidor respondió 500.` y se lee el cuerpo de
   error como texto; **Given** una URL que responde `200 application/json`, **Then** se
   muestra `La respuesta no es text/event-stream.` y la conexión se cierra; **Given** la URL
   sin servidor, **Then** se muestra `No se pudo conectar: ECONNREFUSED.`.
2. **AC-008** — **Given** el stream abierto sin datos durante el tiempo de inactividad
   configurado (por defecto 30 s, 5–300 s), **When** se cumple, **Then** se cierra la conexión y
   la entrada de sistema muestra `Sin eventos durante <n> s; conexión cerrada.`; **Given** un
   evento de más de 1 048 576 bytes (1 MiB), **Then** se descarta con `Evento descartado:
   supera 1 MiB.` y se sigue leyendo; **Given** más de 500 eventos, **Then** se conservan los
   500 más recientes.
3. **AC-009** — **Given** el stream abierto, **When** el usuario pulsa "Desconectar" o cambia
   de vista y la app se cierra, **Then** el `AbortController` cancela la lectura, el servidor
   deja de recibir la petición y el estado pasa a "Desconectado"; **When** se pulsa "Limpiar",
   **Then** la lista se vacía y muestra `Sin eventos todavía.`.

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista SSE dentro de HttpMotion, quiero que la vista muestre los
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

- Respuesta `204 No Content`: se muestra `El servidor no tiene eventos (204).` y se cierra sin
  error rojo.
- `Content-Type: text/event-stream; charset=utf-8`: se acepta por prefijo de tipo.
- Evento sin `data:` pero con `event:`/`id:`: según la especificación SSE no se entrega; se
  ignora sin error.
- Líneas con `\r\n` o `\r`: se normalizan; un bloque incompleto al cerrar el stream se
  descarta y se indica `Evento incompleto descartado.`.
- Bytes no UTF-8 en `data`: se decodifican con reemplazo `�` y se indica `codificación no
  UTF-8`.
- `retry:` no numérico: se ignora; si es válido se guarda en el evento y se muestra como
  `Reintento sugerido: <n> ms` (no se reconecta automáticamente).
- `id:` con `\0`: se ignora según la especificación.
- Stream que envía varios eventos en un mismo chunk TCP: se procesan todos en orden.
- El editor sigue pudiendo enviar la URL SSE con `Enviar`; esa petición muere por timeout a
  los 30 s como hoy (no es parte de esta spec).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST abrir conexiones SSE a URLs `http://`/`https://` desde el API
  local con `fetch` y `ReadableStream`, resolviendo variables `{{var}}` en URL, cabeceras y
  cuerpo como el editor, sin añadir dependencias nuevas.
- **FR-002**: El sistema MUST parar el stream según la especificación SSE (bloques separados
  por línea en blanco; campos `data`, `event`, `id`, `retry`; comentarios `:`) y MUST entregar
  cada evento con `id`, `event` (por defecto `message`), `data` (líneas unidas por `\n`),
  `retry` opcional, hora ISO 8601 y tamaño en bytes.
- **FR-003**: El sistema MUST soportar método `GET` y `POST` (con cuerpo y `Content-Type` del
  editor), cabeceras personalizadas y un `Last-Event-ID` opcional con el último `id` recibido
  al reconectar manualmente.
- **FR-004**: El sistema MUST aceptar solo respuestas `2xx` con `Content-Type`
  `text/event-stream`; otro estado o tipo se reporta con mensaje en español. `204` se informa
  sin error.
- **FR-005**: El sistema MUST cerrar la conexión al pulsar "Desconectar", al cerrar la app o
  al superar el tiempo de inactividad sin eventos (30 s por defecto, 5–300 s), y MUST descartar
  eventos de más de 1 MiB sin cortar el stream.
- **FR-006**: El sistema MUST mantener en memoria como máximo 500 eventos por conexión (se
  conservan los más recientes) y MUST exponer la lista por consulta incremental o SSE interno
  del API; NO se persiste la lista de eventos.
- **FR-007**: El sistema MUST guardar configuraciones SSE (nombre, URL, método, cabeceras,
  cuerpo, `Last-Event-ID` activado, inactividad y borrador) en `store.json`.
- **FR-008**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` y accesibilidad con `role="log"` para la lista de eventos.
- **FR-009**: Toda entrada del navegador MUST validarse campo a campo en el API con Zod y
  devolver `{ "error": string }` en español con status 400; los errores no filtran rutas
  internas.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/` (con un
  servidor HTTP SSE de prueba en `127.0.0.1`), `apps/web/test/` y `packages/shared/test/`, y la
  fase de entrega obligatoria de `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `SseDef = { id: string; name: string; url: string; method: 'GET' | 'POST';
  headers: KeyValue[]; body: RequestBody; lastEventId: boolean; idleTimeoutSeconds: number;
  draft: string; createdAt: string; updatedAt: string }`; `SseDefInput = Omit<SseDef, 'id' |
  'createdAt' | 'updatedAt'>`; `SseEvent = { seq: number; at: string; id: string | null;
  event: string; data: string; retry: number | null; bytes: number }`; `SseSystemEntry = {
  seq: number; at: string; kind: 'system'; message: string }`; `SseEntry = SseEvent |
  SseSystemEntry`; `SseConnectionStatus = { id: string; state: 'disconnected' | 'connecting' |
  'connected'; httpStatus: number | null; contentType: string | null; connectedAt: string |
  null; lastActivityAt: string | null; error: string | null }`; `SseSnapshot = { status:
  SseConnectionStatus; entries: SseEntry[]; lastSeq: number }`; `AppState` añade
  `sseDefs: SseDef[]`.
- **Validation rules**: `url` `^https?://` con host; `method` `GET|POST`; `headers` como
  `KeyValue[]`; `body` como `RequestBody` (solo se envía en `POST`); `lastEventId` booleano;
  `idleTimeoutSeconds` entero 5–300; `name` 1–120; `draft` ≤ 1 000 000 de caracteres.
- **Breaking change**: no; `AppState` añade `sseDefs` con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/sse` | — | `200 SseDef[]` | `500 { error }` |
| `POST` | `/api/sse` | `SseDefInput` | `201 SseDef` | `400 { error }`; `500` |
| `PUT` | `/api/sse/:sseId` | `SseDefInput` | `200 SseDef` | `400 { error }`; `500` |
| `DELETE` | `/api/sse/:sseId` | — | `204` | `400 { error: "Conexión SSE no encontrada." }` |
| `POST` | `/api/sse/:sseId/connect` | `{ resumeLastEventId?: boolean }` | `200 SseSnapshot` | `400 { error }`; `502 { error: "No se pudo conectar: ..." }`; `422 { error: "La respuesta no es text/event-stream." }` |
| `POST` | `/api/sse/:sseId/disconnect` | — | `200 { status }` | `400 { error }`; `500` |
| `GET` | `/api/sse/:sseId/events` | `?after=<seq>` | `200 { status, entries }` (solo `seq > after`, máx. 500) | `400 { error }`; `500` |
| `DELETE` | `/api/sse/:sseId/events` | — | `204` | `500 { error }` |

- El API mantiene `Map<sseId, { controller: AbortController; status; entries; lastSeq;
  lastEventId }>` en memoria; `connect` con conexión abierta devuelve el estado actual sin
  abrir otra.
- `GET /api/sse/:sseId/events?after=<seq>` es polling ligero (cada 300 ms desde la vista) o
  SSE interno; el contrato es el mismo.
- El parser SSE vive en un módulo puro `apps/api/src/sse-parser.ts` (sin dependencias) para
  probarlo con chunks arbitrarios.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `SseView` (`apps/web/src/components/SseView.tsx`);
  `TitleBar.View` añade `'sse'` con etiqueta `SSE`; nuevas entradas `api.sse*` en
  `apps/web/src/lib/client.ts`.
- **Props/state**: recibe `onOpenInEditor(request: RequestDef): void` y `onNotify`; posee la
  lista de conexiones guardadas, la seleccionada, el estado de conexión y la lista de eventos
  incremental.
- **States**: `loading` ("Cargando conexiones SSE…"), `empty` ("Aún no hay conexiones SSE
  guardadas." / "Sin eventos todavía."), `error` (banner `role="alert"`), `success`
  ("Conectado", "Copiado."), `disabled` ("Conectar" deshabilitado mientras conecta o está
  conectado; "Desconectar" solo mientras conectado; "Enviar" no existe, la conexión es del
  stream).
- **Interactions**: "Conectar"/"Conectar con Last-Event-ID"/"Desconectar"/"Limpiar"/
  "Copiar evento"/"Copiar como petición"/"Guardar"; `Ctrl/Cmd + Enter` conecta.
- **Accessibility**: lista de eventos con `role="log"` y `aria-live="polite"`, estado con
  `role="status"`, campos con `<label>`, foco visible y contraste de la paleta actual.
- **Copy (es)**: `SSE`, `Nueva conexión SSE`, `Nombre`, `URL`, `Método`, `Cabeceras`,
  `Cuerpo`, `Last-Event-ID`, `Inactividad (s)`, `Conectar`, `Conectar con Last-Event-ID`,
  `Desconectar`, `Limpiar`, `Guardar`, `Conectado`, `Desconectado`, `Conectando…`,
  `Última actividad`, `Reintento sugerido: <n> ms`, `Sin eventos todavía.`,
  `Aún no hay conexiones SSE guardadas.`, `Indica una URL http:// o https:// para SSE.`,
  `La respuesta no es text/event-stream.`, `El servidor respondió <status>.`,
  `Stream finalizado por el servidor.`, `Evento descartado: supera 1 MiB.`,
  `Sin eventos durante <n> s; conexión cerrada.`, `El servidor no tiene eventos (204).`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `sseDefs: SseDef[]`. La lista de eventos y el estado de conexión
  no se persisten.
- **Migration**: `load()` tolera ausencia de `sseDefs` y lo crea como `[]`; entradas
  inválidas se descartan.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **SseDef**: configuración guardada de una conexión SSE.
- **SseEvent / SseSystemEntry**: evento recibido o línea de sistema de la lista en memoria.
- **SseConnectionStatus**: estado efímero de la conexión SSE.

### Non-Goals *(mandatory)*

- Usar `EventSource` del navegador ni abrir la conexión SSE desde la web directamente.
- Reconexión automática con el `retry` sugerido (`retry:` solo se muestra); la reconexión es
  manual con "Conectar con Last-Event-ID".
- Servidor SSE de prueba dentro de la app (se usa un endpoint real o el servidor de pruebas).
- Persistir eventos, reproducir eventos tras cerrar la app o exportar a archivo.
- Múltiples conexiones simultáneas al mismo `SseDef`.
- Interpretar el contenido de `data` (JSON, `[DONE]`, GraphQL, etc.) más allá de mostrarlo;
  para JSON la UI muestra formateado si es válido.
- Modificar `/api/proxy` o la detección de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Los eventos de AC-002 (con id, evento, data multilínea, retry, comentario y
  cierre del servidor) aparecen en orden y con los campos correctos en el 100 % de las
  ejecuciones de prueba, aunque lleguen partidos en varios chunks.
- **SC-002**: El 100 % de las URLs inválidas, respuestas no SSE, errores de red y cierres se
  muestran con el mensaje esperado sin dejar conexiones abiertas.
- **SC-003**: La conexión se corta a los N segundos de inactividad configurados y nunca se
  superan 500 eventos en memoria por conexión.
- **SC-004**: Ningún evento ni estado SSE se persiste en `store.json`; solo la configuración.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, sin dependencias nuevas, con
  pruebas `[AC-XXX]` para AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] URL http://127.0.0.1:<puerto>/eventos configurada` |
| FR-002 | AC-002 | `[AC-002] stream abierto que envía id: 1, event: saludo` |
| FR-003 | AC-004 | `[AC-004] SSE con cabecera Authorization: Bearer {{token}}` |
| FR-004 | AC-003, AC-007 | `[AC-003] stream abierto que envía data: [DONE]\n\n y luego`; `[AC-007] URL que responde 500 con Content-Type` |
| FR-005 | AC-008, AC-009 | `[AC-008] stream abierto sin datos durante el tiempo de`; `[AC-009] stream abierto` |
| FR-006 | AC-008, AC-009 | `[AC-008] stream abierto sin datos durante el tiempo de`; `[AC-009] stream abierto` |
| FR-007 | AC-005 | `[AC-005] configuración SSE guardada con nombre, URL, método` |
| FR-008 | AC-010 | `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-001, AC-004, AC-010 | `[AC-001] URL http://127.0.0.1:<puerto>/eventos configurada`; `[AC-004] SSE con cabecera Authorization: Bearer {{token}}`; `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El servidor SSE de destino sigue la especificación WHATWG (`text/event-stream`) y, como
  mucho, usa `Last-Event-ID` para reanudar.
- Las pruebas levantan su propio servidor HTTP SSE en `127.0.0.1`; no se depende de servicios
  externos ni de `EventSource` real.
- Node 24 tiene `fetch`, `ReadableStream` y `TextDecoder`; no se añaden dependencias a
  `apps/api/package.json`.
- La entrega sigue `docs/flujo-implementacion.md`.
