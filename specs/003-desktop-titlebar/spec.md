# Feature Specification: Barra de título propia en la app de escritorio

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Elimina la barra superior nativa de la app de escritorio y crea una propia con los botones de minimizar, maximizar y cerrar a la derecha, el icono y el nombre del programa a la izquierda, sin el texto \"Cliente HTTP para probar endpoints\", y con los tabs \"Proyectos, Editor e IA\" pegados a la izquierda."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ventana sin barra nativa y con barra propia (Priority: P1)

Como persona que usa la app de escritorio, quiero que la ventana no tenga la barra gris del
sistema con el texto `HttpMotion — prueba tus endpoints`, y quiero una barra de la misma
estética oscura de la app con el icono y el nombre a la izquierda y los botones de minimizar,
maximizar y cerrar a la derecha, para que la ventana se vea integrada y ocupe menos espacio
vertical.

**Why this priority**: Es el objetivo central. Sin quitar la barra nativa y sin una barra
propia que permita mover, minimizar, maximizar y cerrar la ventana, la app de escritorio queda
inservible como ventana.

**Independent Test**: Se puede probar abriendo la app de escritorio y comprobando que no
aparece la barra nativa, que la barra propia muestra icono, `HttpMotion` y los tres botones, y
que cada botón y el arrastre de la barra hacen lo esperado.

**Acceptance Scenarios**:

1. **AC-001** — **Given** la app de escritorio instalada o lanzada con Electron, **When** se abre la ventana principal, **Then** no aparece la barra de título nativa del sistema con el texto `HttpMotion — prueba tus endpoints`, y la ventana conserva su tamaño, su tamaño mínimo y los bordes para redimensionar.
2. **AC-002** — **Given** la ventana principal abierta, **When** se mira la barra superior, **Then** a la izquierda aparecen el icono de la app y el nombre `HttpMotion`, y a la derecha aparecen, en este orden, los botones `Minimizar`, `Maximizar` y `Cerrar`.
3. **AC-003** — **Given** la ventana principal abierta, **When** el usuario pulsa `Minimizar`, **Then** la ventana se minimiza y el API local sigue activo; **When** pulsa `Cerrar`, **Then** la ventana se cierra y el API local se detiene; **When** pulsa `Maximizar`, **Then** la ventana se maximiza y el botón pasa a llamarse `Restaurar`; **When** lo pulsa de nuevo, **Then** la ventana vuelve a su tamaño anterior.
4. **AC-004** — **Given** la ventana principal abierta, **When** el usuario arrastra un punto vacío de la barra, **Then** la ventana se mueve; **When** hace doble clic en ese mismo punto, **Then** la ventana se maximiza o se restaura; **When** arrastra o hace doble clic sobre un tab o un botón de la barra, **Then** la ventana no se mueve y la acción del control se ejecuta normal.
5. **AC-005** — **Given** cualquier vista de la app (web o escritorio), **When** se muestra la barra superior, **Then** el texto `Cliente HTTP para probar endpoints` no aparece en ninguna parte de la pantalla.
6. **AC-006** — **Given** la ventana principal abierta, **When** se mira la zona izquierda de la barra, **Then** los tabs `Proyectos`, `Editor` e `IA` están inmediatamente a la derecha del icono y el nombre, alineados a la izquierda, y el botón `+ Nueva request` queda a la derecha antes de los botones de ventana en escritorio, o pegado al borde derecho en el navegador.

---

### User Story 2 - La misma cabecera en el navegador (Priority: P2)

Como persona que usa HttpMotion en el navegador (`rush dev` o `http://localhost:4000`),
quiero ver la misma cabecera sin el texto descriptivo y con los tabs a la izquierda, para que
la interfaz sea igual en los dos modos y no aparezcan botones de ventana que no aplican.

**Why this priority**: La web y el escritorio comparten el mismo frontend. Si la barra propia
solo funciona con el puente de Electron, el navegador se rompe o muestra controles falsos.

**Independent Test**: Se puede probar abriendo la web en un navegador normal y comprobando que
la cabecera muestra icono, nombre y tabs a la izquierda, sin botones de minimizar, maximizar
ni cerrar, y que el resto de la app sigue funcionando.

