# Feature Specification: gRPC

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (gRPC)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- HttpMotion solo habla HTTP/1.1 con `fetch` (`apps/api/src/proxy.ts`); gRPC usa HTTP/2,
  Protobuf y tramas con longitud prefijada. No hay cliente gRPC ni cargador de `.proto`.
- `RequestDef` no puede expresar un método gRPC (`paquete.Servicio/Método`), metadata ni
  mensajes Protobuf.
- `apps/api/package.json` solo depende de `express`; no hay `@grpc/grpc-js` ni
  `@grpc/proto-loader`.
- El usuario prueba APIs gRPC locales (por ejemplo `localhost:50051`) con archivos `.proto`
  del proyecto; el navegador no puede abrir gRPC directamente, por lo que va a través del API.
- Esta spec es independiente de 013: 013 excluye gRPC explícitamente.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Cargar un `.proto` y ejecutar una llamada unaria (Priority: P1)

Como desarrollador que prueba un servicio gRPC local, quiero cargar su archivo `.proto`,
elegir un método y enviar un mensaje JSON que se convierta a Protobuf, para ver la respuesta
decodificada y el estado sin generar código yo mismo.

**Why priority**: La llamada unaria es el caso más común y el mínimo viable de gRPC.

**Independent Test**: Se puede probar con un servidor gRPC de prueba (`@grpc/grpc-js`) que
implementa `Greeter/SayHello` y un `.proto` mínimo `service Greeter { rpc SayHello (HelloRequest)
returns (HelloReply); }`: se carga el proto, se envía `{"name":"Leo"}` y se ve
`{"message":"Hola Leo"}`.

**Acceptance Scenarios**:

1. **AC-001** — **Given** un `.proto` pegado o elegido de una ruta local con `syntax =
   "proto3"`, `package demo;`, `service Greeter { rpc SayHello (HelloRequest) returns
   (HelloReply); }` y los mensajes `HelloRequest { string name = 1; }` y `HelloReply { string
   message = 1; }`, **When** el usuario pulsa "Cargar proto", **Then** la UI lista el servicio
   `demo.Greeter` y el método `SayHello (unaria)` y prellena un JSON de ejemplo
   `{ "name": "" }`; **Given** un `.proto` con error de sintaxis, **Then** se muestra
   `No se pudo cargar el proto: <detalle en la línea N>.` y no se listan métodos.
2. **AC-002** — **Given** el proto cargado y el destino `127.0.0.1:<puerto>` sin TLS, **When**
   el usuario envía `{ "name": "Leo" }` al método `SayHello`, **Then** el servidor de prueba
   recibe un `HelloRequest` con `name = "Leo"`, la UI muestra estado `OK (0)`, la respuesta
   decodificada `{ "message": "Hola Leo" }` formateada con 2 espacios, metadata de respuesta y
   duración en ms; **Given** un JSON que no corresponde al mensaje (por ejemplo
   `{"nombre":"Leo"}` o `{"name": 5}`), **Then** se muestra `El mensaje no coincide con el
   proto: <campo>.` con status 400 y no se llama al servidor.
3. **AC-003** — **Given** un método que devuelve un error gRPC `NOT_FOUND` con detalle
   `usuario no existe`, **When** se llama, **Then** la UI muestra estado `NOT_FOUND (5)`,
   el detalle y la metadata de error sin tratarlo como fallo de red.

---

### User Story 2 - Streaming y metadata (Priority: P2)

Como desarrollador que prueba métodos con streaming y servicios que piden metadata
(`authorization`, `x-tenant`), quiero enviar metadata y ver los mensajes de streaming a medida
que llegan.

**Why priority**: Muchos servicios gRPC reales usan streaming y metadata; sin esto la prueba
queda incompleta.

**Independent Test**: Se puede probar con un servidor gRPC de prueba que implementa un método
server-streaming que devuelve tres mensajes y exige una metadata `authorization`.

**Acceptance Scenarios**:

