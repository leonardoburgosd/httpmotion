# Feature Specification: Reporte de fallos enviado a GitHub

**Feature Branch**: `main`

**Created**: 2026-12-13

**Status**: Implemented

**Input**: User description: "Detectar cuándo la aplicación falla bajo cualquier circunstancia, abrir una ventana donde el usuario indique qué falló y enviarlo al repositorio de GitHub para poder verificarlo."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Reportar un fallo sin salir de la aplicación (Priority: P1)

Como persona que usa HttpMotion, quiero que cuando algo falle pueda describir lo que pasó en una
ventana y abrir un issue ya escrito en el repositorio del proyecto, para que el fallo se pueda
verificar sin tener que reconstruir el contexto a mano.

**Why this priority**: Es el objetivo central. Sin la pantalla de reporte y sin el issue
prellenado no hay nada que revisar del otro lado, aunque la captura de fallos funcione.

**Independent Test**: Se puede probar por completo provocando un fallo no fatal, abriendo
`Reportar un problema`, escribiendo una descripción y comprobando que se abre el navegador con
un issue del repositorio `leonardoburgosd/httpmotion` cuyo cuerpo contiene esa descripción y la
traza del fallo.

**Acceptance Scenarios**:

1. **AC-001** — **Given** un fallo no fatal registrado y la aplicación abierta, **When** el usuario pulsa `Reportar un problema`, **Then** se abre la pantalla de reporte con la descripción vacía y, en la vista previa, la traza de ese fallo.
2. **AC-002** — **Given** la pantalla de reporte abierta, **When** la descripción tiene menos de 10 caracteres, **Then** `Abrir issue en GitHub` está deshabilitado y se muestra la ayuda `Cuenta qué estabas haciendo cuando falló (mínimo 10 caracteres).`
3. **AC-003** — **Given** una descripción válida y la traza incluida, **When** el usuario pulsa `Abrir issue en GitHub`, **Then** se abre el navegador en un issue nuevo del repositorio del proyecto con el título y el cuerpo definidos en los contratos, y no se crea nada hasta que el usuario confirme en GitHub.
4. **AC-004** — **Given** una sesión sin fallos registrados, **When** el usuario abre `Reportar un problema`, **Then** se muestra `No hay fallos recientes registrados.` y aun así puede reportar con su descripción y los datos del entorno.
5. **AC-005** — **Given** que el sistema no puede abrir el navegador, **When** el usuario pulsa `Abrir issue en GitHub`, **Then** se muestra un error visible y queda disponible `Copiar reporte` con el cuerpo completo.

---

### User Story 2 - Enterarse de los fallos fatales (Priority: P2)

Como persona que usa HttpMotion, quiero que un fallo que impide usar la aplicación abra el
reporte por sí solo, para poder contarlo antes de que se pierda el contexto.

**Why this priority**: Un fallo fatal es justo el caso en que el usuario no puede navegar a un
botón; si la ventana no aparece sola, el fallo se queda sin reportar.

**Independent Test**: Se puede probar por completo forzando un fallo de arranque y comprobando
que aparece la ventana de reporte con el mensaje y la traza, sin el diálogo genérico anterior.

**Acceptance Scenarios**:

1. **AC-006** — **Given** que el servicio local no arranca, **When** la aplicación intenta abrir la ventana principal, **Then** aparece la ventana de reporte con el tipo `startup`, el mensaje y la traza del fallo, y la aplicación no cierra en silencio.
2. **AC-007** — **Given** que la ventana principal se cae (proceso de renderizado terminado), **When** el fallo ocurre, **Then** se abre la ventana de reporte con el fallo aunque la ventana principal ya no responda.
3. **AC-008** — **Given** un error no capturado en la interfaz, **When** ocurre, **Then** queda registrado como fallo no fatal y aparece en la lista del reporte sin abrir ninguna ventana por sí solo.
4. **AC-009** — **Given** un fallo registrado antes de cerrar la aplicación, **When** el usuario la vuelve a abrir, **Then** el fallo sigue disponible en el reporte.

---

### User Story 3 - Controlar qué información sale del equipo (Priority: P3)

Como persona que usa HttpMotion con datos y credenciales reales, quiero ver exactamente qué se
va a publicar y poder quitar los detalles técnicos, para reportar sin filtrar información
propia.