**Acceptance Scenarios**:

1. **AC-007** — **Given** la web abierta en un navegador sin el puente de escritorio, **When** se carga la página, **Then** la cabecera muestra icono, `HttpMotion` y los tabs a la izquierda, el botón `+ Nueva request` a la derecha, y no se renderizan los botones `Minimizar`, `Maximizar` ni `Cerrar` ni se reserva espacio para ellos.
2. **AC-008** — **Given** la app de escritorio donde el puente de ventana no responde o una llamada de ventana falla, **When** el usuario pulsa un botón de ventana, **Then** la app no se cierra, no muestra errores en pantalla y sigue usable.

---

### User Story 3 - Estado y accesibilidad de la barra (Priority: P3)

Como persona que usa la app con teclado, lector de pantalla o cambios de estado de la ventana
(atajos del sistema, doble clic, Win+flechas), quiero que la barra refleje siempre el estado
real de la ventana y que los controles tengan nombres y foco visibles, para no depender solo
del ratón ni de suposiciones.

**Why this priority**: La barra sustituye controles del sistema operativo. Si el estado no se
actualiza o los botones no son accesibles, la ventana se vuelve difícil de manejar.

**Independent Test**: Se puede probar maximizando y restaurando la ventana por fuera de los
botones (doble clic, atajo del sistema) y recorriendo la barra con Tab y lector de pantalla.

**Acceptance Scenarios**:

1. **AC-009** — **Given** la ventana abierta, **When** se recorre la barra con el teclado, **Then** el foco llega a los tabs y a los botones en el orden visual, cada botón de ventana tiene nombre accesible `Minimizar`, `Maximizar` o `Restaurar`, y `Cerrar`, y el foco se ve en todos.
2. **AC-010** — **Given** la ventana maximizada o restaurada por una acción externa (doble clic en la barra, Win+flechas, ajustar a la mitad de la pantalla), **When** cambia el estado, **Then** el botón cambia entre `Maximizar` y `Restaurar` sin recargar la página.
3. **AC-011** — **Given** la ventana principal o la web abierta, **When** se mide la cabecera, **Then** la barra mantiene una altura fija de 44 px, el contenido de debajo empieza justo debajo sin solaparse y no hay desplazamiento horizontal ni vertical en la página.
4. **AC-012** — **Given** la ventana principal abierta, **When** la ventana pierde el foco, **Then** la barra indica visualmente que está inactiva y, al recuperarlo, vuelve al estado activo; el botón `Cerrar` usa un color de peligro al pasar el ratón por encima.
5. **AC-013** — **Given** la ventana principal abierta, **When** se mira la barra de tareas o el selector Alt+Tab, **Then** la ventana aparece con el nombre `HttpMotion` y la barra propia no muestra otro texto que el icono, `HttpMotion`, los tabs y el botón `+ Nueva request`.

---

### Edge Cases

