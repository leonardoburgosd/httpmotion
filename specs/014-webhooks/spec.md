# Feature Specification: Webhooks (envío y receptor local)

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (webhooks)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- Hoy HttpMotion envía HTTP por `POST /api/proxy` → `executeRequest` (`apps/api/src/proxy.ts`):
  `fetch` con `REQUEST_TIMEOUT_MS` 30 s, `redirect: 'follow'` y respuesta truncada a
  `MAX_BODY_CHARS` 2 000 000 de caracteres. No soporta firma HMAC ni cabeceras de webhook.
- No existe un receptor: el API solo escucha en `127.0.0.1` un puerto efímero
  (`startApi({ port: 0 })` en `apps/desktop/main.cjs`), sirve `/api/*` y la web compilada, y no
  expone ninguna ruta para capturar llamadas de terceros.
- El editor (`RequestDef` en `packages/shared/src/index.ts`) guarda `method`, `url`, `params`,
  `headers`, `body` y `auth`; una petición recibida puede convertirse en `RequestDef` para
  reenviarla con "Enviar".
- `HistoryEntry` solo registra `method/url/status/durationMs/at`; las peticiones recibidas no
  se persisten hoy en `store.json`.
- Esta spec es independiente de 013: 013 excluye de su alcance los webhooks como protocolo.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enviar un webhook (firma y cabeceras) (Priority: P1)

Como desarrollador que configura un webhook en Stripe, GitHub o un servicio propio, quiero
enviar la petición con la firma correcta y ver la respuesta tal cual, para probar el endpoint
receptor sin escribir scripts.

**Why this priority**: Es el caso más cercano al proxy actual y desbloquea la prueba completa
de un webhook (envío → recepción).

**Independent Test**: Se puede probar con un servidor HTTP de prueba local: se compone un
webhook con secreto compartido, se envía como POST y se comprueba la cabecera de firma, el
cuerpo exacto y la respuesta mostrada.

**Acceptance Scenarios**:

1. **AC-001** — **Given** un webhook con URL `http://127.0.0.1:<puerto>/hook`, método `POST`,
   cuerpo JSON `{"id":"evt_1","type":"payment.created"}` y firma HMAC-SHA256 con secreto
   `whsec_test`, **When** el usuario pulsa "Enviar webhook", **Then** el servidor de prueba
   recibe exactamente ese cuerpo, `Content-Type: application/json`, las cabeceras personalizadas
   activas y una cabecera de firma con el timestamp y el HMAC-SHA256 del cuerpo en el formato
   configurado (Stripe `Stripe-Signature: t=<ts>,v1=<hex>` o GitHub
   `X-Hub-Signature-256: sha256=<hex>`), y la UI muestra estado HTTP, cabeceras, cuerpo y
   duración igual que el editor.
2. **AC-002** — **Given** un webhook con método `GET` (verificación tipo Meta/WhatsApp) y
   parámetros de consulta `hub.mode=subscribe` y `hub.challenge=123`, **When** se envía,
   **Then** la petición llega como `GET /hook?hub.mode=subscribe&hub.challenge=123` sin
   cuerpo, y la respuesta `200` con el reto se muestra íntegra; **Given** una URL vacía o con
   esquema distinto de `http:`/`https:`, **When** se intenta enviar, **Then** se muestra
   `Indica una URL http:// o https:// para el webhook.` y no se hace ninguna petición.
3. **AC-003** — **Given** un webhook ya guardado en una colección o guardado como webhook
   aparte, **When** se abre de nuevo, **Then** se recuperan URL, método, cabeceras, cuerpo y la
   configuración de firma (algoritmo y nombre de cabecera, nunca el secreto en claro en la
   respuesta del API), y al editarlo y guardar los cambios se conservan.

---

### User Story 2 - Recibir webhooks en un receptor local (Priority: P1)

Como desarrollador que prueba cómo un servicio externo llama a mi aplicación, quiero iniciar
un receptor local en un puerto y ruta elegidos y ver cada petición recibida con método,
cabeceras, query, cuerpo, hora y tamaño, para depurar el webhook sin exponer mi máquina.

