# Feature Specification: Textos explicativos reducidos al mínimo

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Los textos explicativos de las pantallas deben eliminarse o quedar reducidos al mínimo."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pantallas sin párrafos explicativos (Priority: P1)

Como persona que ya conoce HttpMotion, quiero que las pantallas muestren controles y datos en
lugar de párrafos que me expliquen cómo usar la aplicación, para leer la interfaz de un vistazo
y no repetir la misma ayuda en cada visita.

**Why this priority**: Es el objetivo central. Los párrafos explicativos son la mayor parte del
texto prescindible y los que más ruido añaden a las vistas de Proyectos, IA, el editor y los
diálogos.

**Independent Test**: Se puede probar abriendo cada vista y cada diálogo y comprobando que los
párrafos y ayudas listados en el contrato de UI ya no aparecen en el DOM.

**Acceptance Scenarios**:

1. **AC-001** — **Given** la vista **Proyectos** con y sin proyectos, **When** se carga, **Then** no aparecen el subtítulo `Endpoints encontrados en código (.cs, .ts, .js) o en archivos .http.` ni el párrafo `Elige una carpeta y HttpMotion leerá los endpoints de su código (.cs, .ts, .js) para abrirlos como requests configurables.`; la vista conserva el título `Proyectos`, el botón `+ Añadir proyecto` y, sin proyectos, el título `Todavía no hay proyectos` con el botón `Elegir carpeta`.
2. **AC-002** — **Given** la vista **IA**, **When** se carga con cualquier proveedor, **Then** no aparecen el párrafo introductorio de la cabecera, las ayudas bajo `API key`, `Modelo` y `URL base`, el párrafo final sobre `Probar conexión` y las descripciones largas de cada tarjeta de proveedor; cada tarjeta muestra solo nombre, chip y URL, y el formulario conserva etiquetas, campos y botones.
3. **AC-003** — **Given** el diálogo **Guardar request**, **When** se abre, **Then** no aparece el texto `Dale un nombre y elige la colección donde quieres archivarla.` y el diálogo conserva título, campos `Nombre` y `Colección`, y botones `Cancelar` y `Guardar`.
4. **AC-004** — **Given** el editor de request en las pestañas **Body** y **Auth**, **When** se cambia de modo, **Then** no aparecen las ayudas de cuerpo (`El cuerpo se omite. GET y HEAD nunca envían body.`, `El Content-Type se rellena automáticamente si no lo defines en Headers.`) ni las de autenticación (`Sin credenciales automáticas.`, `Se añade el header Authorization si no lo definiste manualmente en Headers.`); en modo `Form` se muestra solo la ayuda `clave=valor`.

---

### User Story 2 - Estados vacíos y de ayuda en una línea corta (Priority: P2)

Como persona que usa la aplicación, quiero que cuando una lista o un panel esté vacío se diga
en una frase muy corta qué falta, sin instrucciones ni explicaciones sobre cómo funciona el
producto, para distinguir un estado vacío de un error sin leer un párrafo.

**Why this priority**: Los estados vacíos son parte de las reglas de la UI. No se eliminan; se
reducen a una línea para no perder la señal de estado.

**Independent Test**: Se puede probar vaciando colecciones, historial, endpoints y respuesta, y
abriendo una carpeta sin subcarpetas, y comprobando que cada estado muestra una sola línea
corta con el texto definido en el contrato.

**Acceptance Scenarios**:

1. **AC-005** — **Given** el editor sin colecciones y sin historial, **When** se ve la barra lateral, **Then** las colecciones muestran `Sin colecciones.` y el historial muestra `Sin historial.` en una sola línea, en lugar de `Crea una colección (+) y guarda tus requests para reutilizarlas después.` y `Aquí aparecerán las últimas requests que envíes.`
2. **AC-006** — **Given** una respuesta vacía, una respuesta sin headers, un proyecto sin endpoints y una carpeta sin subcarpetas, **When** se muestran esos estados, **Then** los textos son `Sin respuesta todavía.`, `Sin headers.`, `Sin endpoints.` y `Sin subcarpetas.` respectivamente, y el panel de respuesta ya no muestra las instrucciones `Escribe una URL y pulsa Enviar (o Ctrl/Cmd + Enter).` ni la frase `El proxy local ejecuta la request, así que no te bloquea el CORS.`
3. **AC-007** — **Given** la vista **IA** con los proveedores Claude u OpenAI, **When** se mira el campo `URL base`, **Then** la única ayuda visible es `Sin /v1`; con OmniRoute no hay ayuda bajo `URL base` ni bajo `Modelo`.

---

### User Story 3 - No perder lo necesario ni romper la UI (Priority: P3)

Como persona que mantiene el producto, quiero que al eliminar textos no desaparezcan los
errores, las confirmaciones, los textos de carga, los nombres accesibles ni los flujos, para
que limpiar la interfaz no quite información de seguridad ni bloquee tareas.