- Ventana cerrada con `Alt+F4`: cierra la app y detiene el API igual que el botón `Cerrar`.
- Ventana maximizada: los botones siguen visibles y el botón muestra `Restaurar`; la barra no tapa la barra de tareas.
- La ventana se ajusta a media pantalla o se maximiza con `Win+flechas`: el estado de la barra se actualiza igual.
- Doble clic sobre un tab, el botón `+ Nueva request` o un botón de ventana no maximiza la ventana.
- El puente de escritorio no existe (navegador) o falla: la cabecera funciona como web y no muestra errores.
- Arrastrar la barra cuando la ventana está maximizada: la ventana no se mueve hasta restaurarla.
- La ventana informa `isMaximized` después del primer pintado: la barra arranca en estado restaurado y se corrige cuando llega la respuesta, sin parpadeo visible.
- Ventana de reporte (`apps/desktop/report.html`, spec 002): queda fuera de esta feature y mantiene su propio marco cuando exista.
- Icono de la app: se usa la marca actual `⇄` ya presente en la cabecera; no se añade un archivo de icono nuevo en esta versión.
- Pantallas pequeñas o escalado de Windows: la barra no se desborda; los tabs y el botón `+ Nueva request` conviven en 980 px de ancho mínimo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: La app de escritorio MUST abrir la ventana principal sin marco ni barra de título nativa del sistema, manteniendo tamaño, tamaño mínimo, redimensionado y cierre con `Alt+F4`.
- **FR-002**: La app MUST mostrar una barra de título propia en la parte superior de la ventana principal.
- **FR-003**: La barra MUST mostrar a la izquierda el icono actual de la app y el nombre `HttpMotion`.
- **FR-004**: La barra MUST mostrar a la derecha los botones `Minimizar`, `Maximizar` (o `Restaurar` cuando la ventana está maximizada) y `Cerrar`, en ese orden.
- **FR-005**: El botón `Minimizar` MUST minimizar la ventana; `Maximizar`/`Restaurar` MUST alternar entre maximizada y tamaño anterior; `Cerrar` MUST cerrar la ventana y detener el API local.
- **FR-006**: La barra MUST permitir mover la ventana arrastrando una zona vacía y alternar maximizado con doble clic en esa zona, sin interferir con los controles de la barra.
- **FR-007**: La cabecera MUST NOT mostrar el texto `Cliente HTTP para probar endpoints`.
- **FR-008**: Los tabs `Proyectos`, `Editor` e `IA` MUST estar alineados a la izquierda, inmediatamente a la derecha del icono y el nombre, tanto en escritorio como en navegador.
- **FR-009**: El botón `+ Nueva request` MUST permanecer a la derecha, antes de los botones de ventana en escritorio.
- **FR-010**: En el navegador, sin el puente de escritorio, la cabecera MUST ocultar los botones de ventana y no reservar su espacio.
- **FR-011**: La barra MUST reflejar el estado maximizado/restaurado y activo/inactivo de la ventana, también cuando el cambio ocurre por una acción externa (doble clic, atajos del sistema).
- **FR-012**: Los botones de ventana MUST tener nombre accesible, foco visible y orden de tabulación igual al orden visual; la barra MUST usar `role="banner"`.
- **FR-013**: Un fallo o rechazo del puente de ventana MUST NOT cerrar la app, mostrar errores ni bloquear el resto de la interfaz.
- **FR-014**: La cabecera MUST mantener una altura fija de 44 px en web y escritorio, sin solapes ni desplazamiento de la página.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**: se añade `DesktopWindowState = { maximized: boolean; focused: boolean }` y `DesktopBridge` con las operaciones `minimize()`, `toggleMaximize()`, `close()`, `isMaximized(): Promise<boolean>` y `onWindowStateChange(callback: (state: DesktopWindowState) => void): () => void`. El puente se expone en la web como `window.httpmotionDesktop: DesktopBridge | undefined`.
- **New behavior**: no se añade lógica de dominio. El tipo del puente vive en `packages/shared` y lo consumen `apps/desktop` (preload) y `apps/web` (componente `TitleBar`).
- **Validation rules**: los mensajes IPC de estado se validan campo a campo (`maximized` y `focused` booleanos); un mensaje inválido se ignora.
- **Breaking change**: no. `RequestDef`, `SendRequestPayload`, `Collection`, `ProjectSummary` y `AppState` no cambian.

#### Desktop (`apps/desktop`)

| Canal IPC | Dirección | Payload | Respuesta | Errores |
| --------- | --------- | ------- | --------- | ------- |
| `window:minimize` | web → principal | — | — | se ignora si la ventana no existe |
| `window:toggle-maximize` | web → principal | — | — | se ignora si la ventana no existe |
| `window:close` | web → principal | — | — | dispara el cierre normal y la parada del API |
| `window:is-maximized` | web → principal | — | `boolean` | `false` si falla |
| `window:state-changed` | principal → web | `DesktopWindowState` | — | se emite en `maximize`, `unmaximize`, `focus` y `blur` de la ventana principal |