1. **AC-004** — **Given** un método `ListItems` server-streaming y el destino con metadata
   `authorization: Bearer {{token}}` (variable definida), **When** se llama, **Then** el
   servidor recibe la metadata resuelta y la UI añade a la lista cada mensaje recibido con su
   orden, hora y tamaño en bytes, y al terminar muestra `OK (0)` y el total de mensajes; el
   botón "Cancelar" está habilitado mientras el stream sigue abierto y al pulsarlo se cancela
   la llamada con `CANCELLED (1)`.
2. **AC-005** — **Given** un método client-streaming, **When** el usuario añade tres mensajes
   JSON (`{"id":1}`, `{"id":2}`, `{"id":3}`) y pulsa "Enviar stream", **Then** el servidor
   recibe los tres mensajes en orden y la UI muestra la respuesta final; **Given** un método
   bidi, **When** el usuario envía mensajes uno a uno, **Then** cada respuesta aparece en la
   lista a medida que llega y "Terminar envío" cierra la mitad de envío.
3. **AC-006** — **Given** el destino configurado con TLS activado y un certificado
   autofirmado o un servidor sin TLS, **When** se intenta llamar, **Then** se muestra
   `No se pudo conectar: fallo de TLS.` o `No se pudo conectar: el servidor no usa TLS.` y no
   se reintenta; **Given** `deadlineMs` de 1000 y un servidor que tarda 2000 ms, **Then** la
   UI muestra `DEADLINE_EXCEEDED (4)` y la llamada se cancela.

---

### User Story 3 - Guardar conexiones, límites y errores (Priority: P3)

Como desarrollador que prueba varios servicios gRPC, quiero guardar cada conexión con su
proto y destino, y que un proto enorme o una respuesta desconocida no bloqueen la app.

**Why priority**: Da persistencia entre sesiones y protege la app.

**Independent Test**: Se puede probar guardando y reabriendo una configuración, con un proto
grande y con un mensaje de respuesta que el proto no declara.

**Acceptance Scenarios**:

1. **AC-007** — **Given** una configuración gRPC con nombre, proto (contenido o ruta), destino
   `127.0.0.1:50051`, TLS desactivado, metadata, deadline y lista de mensajes de prueba,
   **When** se guarda y se recarga la vista, **Then** se recupera completa y el método
   seleccionado persiste; **When** se elimina, **Then** desaparece de la lista y se muestra
   `Aún no hay llamadas gRPC guardadas.` si no queda ninguna.
2. **AC-008** — **Given** un `.proto` de más de 262 144 bytes (256 KiB) o con más de 100
   servicios o 1000 mensajes, **When** se intenta cargar, **Then** se rechaza con
   `El archivo .proto supera el límite de 256 KiB.` o `El .proto declara demasiados
   servicios o mensajes.`; **Given** una respuesta Protobuf con campos desconocidos para el
   proto cargado, **Then** se decodifica lo conocido y se añade `Campos desconocidos
   conservados.` sin perder la llamada; un mensaje de más de 4 MiB se rechaza con
   `El mensaje supera 4 MiB.`.
3. **AC-009** — **Given** un destino sin servidor en `127.0.0.1:<puerto>`, **When** se llama,
   **Then** en menos de 5 s se muestra `No se pudo conectar: ECONNREFUSED.` y la UI sigue
   lista para reintentar; **Given** el nombre de un método que no existe en el proto, **When**
   se llama, **Then** se muestra `El método no existe en el proto.` y no se conecta.

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista gRPC dentro de HttpMotion, quiero que la vista muestre los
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

- `.proto` con `import` de archivos del mismo proyecto: se resuelven por ruta relativa dentro
  de la carpeta raíz permitida; un import fuera de ella se rechaza con `Import no permitido:
  <ruta>.`.
- `.proto2`: se acepta si `proto-loader` lo carga; los campos `required` ausentes se reportan
  como error de mensaje.
- Enum desconocido o valor por defecto: se muestra el número.
- `map<...>`, `oneof` y `google.protobuf.Timestamp`/`Duration`/`Any`: se importan de los
  protos bien conocidos incluidos en `@grpc/proto-loader` (`google/protobuf/*.proto`).
- Reintentar una llamada unaria tras un error: mantiene el mismo mensaje editable.
- Dos llamadas simultáneas al mismo destino: permitidas; cada una con su tarjeta y su botón
  "Cancelar".