**Why this priority**: Un recorte de copy mal hecho puede dejar errores sin mostrar, botones sin
nombre accesible o flujos rotos.

**Independent Test**: Se puede probar con las pruebas existentes de `apps/web`, más pruebas que
comprueben que errores, confirmaciones, estados de carga y nombres accesibles siguen presentes
y que los textos eliminados no están en el DOM.

**Acceptance Scenarios**:

1. **AC-008** — **Given** un error de red o del API, una confirmación de borrado, una carga en curso o una operación correcta, **When** ocurre, **Then** se muestran exactamente los mismos textos que hoy (por ejemplo `Cargando proyectos…`, `Configuración guardada.`, `Enviando la request…`, `No se han podido cargar los proyectos`, `¿Eliminar la colección "X" y sus requests?`) sin cambios de redacción.
2. **AC-009** — **Given** cualquier pantalla con textos eliminados, **When** se recorre con teclado y lector de pantalla, **Then** todos los controles conservan su nombre accesible (`aria-label`, `title`, `<label>` o texto visible) y los campos conservan su `placeholder`.
3. **AC-010** — **Given** todas las vistas de la aplicación, **When** se buscan textos de ayuda visibles, **Then** ninguno supera los 40 caracteres ni contiene más de una frase terminada en punto; las cargas, los errores, las confirmaciones y los títulos están fuera de este límite.
4. **AC-011** — **Given** la ventana en su tamaño mínimo (980 × 640), **When** se muestran las vistas afectadas, **Then** no aparecen huecos vacíos dejados por los textos borrados, no hay desbordes ni recortes y los botones quedan alineados igual que antes.
5. **AC-012** — **Given** los flujos de guardar una request, añadir y quitar un proyecto, cambiar el proveedor de IA, probar conexión y enviar una request, **When** se ejecutan, **Then** funcionan igual que antes y las pruebas existentes de `apps/web` siguen en verde.

---

### Edge Cases

- Subtítulo de la cabecera (`Cliente HTTP para probar endpoints`): lo elimina la spec 003; si
  esta feature se implementa antes, se elimina igual aquí. No se duplica trabajo ni se deja el
  texto.
- Confirmaciones con `window.confirm`: no se acortan; avisan de una acción destructiva.
- Errores de validación del API: no se acortan; pueden ser la única explicación de un fallo.
- Textos de carga (`Cargando…`, `Enviando…`, `Probando…`, `Guardando…`): se conservan tal cual.
- `Todavía no hay proyectos` y `Todavía no hay variables` (spec 001): son títulos de estado
  vacío, se conservan; el párrafo que acompaña al de proyectos se elimina.
- Placeholders de campos: se conservan porque son ejemplos, no explicaciones.
- Títulos `title` y `aria-label` de botones: se conservan aunque no se vean, por accesibilidad.
- La descripción de cada proveedor en `AI_PROVIDERS` sigue en `packages/shared` como dato de
  dominio; la UI deja de mostrarla. No se borra del contrato.
- Una spec futura (por ejemplo 001) define textos exactos de estado vacío: esta feature solo se
  aplica a las pantallas existentes al implementarse; no cambia los textos de specs no
  implementadas.
- Estilos CSS que queden sin uso (`.ai-note`, `.ai-provider-desc`, `.editor-hint`) se eliminan;
  `.empty-hint` se mantiene para los estados vacíos.
- En pantallas anchas no debe quedar la cabecera dejan do espacios raros; en pantallas estrechas
  los títulos y chips no se parten.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: La vista **Proyectos** MUST NOT mostrar el subtítulo de cabecera ni el párrafo del estado vacío listados en el contrato de UI.
- **FR-002**: La vista **IA** MUST NOT mostrar el párrafo de cabecera, las ayudas de los campos `API key` y `Modelo`, el párrafo final sobre `Probar conexión` ni las descripciones largas de los proveedores.
- **FR-003**: La ayuda bajo `URL base` en **IA** MUST quedar en `Sin /v1` para Claude y OpenAI, y desaparecer para OmniRoute.
- **FR-004**: El diálogo **Guardar request** MUST NOT mostrar el párrafo explicativo bajo el título.
- **FR-005**: El editor MUST NOT mostrar las ayudas de las pestañas **Body** y **Auth**, salvo `clave=valor` en modo `Form`.
- **FR-006**: Los estados vacíos MUST usar los textos cortos definidos en el contrato: `Sin colecciones.`, `Sin historial.`, `Sin endpoints.`, `Sin respuesta todavía.`, `Sin headers.` y `Sin subcarpetas.`.
- **FR-007**: Los errores, las confirmaciones, los textos de carga, los títulos y los estados de éxito MUST conservar su redacción actual.
- **FR-008**: Todo control MUST conservar su nombre accesible y los campos su `placeholder`.
- **FR-009**: Ningún texto de ayuda visible MUST superar los 40 caracteres ni contener más de una frase terminada en punto.
- **FR-010**: Los estilos CSS que queden sin uso por la eliminación de textos MUST eliminarse sin romper el layout.
- **FR-011**: La funcionalidad y los endpoints existentes MUST NOT cambiar.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- Sin cambios en tipos, esquemas ni lógica. `AI_PROVIDERS[].description` permanece en el
  contrato compartido aunque la UI deje de renderizarlo.

