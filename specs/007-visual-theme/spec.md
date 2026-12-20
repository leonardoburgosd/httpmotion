# Feature Specification: Paleta oscura, tipografía Montserrat y ventana redondeada

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Establecer la paleta de colores: fondo #222222, el resto de colores oscuros derivados de ese color, naranja como color de contraste, fuente Montserrat y bordes redondeados de la aplicación cuando no ocupa toda la pantalla."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Paleta basada en #222222 con naranja de contraste (Priority: P1)

Como persona que usa HttpMotion, quiero que la aplicación tenga un fondo `#222222`, superficies
y bordes grises derivados de ese mismo tono y el naranja como único color de contraste, para
que la interfaz se vea coherente, sobria y con una identidad clara en todas las vistas.

**Why this priority**: El color define toda la apariencia de la aplicación; el resto de la
feature (tipografía y ventana redondeada) se apoya en los mismos tokens visuales.

**Independent Test**: Se puede probar abriendo cada vista y comprobando el fondo `#222222` en
toda la aplicación, que los grises oscuros son neutros derivados de él, que botones primarios,
tab activo, selección y foco usan naranja, y que no quedan colores decorativos de otros tonos.

**Acceptance Scenarios**:

1. **AC-001** — **Given** cualquier vista de la app (Proyectos, Editor, IA y diálogos), **When** se inspecciona el fondo, **Then** el fondo base es `#222222` (`--bg`) y no queda ningún fondo oscuro con los valores anteriores (`#101317`, `#171b21`, `#1d222a`, `#11151a`).
2. **AC-002** — **Given** los tokens de superficies, bordes y texto de la paleta, **When** se revisan sus valores, **Then** todos los grises oscuros son neutros (`R = G = B`) derivados de `#222222`: `--input #1c1c1c`, `--panel #282828`, `--panel-strong #303030`, `--border #383838`, `--border-strong #484848`, y los textos usan la escala neutra `--text #f2f2f2`, `--text-soft #c8c8c8`, `--muted #9a9a9a`, `--placeholder #6e6e6e`.
3. **AC-003** — **Given** cualquier vista, **When** se busca el color de contraste, **Then** el naranja `--accent #ff6c37` (y su variante `--accent-hover #ff8357`) se usa en el botón primario, el tab activo, la request seleccionada, el foco visible y los acentos de la marca, y ningún otro color decorativo compite con él (el azul deja de usarse en foco, enlaces y botones de añadir fila).
4. **AC-004** — **Given** `apps/web/src/styles.css`, **When** se revisan los colores usados, **Then** todos los valores de color están definidos una sola vez como tokens en `:root` y las reglas usan `var(--...)`; no quedan colores hexadecimales sueltos en reglas de componentes.
5. **AC-005** — **Given** texto normal o atenuado sobre `--bg`, `--panel` o `--panel-strong`, **When** se mide el contraste, **Then** `--text`, `--text-soft` y `--muted` alcanzan al menos 4,5:1; el texto sobre naranja (`--on-accent #1b0d05`) alcanza al menos 4,5:1; y la selección de texto y la barra de desplazamiento usan tonos de la paleta (`--accent-soft` y `--border-strong`).
6. **AC-006** — **Given** los estados semánticos (éxito, error, aviso, información), los métodos HTTP y los pills de estado, **When** se muestran, **Then** conservan sus colores semánticos (`--green #3fb950`, `--yellow #d8a12a`, `--red #f85149`, `--blue #5b8cff`) solo en esos estados y badges, y los fondos de esos avisos se construyen sobre superficies neutras de la paleta.

---

### User Story 2 - Tipografía Montserrat servida en local (Priority: P2)

Como persona que usa HttpMotion, quiero que los textos de la interfaz usen la fuente Montserrat
en todos los pesos, servida desde la propia app, para tener una tipografía más legible y
moderna sin depender de internet y sin cambiar la fuente monoespaciada del código.

**Why this priority**: La fuente cambia el aspecto de toda la interfaz, pero la app debe seguir
funcionando sin conexión y en el instalador, así que la fuente va incluida en el paquete.

