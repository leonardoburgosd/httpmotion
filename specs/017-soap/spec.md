# Feature Specification: SOAP

**Feature Branch**: `main`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Crea specs para todos pero por separado" (SOAP)

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## Contexto y diagnóstico

- El proxy (`apps/api/src/proxy.ts`) ya puede enviar XML si se elige `Content-Type:
  text/xml` (o `application/soap+xml`) y el modo de body `text`, pero no entiende WSDL,
  sobres SOAP, `SOAPAction`, SOAP 1.1 vs 1.2 ni `Fault`; el usuario tendría que escribir el
  XML a mano.
- `apps/api/src/endpoints.ts` solo detecta endpoints REST; un WSDL (`.wsdl` o `?wsdl`) no se
  lista ni se analiza.
- `apps/api/package.json` no tiene parser XML (`fast-xml-parser`/`xmldom`/similar) ni cliente
  SOAP.
- El editor guarda XML como texto libre (`BodyMode` `'text'`), sin estructura de operación ni
  cabeceras SOAP.
- Esta spec es independiente de 013: 013 excluye SOAP de su alcance.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Cargar un WSDL y llamar a una operación (Priority: P1)

Como desarrollador que prueba un servicio SOAP local, quiero cargar su WSDL (por URL o
archivo), elegir una operación, editar el sobre SOAP generado y ver la respuesta XML o el
`Fault` en español o inglés tal como llega, para probar el servicio sin construir el XML a
mano.

**Why priority**: Es el flujo completo mínimo de SOAP: WSDL → operación → sobre → respuesta.

**Independent Test**: Se puede probar con un servidor SOAP de prueba local que publica un
WSDL con la operación `Sumar(a, b)` y responde un `SumResult`; se carga el WSDL desde la URL
`http://127.0.0.1:<puerto>?wsdl`, se edita `a=2`, `b=3` y se ve la respuesta.

**Acceptance Scenarios**:

1. **AC-001** — **Given** un WSDL en `http://127.0.0.1:<puerto>/Calc?wsdl` con
   `wsdl:definitions`, `targetNamespace="http://demo/calc"`, `soap:binding style="document"`
   (SOAP 1.1) y la operación `Sumar` con los mensajes `SumarRequest(a, b)` y `SumarResponse
   (result)`, **When** el usuario pulsa "Cargar WSDL", **Then** la UI lista la operación
   `Sumar` con su endpoint (`soap:address location`), acción SOAP (`soapAction`) y un sobre
   `<soapenv:Envelope>…<Sumar><a>0</a><b>0</b></Sumar>…</soapenv:Envelope>` editables; **Given**
   una URL o archivo que no es WSDL válido, **Then** se muestra `No se pudo cargar el WSDL:
   <detalle>.` y no se lista ninguna operación.
2. **AC-002** — **Given** el WSDL cargado y el sobre con `a=2` y `b=3`, **When** el usuario
   pulsa "Llamar", **Then** el API envía un `POST` al endpoint con `Content-Type: text/xml;
   charset=utf-8`, `SOAPAction: "http://demo/calc/Sumar"` y el sobre exacto editado, y la UI
   muestra estado HTTP `200`, cabeceras, tiempo y el cuerpo XML de respuesta formateado, con
   la extracción del resultado `result = 5`; el cuerpo enviado y la respuesta quedan en el
   historial de SOAP.
3. **AC-003** — **Given** un servicio SOAP 1.2 (`soap12:binding` y `soap12:address`), **When**
   se carga el WSDL y se llama, **Then** la petición usa `Content-Type:
   application/soap+xml; charset=utf-8` con `action="http://demo/calc/Sumar"` en el
   `Content-Type` y sin cabecera `SOAPAction`; **Given** una operación `rpc/encoded`, **Then**
   el sobre generado incluye los elementos de la operación y la llamada funciona igual.

---

### User Story 2 - Faults, cabeceras SOAP y guardado (Priority: P2)

Como desarrollador que prueba errores de negocio SOAP y servicios con cabeceras de
autenticación WS-Security o de sesión, quiero ver el `Fault` desglosado, añadir cabeceras
`<soap:Header>` y guardar la operación para repetirla.

**Why priority**: Los servicios SOAP reales fallan con `Fault` y muchas veces exigen cabeceras;
sin esto la prueba es de solo lectura.

**Independent Test**: Se puede probar con un servidor SOAP de prueba que devuelve un `Fault`
SOAP 1.1 y otro SOAP 1.2, y con una cabecera SOAP personalizada.

**Acceptance Scenarios**:

1. **AC-004** — **Given** una respuesta HTTP 500 con un `Fault` SOAP 1.1
   (`faultcode: soap:Client`, `faultstring: "Dato inválido"`, `detail: <Campo>a</Campo>`),
   **When** el usuario llama a la operación, **Then** la UI muestra el bloque `Fault` con
   código, mensaje y detalle formateados, además del XML crudo; **Given** un `Fault` SOAP 1.2
   (`env:Code`, `env:Reason`, `env:Detail`), **Then** se muestra igual con los nombres de
   SOAP 1.2; **Given** una respuesta HTTP 200 con XML mal formado, **Then** se muestra
   `La respuesta no es XML válido.` sin perder el cuerpo recibido.
2. **AC-005** — **Given** una operación con cabeceras SOAP personalizadas (`<RequestHeader
   xmlns="http://demo/auth"><Token>abc</Token></RequestHeader>`), **When** se llama, **Then**
   el sobre enviado incluye `<soapenv:Header>` con esas cabeceras dentro del `Envelope` y el
   servidor de prueba las recibe; quitar la cabecera o desactivarla elimina el bloque del
   sobre; **Given** cabeceras HTTP adicionales (por ejemplo `Authorization`), **Then** se
   envían junto a `SOAPAction` sin sobrescribir el `Content-Type` de SOAP.
3. **AC-006** — **Given** una operación SOAP guardada con nombre, WSDL (origen), operación,
   sobre y cabeceras, **When** se recarga la vista y se abre, **Then** se recupera completa y
   se puede volver a llamar; **When** se elimina, **Then** desaparece y si no quedan
   operaciones se muestra `Aún no hay operaciones SOAP guardadas.`.

---

### User Story 3 - Límites, WSDL grandes y errores de red (Priority: P3)

Como desarrollador que prueba servicios SOAP legacy con WSDL grandes o caídos, quiero límites
y errores claros que no bloqueen la app.

**Why priority**: Los WSDL reales son verbosos (a menudo más de 100 KB) y los servicios legacy
pueden no responder; hace falta acotar el tiempo, el tamaño y los import.

**Independent Test**: Se puede probar con un WSDL de más de 512 KiB, un WSDL con `wsdl:import`
y un endpoint caído.

**Acceptance Scenarios**:

1. **AC-007** — **Given** un WSDL de más de 524 288 bytes (512 KiB) o con más de 200
   operaciones, **When** se carga, **Then** se rechaza con `El WSDL supera el límite de
   512 KiB.` o `El WSDL declara demasiadas operaciones.`; **Given** un WSDL que importa otro
   XSD/WSDL relativo (`schemaLocation="tipos.xsd"`), **Then** se resuelve dentro de la misma
   carpeta o del mismo host; un import a otro host se rechaza con `Import no permitido:
   <url>.` sin hacer la petición.
2. **AC-008** — **Given** el endpoint SOAP caído (`127.0.0.1:<puerto>` sin servidor), **When**
   se llama, **Then** se muestra `No se pudo conectar: ECONNREFUSED.` sin perder el sobre
   editado; **Given** un servidor que tarda más que el timeout configurado (por defecto 30 s,
   configurable 1–120 s), **Then** se muestra `La llamada superó el tiempo de espera de <n>
   segundos.` y la llamada se cancela; **Given** una respuesta de más de 2 000 000 de
   caracteres, **Then** se trunca con el aviso del proxy (`… respuesta truncada`).
3. **AC-009** — **Given** una petición SOAP enviada, **When** se consulta el historial de SOAP,
   **Then** aparecen las últimas 50 llamadas con operación, endpoint, estado HTTP, duración y
   hora, ordenadas de la más reciente a la más antigua; **When** se pulsa "Limpiar historial",
   **Then** se vacía y muestra `Sin llamadas SOAP todavía.`; el historial no se mezcla con el
   historial REST del editor.

---

### User Story 4 - Estado de la interfaz (Priority: P3)

Como persona que usa la vista SOAP dentro de HttpMotion, quiero que la vista muestre los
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

- WSDL sin `soap:binding` (solo `soap12:binding`): se trata como SOAP 1.2; con ambos se
  prefiere el que coincida con el endpoint elegido y se permite cambiar `SOAP 1.1`/`SOAP 1.2`
  en la UI.
- Operación con partes `type` simples (xsd:string, xsd:int, xsd:boolean, xsd:dateTime): se
  generan marcadores `""`, `0`, `false`, `""`; tipos complejos se anidan; `maxOccurs="unbounded"`
  genera un elemento de ejemplo.