**Why priority**: Sin receptor, la persona no tiene forma de comprobar el lado destino de un
webhook dentro de HttpMotion; es la mitad del valor del protocolo.

**Independent Test**: Se puede probar arrancando el receptor en `127.0.0.1` y un puerto
efímero, enviando peticiones HTTP desde una prueba y comprobando que aparecen en la lista y
que el receptor responde el código configurado.

**Acceptance Scenarios**:

1. **AC-004** — **Given** el receptor detenido, **When** el usuario elige puerto `0` (efímero)
   o un puerto libre, ruta `/hook` y pulsa "Iniciar receptor", **Then** el API abre un servidor
   HTTP solo en `127.0.0.1` en ese puerto, la UI muestra la URL resultante
   (`http://127.0.0.1:<puerto>/hook`) y el estado "Escuchando"; **Given** un puerto ocupado o
   una ruta que no empieza por `/`, **Then** se muestra
   `No se pudo iniciar el receptor: el puerto ya está en uso.` o
   `La ruta del receptor debe empezar por /.` y el receptor sigue detenido.
2. **AC-005** — **Given** el receptor escuchando en `/hook`, **When** llega
   `POST /hook?source=test` con cabeceras `Content-Type: application/json`, `X-Event: created` y
   cuerpo `{"ok":true}`, **Then** el receptor responde `200` con el cuerpo configurado (por
   defecto `{ "received": true }` y `Content-Type: application/json`, configurable a `204` o
   `202`), y la lista muestra una entrada con hora ISO 8601, método, ruta y query, cabeceras,
   cuerpo y tamaño en bytes; una petición a otra ruta recibe `404` y no se añade a la lista.
3. **AC-006** — **Given** una petición recibida en la lista, **When** el usuario pulsa
   "Abrir en editor", **Then** se crea un `RequestDef` con URL completa
   `http://127.0.0.1:<puerto><ruta>?<query>`, método, cabeceras y cuerpo recibidos (modo `json`
   si el `Content-Type` es JSON, `form` si es `application/x-www-form-urlencoded`, si no
   `text`) y se abre en la vista Editor lista para reenviar; **Given** el usuario pulsa
   "Copiar como petición" o "Copiar cuerpo", **Then** el portapapeles recibe el texto
   correspondiente y se confirma con "Copiado."

---

### User Story 3 - Validación de firma, límites y ciclo de vida del receptor (Priority: P2)

Como desarrollador que recibe webhooks de terceros, quiero verificar la firma del emisor,
evitar que un webhook enorme o malicioso bloquee la app y controlar cuándo se detiene el
receptor.

**Why priority**: Sin verificación el receptor no sirve para comprobar integridad; sin límites
un emisor ruidoso puede llenar la memoria o el disco.

**Independent Test**: Se puede probar enviando al receptor un cuerpo firmado con un secreto
conocido y otro con firma inválida, un cuerpo mayor que el límite y deteniendo el receptor.

**Acceptance Scenarios**:

1. **AC-007** — **Given** el receptor configurado con un secreto y algoritmo HMAC-SHA256
   (formato Stripe o GitHub), **When** llega una petición cuya firma coincide con el HMAC del
   cuerpo recibido, **Then** la entrada se marca "Firma válida"; **When** la firma no coincide o
   falta, **Then** se marca "Firma inválida" y el receptor sigue respondiendo el código
   configurado; los secretos nunca aparecen en la lista, en los logs ni en las respuestas del
   API (se muestra `[oculto]`).
2. **AC-008** — **Given** el receptor escuchando, **When** llega un cuerpo de más de
   1 048 576 bytes (1 MiB), **Then** el receptor responde `413` con
   `{ "error": "El cuerpo supera el tamaño máximo de 1 MiB." }` y no guarda la petición;
   **When** la lista supera 200 peticiones, **Then** se conservan las 200 más recientes
   (buffer circular) y las antiguas se descartan sin error; el cuerpo mostrado en la UI se
   trunca a 2 000 000 de caracteres con el aviso de truncado igual que el proxy.