**Why this priority**: El reporte se publica en un issue visible; sin redacción y sin vista
previa, la feature se vuelve un riesgo de seguridad en lugar de una ayuda.

**Independent Test**: Se puede probar por completo generando un reporte con una traza que
contenga cabeceras de autorización y claves de ejemplo, y comprobando que el cuerpo final no las
incluye y que coincide con la vista previa mostrada.

**Acceptance Scenarios**:

1. **AC-010** — **Given** una traza que contiene `Authorization: Bearer abc123`, una clave `sk-live-123` y `apiKey=valor`, **When** se genera el reporte, **Then** el cuerpo no contiene ninguno de esos valores y en su lugar aparecen marcas de dato oculto.
2. **AC-011** — **Given** el interruptor `Incluir detalles técnicos` desmarcado, **When** el usuario genera el reporte, **Then** el cuerpo contiene solo la descripción y el contacto, sin versión, sistema, traza ni logs.
3. **AC-012** — **Given** cualquier combinación de descripción, contacto, traza y logs, **When** se compara la vista previa con el cuerpo abierto en GitHub, **Then** ambos coinciden carácter a carácter.
4. **AC-013** — **Given** 25 fallos registrados, **When** se consulta la lista, **Then** se muestran los 20 más recientes y el más antiguo se descartó.
5. **AC-014** — **Given** fallos guardados, **When** el usuario pulsa `Borrar fallos guardados`, **Then** la lista queda vacía, el almacenamiento local se vacía y la pantalla muestra el estado vacío.
6. **AC-015** — **Given** un reporte generado, **When** el usuario pulsa `Copiar reporte`, **Then** el portapapeles contiene el mismo cuerpo que la vista previa y se anuncia `Reporte copiado.`
7. **AC-016** — **Given** una traza con 500 líneas de log y un stack de 200 líneas, **When** se genera el reporte, **Then** la traza se recorta a los límites definidos, el cuerpo queda por debajo del máximo permitido y se avisa `La traza se recortó para que quepa en el issue.`
8. **AC-017** — **Given** el mismo error repetido 5 veces en 2 minutos, **When** se consulta la lista, **Then** aparece una sola entrada con el contador `5 veces` y la hora del último.
9. **AC-018** — **Given** un envío fallido cuyo cuerpo y respuesta contienen datos, **When** se genera el reporte, **Then** el cuerpo enviado y la respuesta no aparecen en el reporte, solo el mensaje de error y la traza.

---

### Edge Cases