**Independent Test**: Se puede probar abriendo la app sin internet y comprobando en las
herramientas de desarrollo que la familia calculada es `Montserrat`, que los archivos de fuente
se cargan desde el propio servidor y que el código y las URLs siguen en monoespaciada.

**Acceptance Scenarios**:

1. **AC-007** — **Given** cualquier vista de la app, **When** se inspecciona el texto de interfaz (títulos, botones, etiquetas, campos, avisos), **Then** la familia de fuente calculada empieza por `Montserrat` con respaldo `'Segoe UI', system-ui, sans-serif`.
2. **AC-008** — **Given** los campos de código y datos (URL, body, respuesta, headers, claves/valores de params/headers, chips de tecnología), **When** se muestran, **Then** mantienen la familia monoespaciada (`--mono`) actual.
3. **AC-009** — **Given** la app abierta sin conexión a internet, **When** se carga, **Then** Montserrat se carga desde `/fonts/` del propio servidor, no se hace ninguna petición a dominios externos (Google Fonts u otros) y la interfaz se ve con Montserrat.
4. **AC-010** — **Given** la ventana en su tamaño mínimo (980 × 640), **When** se muestran las vistas con Montserrat, **Then** los textos de botones, tabs y etiquetas no se cortan ni se parten de forma rara, y los pesos `400`, `500`, `600` y `700` (y `800` para la marca) se muestran diferenciados.
5. **AC-011** — **Given** el archivo de fuente incluido, **When** se revisa el repositorio, **Then** el archivo `.woff2` y la licencia `OFL` de Montserrat están versionados en `apps/web/public/fonts/` y el instalador de escritorio los incluye.

---

### User Story 3 - Ventana con bordes redondeados fuera de pantalla completa (Priority: P3)

Como persona que usa la app de escritorio, quiero que la ventana tenga las esquinas redondeadas
cuando está en tamaño normal o ajustada a un lado, y que pierda el redondeo cuando está
maximizada o a pantalla completa, para que la app se vea terminada y no como un rectángulo
duro, sin perder el redimensionado.

**Why this priority**: Es un acabado visual importante en escritorio, pero depende de la barra
propia de la spec 003 y de que la ventana tenga marco propio; en el navegador no aplica.

**Independent Test**: Se puede probar abriendo la app de escritorio, mirando las esquinas en
tamaño normal, maximizando con el botón y con doble clic en la barra, restaurando y comprobando
que las esquinas y el redimensionado siguen funcionando.

**Acceptance Scenarios**:

1. **AC-012** — **Given** la ventana principal de escritorio en tamaño restaurado (no maximizada ni a pantalla completa), **When** se muestra, **Then** la ventana tiene las cuatro esquinas redondeadas con radio de 12 px (`--radius-window`), las esquinas fuera del radio son transparentes y muestran el escritorio, y hay un borde interior de 1 px con `--border-strong`.
2. **AC-013** — **Given** la ventana redondeada, **When** se maximiza (botón, doble clic en la barra, `Win+flechas`) o pasa a pantalla completa, **Then** el redondeo desaparece y el contenido ocupa toda la ventana; **When** se restaura, **Then** el redondeo vuelve a 12 px sin recargar la página.
3. **AC-014** — **Given** la ventana redondeada, **When** se arrastra un borde o una esquina para redimensionar o se agranda a media pantalla, **Then** la ventana cambia de tamaño con normalidad, respeta el mínimo de 980 × 640 y el contenido se recorta dentro del redondeo sin partes visibles fuera de él.
4. **AC-015** — **Given** la web abierta en un navegador normal, **When** se carga, **Then** no se aplica radio de ventana ni borde de ventana a la página; los diálogos conservan su radio de 12 px y el resto de paneles mantiene sus radios actuales.
5. **AC-016** — **Given** la ventana redondeada pierde el foco, **When** queda inactiva, **Then** el borde de la ventana baja de contraste igual que la barra inactiva de la spec 003, manteniendo el redondeo y sin mostrar fondos claros en las esquinas.

---

### Edge Cases