3. **AC-009** — **Given** el receptor escuchando con peticiones en la lista, **When** el usuario
   pulsa "Detener receptor", **Then** el puerto se libera, las conexiones abiertas se cierran,
   la lista se conserva en memoria hasta cerrar la app y el estado pasa a "Detenido";
   **When** se cierra la app (o se recarga la vista), **Then** el receptor se detiene y no queda
   ningún socket escuchando; **When** el usuario pulsa "Limpiar lista", **Then** la lista queda
   vacía y se muestra "Aún no se ha recibido ningún webhook.".

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista de webhooks dentro de HttpMotion, quiero que la vista muestre los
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

- Puerto `0`: el sistema elige un puerto libre y la UI muestra el puerto real; el usuario no
  tiene que buscarlo.
- Puerto por debajo de 1024: se rechaza con `Elige un puerto entre 1024 y 65535.` sin intentar
  abrirlo.
- Petición `HEAD` o `OPTIONS` al receptor: se registran igual (sin cuerpo) y responden con el
  código configurado.
- Cuerpo binario o no UTF-8: se muestra como base64 con la etiqueta `binario` en vez de fallar.
- Firma con timestamp antiguo (Stripe `t=`): se indica la antigüedad y se marca "Firma válida
  (timestamp antiguo)" si el HMAC es correcto; no se rechaza.
- Dos peticiones simultáneas: se encolan y ambas aparecen en la lista en orden de llegada.
- Ruta `/api/...` en el receptor: se permite, pero el receptor usa otro puerto, nunca el del
  API.
- Guardar un webhook sin secreto: se guarda con firma `none` y el campo secreto vacío.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST permitir componer un webhook sobre `RequestDef` (método `GET`
  o `POST`, URL `http://`/`https://`, parámetros de consulta, cabeceras, cuerpo y autenticación
  bearer/basic reutilizando `composeRequest` y `resolveVariables`) y enviarlo mostrando el
  `SendResult` completo.
- **FR-002**: El sistema MUST firmar el cuerpo con HMAC-SHA256 u HMAC-SHA1 usando un secreto
  guardado en el API, en formato Stripe (`Stripe-Signature: t=<ts>,v1=<hex>`) o GitHub
  (`X-Hub-Signature-256: sha256=<hex>`), y MUST calcular el HMAC sobre los bytes exactos
  enviados.
- **FR-003**: El sistema MUST guardar webhooks en una colección `webhooks` del estado con
  `id`, `name`, `request` (`RequestDef`), configuración de firma (`algorithm`, `headerName`,
  `hasSecret`, `secret`) y `createdAt`/`updatedAt`; el secreto MUST permanecer en el proceso
  del API y MUST NOT devolverse en respuestas, logs ni fixtures.
- **FR-004**: El sistema MUST ofrecer un receptor HTTP local que solo escucha en `127.0.0.1`,
  en un puerto `1024–65535` o `0` (efímero), con ruta configurable que empieza por `/`, y MUST
  exponer el estado (`detenido`/`escuchando`, puerto, ruta, URL) y las acciones iniciar,
  detener y limpiar.
- **FR-005**: El receptor MUST capturar método, ruta, query, cabeceras, cuerpo (texto UTF-8 o
  base64 si es binario), hora ISO 8601, tamaño en bytes y, si hay secreto configurado,
  resultado de verificación de firma (`valid`, `invalid`, `missing`); MUST responder el código
  y el cuerpo configurados (por defecto `200` y `{ "received": true }`), `404` en rutas no
  configuradas y `413` si el cuerpo supera 1 MiB.
- **FR-006**: El sistema MUST mantener en memoria como máximo las 200 peticiones recibidas más
  recientes (buffer circular) y MUST detener el receptor al cerrar la app, liberando el puerto.