- Cierre de la app con streams abiertos: se cancelan todas las llamadas y clientes.
- Metadata con valor vacío: se omite; nombre inválido (caracteres no ASCII o `:`): 400
  `La metadata "..." no es válida.`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST cargar definiciones `.proto` desde contenido pegado o desde una
  ruta de archivo local dentro de las raíces permitidas (`GET /api/fs/roots`), usando
  `@grpc/proto-loader` + `@grpc/grpc-js`, y MUST listar servicios, métodos y tipo de
  streaming (`unaria`, `server-streaming`, `client-streaming`, `bidi`).
- **FR-002**: El sistema MUST generar un JSON de ejemplo del mensaje de entrada a partir del
  proto (marcadores: `""` para string/bytes, `0` para números, `false` para bool, `[]` para
  repetidos, objeto para mensajes anidados, primer valor para enums) sin inventar campos.
- **FR-003**: El sistema MUST convertir el JSON del usuario al mensaje Protobuf, rechazar
  campos desconocidos o de tipo incompatible con un mensaje en español, y decodificar la
  respuesta a JSON legible con `longs: String` y `enums: String`.
- **FR-004**: El sistema MUST soportar llamadas unarias, server-streaming, client-streaming y
  bidi, con cancelación manual, deadline configurable (por defecto 30 s), metadata de envío y
  recepción, y estado gRPC con código numérico y nombre (`OK (0)`, `DEADLINE_EXCEEDED (4)`,
  etc.).
- **FR-005**: El sistema MUST soportar destinos `host:puerto` con TLS activado (validación de
  certificados del sistema) o desactivado, informando errores de TLS sin permitir ignorar
  certificados.
- **FR-006**: El sistema MUST guardar configuraciones gRPC (nombre, proto como contenido o
  ruta, destino, TLS, metadata, deadline y mensajes de prueba) en `store.json`; las llamadas y
  streams activos viven solo en memoria.
- **FR-007**: El sistema MUST aplicar límites: proto 256 KiB, 100 servicios, 1000 mensajes,
  mensaje 4 MiB, 500 entradas de respuesta por llamada (se conservan las 500 más recientes),
  10 llamadas simultáneas por destino.
- **FR-008**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` para carga de proto, llamadas y streams, con `role="log"` para mensajes de
  stream.
- **FR-009**: Toda entrada del navegador MUST validarse campo a campo en el API con Zod y
  devolver `{ "error": string }` en español con status 400; los errores no filtran rutas
  internas.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/` (con un
  servidor gRPC de prueba en `127.0.0.1`), `apps/web/test/` y `packages/shared/test/`, y la
  fase de entrega obligatoria de `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `GrpcStreaming = 'unary' | 'server' | 'client' | 'bidi'`; `GrpcProtoSource =
  { kind: 'content'; content: string } | { kind: 'file'; path: string }`; `GrpcDef = { id:
  string; name: string; proto: GrpcProtoSource; target: string; tls: boolean; metadata:
  KeyValue[]; deadlineMs: number; messages: string[]; createdAt: string; updatedAt: string }`;
  `GrpcDefInput = Omit<GrpcDef, 'id' | 'createdAt' | 'updatedAt'>`; `GrpcMethod = { service:
  string; method: string; fullName: string; streaming: GrpcStreaming; inputType: string;
  outputType: string; exampleInput: string }`; `GrpcCallResult = { callId: string; status:
  { code: number; name: string; message: string }; metadata: Record<string, string>;
  messages: string[]; timeMs: number; cancelled: boolean }`; `GrpcCallState = { callId:
  string; grpcId: string; method: string; state: 'running' | 'done' | 'cancelled'; ... }`;
  `AppState` añade `grpcDefs: GrpcDef[]`.
- **Validation rules**: `target` `^[A-Za-z0-9.-]+:\\d{1,5}$` con puerto 1–65535; `deadlineMs`
  entero 100–300000; `metadata` como `KeyValue[]` con nombres de clave válidos; `proto.path`
  existente y dentro de las raíces permitidas; `messages` máximo 100, cada uno ≤ 4 MiB;
  `tls` booleano.
- **Breaking change**: no; `AppState` añade `grpcDefs` con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/grpc` | — | `200 GrpcDef[]` | `500 { error }` |
| `POST` | `/api/grpc` | `GrpcDefInput` | `201 GrpcDef` | `400 { error }`; `500` |
| `PUT` | `/api/grpc/:grpcId` | `GrpcDefInput` | `200 GrpcDef` | `400 { error }`; `500` |
| `DELETE` | `/api/grpc/:grpcId` | — | `204` | `400 { error: "Llamada gRPC no encontrada." }` |
| `POST` | `/api/grpc/proto` | `GrpcProtoSource` | `200 { services: { name, methods: GrpcMethod[] }[] }` | `400 { error: "No se pudo cargar el proto: ..." }`; `500` |
| `POST` | `/api/grpc/:grpcId/calls` | `{ method: string; messages: string[] }` | `200 GrpcCallResult` (unaria, client) o `201 { callId }` (server, bidi) | `400 { error }`; `502 { error: "No se pudo conectar: ..." }` |
| `GET` | `/api/grpc/calls/:callId` | — | `200 GrpcCallState` | `400 { error: "Llamada gRPC no encontrada." }` |
| `POST` | `/api/grpc/calls/:callId/send` | `{ message: string }` | `200` (bidi/client) | `400 { error }`; `409 { error: "La llamada ya terminó." }` |
| `POST` | `/api/grpc/calls/:callId/end` | — | `200` (cierra envío de client/bidi) | `400 { error }`; `409 { error }` |
| `DELETE` | `/api/grpc/calls/:callId` | — | `204` (cancela con CANCELLED) | `400 { error }` |