- Ventana maximizada al arrancar (si el sistema la restaura maximizada): el estado inicial debe ser sin redondeo, sin parpadeo visible de esquinas redondeadas.
- Ajuste a mitad de pantalla (`Win+flechas`): la ventana no está maximizada; conserva el redondeo, aunque quede pegada a los bordes de la pantalla.
- Pantalla completa: sin redondeo y sin borde de ventana.
- Redimensionado con ventana transparente: el mecanismo de esquinas redondeadas no debe romper el redimensionado ni el arrastre de la barra de la spec 003; si una plataforma no permite ventana transparente redimensionable, se usa el mecanismo nativo de esquinas de Windows que cumpla el resultado visible.
- Windows 10 frente a Windows 11: el redondeo debe verse igual en ambos; en Windows 11 no se deja que el sistema recorte por su cuenta con un valor distinto de 12 px.
- DPI al 125 %, 150 % y 200 %: el radio de 12 px se escala de forma nítida y el borde de 1 px se ve.
- Diálogos y menús dentro de la ventana (por ejemplo `Guardar request` o `Elegir carpeta`): no se salen de las esquinas redondeadas; la capa oscura del fondo del diálogo queda recortada dentro del radio.
- Animación o cambio de estado de maximizado: el cambio de redondeo es inmediato y no deja un marco negro, blanco ni transparente residual.
- La spec 003 no está implementada: la ventana usa el marco nativo y Windows decide las esquinas; esta feature solo aplica el redondeo propio cuando exista la barra propia sin marco. El resto (paleta y tipografía) aplica igual.
- Fuente Montserrat no cargada (bloqueada o archivo ausente): la interfaz usa el respaldo `'Segoe UI', system-ui, sans-serif` sin romper el layout.
- Caracteres especiales y tildes en Montserrat: el subconjunto incluye `ñ`, `á`, `é`, `í`, `ó`, `ú`, `ü`, `¿`, `¡`, `«`, `»`, `…`, `·` y `✓`; si falta un glifo, el sistema usa el respaldo sin mostrar recuadros vacíos.
- Scrollbars visibles: usan el pulgar `--border-strong` sobre `--input`, sin colores claros que rompan la paleta.
- Estado semántico (error, éxito, aviso) sobre fondo `#222222`: debe seguir distinguiéndose sin depender solo del color (texto del mensaje presente).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El fondo base de la aplicación MUST ser `#222222` en todas las vistas y diálogos.
- **FR-002**: Todos los colores oscuros (fondos de panel, entradas, bordes, textos neutros) MUST ser derivaciones neutras (`R = G = B`) de `#222222` según los tokens definidos.
- **FR-003**: El naranja `#ff6c37` MUST ser el color de contraste principal para botón primario, tab activo, selección, foco, enlaces y acentos de marca.
- **FR-004**: Los únicos colores fuera de la escala neutra y del naranja MUST ser los semánticos (`--green`, `--yellow`, `--red`, `--blue`) y solo pueden usarse en estados, mensajes y badges de método HTTP.
- **FR-005**: Todos los colores MUST estar definidos como tokens en `:root` y usarse con `var(--...)`; MUST NOT quedar colores sueltos en reglas de componentes.
- **FR-006**: El texto y los elementos interactivos MUST cumplir contraste mínimo 4,5:1 para texto normal y 3:1 para bordes de foco e indicadores no textuales.
- **FR-007**: La interfaz MUST usar Montserrat como fuente principal, con pesos 400, 500, 600, 700 y 800, respaldo `'Segoe UI', system-ui, sans-serif` y `font-display: swap`.
- **FR-008**: Montserrat MUST servirse desde la propia app (`/fonts/`), sin peticiones a dominios externos, con archivo `.woff2` y licencia OFL versionados y empaquetados en el instalador.
- **FR-009**: Los campos y bloques de código, URL, JSON, headers y respuesta MUST mantener la fuente monoespaciada.
- **FR-010**: La ventana principal de escritorio MUST mostrar las cuatro esquinas redondeadas de 12 px cuando está restaurada o ajustada y sin ocupar toda la pantalla, con las esquinas transparentes y un borde interior de 1 px.
- **FR-011**: La ventana MUST quitar el redondeo y el borde de ventana cuando está maximizada o a pantalla completa, y MUST recuperarlos al restaurarse, reaccionando también a cambios externos (doble clic, `Win+flechas`).
- **FR-012**: El redondeo MUST NOT romper el redimensionado de la ventana, el tamaño mínimo (980 × 640), el arrastre de la barra ni recortar controles dentro de la ventana.
- **FR-013**: La web en navegador MUST NOT mostrar radio ni borde de ventana; los diálogos mantienen 12 px de radio y el resto de radios existentes no cambia.
- **FR-014**: La ventana inactiva MUST atenuar el borde igual que la barra inactiva de la spec 003, sin mostrar fondos claros en las esquinas.
- **FR-015**: El cambio de paleta, fuente y ventana no MUST alterar la funcionalidad, los textos, los estados ni la disposición de las vistas, salvo los radios y colores definidos.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- Sin tipos nuevos de dominio. Se amplía de forma aditiva `DesktopWindowState` (spec 003) con `fullscreen: boolean`, para que la web sepa cuándo no aplicar redondeo.