- `soap:address` con `https://` y certificado autofirmado: error `No se pudo conectar:
  certificado no válido.`; sin opción de ignorar TLS.
- WSDL con múltiples `wsdl:service`/`port`: se listan todos los endpoints y la operación indica
  a cuál pertenece.
- Sobre editado manualmente que ya no es XML bien formado: error local `El sobre SOAP no es XML
  válido.` antes de enviar; si la raíz no es `Envelope`, `El sobre SOAP debe empezar por
  Envelope.`.
- Fecha/hora en UTC del historial: ISO 8601 igual que `HistoryEntry`.
- Dos operaciones llamadas a la vez: cada una con su respuesta en su tarjeta; el historial
  registra ambas.
- Caracteres especiales en el sobre (`<`, `&`): se envían tal cual; no se re-escapan.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST cargar un WSDL desde una URL `http://`/`https://` (incluido
  `?wsdl`) o desde una ruta local permitida, parsearlo y listar servicios, endpoints
  (`soap:address`/`soap12:address`), operaciones, acción SOAP y mensajes de entrada/salida.
- **FR-002**: El sistema MUST generar un sobre SOAP de ejemplo para la operación elegida
  (document/literal o rpc/encoded) con los elementos del esquema XSD embebido o importado y
  marcadores deterministas, y MUST permitir editarlo antes de enviar.
- **FR-003**: El sistema MUST enviar la llamada como `POST` al endpoint con SOAP 1.1
  (`Content-Type: text/xml; charset=utf-8` y cabecera `SOAPAction`) o SOAP 1.2
  (`Content-Type: application/soap+xml; charset=utf-8` y parámetro `action`), sin sobrescribir
  el `Content-Type` con cabeceras HTTP adicionales.
- **FR-004**: El sistema MUST parsear la respuesta XML, formatearla y, si contiene un `Fault`
  SOAP 1.1 o 1.2, mostrar código/motivo/detalle en un bloque `Fault` además del XML crudo;
  una respuesta no XML no es un error de red.
- **FR-005**: El sistema MUST soportar cabeceras SOAP (`<soap:Header>`) y HTTP adicionales;
  activar/editar/quitar una cabecera SOAP la incluye o elimina del sobre enviado.
- **FR-006**: El sistema MUST guardar operaciones SOAP (nombre, origen del WSDL, operación,
  endpoint, versión SOAP, sobre, cabeceras SOAP/HTTP y timeout) en `store.json` y MUST
  mantener un historial de las últimas 50 llamadas SOAP (operación, endpoint, estado,
  duración, hora) sin mezclarlo con el historial REST.
- **FR-007**: El sistema MUST aplicar límites: WSDL 512 KiB y 200 operaciones, import de
  esquemas solo mismo origen/carpeta, respuesta truncada a 2 000 000 de caracteres, timeout
  1–120 s (por defecto 30 s).
- **FR-008**: La UI MUST implementar los estados `loading`, `empty`, `error`, `success` y
  `disabled` para carga de WSDL, llamada y lista de operaciones.
- **FR-009**: Toda entrada del navegador MUST validarse campo a campo en el API con Zod y
  devolver `{ "error": string }` en español con status 400; no se permiten peticiones a
  import fuera del origen/permitido.
- **FR-010**: La implementación MUST incluir pruebas `[AC-XXX]` en `apps/api/test/` (con un
  servidor SOAP de prueba en `127.0.0.1`), `apps/web/test/` y `packages/shared/test/`, y la
  fase de entrega obligatoria de `docs/flujo-implementacion.md`.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: `SoapVersion = '1.1' | '1.2'`; `SoapOperation = { service: string; port: string;
  operation: string; endpoint: string; action: string; version: SoapVersion; inputElement:
  string; outputElement: string; exampleEnvelope: string }`; `SoapDef = { id: string; name:
  string; wsdlSource: { kind: 'url' | 'file'; value: string }; operation: SoapOperation;
  envelope: string; soapHeaders: string; httpHeaders: KeyValue[]; timeoutSeconds: number;
  createdAt: string; updatedAt: string }`; `SoapDefInput = Omit<SoapDef, 'id' | 'createdAt' |
  'updatedAt'>`; `SoapFault = { code: string; message: string; detail: string }`;
  `SoapCallResult = { status: number; statusText: string; headers: Record<string, string>;
  contentType: string; body: string; bodyPreview: string; truncated: boolean; timeMs: number;
  fault: SoapFault | null }`; `SoapHistoryEntry = { id: string; operation: string; endpoint:
  string; status: number | null; durationMs: number | null; at: string }`; `AppState` añade
  `soapDefs: SoapDef[]` y `soapHistory: SoapHistoryEntry[]`.
