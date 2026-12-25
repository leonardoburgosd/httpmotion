# Feature Specification: Variables reutilizables en requests

**Feature Branch**: `main`

**Created**: 2026-12-13

**Status**: Implemented

**Input**: User description: "Variables {{var}} en requests: definir variables reutilizables y sustituirlas en URL, params, headers, body y auth al enviar."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sustituir variables al enviar una request (Priority: P1)

Como persona que prueba APIs locales, quiero escribir `{{baseUrl}}` o `{{token}}` en la URL,
los params, los headers, el body o la autenticación de una request, para cambiar de entorno o
de credenciales sin reescribir cada request.

**Why this priority**: Es el valor central de la feature. Sin sustitución real al enviar no hay
nada que reutilizar, y el resto de historias pierde sentido.

**Independent Test**: Se puede probar por completo definiendo dos variables, escribiendo
`{{var}}` en una request contra un endpoint local que devuelve lo recibido, y comprobando que el
destino recibe los valores resueltos en URL, params, headers, body y auth.

**Acceptance Scenarios**:

1. **AC-001** — **Given** una variable habilitada `baseUrl` con valor `http://127.0.0.1:4010` y una request cuya URL es `{{baseUrl}}/echo`, **When** el usuario envía la request, **Then** el servidor de destino recibe `GET /echo` sobre `http://127.0.0.1:4010`.
2. **AC-002** — **Given** una variable habilitada `token` con valor `abc123` y auth Bearer que usa `{{token}}`, **When** el usuario envía la request, **Then** el destino recibe la cabecera `Authorization: Bearer abc123`; lo mismo aplica a usuario y contraseña en auth Basic.
3. **AC-003** — **Given** una variable habilitada `userId` con valor `42`, **When** el usuario envía una request con el param `id={{userId}}`, una cabecera `X-User: {{userId}}` y un body `{"id":"{{userId}}"}` en modo JSON, **Then** el destino recibe `id=42`, `X-User: 42` y el body con `42`.
4. **AC-004** — **Given** una variable cuyo valor contiene espacios y símbolos (`https://api.test`, `Bearer a b`), **When** se sustituye en la URL y en una cabecera, **Then** el valor se inserta literal, sin escapado ni recodificación adicional por parte de HttpMotion.
5. **AC-005** — **Given** una request guardada en una colección que contiene `{{baseUrl}}`, **When** el usuario cambia el valor de `baseUrl` y vuelve a enviar la misma request guardada, **Then** el envío usa el nuevo valor sin editar ni volver a guardar la request.
6. **AC-006** — **Given** una request con `{{baseUrl` sin cerrar y con `{{1abc}}` en el body, **When** el usuario envía la request, **Then** ambas secuencias se envían como texto literal y el envío no se bloquea.
7. **AC-007** — **Given** una variable `a` con valor `{{b}}` y una variable `b` con valor `hola`, **When** una request usa `{{a}}`, **Then** el destino recibe `{{b}}` literal y no se produce una segunda sustitución.

---

### User Story 2 - Entender por qué un envío no sale (Priority: P2)

Como persona que usa variables, quiero un mensaje claro cuando una referencia no se puede
resolver, para corregir el nombre de la variable en lugar de adivinar por qué la request falla o
se envía a una URL inválida.

**Why this priority**: Sin este diagnóstico, un error de tipeo se convierte en una request
enviada a una URL rota o a un destino equivocado, que es peor que no enviar.

**Independent Test**: Se puede probar por completo definiendo una request que referencia una
variable inexistente y comprobando que no se realiza ninguna petición al destino y que el
mensaje nombra la variable que falta.

**Acceptance Scenarios**:

1. **AC-008** — **Given** una request que referencia `{{apiHost}}` y ninguna variable con ese nombre, **When** el usuario envía la request, **Then** no se realiza ninguna petición al destino y se muestra un error que incluye el texto `apiHost`.
2. **AC-009** — **Given** una request que referencia dos variables inexistentes, **When** el usuario envía la request, **Then** el error nombra ambas variables en un único mensaje.
3. **AC-010** — **Given** una variable existente pero deshabilitada, **When** una request la referencia, **Then** el envío se bloquea con el mismo error de variable no definida y el mensaje indica que está deshabilitada.

---

### User Story 3 - Conservar las variables entre sesiones (Priority: P3)