- Los streams se leen por polling ligero de `GET /api/grpc/calls/:callId` (o SSE interno); el
  contrato es el mismo `GrpcCallState`.
- Los errores de gRPC `status` distintos de `OK` no son errores HTTP: se devuelven en
  `GrpcCallResult.status`; solo los fallos de conexión/TLS/validación usan 400/502.
- `proto` con `import` resuelve relativos dentro de la carpeta del archivo (o raíz del
  proyecto) y rechaza rutas fuera de ella.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `GrpcView` (`apps/web/src/components/GrpcView.tsx`);
  `TitleBar.View` añade `'grpc'` con etiqueta `gRPC`; nuevas entradas `api.grpc*` en
  `apps/web/src/lib/client.ts`.
- **Props/state**: sin props externas; posee la lista de configuraciones guardadas, la
  configuración seleccionada, el proto cargado con sus métodos, el mensaje JSON de entrada y
  las llamadas activas con sus resultados.
- **States**: `loading` ("Cargando llamadas gRPC…", "Cargando proto…"), `empty` ("Aún no hay
  llamadas gRPC guardadas.", "Sin mensajes todavía."), `error` (banner `role="alert"`),
  `success` ("OK (0)", "Proto cargado.", "Llamada cancelada."), `disabled` ("Llamar"
  deshabilitado sin proto o método o mientras la unaria está en curso; "Cancelar" solo
  mientras el stream sigue abierto).
- **Interactions**: "Cargar proto" (pegar o elegir ruta), seleccionar método, "Llamar",
  "Enviar stream", "Terminar envío", "Cancelar", "Guardar"; `Ctrl/Cmd + Enter` llama al método
  seleccionado.
- **Accessibility**: lista de métodos con `role="listbox"` y `aria-selected`, `role="log"`
  para mensajes de stream, `role="status"` para el estado gRPC, campos con `<label>`, foco
  visible y contraste de la paleta actual.
- **Copy (es)**: `gRPC`, `Nueva llamada gRPC`, `Nombre`, `Origen del proto`, `Contenido`,
  `Archivo`, `Ruta del .proto`, `Cargar proto`, `Destino`, `TLS`, `Metadata`, `Deadline (ms)`,
  `Mensaje`, `Mensajes`, `Llamar`, `Enviar stream`, `Terminar envío`, `Cancelar`, `Guardar`,
  `Unaria`, `Server streaming`, `Client streaming`, `Bidi`, `OK (0)`, `Proto cargado.`,
  `Sin mensajes todavía.`, `No se pudo cargar el proto: ...`,
  `El mensaje no coincide con el proto: <campo>.`,
  `No se pudo conectar: fallo de TLS.`, `No se pudo conectar: el servidor no usa TLS.`,
  `DEADLINE_EXCEEDED (4)`, `La llamada ya terminó.`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `grpcDefs: GrpcDef[]`. Las llamadas y streams activos no se
  persisten.
- **Migration**: `load()` tolera ausencia de `grpcDefs` y lo crea como `[]`; entradas
  inválidas se descartan.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **GrpcDef**: configuración guardada de una conexión gRPC con su proto y destino.
- **GrpcProtoSource**: contenido pegado o ruta de archivo `.proto`.
- **GrpcMethod**: servicio, método, tipo de streaming y mensajes de entrada/salida.
- **GrpcCallResult / GrpcCallState**: resultado y estado efímero de una llamada o stream.

### Non-Goals *(mandatory)*

- gRPC-Web, conectores `grpc-web` ni navegador directo; el cliente vive en el API local.
- Reflexión de servidor (`grpc.reflection`) para descubrir servicios sin `.proto`.
- Generación de código, descargas de `.proto` remotos o dependencias de `buf`.
- Balanceo de carga, health checking, reconexión automática de streams ni reintentos.
- TLS con certificados de cliente (mTLS) ni ignorar certificados no válidos.
- Editar `.proto` desde la UI o guardar más de una versión del proto por configuración.
- Modificar `/api/proxy` o la detección de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una llamada unaria de AC-002 a un servidor gRPC de prueba devuelve `OK (0)` y la
  respuesta decodificada en el 100 % de las ejecuciones.
- **SC-002**: El 100 % de los métodos de streaming (server, client, bidi) entrega los mensajes
  en orden y permite cancelar/completar sin dejar streams abiertos.
- **SC-003**: El 100 % de los mensajes JSON inválidos o discordantes con el proto se rechazan
  con 400 en español sin llamar al servidor.
- **SC-004**: Ningún `.proto` por encima de los límites ni mensaje > 4 MiB se procesa; la UI
  sigue respondiendo.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, con pruebas `[AC-XXX]` para
  AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] .proto pegado o elegido de una ruta local con` |
| FR-002 | AC-001, AC-002 | `[AC-001] .proto pegado o elegido de una ruta local con`; `[AC-002] proto cargado y el destino 127.0.0.1:<puerto> sin` |
| FR-003 | AC-002, AC-008 | `[AC-002] proto cargado y el destino 127.0.0.1:<puerto> sin`; `[AC-008] .proto de más de 262 144 bytes (256 KiB) o con más` |
| FR-004 | AC-003, AC-004, AC-005 | `[AC-003] método que devuelve un error gRPC NOT_FOUND con`; `[AC-004] método ListItems server-streaming y el destino con`; `[AC-005] método client-streaming` |
| FR-005 | AC-006 | `[AC-006] destino configurado con TLS activado y un` |
| FR-006 | AC-007 | `[AC-007] configuración gRPC con nombre, proto (contenido o` |
| FR-007 | AC-008, AC-009 | `[AC-008] .proto de más de 262 144 bytes (256 KiB) o con más`; `[AC-009] destino sin servidor en 127.0.0.1:<puerto>` |
| FR-008 | AC-010 | `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-002, AC-009, AC-010 | `[AC-002] proto cargado y el destino 127.0.0.1:<puerto> sin`; `[AC-009] destino sin servidor en 127.0.0.1:<puerto>`; `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El usuario tiene el archivo `.proto` del servicio o lo pega en la UI; no hay reflexión de
  servidor.
- Los servidores gRPC de prueba se levantan en `127.0.0.1` durante las pruebas; no se depende
  de servicios externos.
- Las dependencias `@grpc/grpc-js` y `@grpc/proto-loader` se justifican en `plan.md` como
  cliente y cargador estándar de gRPC en Node.js, empaquetables con esbuild en `api.cjs`.
- La entrega sigue `docs/flujo-implementacion.md`.