- La ventana principal se crea sin marco (`frame: false`), con `title: 'HttpMotion'`, `minWidth: 980`, `minHeight: 640`, `contextIsolation: true`, `nodeIntegration: false` y `sandbox: true`.
- Se añade un script `preload.cjs` que expone el puente con `contextBridge.exposeInMainWorld('httpmotionDesktop', ...)` y valida los argumentos que llegan del renderizador; no expone `ipcRenderer` ni APIs de Node.
- `preload.cjs` se incluye en `files` de `electron-builder` y se carga con `webPreferences.preload`.
- Los manejadores de navegación externa (`setWindowOpenHandler`, `will-navigate`) y el bloqueo de segunda instancia no cambian.
- La ventana principal sigue sirviendo la web compilada desde el API local; no se añaden dependencias nuevas.

#### HTTP (`apps/api`)

- Sin cambios. No hay endpoints nuevos ni modificaciones a `/api/state`, `/api/proxy`, `/api/projects` ni `/api/ai`.
- El API sigue arrancando en `127.0.0.1` sobre un puerto libre y cerrándose con la app.

#### UI (`apps/web`)

- **Screen/component**: nuevo componente `TitleBar` (`apps/web/src/components/TitleBar.tsx`) que sustituye el contenido del `<header className="topbar">` de `App.tsx`. Recibe `view`, `onViewChange` y `onNewRequest`, y lee el puente desde `window.httpmotionDesktop`.
- **Props/state**: mantiene `windowState: DesktopWindowState` (inicial `{ maximized: false, focused: true }`) y `pending: boolean`; se suscribe a `onWindowStateChange` al montar y cancela la suscripción al desmontar.
- **Layout**: izquierda → icono `⇄`, texto `HttpMotion`, separador opcional, tabs `Proyectos`, `Editor`, `IA`; derecha → botón `+ Nueva request`, y en escritorio, controles de ventana. Zona de arrastre en todo el fondo de la barra; controles y tabs con `-webkit-app-region: no-drag`.
- **States**: `active` / `inactive` (ventana enfocada o no); `maximized` / `restored` en escritorio; `web` (sin puente, sin controles de ventana); `disabled` no aplica a la barra, y el botón de maximizar ignora pulsaciones repetidas mientras hay una llamada pendiente. No hay estado `loading` visible: la barra se pinta de inmediato con `restored` hasta recibir el estado real.
- **Interactions**: clic en los tabs cambia de vista; clic en `+ Nueva request` crea una request vacía y abre el editor; clic en los botones de ventana llama al puente; doble clic en la zona de arrastre alterna maximizado. `Ctrl/Cmd + Enter` y el resto de atajos no cambian.
- **Accessibility**: `<header role="banner">`; los botones de ventana tienen `aria-label` `Minimizar`, `Maximizar` o `Restaurar`, y `Cerrar`; los tabs usan botones con `type="button"` y conservan su estado activo visual y semántico; foco visible con `:focus-visible`; orden de tabulación: tabs, `+ Nueva request`, `Minimizar`, `Maximizar`/`Restaurar`, `Cerrar`.
- **Copy (es)**: `HttpMotion`, `Proyectos`, `Editor`, `IA`, `+ Nueva request`, `Minimizar`, `Maximizar`, `Restaurar`, `Cerrar`. Se elimina `Cliente HTTP para probar endpoints` de la cabecera.
- **Estilo**: la barra usa los tokens existentes (`--panel`, `--border`, `--text`, `--muted`, `--red`) con altura fija 44 px; los botones de ventana miden 44 × 44 px; `Cerrar` usa fondo `--red` al pasar el ratón; en estado inactivo el nombre y los iconos bajan de contraste.

#### Persistence (`apps/api/data/store.json`)

- Sin cambios. No se añaden campos ni migraciones.

### Key Entities *(include if feature involves data)*

- **Barra de título propia**: cabecera de 44 px que sustituye a la barra nativa en escritorio y se comparte con la web.
- **Estado de ventana**: `maximized` y `focused`, informados por el proceso principal al renderizador.
- **Puente de escritorio**: API acotada que la web usa para pedir acciones de ventana, sin acceso directo a Node ni a Electron.

### Non-Goals *(mandatory)*