#### Palette (`apps/web/src/styles.css`, `:root`)

| Token | Valor | Uso |
| ----- | ----- | --- |
| `--bg` | `#222222` | Fondo base de la aplicación |
| `--input` | `#1c1c1c` | Fondo de campos, chips y bloques de código |
| `--panel` | `#282828` | Sidebar, barra superior, tarjetas y diálogos |
| `--panel-strong` | `#303030` | Hover, control activo, botón secundario |
| `--border` | `#383838` | Bordes normales y separadores |
| `--border-strong` | `#484848` | Bordes de foco de contenedor, ventana restaurada y scrollbar |
| `--text` | `#f2f2f2` | Texto principal |
| `--text-soft` | `#c8c8c8` | Texto secundario sobre superficies |
| `--muted` | `#9a9a9a` | Etiquetas, textos atenuados y metadatos |
| `--placeholder` | `#6e6e6e` | Placeholders |
| `--accent` | `#ff6c37` | Contraste: primario, tab activo, selección, foco |
| `--accent-hover` | `#ff8357` | Hover del primario |
| `--accent-soft` | `rgba(255, 108, 55, 0.14)` | Fondo de selección y resaltados |
| `--on-accent` | `#1b0d05` | Texto sobre naranja |
| `--green` | `#3fb950` | Éxito, GET (semántico) |
| `--yellow` | `#d8a12a` | Aviso, POST (semántico) |
| `--red` | `#f85149` | Error, DELETE (semántico) |
| `--blue` | `#5b8cff` | Información, PUT/PATCH (semántico) |
| `--red-soft`, `--green-soft`, `--yellow-soft`, `--blue-soft` | `rgba(<semántico>, 0.12–0.15)` | Fondos de avisos y badges |
| `--radius-window` | `12px` | Radio de la ventana de escritorio restaurada |
| `--radius-lg` | `12px` | Diálogos |
| `--radius-md` | `10px` | Tarjetas y paneles |
| `--radius-sm` | `6px` | Botones, campos y filas |

- Sustituciones obligatorias de colores sueltos: `#1b0d05`/`#1a0c05` → `--on-accent`; `#ff7f4f` → `--accent-hover`; `#5f6773` → `--placeholder`; `#6b7482` → `--placeholder`; `#c8d0dc`/`#b6c0cd` → `--text-soft`; `#ffb4b0`/`#9be3b8` → tints semánticos de texto definidos junto a los tokens; foco de `input:focus`, `.kv-add` y `.header-key` → `--accent`.
- Regla de derivación: los tokens oscuros de superficie, borde y texto neutro tienen `R = G = B`; cualquier tono nuevo debe salir de la escala de `#222222` (pasos de 6 a 14 en cada canal) o del naranja `#ff6c37`.

#### Typography (`apps/web`)

- Archivos: `apps/web/public/fonts/Montserrat-Variable.woff2` (pesos 400–800, subconjunto latin con `ñ` y signos de español) y `apps/web/public/fonts/Montserrat-OFL.txt` (licencia SIL Open Font License).
- `@font-face`: `font-family: 'Montserrat'`, `font-weight: 400 800`, `font-style: normal`, `font-display: swap`, `src: url('/fonts/Montserrat-Variable.woff2') format('woff2')` (se admite también un archivo estático por peso si el tamaño total no supera 400 KB).
- `body`: `font-family: 'Montserrat', 'Segoe UI', system-ui, -apple-system, sans-serif`.
- `--mono` no cambia y se aplica igual que hoy a `input` de URL, `textarea`, `.body-textarea`, `.response-body`, `.headers-table`, `.kv-row input[type='text']`, `.tech-chip`, `.projects-path`, `.endpoint-file`, `.endpoint-path`, `.folder-current` y `.response-url`.
- `index.html`: `<link rel="preload" href="/fonts/Montserrat-Variable.woff2" as="font" type="font/woff2" crossorigin />`.
- Sin peticiones a `fonts.googleapis.com`, `fonts.gstatic.com` ni otros dominios.