- **FR-007**: El sistema MUST convertir una petición recibida en un `RequestDef` reutilizable
  en el editor (URL completa, método, cabeceras, cuerpo y modo de body inferido del
  `Content-Type`) y MUST permitir copiar la petición o el cuerpo al portapapeles.
- **FR-008**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` para el envío de webhooks, la lista de recibidos y el control del receptor.
- **FR-009**: Toda entrada del navegador MUST validarse campo a campo en el API con Zod
  (`@httpmotion/shared/schemas`), devolviendo `{ "error": string }` en español con status 400;
  los errores de red MUST devolverse sin filtrar rutas internas.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/`,
  `apps/web/test/` y `packages/shared/test/` para todos los criterios, y cumplir la entrega
  obligatoria de `docs/flujo-implementacion.md` (versión, `rushx build`, `pack-update`,
  `verify-update`, `installers`).

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `WebhookSignatureConfig = { algorithm: 'none' | 'hmac-sha256' | 'hmac-sha1';
  headerName: string; hasSecret: boolean }`; `WebhookDef = { id: string; name: string;
  request: RequestDef; signature: WebhookSignatureConfig; createdAt: string;
  updatedAt: string }`; `WebhookDefInput = Omit<WebhookDef, 'id' | 'createdAt' | 'updatedAt'> &
  { secret?: string; clearSecret?: boolean }`; `WebhookReceiverConfig = { port: number;
  path: string; responseStatus: 200 | 202 | 204; responseBody: string;
  responseContentType: string; signature?: WebhookSignatureConfig }`;
  `WebhookReceiverStatus = { state: 'stopped' | 'listening'; port: number; path: string;
  url: string | null }`; `ReceivedWebhook = { id: string; at: string; method: HttpMethod;
  path: string; query: Record<string, string>; headers: Record<string, string>; body: string;
  bodyEncoding: 'utf8' | 'base64'; bodyBytes: number; truncated: boolean;
  signature: 'valid' | 'invalid' | 'missing' | 'not-configured' }`.
  `AppState` añade `webhooks: WebhookDef[]` y `webhookReceiver: WebhookReceiverConfig`.
- **Validation rules**: `port` entero 0 o 1024–65535; `path` empieza por `/` y longitud 1–200;
  `responseStatus` en `{200, 202, 204}`; `responseBody` máximo 100 000 caracteres; `headerName`
  token HTTP válido (1–100); `hasSecret` coherente con `secret`; `name` 1–120;
  `WebhookDef.request` validado con `requestDefSchema`.