- Barra propia en la ventana de reporte (`report.html`, spec 002) o en diálogos nativos.
- Menú de aplicación, bandeja del sistema, atajos globales o notificaciones.
- Cambiar el icono de la app, el instalador NSIS o el icono del ejecutable.
- Temas claros u oscuros nuevos, rediseño de los tabs o de la vista de proyectos.
- Mover la vista de tabs `Params / Headers / Body / Auth` dentro del editor.
- Ocultar o cambiar el título de la página en la barra de tareas y en Alt+Tab (`HttpMotion`).
- Añadir dependencias nuevas o un framework de UI.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En el 100 % de los arranques de la app de escritorio no se ve la barra de título nativa ni el texto `HttpMotion — prueba tus endpoints` dentro de la ventana.
- **SC-002**: Minimizar, maximizar/restaurar y cerrar funcionan desde la barra propia en el 100 % de las pruebas manuales, y cerrar detiene el API local.
- **SC-003**: La cabecera web y la de escritorio muestran los tabs en la misma posición izquierda, con 0 apariciones del texto `Cliente HTTP para probar endpoints`.
- **SC-004**: En el navegador no aparece ningún botón de ventana y no se reserva espacio para ellos en el 100 % de las vistas.
- **SC-005**: El estado `Maximizar` / `Restaurar` coincide con el estado real de la ventana tras cambios externos (doble clic, Win+flechas) en el 100 % de los casos probados.
- **SC-006**: Ningún `AC-*` de esta feature rompe `rush build`, `rush test` ni `rush lint`, ni aumenta el tamaño del instalador más que el script de preload.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001, AC-013 | `[AC-001] abre la ventana sin marco nativo` |
| FR-002 | AC-002 | `[AC-002] muestra la barra propia` |
| FR-003 | AC-002 | `[AC-002] muestra icono y nombre a la izquierda` |
| FR-004 | AC-002 | `[AC-002] muestra los botones de ventana a la derecha` |
| FR-005 | AC-003 | `[AC-003] minimiza, maximiza, restaura y cierra` |
| FR-006 | AC-004 | `[AC-004] arrastra y maximiza con doble clic` |
| FR-007 | AC-005 | `[AC-005] oculta el texto descriptivo` |
| FR-008 | AC-006 | `[AC-006] alinea los tabs a la izquierda` |
| FR-009 | AC-006 | `[AC-006] mantiene Nueva request a la derecha` |
| FR-010 | AC-007 | `[AC-007] oculta los controles de ventana en el navegador` |
| FR-011 | AC-010, AC-012 | `[AC-010] actualiza el boton con cambios externos` |
| FR-012 | AC-009 | `[AC-009] nombres accesibles y orden de foco` |
| FR-013 | AC-008 | `[AC-008] tolera fallos del puente de ventana` |
| FR-014 | AC-011 | `[AC-011] barra de 44 px sin solapes` |
| FR-001, FR-005 | AC-013 | `[AC-013] nombre de ventana en la barra de tareas` |

## Assumptions

- La spec 002 (reporte de fallos) todavía no está implementada; cuando lo esté, su ventana mantendrá su propio marco salvo que otra spec diga lo contrario.
- En Windows, una ventana de Electron sin marco sigue siendo redimensionable por los bordes y responde a `Alt+F4`, `Win+flechas` y ajustar a media pantalla; no hace falta dibujar bordes ni controles de redimensionado propios.
- El icono de la app en la barra es la marca `⇄` que ya existe en el HTML; el icono del ejecutable y del instalador no cambia en esta feature.
- La barra se implementa en el frontend compartido (`apps/web`) y no como una vista nativa de Electron, para tener una sola cabecera en web y escritorio.
- Las pruebas automatizadas de la barra se hacen con Vitest en `apps/web` sustituyendo `window.httpmotionDesktop` por un doble; el comportamiento real de la ventana sin marco se verifica a mano al abrir Electron.
- El botón `+ Nueva request` se mantiene en la barra aunque no sea un tab; no se mueve a otra zona.
- No se cambia el tamaño mínimo de ventana (980 × 640) ni el tamaño inicial (1380 × 900).