#### HTTP (`apps/api`)

- Sin cambios. No hay endpoints nuevos ni cambios en los existentes.

#### UI (`apps/web`)

Inventario obligatorio de textos explicativos:

| Archivo | Texto actual | Acción | Texto resultante |
| ------- | ------------ | ------ | ---------------- |
| `App.tsx` | `Cliente HTTP para probar endpoints` | eliminar (lo cubre también la spec 003) | — |
| `ProjectsView.tsx` | `Endpoints encontrados en código (.cs, .ts, .js) o en archivos .http.` | eliminar | — |
| `ProjectsView.tsx` | `Elige una carpeta y HttpMotion leerá los endpoints de su código (.cs, .ts, .js) para abrirlos como requests configurables.` | eliminar | — |
| `ProjectsView.tsx` | `No se han encontrado endpoints en archivos .cs, .ts o .js (controllers [HttpGet], MapGet, app.get, router.post, @Get…).` | reducir | `Sin endpoints.` |
| `AiView.tsx` | `Elige el proveedor que usará HttpMotion. Las llamadas salen del API local, así que la clave nunca llega al navegador ni a otros equipos.` | eliminar | — |
| `AiView.tsx` | Descripción de cada proveedor (`option.description`) | eliminar de la tarjeta | — (dato conservado en shared) |
| `AiView.tsx` | `La clave se genera en el dashboard de OmniRoute (localhost:20128).` / `Se guarda en apps/api/data/ai-config.json y solo la usa el API local.` | eliminar | — |
| `AiView.tsx` | `Acepta alias del gateway como auto, auto/best-coding o provider/modelo.` / `Por defecto <modelo>.` | eliminar | — |
| `AiView.tsx` | `Sin /v1; el API añade /v1/messages.` / `Sin /v1; el API añade /v1/chat/completions.` / `El gateway por defecto es http://localhost:20128 (sin /v1).` | reducir | `Sin /v1` (Claude/OpenAI); nada en OmniRoute |
| `AiView.tsx` | `Probar conexión envía un mensaje corto al modelo y requiere una API key guardada. La configuración se guarda en apps/api/data/ai-config.json, fuera del control de versiones.` | eliminar | — |
| `RequestBuilder.tsx` | `El cuerpo se omite. GET y HEAD nunca envían body.` | eliminar | — |
| `RequestBuilder.tsx` | `El Content-Type se rellena automáticamente si no lo defines en Headers.` | eliminar | — |
| `RequestBuilder.tsx` | `Una línea por par: clave=valor. Se envía como application/x-www-form-urlencoded.` | reducir | `clave=valor` |
| `RequestBuilder.tsx` | `Sin credenciales automáticas.` | eliminar | — |
| `RequestBuilder.tsx` | `Se añade el header Authorization si no lo definiste manualmente en Headers.` | eliminar | — |
| `ResponsePanel.tsx` | `Aún no hay respuesta. Escribe una URL y pulsa Enviar (o Ctrl/Cmd + Enter). El proxy local ejecuta la request, así que no te bloquea el CORS.` | reducir | `Sin respuesta todavía.` |
| `ResponsePanel.tsx` | `La respuesta no trae headers.` | reducir | `Sin headers.` |
| `SaveDialog.tsx` | `Dale un nombre y elige la colección donde quieres archivarla.` | eliminar | — |
| `Sidebar.tsx` | `Crea una colección (+) y guarda tus requests para reutilizarlas después.` | reducir | `Sin colecciones.` |
| `Sidebar.tsx` | `Aquí aparecerán las últimas requests que envíes.` | reducir | `Sin historial.` |
| `FolderPicker.tsx` | `Esta carpeta no tiene subcarpetas.` | reducir | `Sin subcarpetas.` |