- **Breaking change**: no. `AppState` gana campos opcionales que el API rellena con valores por
  defecto; los consumidores existentes (`App.tsx`, `api.state()`) siguen compilando.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/webhooks` | — | `200 WebhookDef[]` (sin secretos) | `500 { error }` |
| `POST` | `/api/webhooks` | `WebhookDefInput` | `201 WebhookDef` | `400 { error }` validación; `500` |
| `PUT` | `/api/webhooks/:webhookId` | `WebhookDefInput` | `200 WebhookDef` | `400 { error }`; `500` |
| `DELETE` | `/api/webhooks/:webhookId` | — | `204` | `400 { error: "Webhook no encontrado." }`; `500` |
| `POST` | `/api/webhooks/:webhookId/send` | `{ request: SendRequestPayload }` opcional | `200 SendResponse` | `400 { error }`; `500` |
| `GET` | `/api/webhook-receiver` | — | `200 { status: WebhookReceiverStatus; config: WebhookReceiverConfig; received: ReceivedWebhook[] }` | `500 { error }` |
| `POST` | `/api/webhook-receiver/start` | `WebhookReceiverConfig` | `200 { status }` | `400 { error }`; `500 { error: "No se pudo iniciar el receptor: el puerto ya está en uso." }` |
| `POST` | `/api/webhook-receiver/stop` | — | `200 { status }` | `500 { error }` |
| `DELETE` | `/api/webhook-receiver/received` | — | `204` | `500 { error }` |
| `DELETE` | `/api/webhook-receiver/received/:receivedId` | — | `204` | `400 { error: "Petición no encontrada." }` |

- Errores de validación: status 400 con `{ "error": string }` en español; el secreto nunca
  aparece en la respuesta (`hasSecret: true`, `secret` omitido).
- El receptor usa su propio servidor `http.createServer` en `127.0.0.1`; no comparte puerto
  con el API ni acepta `Host` distintos de `127.0.0.1:<puerto>`/`localhost:<puerto>` (si no,
  `403`).
- Las peticiones recibidas no se añaden al `history` del editor.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `WebhooksView` (`apps/web/src/components/WebhooksView.tsx`)
  accesible desde la barra: `TitleBar.View` añade `'webhooks'` con etiqueta `Webhooks`; nueva
  entrada `api.webhooks` en `apps/web/src/lib/client.ts`.
- **Props/state**: `WebhooksView` recibe `onOpenInEditor(request: RequestDef): void` y
  `onNotify(message: string): void`; posee el borrador del webhook, la configuración del
  receptor, la lista de recibidos y el estado de carga/error.
- **States**: `loading` ("Cargando webhooks…" y "Cargando receptor…"), `empty` ("Aún no hay
  webhooks guardados." / "Aún no se ha recibido ningún webhook."), `error` (banner
  `role="alert"` con el mensaje del API), `success` ("Webhook enviado.", "Webhook guardado.",
  "Receptor iniciado.", "Copiado."), `disabled` (botón "Enviar webhook" deshabilitado mientras
  se envía; "Iniciar receptor" deshabilitado mientras escucha).
- **Interactions**: `Ctrl/Cmd + Enter` envía el webhook; "Enviar" abre un webhook guardado en el
  editor; "Abrir en editor" convierte un recibido en `RequestDef`; "Copiar como petición" y
  "Copiar cuerpo" usan el portapapeles; "Iniciar receptor"/"Detener receptor"/"Limpiar lista".
- **Accessibility**: secciones con `aria-labelledby`, lista de recibidos como `<ul>` con
  `aria-live="polite"` para nuevas entradas, campos con `<label>` visible, estados con
  `role="status"`/`role="alert"`, foco visible y contraste de la paleta actual.
- **Copy (es)**: `Webhooks`, `Nuevo webhook`, `Nombre`, `URL`, `Método`, `Parámetros`,
  `Cabeceras`, `Cuerpo`, `Firma`, `Ninguna`, `HMAC-SHA256`, `HMAC-SHA1`, `Secreto`,
  `Cabecera de firma`, `Enviar webhook`, `Guardar`, `Receptor`, `Puerto`, `Ruta`,
  `Código de respuesta`, `Cuerpo de respuesta`, `Iniciar receptor`, `Detener receptor`,
  `Limpiar lista`, `Escuchando`, `Detenido`, `Abrir en editor`, `Copiar como petición`,
  `Copiar cuerpo`, `Firma válida`, `Firma inválida`, `Firma válida (timestamp antiguo)`,
  `Aún no se ha recibido ningún webhook.`, `No se pudo iniciar el receptor: el puerto ya está en uso.`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `webhooks: WebhookDef[]` (con `signature.secret` guardado en el
  API) y `webhookReceiver: WebhookReceiverConfig` (sin lista de recibidos: esa lista es solo en
  memoria). Los recibidos no se persisten.
- **Migration**: `load()` tolera ausencia de los campos y los crea vacíos (`webhooks: []`,
  `webhookReceiver` con `port: 0`, `path: "/hook"`, `responseStatus: 200`, `responseBody:
  "{ \"received\": true }"`, `responseContentType: "application/json"`); un campo con tipo
  inválido se reemplaza por el valor por defecto sin perder el resto del estado.
- **Backward compatibility**: total; un `store.json` antiguo se lee y se reescribe con los
  campos nuevos la primera vez que se guarda.

### Key Entities *(include if feature involves data)*

- **WebhookDef**: petición HTTP configurada para webhooks, con su configuración de firma.
- **WebhookSignatureConfig**: algoritmo y nombre de cabecera; el secreto solo escribe (no se
  lee).
- **WebhookReceiverConfig / WebhookReceiverStatus**: puerto, ruta, respuesta y estado del
  receptor local.
- **ReceivedWebhook**: petición capturada por el receptor, en memoria.

### Non-Goals *(mandatory)*

- Exponer el receptor fuera de `127.0.0.1` (túneles, ngrok, `0.0.0.0`, certificados TLS): el
  receptor es local y sin TLS.
- Reenviar automáticamente webhooks recibidos a otro destino, reenviar con reintentos o
  programar reenvíos.
- Persistir peticiones recibidas en `store.json` o en disco, o mantener una cola tras cerrar
  la app.
- Verificar firmas de proveedores que no usen HMAC-SHA256/HMAC-SHA1 sobre el cuerpo (JWT,
  RSA/ECDSA, OAuth).
- Ejecutar scripts, transformar el cuerpo ni añadir plantillas de respuesta dinámicas.
- Modificar el proxy HTTP del editor (`/api/proxy`) o la detección de endpoints de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un webhook firmado con HMAC-SHA256 llega al destino de prueba con la firma
  válida en el 100 % de los envíos del caso de AC-001.
- **SC-002**: El receptor inicia, captura y conserva las 200 peticiones más recientes sin
  pérdidas ni errores, y responde `200`/`202`/`204` según configuración en el 100 % de las
  pruebas.
- **SC-003**: El 100 % de las entradas inválidas (URL, puerto, ruta, código de respuesta,
  cabecera) devuelve 400 con `{ "error": string }` en español y no inicia el receptor ni envía.
- **SC-004**: Ningún secreto de firma aparece en respuestas del API, logs, listas, cuerpo de
  la petición ni pruebas, comprobado por una prueba que inspecciona las respuestas.
- **SC-005**: La entrega pasa `rush build`, `rush test` y `rush lint`, con pruebas `[AC-XXX]`
  para AC-001 a AC-010, y sigue la fase de entrega de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001, AC-002 | `[AC-001] webhook con URL http://127.0.0.1:<puerto>/hook`; `[AC-002] webhook con método GET (verificación tipo` |