- La descripción contiene markdown o HTML (`<img onerror=...>`): se neutraliza para que no rompa ni ensucie el issue.
- El cuerpo generado supera el límite de una URL: se recorta la traza; si aun así excede, se abre el formulario vacío y se ofrece `Copiar reporte`.
- El servicio local está caído: la ventana de reporte funciona igual y lee los fallos del archivo local.
- El archivo de fallos está corrupto o no se puede escribir (disco lleno, permisos): la aplicación sigue funcionando y avisa `No se pudo guardar el fallo en el disco.`
- Un fallo ocurre dentro del propio reporte: no se abre un segundo reporte ni se entra en bucle; se muestra el error y se permite copiar el contenido crudo.
- El usuario cancela o cierra la pestaña de GitHub sin crear el issue: localmente no cambia nada y el fallo sigue en la lista.
- El reloj del sistema está desfasado: el orden de la lista y la agrupación de repetidos no dependen de la hora mostrada.
- La aplicación falla antes de tener ventana: el reporte se guarda y se ofrece al siguiente arranque.
- Varios fallos fatales seguidos: se abre una sola ventana de reporte con el último fallo y se evita abrir una por cada uno.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST registrar cada fallo con identificador, momento, origen (arranque, proceso principal, interfaz o servicio local), gravedad, mensaje, traza y contexto acotado.
- **FR-002**: El sistema MUST abrir la ventana de reporte por sí solo cuando ocurra un fallo fatal: arranque fallido, proceso de renderizado terminado o error no controlado del proceso principal.
- **FR-003**: El sistema MUST ofrecer `Reportar un problema` en cualquier momento, con o sin fallos registrados.
- **FR-004**: El sistema MUST exigir una descripción de al menos 10 caracteres antes de habilitar la apertura del issue.
- **FR-005**: El sistema MUST generar un issue nuevo en el repositorio `leonardoburgosd/httpmotion` con el título, las etiquetas y el cuerpo definidos en los contratos, a partir de la descripción, el contacto opcional y la traza seleccionada.
- **FR-006**: El sistema MUST NOT publicar nada sin una acción explícita y final del usuario en GitHub; la aplicación solo abre el formulario precargado.
- **FR-007**: El sistema MUST redactar de la traza cualquier credencial o secreto reconocible (autorización, claves de API, tokens, contraseñas) antes de mostrarla o incluirla.
- **FR-008**: El sistema MUST mostrar una vista previa exacta del cuerpo y permitir excluir por completo los detalles técnicos.
- **FR-009**: El sistema MUST conservar los últimos 20 fallos en el disco y leerlos de forma tolerante, sin impedir el arranque si el archivo falta o está corrupto.
- **FR-010**: El sistema MUST permitir borrar los fallos guardados.
- **FR-011**: El sistema MUST permitir abrir el reporte y generar el issue aunque el servicio local no esté disponible.
- **FR-012**: El sistema MUST recortar mensaje, traza y logs a los límites definidos, avisando cuando recorta, para que el cuerpo quepa en una URL de issue.
- **FR-013**: El sistema MUST representar los estados `loading`, `empty`, `error`, `success` y `disabled` en la pantalla de reporte y no bloquear el trabajo del usuario al descartarla.
- **FR-014**: El sistema MUST agrupar fallos idénticos repetidos en una ventana corta de tiempo en una sola entrada con contador.
- **FR-015**: El sistema MUST NOT incluir cuerpos de request, respuestas, cabeceras de autenticación ni la clave de IA en ningún reporte.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**:
  - `FailureKind`: `'startup' | 'main' | 'renderer' | 'api'`.
  - `AppFailure`: `{ id, sequence, at, kind, fatal, message, stack?, context?, count, lastAt }`; `sequence` es un entero creciente que define el orden (no depende del reloj); `count` y `lastAt` existen para los fallos agrupados.
  - `BuildInfo`: `{ version, commit }` (commit corto o `desconocido`).
  - `ReportDraft`: `{ description, contact, includeTrace, failureId | null }`.
  - `ReportPayload`: `{ title, labels, body, url, truncated }`, resultado de componer el issue.