- **No se modifican**: `Todavía no hay proyectos`, `Endpoints (N)`, `URL base`, `Probar conexión`, `Configuración guardada.`, `Clave eliminada de este equipo.`, `Cargando proyectos…`, `Cargando configuración…`, `Buscando endpoints en el código…`, `Leyendo carpeta…`, `Enviando la request…`, `Enviando…`, `Guardando…`, `Probando…`, `¿Quitar «X» de Proyectos? La carpeta no se borra.`, `¿Eliminar la colección "X" y sus requests?`, `¿Eliminar "X"?`, mensajes de error del API y del cliente, `title` y `aria-label` de botones, y `placeholder` de campos.
- **States**: todos los estados `loading`, `empty`, `error`, `success` y `disabled` siguen existiendo; los vacíos pasan a una sola línea corta según la tabla. `AiView` no pierde el estado `error` de carga de configuración ni los avisos de `Probar conexión`.
- **Accessibility**: sin cambios de roles ni etiquetas accesibles; los textos eliminados no eran el único nombre accesible de ningún control.
- **Copy (es)**: exactamente los resultantes de la tabla, con punto final incluido.
- **Estilo**: se eliminan `.ai-note`, `.ai-provider-desc`, `.editor-hint`, `.brand-sub` (si existe tras la spec 003) y cualquier regla que quede sin uso; se mantiene `.empty-hint`. No se cambian tamaños, márgenes ni colores salvo quitar el espacio que ocupaban los párrafos eliminados.

#### Persistence (`apps/api/data/store.json`)

- Sin cambios. No se guarda ninguna preferencia de textos ni migración.

### Key Entities *(include if feature involves data)*

- **Texto explicativo**: párrafo o ayuda visible que describe cómo funciona la app o cómo usar
  un control; queda prohibido salvo las excepciones del contrato.
- **Estado vacío**: mensaje de una línea que indica que una lista o panel no tiene datos.
- **Texto operativo**: error, confirmación, carga, éxito o título; no es texto explicativo y se
  conserva.

### Non-Goals *(mandatory)*

- Cambiar errores, confirmaciones, textos de carga, títulos o mensajes de éxito.
- Cambiar `placeholder`, `title` o `aria-label` de controles o campos.
- Modificar textos de specs no implementadas (001 variables, 002 reporte, 003 barra, 004 icono),
  que mantienen sus propios contratos de copy.
- Quitar campos, botones, pestañas o estados de la interfaz.
- Rediseñar la disposición de las pantallas o cambiar la paleta de colores.
- Traducir la interfaz a otro idioma o añadir un sistema de textos configurables.
- Añadir documentación visible dentro de la app (ayuda, tooltips largos, página de inicio).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de los textos marcados como «eliminar» en el contrato de UI desaparece del DOM y de la pantalla.
- **SC-002**: El 100 % de los textos marcados como «reducir» muestra exactamente el texto corto del contrato.
- **SC-003**: Ningún texto de ayuda visible supera los 40 caracteres ni tiene más de una frase.
- **SC-004**: El 100 % de errores, confirmaciones, cargas y éxitos conserva su texto actual.
- **SC-005**: El 100 % de los controles conserva nombre accesible y los campos su `placeholder`.
- **SC-006**: Ningún `AC-*` de esta feature rompe `rush build`, `rush test` ni `rush lint`, y no se añaden dependencias.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] quita los parrafos de Proyectos` |
| FR-002 | AC-002 | `[AC-002] quita las ayudas de IA` |
| FR-003 | AC-007 | `[AC-007] deja Sin /v1 en URL base` |
| FR-004 | AC-003 | `[AC-003] quita la ayuda de Guardar request` |
| FR-005 | AC-004 | `[AC-004] quita las ayudas del editor` |
| FR-006 | AC-005, AC-006 | `[AC-005] usa estados vacios de una linea` |
| FR-007 | AC-008 | `[AC-008] conserva errores y cargas` |
| FR-008 | AC-009 | `[AC-009] conserva nombres accesibles` |
| FR-009 | AC-010 | `[AC-010] limite de 40 caracteres` |
| FR-010 | AC-011 | `[AC-011] layout sin huecos` |
| FR-011 | AC-012 | `[AC-012] los flujos siguen funcionando` |

## Assumptions

- Las pruebas de `apps/web` que hoy buscan textos largos se actualizarán a los textos cortos del contrato; las que buscan errores o cargas no cambian.
- El límite de 40 caracteres y una frase se aplica a textos de ayuda y estados vacíos, no a títulos, errores, confirmaciones, cargas, `title`, `aria-label` ni `placeholder`.
- La spec 003 elimina el subtítulo de la cabecera; esta spec lo incluye en el inventario para que no quede sin dueño si se implementa antes.
- Los textos de las specs 001 y 002 no implementadas no se tocan; cuando se implementen, podrán aplicar esta misma regla si su spec lo pide.
- La descripción de proveedor en `packages/shared` se mantiene como dato de dominio para no romper el contrato; solo deja de mostrarse en la UI.
- El estado vacío de Proyectos conserva el título `Todavía no hay proyectos` y el botón `Elegir carpeta`; solo desaparece el párrafo explicativo.
- Los textos se mantienen en español y con el mismo tono breve de la interfaz actual.