| FR-002 | AC-001 | `[AC-001] webhook con URL http://127.0.0.1:<puerto>/hook` |
| FR-003 | AC-003 | `[AC-003] webhook ya guardado en una colección o guardado` |
| FR-004 | AC-004, AC-009 | `[AC-004] receptor detenido`; `[AC-009] receptor escuchando con peticiones en la` |
| FR-005 | AC-005, AC-007, AC-008 | `[AC-005] receptor escuchando en /hook, llega POST`; `[AC-007] receptor configurado con un secreto y algoritmo`; `[AC-008] receptor escuchando, llega un cuerpo de más de 1` |
| FR-006 | AC-008, AC-009 | `[AC-008] receptor escuchando, llega un cuerpo de más de 1`; `[AC-009] receptor escuchando con peticiones en la` |
| FR-007 | AC-006 | `[AC-006] petición recibida en la lista` |
| FR-008 | AC-005, AC-010 | `[AC-005] receptor escuchando en /hook, llega POST`; `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-002, AC-004, AC-010 | `[AC-002] webhook con método GET (verificación tipo`; `[AC-004] receptor detenido`; `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- Los proveedores objetivo (Stripe, GitHub, Shopify, servicios propios) usan HMAC-SHA256 o
  HMAC-SHA1 sobre el cuerpo crudo y cabeceras HTTP estándar.
- El usuario prueba desde la misma máquina o red local con acceso a `127.0.0.1`; no hay URL
  pública ni túnel.
- Los secretos se guardan en `store.json` del directorio de datos del usuario
  (`HTTPMOTION_DATA_DIR`), igual que la API key de IA.
- El puerto efímero `0` es el valor por defecto para evitar conflictos.
- La entrega sigue `docs/flujo-implementacion.md`.