#### Desktop (`apps/desktop`)

- La ventana principal (spec 003, `frame: false`) MUST permitir pintar las esquinas redondeadas y mostrar el escritorio en las esquinas: ventana sin fondo opaco en las esquinas (`transparent: true` con `backgroundColor: '#00000000'` o mecanismo nativo equivalente) y CSS en la raíz de la web:
  - `.app[data-window-state='restored'] { border-radius: var(--radius-window); border: 1px solid var(--border-strong); overflow: hidden; }` con `html`/`body` transparentes cuando corre en escritorio.
  - `.app[data-window-state='maximized']` y `[data-window-state='fullscreen']`: `border-radius: 0; border: none;`.
- El proceso principal MUST emitir `fullscreen` junto a `maximized` y `focused` en `window:state-changed` (spec 003) y escuchar `maximize`, `unmaximize`, `enter-full-screen`, `leave-full-screen`, `focus` y `blur`.
- La web MUST aplicar `data-window-state` en el elemento `.app` solo cuando `window.httpmotionDesktop` existe; en navegador no se añade el atributo ni se aplica radio de ventana.
- Se mantienen `resizable: true`, `minWidth: 980`, `minHeight: 640`, `contextIsolation: true`, `sandbox: true` y la zona de arrastre de la spec 003. El plan debe verificar que la solución elegida para redondear conserva el redimensionado en Windows 10 y 11.
- No se añaden dependencias nuevas en `apps/desktop` ni en `apps/web`.

#### HTTP (`apps/api`)

- Sin cambios en endpoints ni en el API. El API sigue sirviendo `fonts/**` desde la web compilada como archivo estático (`/fonts/Montserrat-Variable.woff2` → `200`, tipo `font/woff2`).
- `store.json` y `ai-config.json` no cambian.

#### UI (`apps/web`)

- **Screens**: todas las vistas existentes (Proyectos, Editor, IA, diálogos, barra superior y barra lateral) adoptan los tokens; no cambia la estructura visual ni la disposición.
- **States**: `loading`, `empty`, `error`, `success` y `disabled` conservan sus componentes y textos; solo cambian colores y fuente. Los estados de ventana son `restored`, `maximized`, `fullscreen`, `inactive` (borde atenuado) y `browser` (sin radio de ventana).
- **Accessibility**: foco visible con `outline: 2px solid var(--accent)` y `outline-offset: 2px` en todos los controles interactivos; relación de contraste mínima 4,5:1 para texto y 3:1 para indicadores; el foco no se elimina con `outline: none` sin sustituto.
- **Copy (es)**: sin cambios; esta feature no modifica textos.
- **Estilo**: scrollbars oscuras con pulgar `--border-strong` sobre `--input`; `::selection` con `--accent-soft` y `--text`; sin sombras ni brillos de colores fuera de la paleta.

#### Persistence (`apps/api/data/store.json`)

- Sin cambios. No se guarda ninguna preferencia de tema, fuente o tamaño de ventana.

### Key Entities *(include if feature involves data)*

- **Token de color**: valor único definido en `:root` que representa un rol de la paleta (fondo, superficie, borde, texto, contraste, semántico).
- **Escala neutra**: derivaciones grises de `#222222` con `R = G = B` usadas para superficies, bordes y textos.
- **Estado de ventana**: `restored`, `maximized`, `fullscreen` e inactiva; decide si la ventana de escritorio muestra radio y borde.
- **Fuente local**: archivo woff2 de Montserrat y su licencia, servidos desde `/fonts/` sin red externa.

### Non-Goals *(mandatory)*