Como persona que trabaja en varios proyectos locales, quiero que mis variables sigan ahí al
cerrar y abrir HttpMotion, para no volver a escribirlas cada día y para detectar errores de
captura antes de guardar.

**Why this priority**: Sin persistencia la feature solo sirve dentro de una sesión; el valor se
multiplica cuando las variables sobreviven al reinicio y conviven con colecciones e historial.

**Independent Test**: Se puede probar por completo guardando variables, reiniciando la
aplicación y comprobando que la lista y la sustitución siguen funcionando.

**Acceptance Scenarios**:

1. **AC-011** — **Given** el usuario crea, edita y deshabilita variables y pulsa guardar, **When** cierra y vuelve a abrir la aplicación, **Then** las variables aparecen con el mismo nombre, valor y estado habilitado.
2. **AC-012** — **Given** un archivo de datos anterior a esta feature (sin variables), **When** la aplicación lo abre, **Then** las colecciones, proyectos e historial se mantienen intactos y la lista de variables aparece vacía.
3. **AC-013** — **Given** dos variables habilitadas con la misma clave `token`, **When** el usuario intenta guardar, **Then** no se guarda nada y el error nombra `token`.
4. **AC-014** — **Given** una variable escrita con espacios alrededor de la clave (`  baseUrl  `), **When** el usuario guarda, **Then** la clave queda como `baseUrl` y el valor no cambia.
5. **AC-015** — **Given** el panel de variables sin cambios pendientes, **When** el usuario lo abre, **Then** `Guardar variables` está inactivo y, tras un cambio y un guardado correcto, se anuncia `Variables guardadas.`.

---

### Edge Cases

- Referencia sin cerrar (`{{baseUrl`): se trata como texto literal y no bloquea el envío.
- Llaves que no son una referencia (`{{ }}`, `{{1abc}}`, `{{a b}}`): se tratan como texto literal.
- Referencia dentro de otra (`{{a{{b}}}}`): no hay expansión recursiva; se resuelve como una sola pasada.
- Valor de variable que contiene a su vez `{{otra}}`: se inserta literal, sin segunda pasada.
- Variable con valor vacío: la referencia se sustituye por cadena vacía sin error.
- Claves duplicadas habilitadas: se rechaza al guardar con un error que nombra la clave.
- Clave con espacios alrededor: se recorta al guardar.
- Clave con mayúsculas distintas (`BaseUrl` frente a `baseUrl`): son variables distintas; la comparación es sensible a mayúsculas.
- Valores muy largos o muchas variables: se aplican límites por entrada y por lista, y lo que excede se recorta o se rechaza según se define en los contratos.
- Referencias en el nombre de la request: no se sustituyen (el nombre es solo una etiqueta).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST permitir definir una lista de variables, cada una con nombre, valor y estado habilitado.
- **FR-002**: El sistema MUST sustituir las referencias `{{nombre}}` por el valor de la variable habilitada correspondiente al enviar una request.
- **FR-003**: La sustitución MUST aplicarse a la URL, a las claves y valores de los params, a las claves y valores de los headers, al body en cualquier modo y a los campos de autenticación (token, usuario y contraseña).
- **FR-004**: El sistema MUST respetar el valor literal de la variable, sin escaparlo, recodificarlo ni analizarlo como URL.
- **FR-005**: El sistema MUST rechazar el envío, sin contactar al destino, cuando una referencia usada no corresponde a ninguna variable habilitada, e informar en un solo mensaje todos los nombres que faltan.
- **FR-006**: El sistema MUST tratar como texto literal cualquier secuencia que no sea una referencia válida (`{{` sin cierre, claves con espacios, claves que empiezan por dígito).
- **FR-007**: El sistema MUST resolver referencias en una sola pasada, sin expansión recursiva.
- **FR-008**: El sistema MUST persistir las variables junto al resto del estado y recuperarlas al reiniciar.
- **FR-009**: El sistema MUST leer archivos de datos anteriores sin perder colecciones, proyectos ni historial, tratando la ausencia de variables como lista vacía.
- **FR-010**: El sistema MUST rechazar al guardar dos variables habilitadas con la misma clave y explicar cuál está duplicada.
- **FR-011**: El sistema MUST permitir deshabilitar una variable sin borrarla, de modo que deje de estar disponible para sustitución.
- **FR-012**: El sistema MUST recortar los espacios sobrantes en la clave al guardar y no modificar el valor.
- **FR-013**: El sistema MUST indicar en la interfaz cuándo hay cambios sin guardar y cuándo el guardado terminó correctamente.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: se reutiliza `KeyValue` (`id`, `key`, `value`, `enabled`) como representación de cada variable; `AppState` suma `variables: KeyValue[]`. No cambian `RequestDef`, `SendRequestPayload` ni `Collection`.
- **New behavior**: una función de resolución en `shared` recibe un texto y la lista de variables habilitadas y devuelve el texto resuelto más la lista de nombres no encontrados; `composeRequest` la aplica a todos los campos antes de componer la petición.
- **Validation rules**: clave no vacía tras recortar; máximo 100 variables; clave de hasta 120 caracteres; valor de hasta 4.000 caracteres; claves únicas entre las habilitadas; patrón de referencia `{{` + nombre de 1 a 64 caracteres `[A-Za-z_][A-Za-z0-9_.-]*` + `}}`, admitiendo espacios alrededor del nombre.
- **Breaking change**: no. `AppState.variables` es aditivo y tolerante a su ausencia.