- **Validation rules**: `timeoutSeconds` entero 1–120; `wsdlSource.value` URL http(s) o ruta
  permitida; `operation.operation` 1–200; `envelope` máximo 1 000 000 de caracteres;
  `soapHeaders` máximo 100 000; `version` en `1.1|1.2`.
- **Breaking change**: no; campos nuevos con default `[]`.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `POST` | `/api/soap/wsdl` | `{ source: { kind, value } }` | `200 { services: { name, endpoints: { port, url, version }[], operations: SoapOperation[] }[] }` | `400 { error: "No se pudo cargar el WSDL: ..." }`; `502 { error: "No se pudo conectar: ..." }` |
| `GET` | `/api/soap` | — | `200 SoapDef[]` | `500 { error }` |
| `POST` | `/api/soap` | `SoapDefInput` | `201 SoapDef` | `400 { error }`; `500` |
| `PUT` | `/api/soap/:soapId` | `SoapDefInput` | `200 SoapDef` | `400 { error }`; `500` |
| `DELETE` | `/api/soap/:soapId` | — | `204` | `400 { error: "Operación SOAP no encontrada." }` |
| `POST` | `/api/soap/:soapId/call` | `{ envelope, soapHeaders, httpHeaders, timeoutSeconds }` | `200 SoapCallResult` | `400 { error }`; `502 { error: "No se pudo conectar: ..." }` |
| `GET` | `/api/soap/history` | — | `200 SoapHistoryEntry[]` | `500 { error }` |
| `DELETE` | `/api/soap/history` | — | `204` | `500 { error }` |

- La llamada usa `fetch` con `AbortController` de timeout, cabeceras SOAP 1.1/1.2 y
  cabeceras HTTP adicionales; el resultado `Fault` se calcula con el parser XML.
- La carga de WSDL por URL solo acepta `http://`/`https://`; los `wsdl:import`/`xsd:import`
  relativos se resuelven contra la URL o carpeta del documento base y se rechazan si cambian
  de origen o salen de las raíces permitidas.

#### UI (`apps/web`)

- **Screen/component**: nueva vista `SoapView` (`apps/web/src/components/SoapView.tsx`);
  `TitleBar.View` añade `'soap'` con etiqueta `SOAP`; nuevas entradas `api.soap*` en
  `apps/web/src/lib/client.ts`.
- **Props/state**: sin props externas; posee la lista de operaciones guardadas, la operación
  seleccionada, el WSDL cargado, el sobre, las cabeceras SOAP/HTTP, el resultado y el
  historial.