- **Pure functions**: `redactSecrets(text)` reemplaza credenciales por `[oculto]`; `buildReport(draft, failures, buildInfo, platform)` devuelve `ReportPayload`; `truncateTrace(text, maxLines)` recorta y marca. Sin efectos de red ni de disco.
- **Validation rules**: descripción 10–4.000 caracteres; contacto ≤ 200; mensaje ≤ 1.000; stack ≤ 20.000 recortado a 40 líneas; logs ≤ 50 líneas; cuerpo final ≤ 7.000 caracteres para caber en la URL; máximo 20 fallos guardados.
- **Breaking change**: no. Todo es aditivo; `GET /api/health` solo gana campos.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/diagnostics` | — | `200 { failures: AppFailure[], build: BuildInfo }`, más recientes primero | `500 { error }` |
| `POST` | `/api/diagnostics` | `{ kind, fatal, message, stack?, context? }` | `201 { failure: AppFailure }` | `400 { error }` si falta el mensaje o el tipo no es válido |
| `DELETE` | `/api/diagnostics` | — | `204` | `500 { error }` |
| `GET` | `/api/health` | — | `200 { ok: true, dataDir, version, commit }` | `500 { error }` |

- Las entradas se validan campo a campo con Zod en `@httpmotion/shared/schemas`; los mensajes de error van en español con la forma `{ "error": string }`.
- El API registra en su propio almacén los fallos `api` cuando el manejador de errores devuelve `500`, y los fallos `renderer` que le envía la web.

#### UI (`apps/web` y `apps/desktop`)

- **Screen/component**: pantalla `ReportView` (`apps/web/src/components/ReportView.tsx`), embebida en la aplicación y también empaquetada como página suelta (`apps/desktop/report.html`) para funcionar sin el servicio local. El escritorio la abre en una `BrowserWindow` propia de 720×760, sin menú y con el mismo manejo de enlaces externos que la ventana principal.
- **Props/state**: recibe `failures`, `buildInfo`, `platform`, `initialFailureId` y `autoOpen`; mantiene `description`, `contact`, `includeTrace`, `selectedFailureId`, `saving`, `previewOpen`, `notice`, `error`. No accede a disco: los fallos llegan ya leídos.
- **States**: `loading` mientras se reúne la traza; `empty` con `No hay fallos recientes registrados.`; `error` con el mensaje del API y `Reintentar`; `success` con `Reporte copiado.`; `disabled` en `Abrir issue en GitHub` mientras la descripción no llega a 10 caracteres o hay un guardado en curso.
- **Interactions**: `Incluir detalles técnicos` (marcado por defecto), selector de fallo cuando hay más de uno, `Abrir issue en GitHub`, `Copiar reporte`, `Borrar fallos guardados`, `Descartar`. `Ctrl/Cmd + Enter` equivale a `Abrir issue en GitHub`; `Escape` descarta la ventana sin enviar nada.
- **Accessibility**: `role="dialog"` con `aria-labelledby` en el título `Reportar un problema`; descripción obligatoria con `aria-required` y `aria-describedby` hacia la ayuda; el aviso de estado usa `role="status"`; foco inicial en la descripción; orden de tabulación descripción → contacto → interruptor → selector → acciones.
- **Copy (es)**: `Reportar un problema`, `Qué pasó`, `Cuenta qué estabas haciendo cuando falló (mínimo 10 caracteres).`, `Contacto (opcional)`, `Incluir detalles técnicos`, `Vista previa`, `Abrir issue en GitHub`, `Copiar reporte`, `Borrar fallos guardados`, `Descartar`, `No hay fallos recientes registrados.`, `Reporte copiado.`, `La traza se recortó para que quepa en el issue.`, `No se pudo abrir el navegador. Copia el reporte y pégalo en GitHub.`, `No se pudo guardar el fallo en el disco.`
- **Issue generado**: título `[Reporte] <mensaje del fallo o primeros 80 caracteres de la descripción>`; etiqueta `bug`; cuerpo markdown con las secciones `### Qué pasó`, `### Contacto`, `### Detalles técnicos` (tabla `Versión`, `Commit`, `Sistema`, `Origen`, `Cuándo`) y, si hay traza, bloques de código con el stack y las últimas líneas de log.

#### Persistence (`apps/api/data/failures.json`)

- **Shape**: `{ "failures": AppFailure[] }`, máximo 20 entradas, más recientes primero, ≤ 20 KB por entrada y ≤ 200 KB en total.
- **Migration**: la ausencia del archivo se interpreta como lista vacía; un archivo corrupto se ignora, se renombra a `failures.corrupt.json` y se empieza de cero.
- **Backward compatibility**: no cambia `store.json`; el nuevo archivo es independiente y su ausencia no afecta colecciones, proyectos, historial ni configuración de IA.
- **Sensitive data**: nunca se escriben cuerpos de request, respuestas, cabeceras de autenticación ni la clave de IA; la traza se redacta antes de guardarse.

### Key Entities *(include if feature involves data)*

- **Fallo**: incidente detectado, con origen, gravedad, mensaje, traza, contexto, secuencia y contador de repeticiones.
- **Traza**: texto técnico asociado a un fallo, ya redactado, que puede incluir stack y últimas líneas de log.
- **Borrador de reporte**: descripción, contacto opcional, fallo elegido y decisión de incluir o no los detalles técnicos.
- **Reporte**: título, etiquetas y cuerpo final del issue, con marca de recorte si aplica.

### Non-Goals *(mandatory)*