- Tema claro, selector de temas o preferencias de color del usuario.
- Cambiar la disposición, los tamaños de letra, los espaciados ni la jerarquía tipográfica actual.
- Sustituir la fuente monoespaciada del código y de las respuestas.
- Animaciones de ventana, sombras complejas, desenfoque (blur) o transparencia dentro de la interfaz.
- Redondeo en macOS o Linux; el objetivo de escritorio sigue siendo Windows.
- Redondeo de la ventana de reporte de la spec 002.
- Cambiar iconos, ilustraciones o el icono de la app (spec 004).
- Añadir una librería de estilos, de fuentes o de temas.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de las vistas tiene fondo `#222222` y ningún fondo oscuro usa valores de la paleta anterior.
- **SC-002**: El 100 % de los tokens oscuros de superficie, borde y texto neutro cumple `R = G = B`, y ningún color decorativo fuera del naranja y los semánticos aparece en la UI.
- **SC-003**: Todas las combinaciones de texto normal y atenuado sobre fondos de la paleta alcanzan al menos 4,5:1 de contraste.
- **SC-004**: El 100 % de los textos de interfaz usa Montserrat servida desde `/fonts/`, con 0 peticiones a dominios de fuentes externos, y la app funciona sin conexión con la fuente cargada.
- **SC-005**: En escritorio, la ventana restaurada muestra esquinas de 12 px y la maximizada o a pantalla completa muestra esquinas rectas, en el 100 % de los cambios de estado probados (botón, doble clic, `Win+flechas`).
- **SC-006**: El redimensionado, el tamaño mínimo 980 × 640, el arrastre de la barra y los flujos existentes siguen funcionando; `rush build`, `rush test` y `rush lint` en verde sin dependencias nuevas.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] fondo 222222 en todas las vistas` |
| FR-002 | AC-002 | `[AC-002] grises derivados de 222222` |
| FR-003 | AC-003 | `[AC-003] naranja como contraste` |
| FR-004 | AC-006 | `[AC-006] colores semanticos acotados` |
| FR-005 | AC-004 | `[AC-004] colores solo como tokens` |
| FR-006 | AC-005 | `[AC-005] contraste minimo` |
| FR-007 | AC-007, AC-010 | `[AC-007] usa Montserrat en la interfaz` |
| FR-008 | AC-009, AC-011 | `[AC-009] fuente local con licencia` |
| FR-009 | AC-008 | `[AC-008] codigo en monoespaciada` |
| FR-010 | AC-012 | `[AC-012] esquinas redondeadas restaurada` |
| FR-011 | AC-013 | `[AC-013] sin redondeo maximizada` |
| FR-012 | AC-014 | `[AC-014] redimensionar con esquinas` |
| FR-013 | AC-015 | `[AC-015] sin radio de ventana en navegador` |
| FR-014 | AC-016 | `[AC-016] borde atenuado inactiva` |
| FR-015 | AC-005, AC-010 | `[AC-010] layout sin recortes` |

## Assumptions

- La paleta reemplaza los tokens actuales de `styles.css`; no hay otros archivos de estilo en la web. Los colores semánticos verdes, amarillos, rojos y azules se mantienen porque comunican estado y método HTTP, aunque el naranja es el único color de marca y contraste.
- Montserrat se descarga una vez durante la implementación desde una fuente oficial y se versiona como `woff2` en `apps/web/public/fonts/` junto a su licencia OFL; el build y la app final no acceden a internet para cargarla.
- El redondeo controlado de ventana depende de la barra propia sin marco de la spec 003; si la 003 no está implementada, Windows decide las esquinas del marco nativo y esta feature solo cambia colores y fuente.
- El plan de implementación debe elegir y verificar el mecanismo de ventana redondeada en Electron (ventana transparente redimensionable o API nativa de Windows para esquinas) que cumpla el resultado visible sin perder el redimensionado en Windows 10 y 11.
- Los diálogos y paneles interiores no cambian su estructura; solo adoptan los tokens de color, la fuente y el radio de 12 px en los diálogos.
- La ventana redondeada solo aplica a la ventana principal; la futura ventana de reporte de la spec 002 se considerará aparte.
- El tamaño de la fuente Montserrat incluida no debe superar 400 KB para no engordar de forma apreciable el instalador.