#### HTTP (`apps/api`)

| Method | Path | Request | Success | Errors |
| ------ | ---- | ------- | ------- | ------ |
| `GET` | `/api/state` | — | `200` con `AppState`, ahora con `variables` | `500 { error }` |
| `PUT` | `/api/variables` | `{ variables: KeyValue[] }` | `200 { variables: KeyValue[] }` con la lista normalizada | `400 { error }` si no es array, si excede límites o si hay claves duplicadas habilitadas |
| `POST` | `/api/proxy` | `SendRequestPayload` (sin cambios de forma) | `200 { ok: true, result }` con la petición ya resuelta | `400 { ok: false, error }` si falta alguna variable referenciada o si la URL resuelta no es válida |

- Los errores siguen el formato `{ "error": string }` en español (cuerpo `ok: false` en el proxy).
- El API es el único punto donde se resuelven las variables: el navegador nunca recibe la lista resuelta de un envío, solo la lista de variables tal como se guardó.

#### UI (`apps/web`)

- **Screen/component**: nueva pestaña **Variables** en el editor, servida por el componente `VariablesPanel` (`apps/web/src/components/VariablesPanel.tsx`) y montada desde `RequestBuilder`/`App`.
- **Props/state**: recibe la lista de variables, el estado de carga, el estado de guardado, el error del último guardado y un callback de guardado con la lista completa; mantiene localmente la lista en edición y una marca de cambios sin guardar.
- **States**: `loading` mientras llega el estado inicial; `empty` con `Todavía no hay variables. Crea una para reutilizarla en tus requests.`; `error` con el mensaje del API y un botón `Reintentar`; `success` con `Variables guardadas.`; `disabled` cuando no hay cambios pendientes (botón `Guardar variables` inactivo) o mientras se guarda.
- **Interactions**: alta y borrado de filas con el editor clave/valor existente; casilla de habilitado por variable; `Guardar variables` persiste la lista; `Ctrl/Cmd + Enter` sigue enviando la request sin guardar la lista y avisa si hay cambios sin guardar en otra pestaña.
- **Accessibility**: la pestaña es un `tab` dentro del `tablist` de pestañas del editor; cada fila tiene etiquetas accesibles `Clave`, `Valor` y `Habilitada`; el estado se anuncia vía `role="status"`; el orden de foco sigue el orden visual.
- **Copy (es)**: `Variables`, `Variables guardadas.`, `Guardar variables`, `Reintentar`, `Todavía no hay variables. Crea una para reutilizarla en tus requests.`, `La variable "X" no está definida o está deshabilitada.`, `La variable "X" está duplicada.`, `Hay cambios sin guardar en las variables.`

#### Persistence (`apps/api/data/store.json`)

- **Shape**: se añade `variables: KeyValue[]` en la raíz del estado; dentro de cada `KeyValue` se mantienen `id`, `key`, `value`, `enabled`.
- **Migration**: al leer, una ausencia de `variables` se interpreta como `[]`; entradas con clave vacía o tipos inválidos se descartan sin error; el resto de campos no se toca.
- **Backward compatibility**: un archivo guardado por la nueva versión sigue siendo legible por la anterior (el campo extra se ignora), y ninguna colección, proyecto o entrada de historial cambia de forma.

### Key Entities *(include if feature involves data)*