- Publicar reportes sin intervención del usuario, o enviar telemetría automática.
- Usar servicios externos de monitorización de errores (Sentry, Bugsnag y similares).
- Adjuntar cuerpos de request o respuesta, capturas de pantalla, archivos del proyecto o datos de usuario.
- Detectar fallos de hardware, del sistema operativo o de la red que no se manifiesten dentro de la aplicación.
- Actualizar la aplicación: es una feature distinta.
- Gestionar el ciclo de vida del issue en GitHub (cerrarlo, comentarlo, asignarlo).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de los fallos fatales contemplados (arranque, proceso de renderizado terminado, error no controlado del proceso principal) queda registrado y muestra la ventana de reporte en menos de 3 segundos.
- **SC-002**: Una persona completa un reporte, desde que ve la ventana hasta que GitHub muestra el issue precargado, en menos de 60 segundos.
- **SC-003**: En 20 reportes generados con datos de prueba que incluyen credenciales, aparecen 0 valores sensibles en el cuerpo final.
- **SC-004**: El 100 % de los fallos registrados sigue disponible después de cerrar y abrir la aplicación.
- **SC-005**: Descartar la ventana de reporte devuelve al usuario a su trabajo sin reiniciar la aplicación en el 100 % de los casos no fatales.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001, AC-008 | `[AC-001] registra un fallo no fatal y lo devuelve con los datos de compilación`; `[AC-008] guarda errores no capturados de la interfaz sin abrir ventanas` |
| FR-002 | AC-006, AC-007 | `[AC-006] si el API no arranca abre la ventana de reporte sin diálogo genérico`; `[AC-007] abre el reporte si el proceso de renderizado de la ventana principal se cae` |
| FR-003 | AC-001 | `[AC-001] abre la pantalla de reporte desde Reportar un problema con el último fallo` |
| FR-004 | AC-002 | `[AC-002] deshabilita Abrir issue con menos de 10 caracteres y muestra la ayuda` |
| FR-005 | AC-003 | `[AC-003] compone el issue del repositorio`; `[AC-003] abre el issue del repositorio con título y cuerpo del contrato` |
| FR-006 | AC-003 | `[AC-003] compone el issue del repositorio` |
| FR-007 | AC-010 | `[AC-010] redacta credenciales de la traza`; `[AC-010] redacta la traza en el cuerpo final` |
| FR-008 | AC-011, AC-012 | `[AC-011] excluye los detalles técnicos cuando el interruptor está apagado`; `[AC-012] la vista previa coincide carácter a carácter con el cuerpo copiado` |
| FR-009 | AC-009, AC-013 | `[AC-013] conserva solo los 20 fallos recientes`; `[AC-009] conserva los fallos después de reiniciar el servicio` |
| FR-010 | AC-014 | `[AC-014] borra los fallos guardados` |
| FR-011 | AC-006 | `[AC-006] si el API no arranca abre la ventana de reporte sin diálogo genérico`; `empaqueta report.html dentro de web sin cambiar la lista de archivos actualizables` |
| FR-012 | AC-016 | `[AC-016] recorta la traza y avisa cuando no cabe`; `[AC-016] avisa cuando la traza se recorta para caber en el issue` |
| FR-013 | AC-004, AC-005, AC-015 | `[AC-004] sin fallos muestra el estado vacío y permite reportar con los datos del entorno`; `[AC-005] muestra el error si no se puede abrir el navegador y deja Copiar reporte disponible`; `[AC-015] copia el cuerpo y anuncia Reporte copiado.` |
| FR-014 | AC-017 | `[AC-017] agrupa fallos repetidos en una sola entrada con contador` |
| FR-015 | AC-018 | `[AC-018] un envío fallido no guarda cuerpos ni respuestas en el reporte` |

## Assumptions

- El repositorio `leonardoburgosd/httpmotion` es público y acepta issues; si dejara de serlo, el formulario precargado seguiría funcionando para quien tenga permiso.
- Se publica vía formulario de GitHub en el navegador: no se guardan tokens de GitHub en la aplicación y no se crea nada sin que la persona confirme en GitHub.
- Los fallos fatales son los que impiden usar la aplicación (arranque, proceso caído, error no controlado del proceso principal); los errores de red esperables y los `400` de validación no abren ventanas ni se guardan como fallos.
- La traza técnica incluye versión, commit, sistema operativo, tipo y mensaje del fallo, stack y últimas líneas de log; nunca incluye cuerpos de requests, respuestas ni la clave de IA.
- La etiqueta `bug` ya existe en el repositorio; si no existiera, GitHub ignora la etiqueta y el issue se crea igualmente.
- El límite de 20 fallos y los recortes de traza son suficientes para diagnosticar un problema local sin generar issues inmanejables.
- El reporte se guarda y se lee del directorio de datos del usuario (`%APPDATA%\HttpMotion\data` en la app instalada), el mismo que ya usan colecciones y proyectos.