- **States**: `loading` ("Cargando WSDL…", "Llamando…"), `empty` ("Aún no hay operaciones
  SOAP guardadas.", "Sin llamadas SOAP todavía."), `error` (banner `role="alert"`), `success`
  ("WSDL cargado.", "Llamada completada."), `disabled` ("Llamar" deshabilitado sin operación o
  mientras la llamada está en curso).
- **Interactions**: "Cargar WSDL" (URL o archivo), seleccionar operación, editar sobre y
  cabeceras SOAP/HTTP, "Llamar", "Guardar", "Limpiar historial"; `Ctrl/Cmd + Enter` llama a la
  operación seleccionada.
- **Accessibility**: bloques con `aria-labelledby`, `Fault` con `role="alert"`, resultado con
  `role="status"`, listas con `role="listbox"`/`<ul>`, campos con `<label>`, foco visible y
  contraste de la paleta actual.
- **Copy (es)**: `SOAP`, `Nueva operación SOAP`, `Nombre`, `WSDL`, `URL`, `Archivo`,
  `Cargar WSDL`, `Operación`, `Endpoint`, `Acción SOAP`, `Versión SOAP`, `Sobre SOAP`,
  `Cabeceras SOAP`, `Cabeceras HTTP`, `Timeout (s)`, `Llamar`, `Guardar`, `Historial`,
  `Limpiar historial`, `Fault`, `Código`, `Mensaje`, `Detalle`, `WSDL cargado.`,
  `Llamada completada.`, `Sin llamadas SOAP todavía.`,
  `No se pudo cargar el WSDL: ...`, `El sobre SOAP no es XML válido.`,
  `El sobre SOAP debe empezar por Envelope.`, `La respuesta no es XML válido.`,
  `No se pudo conectar: ECONNREFUSED.`,
  `La llamada superó el tiempo de espera de <n> segundos.`.

#### Persistence (`apps/api/data/store.json`)

- **Shape**: `AppState` añade `soapDefs: SoapDef[]` y `soapHistory: SoapHistoryEntry[]`
  (máximo 50).
- **Migration**: `load()` tolera ausencia de ambos campos y los crea como `[]`; entradas
  inválidas se descartan sin perder el resto.
- **Backward compatibility**: total.

### Key Entities *(include if feature involves data)*

- **SoapOperation**: servicio, puerto, operación, endpoint, acción, versión SOAP y sobres de
  ejemplo.
- **SoapDef**: operación guardada con origen del WSDL, sobre, cabeceras y timeout.
- **SoapFault**: `code`, `message`, `detail` extraídos de `Fault` SOAP 1.1/1.2.
- **SoapHistoryEntry**: resumen de llamada SOAP guardado en el historial (50 últimas).

### Non-Goals *(mandatory)*

- WS-Security completo (firmas XML, cifrado, `Timestamp`, `UsernameToken` generado
  automáticamente): el usuario puede pegar el `<soap:Header>` que necesite.
- WS-Addressing, WS-ReliableMessaging, MTOM/XOP ni adjuntos binarios SOAP.
- Generación de clientes/proxies SOAP ni validación estricta contra el XSD (solo parseo XML y
  marcadores de ejemplo).
- Descubrimiento de WSDL en Proyectos (escaneo de archivos `.wsdl` del proyecto).
- Redes distintas a HTTP/HTTPS, proxies HTTP corporativos o certificados de cliente.
- Modificar `/api/proxy` o la detección REST de Proyectos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una operación WSDL de AC-002 se carga y llama con éxito al servidor de prueba en
  el 100 % de las ejecuciones, con el sobre exacto enviado y la respuesta mostrada.
- **SC-002**: El 100 % de los `Fault` SOAP 1.1 y 1.2 de AC-004 se muestran en el bloque `Fault`
  además del XML crudo, sin confundirlos con errores de red.
- **SC-003**: El 100 % de los WSDL de más de 512 KiB, con más de 200 operaciones o con import
  fuera de origen se rechazan con mensaje en español y sin peticiones de red al import.
- **SC-004**: El historial SOAP se mantiene en 50 entradas, separado del historial REST, y
  sobrevive al reinicio de la app.
- **SC-005**: `rush build`, `rush test` y `rush lint` en verde, con pruebas `[AC-XXX]` para
  AC-001 a AC-010, y entrega completa de `docs/flujo-implementacion.md`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] WSDL en http://127.0.0.1:<puerto>/Calc?wsdl con` |
| FR-002 | AC-001, AC-002 | `[AC-001] WSDL en http://127.0.0.1:<puerto>/Calc?wsdl con`; `[AC-002] WSDL cargado y el sobre con a=2 y` |
| FR-003 | AC-002, AC-003 | `[AC-002] WSDL cargado y el sobre con a=2 y`; `[AC-003] servicio SOAP 1.2 (soap12:binding y` |
| FR-004 | AC-004 | `[AC-004] respuesta HTTP 500 con un Fault SOAP 1.1` |
| FR-005 | AC-005 | `[AC-005] operación con cabeceras SOAP personalizadas` |
| FR-006 | AC-006, AC-009 | `[AC-006] operación SOAP guardada con nombre, WSDL (origen)`; `[AC-009] petición SOAP enviada` |
| FR-007 | AC-007, AC-008 | `[AC-007] WSDL de más de 524 288 bytes (512 KiB) o con más`; `[AC-008] endpoint SOAP caído (127.0.0.1:<puerto> sin` |
| FR-008 | AC-010 | `[AC-010] vista abierta, está cargando` |
| FR-009 | AC-001, AC-007, AC-010 | `[AC-001] WSDL en http://127.0.0.1:<puerto>/Calc?wsdl con`; `[AC-007] WSDL de más de 524 288 bytes (512 KiB) o con más`; `[AC-010] vista abierta, está cargando` |
| FR-010 | AC-010 | `[AC-010] vista abierta, está cargando` |

## Assumptions

- El usuario tiene la URL del WSDL (`?wsdl`) o el archivo `.wsdl`/`.xsd` del servicio.
- Los WSDL son SOAP 1.1 o 1.2 con binding document/literal o rpc/encoded; servicios con
  extensiones WS-* raras pueden no cargar y muestran el error de parseo.
- Las dependencias XML (`fast-xml-parser`) se justifican en `plan.md` como parser XML sin
  dependencias nativas, empaquetable con esbuild.
- La entrega sigue `docs/flujo-implementacion.md`.