- **Variable**: valor reutilizable identificado por una clave única; tiene nombre, valor, estado habilitado y un identificador para la interfaz. No pertenece a ninguna colección ni proyecto en esta versión.
- **Lista de variables**: conjunto de variables del espacio de trabajo, sin orden relevante más que el de presentación.
- **Request**: no cambia; puede contener referencias a variables en cualquiera de sus campos de texto.

### Non-Goals *(mandatory)*

- Variables por entorno, por colección o por proyecto: en esta versión hay una sola lista global.
- Secretos cifrados, ocultamiento de valores en la interfaz o gestión de credenciales.
- Importar o exportar variables, y sincronizarlas entre máquinas.
- Expansión recursiva, funciones o expresiones dentro de las variables (`{{$timestamp}}`, `{{var | upper}}`).
- Sustitución en el nombre de la request, en el historial mostrado en pantalla o en los datos extraídos de proyectos mientras se editan.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Una persona puede definir 5 variables y referenciarlas en URL, params, headers, body y auth de una misma request, y el destino recibe los 5 valores resueltos en un solo envío.
- **SC-002**: El 100 % de los envíos con referencias no resueltas se bloquea antes de contactar al destino, y el mensaje nombra todas las variables que faltan.
- **SC-003**: Cambiar el valor de una variable y reenviar una request guardada requiere 0 ediciones sobre la request y se refleja en el siguiente envío.
- **SC-004**: Abrir un archivo de datos anterior a la feature no provoca pérdida de colecciones, proyectos ni historial en el 100 % de los casos probados.
- **SC-005**: Una persona nueva en la aplicación descubre cómo crear una variable y usarla en una request en menos de 2 minutos sin consultar documentación.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] resuelve la URL con una variable` |
| FR-002 | AC-001, AC-005 | `[AC-005] usa el valor actualizado al reenviar una request guardada` |
| FR-003 | AC-002, AC-003 | `[AC-002] resuelve token y credenciales Basic`; `[AC-003] resuelve params, headers y body` |
| FR-004 | AC-004 | `[AC-004] inserta el valor literal sin recodificar` |
| FR-005 | AC-008, AC-009 | `[AC-008] bloquea el envio si falta la variable sin contactar al destino`; `[AC-009] nombra ambas variables inexistentes en un solo mensaje` |
| FR-006 | AC-006 | `[AC-006] envia literal lo que no es una referencia` |
| FR-007 | AC-007 | `[AC-007] no expande referencias anidadas` |
| FR-008 | AC-011 | `[AC-011] persiste las variables entre reinicios`; `[AC-011] conserva nombre, valor y estado habilitado` |
| FR-009 | AC-012 | `[AC-012] migra un store sin variables`; `[AC-012] acepta una lista ausente o invalida como error controlado` |
| FR-010 | AC-013 | `[AC-013] rechaza claves duplicadas sin guardar nada`; `[AC-013] rechaza claves duplicadas habilitadas` |
| FR-011 | AC-010 | `[AC-010] una variable deshabilitada bloquea el envio`; `[AC-010] una variable deshabilitada no resuelve` |
| FR-012 | AC-014 | `[AC-014] recorta los espacios de la clave al guardar`; `[AC-014] recorta los espacios de la clave y no toca el valor` |
| FR-013 | AC-015 | `[AC-015] anuncia el estado del guardado y deshabilita sin cambios` |

## Assumptions

- Las personas que usan HttpMotion ejecutan APIs en su propia máquina y ya conocen la sintaxis `{{variable}}` por herramientas como Postman o Insomnia.
- Hay una sola lista de variables compartida por todas las colecciones y proyectos; separar por entorno queda para una feature posterior.
- Los valores de las variables no son secretos de producción: se guardan en claro en el mismo archivo de datos que las colecciones, igual que hoy ocurre con headers y tokens de las requests.
- La resolución ocurre en el API local, que ya compone las peticiones; así una misma lógica sirve al navegador y al envío real, y la web no necesita duplicar reglas.
- El historial sigue guardando la URL tal como se envió (resuelta), para que reenviar reproduzca lo que ocurrió.
- No se crea una rama de git por feature mientras el repositorio trabaje sobre `main`; la trazabilidad vive en `specs/`.
- Los límites (100 variables, 120 caracteres de clave, 4.000 de valor) son suficientes para el uso local previsto y evitan estados imposibles de revisar en la interfaz.
