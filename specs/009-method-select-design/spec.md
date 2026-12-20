# Feature Specification: Selector de método HTTP con un color por método

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Mejorar el diseño del select de método HTTP: cada método con un color diferenciador."

**Reference**: La imagen adjunta muestra el selector actual: un `<select>` nativo que pinta todos los
métodos de verde y usa la selección azul clara del sistema operativo, sin diferenciar el método
activo ni las opciones.

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Selector propio con un color por método (Priority: P1)

Como persona que prepara requests en el editor, quiero que el selector de método HTTP tenga un
aspecto integrado con el tema oscuro y que cada método (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`,
`HEAD` y `OPTIONS`) tenga un color propio y distinguible, para reconocerlo de un vistazo sin
depender del menú nativo del sistema operativo.

**Why this priority**: Es el objetivo central del pedido. El `<select>` nativo no permite pintar
cada opción de forma fiable y en Windows muestra un resaltado azul claro ajeno a la paleta.

**Independent Test**: Se puede probar abriendo el editor, desplegando el selector y comprobando
que el botón y las siete opciones muestran su color de la tabla de contrato, que el menú usa las
superficies oscuras de la app y que al elegir un método el botón muestra su nombre y color.

**Acceptance Scenarios**:

1. **AC-001** — **Given** el editor con una request, **When** se muestra la barra de la request, **Then** el método se elige con un control propio tipo combobox en lugar de un `<select>` nativo; el botón muestra el método actual en monoespaciada y en negrita, con un chevrón, y mantiene el nombre accesible `Método HTTP`.
2. **AC-002** — **Given** el selector desplegado, **When** se revisan el botón y las siete opciones, **Then** cada método usa su color diferenciador de la tabla de contrato: `GET` verde, `POST` amarillo, `PUT` azul, `PATCH` naranja, `DELETE` rojo, `HEAD` gris claro y `OPTIONS` gris medio; las opciones muestran además un punto del mismo color y el método seleccionado muestra `✓`.
3. **AC-003** — **Given** el selector abierto, **When** se inspecciona el menú, **Then** el menú aparece debajo del botón con fondo `--input`, borde `--border-strong`, radio `--radius-sm` y sombra `--shadow`; la opción activa o bajo el ratón usa fondo `--bg` y una barra interior izquierda de 2 px del color del método; no aparece el resaltado azul nativo del sistema operativo.
4. **AC-004** — **Given** `apps/web/src/styles.css`, **When** se revisan los colores del selector y de los badges de método, **Then** todos usan los tokens existentes de la spec 007 (`--green`, `--yellow`, `--blue`, `--accent`, `--red`, `--text-soft`, `--muted` y sus fondos suaves); no se añaden tonos nuevos ni colores hexadecimales o `rgba()` sueltos en reglas de componentes.
5. **AC-005** — **Given** el botón y el menú del selector, **When** se mide el contraste, **Then** el texto de cada método alcanza al menos 4,5:1 sobre `--input` y sobre `--bg` en la opción activa o seleccionada, el foco visible usa `outline: 2px solid var(--accent)` con contraste mínimo 3:1, y el estado seleccionado no depende solo del color porque incluye `✓` y `aria-selected`.

---

### User Story 2 - Usar el selector con teclado, ratón y lector de pantalla (Priority: P2)

Como persona que usa el editor con teclado o lector de pantalla, quiero abrir, recorrer, elegir y
cerrar el menú de métodos sin perder el foco ni cambiar el método por accidente, para que el
selector propio sea tan usable como el control nativo.

**Why this priority**: Sustituir un control nativo por uno propio solo es aceptable si conserva
la operación con teclado, el foco visible y los nombres accesibles.

**Independent Test**: Se puede probar recorriendo el selector solo con teclado y con lector de
pantalla: abrir con Enter, bajar con flechas, elegir con Enter, cerrar con Escape sin cambiar el
método y comprobar que el foco vuelve al botón.

**Acceptance Scenarios**:

1. **AC-006** — **Given** el foco en el botón del método, **When** se pulsa `Enter`, `Espacio` o `Flecha abajo`, **Then** el menú se abre y la opción activa es el método actual; con `Flecha arriba`/`Flecha abajo`, `Inicio` y `Fin` se mueve la opción activa sin cambiar el método; con `Enter` o `Espacio` se selecciona la opción activa, se actualiza el método y se cierra el menú; con `Escape` o `Tab` se cierra sin cambiar el método y el foco vuelve al botón.
2. **AC-007** — **Given** el selector cerrado o abierto, **When** se usa el ratón, **Then** un clic en el botón abre el menú, un clic en una opción la selecciona y cierra el menú, un clic fuera del selector lo cierra sin cambiar el método y un clic en el botón con el menú abierto lo cierra sin cambiar el método.
3. **AC-008** — **Given** el selector en cualquier estado, **When** se inspecciona con un lector de pantalla, **Then** el botón tiene rol `combobox`, nombre accesible `Método HTTP`, `aria-haspopup="listbox"`, `aria-expanded` y `aria-controls`; el menú tiene rol `listbox`; cada opción tiene rol `option`, nombre `GET`/`POST`/`PUT`/`PATCH`/`DELETE`/`HEAD`/`OPTIONS` y `aria-selected`; la opción activa se anuncia con `aria-activedescendant`.

---

### User Story 3 - Coherencia con los badges del resto de la app (Priority: P3)

Como persona que usa HttpMotion, quiero que los badges de método de la barra lateral, de
Proyectos y del historial usen los mismos colores que el selector, para que `PATCH` no sea azul
como `PUT` y `HEAD` no se confunda con `OPTIONS`.

**Why this priority**: Mejora la lectura de métodos en el resto de la app, pero el pedido
principal es el selector; se apoya en la misma tabla de colores.

**Independent Test**: Se puede probar creando o abriendo requests de los siete métodos y
comparando el color de su badge en la barra lateral, en Proyectos y en el historial con el color
del selector.

**Acceptance Scenarios**:

1. **AC-009** — **Given** los badges de método (`MethodBadge`) en la barra lateral, en Proyectos y en el historial, **When** se muestran los siete métodos, **Then** usan la misma tabla de colores y fondos suaves que el selector: `PATCH` usa `--accent`/`--accent-soft` y deja de compartir el azul de `PUT`; `HEAD` y `OPTIONS` usan grises distintos (`--text-soft` y `--muted`) con `--neutral-soft`; un método desconocido conserva el color atenuado `--muted`.

---

### User Story 4 - Mantener el comportamiento y el encaje en la ventana mínima (Priority: P3)

Como persona que usa la app en la ventana mínima de 980 × 640, quiero que el selector ocupe el
mismo espacio que el control actual y que elegir un método siga actualizando la request, sin
romper la disposición, los textos ni las pruebas existentes.

**Why this priority**: El cambio es visual y de interacción; no debe alterar el envío, el
guardado ni el layout ya validado.

**Independent Test**: Se puede probar en la ventana de 980 × 640 desplegando el menú, cambiando
de método y enviando una request; el resto de la barra no se mueve y el menú no queda cortado.

**Acceptance Scenarios**:

1. **AC-010** — **Given** la ventana en 980 × 640 o más ancha, **When** se abre el menú de métodos, **Then** el botón mide 116 px de ancho y la misma altura que el campo de URL, el menú aparece debajo alineado al borde izquierdo del botón con ancho mínimo de 148 px, las siete etiquetas se ven completas, el menú queda por encima del resto de paneles y no desplaza ni recorta la barra de la request.
2. **AC-011** — **Given** una request existente o nueva, **When** se elige otro método con el selector, **Then** el borrador cambia al método elegido y se usa al enviar y al guardar; si el método cambia por cargar un endpoint, una request guardada o el historial, el botón muestra el método nuevo; los textos `Método HTTP`, `Enviar`, `Guardar`, `Params`, `Headers`, `Body` y `Auth` no cambian y el API y `store.json` no se modifican.
3. **AC-012** — **Given** el cambio implementado, **When** se ejecutan `rush build`, `rush test` y `rush lint`, **Then** las tres puertas pasan, existe una prueba `[AC-XXX]` por cada criterio de esta spec en `apps/web/test/`, la prueba existente de `Método HTTP` sigue pasando y no se añadieron dependencias nuevas.

---

## Edge Cases

- El método cambia por fuera (cargar endpoint, request guardada o historial) con el menú abierto: el menú se cierra y el botón refleja el método nuevo.
- Se pulsa el mismo método que ya está elegido: el menú se cierra sin llamar a `onChange` con un valor distinto.
- Se abre el menú con un solo método o con `HTTP_METHODS` en otro orden: las opciones se generan desde `HTTP_METHODS` y navegan con índice circular o acotado sin romperse.
- El foco sale del selector por `Tab` o por un clic fuera: el menú se cierra sin cambiar el método y no queda ninguna opción activa visible.
- Se pulsa `Escape` con el menú cerrado: no pasa nada y el foco sigue en el botón.
- Se cambia el tamaño de la ventana con el menú abierto: el menú sigue anclado al botón y no se sale de la ventana por la derecha ni por abajo en el tamaño mínimo.
- El usuario tiene foco visible con teclado: el botón y la opción activa muestran un foco naranja claro, distinto del fondo.
- El método es `PATCH` o `DELETE`: sus colores semánticos se ven solo como método; no se confunden con errores ni con el botón primario porque el menú está desplegado aparte.
- Un método desconocido en un badge o dato antiguo muestra el estilo atenuado `--muted`/`--neutral-soft`, sin romper la interfaz.
- Lectura con lector de pantalla: el nombre accesible del botón sigue siendo `Método HTTP` y no se lee dos veces el chevrón ni el punto decorativo (`aria-hidden`).
- La app está en el navegador o en Electron: el selector se ve y funciona igual en ambos, sin depender de menús nativos del sistema operativo.
- Alto contraste y DPI 125 %, 150 % y 200 %: los textos de método y el borde del menú se mantienen legibles y alineados con el botón.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El editor MUST sustituir el `<select>` nativo de método por un control propio tipo combobox en `apps/web/src/components/RequestBuilder.tsx`, manteniendo el valor del borrador, el cambio de método y el nombre accesible `Método HTTP`.
- **FR-002**: Cada uno de los siete métodos de `HTTP_METHODS` MUST tener un color diferenciador según la tabla de contrato, visible en el botón y en cada opción del menú.
- **FR-003**: El menú desplegable MUST usar el lenguaje visual oscuro de la app (superficie, borde, radio, sombra, opción activa/seleccionada y barra de color) y MUST NOT depender del estilo del menú nativo del sistema operativo.
- **FR-004**: Todos los colores del selector y de los badges de método MUST salir de los tokens de la spec 007; NO MUST añadirse tonos nuevos ni valores hexadecimales o `rgba()` sueltos fuera de `:root`.
- **FR-005**: El texto de cada método MUST alcanzar al menos 4,5:1 de contraste sobre `--input` y sobre `--bg` en la opción activa o seleccionada; el foco visible MUST alcanzar al menos 3:1 y el estado seleccionado MUST indicarse también con `✓` y `aria-selected`, no solo con color.
- **FR-006**: El selector MUST ser operable solo con teclado: abrir, mover la opción activa, seleccionar, cerrar sin cambiar y devolver el foco al botón.
- **FR-007**: El selector MUST funcionar con ratón: abrir, seleccionar, cerrar al pulsar fuera y cerrar al pulsar el botón abierto, sin cambiar el método al cerrar.
- **FR-008**: El selector MUST exponer los roles y atributos ARIA de combobox, listbox y option, con `aria-label="Método HTTP"`, `aria-haspopup`, `aria-expanded`, `aria-controls`, `aria-selected` y `aria-activedescendant`.
- **FR-009**: Los badges de método (`MethodBadge`) MUST usar la misma tabla de colores por método que el selector, diferenciando `PATCH` de `PUT` y `HEAD` de `OPTIONS`.
- **FR-010**: El selector MUST encajar en la barra de la request en la ventana mínima de 980 × 640, con las siete etiquetas completas y el menú por encima del contenido sin desplazar la disposición.
- **FR-011**: Elegir un método MUST seguir actualizando el borrador para enviar y guardar, y los cambios externos de método MUST reflejarse en el botón; los textos existentes, el API y `store.json` MUST NOT cambiar.
- **FR-012**: El cambio MUST venir acompañado de pruebas automatizadas en `apps/web/test/` con nombres `[AC-XXX] ...`; los tests existentes que buscan `Método HTTP` MUST seguir pasando y NO MUST añadirse dependencias nuevas.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- Sin cambios de tipos ni de lógica. `HttpMethod` y `HTTP_METHODS` siguen siendo la fuente única
  del orden y de los siete métodos; el selector recorre `HTTP_METHODS`.
- No se añaden tokens de color ni funciones al paquete compartido.

#### UI (`apps/web`)

- Componente nuevo `MethodSelect` en `apps/web/src/components/MethodSelect.tsx` con props:

| Prop | Tipo | Descripción |
| ---- | ---- | ----------- |
| `value` | `HttpMethod` | Método seleccionado actualmente |
| `onChange` | `(method: HttpMethod) => void` | Se llama solo cuando cambia el método |

- `RequestBuilder` reemplaza el `<select className="method-select">` por
  `<MethodSelect value={draft.method} onChange={(method) => onChange({ method })} />` y mantiene
  el resto de la barra igual.
- Estructura del control:
  - Botón disparador `<button type="button" role="combobox" aria-label="Método HTTP" aria-haspopup="listbox" aria-expanded={open} aria-controls="method-listbox" aria-activedescendant={open ? optionId : undefined} className="method-trigger" data-method={value}>`: texto del método, chevrón `aria-hidden="true"`.
  - Menú `<div role="listbox" id="method-listbox" aria-label="Método HTTP" className="method-menu">` con una opción por método: `<div role="option" id="method-option-GET" aria-selected={method === value} data-method={method} className="method-option">` con punto de color `aria-hidden="true"`, etiqueta del método y `✓` `aria-hidden="true"` solo en la opción seleccionada. La opción activa por teclado o ratón se marca con `data-active="true"`.
- Teclado (en el botón y en el menú, según corresponda): `Enter`/`Espacio`/`Flecha abajo` abre; `Flecha arriba`/`Flecha abajo` mueve la opción activa; `Inicio`/`Fin` salta a los extremos; `Enter`/`Espacio` elige y cierra; `Escape`/`Tab` cierra sin elegir y devuelve el foco al botón. `Tab` deja que el foco siga el orden natural después de cerrar.
- Ratón: `click` en el botón alterna el menú; `mousedown`/`click` en una opción selecciona y cierra; `pointerdown` fuera del componente cierra sin cambiar; clic en el botón abierto cierra sin cambiar. Al abrir, la opción activa inicial es la seleccionada.
- `MethodBadge` en `apps/web/src/components/Sidebar.tsx` conserva `className="badge" data-method={method}`; solo cambian los estilos por `data-method`.

#### Palette (`apps/web/src/styles.css`, `:root` sin tokens nuevos)

| Método | Color de texto | Fondo suave | Hex del texto |
| ------ | -------------- | ----------- | ------------- |
| `GET` | `--green` | `--green-soft` | `#3fb950` |
| `POST` | `--yellow` | `--yellow-soft` | `#d8a12a` |
| `PUT` | `--blue` | `--blue-soft` | `#5b8cff` |
| `PATCH` | `--accent` | `--accent-soft` | `#ff6c37` |
| `DELETE` | `--red` | `--red-soft` | `#f85149` |
| `HEAD` | `--text-soft` | `--neutral-soft` | `#c8c8c8` |
| `OPTIONS` | `--muted` | `--neutral-soft` | `#9a9a9a` |

- Selector de atributos CSS para aplicar el color:
  `.method-trigger[data-method='GET'], .method-option[data-method='GET'] { color: var(--green); }`
  y equivalente para los siete métodos; `.method-dot` usa `background: currentColor`.
- `MethodBadge` replica la misma tabla: `.badge[data-method='GET'] { color: var(--green); background: var(--green-soft); }`, con `PATCH` en `--accent`/`--accent-soft`, `HEAD` en `--text-soft`/`--neutral-soft`, `OPTIONS` en `--muted`/`--neutral-soft`, `PUT` en `--blue`/`--blue-soft`, y un selector para `data-method` desconocido con `--muted`/`--neutral-soft`.
- Estilos del selector:
  - `.method-select { position: relative; width: 116px; flex: none; }`
  - `.method-trigger { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 7px 10px; background: var(--input); border: 1px solid var(--border); border-radius: var(--radius-sm); font-family: var(--mono); font-size: 13px; font-weight: 700; cursor: pointer; }`; hover `border-color: var(--border-strong)`; foco visible `outline: 2px solid var(--accent); outline-offset: 2px`.
  - `.method-menu { position: absolute; top: calc(100% + 4px); left: 0; z-index: 30; min-width: 148px; padding: 4px; background: var(--input); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); box-shadow: 0 12px 32px var(--shadow); }`
  - `.method-option { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border-radius: 5px; font-family: var(--mono); font-size: 12.5px; font-weight: 700; cursor: pointer; white-space: nowrap; }`; opción activa o seleccionada con `background: var(--bg)` y `box-shadow: inset 2px 0 0 currentColor`; el `✓` va a la derecha con `margin-left: auto`.
  - `.method-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex: none; }`; el chevrón y el punto son `aria-hidden="true"`.
  - Sin usar `outline: none` sin sustituto de foco; sin animaciones ni sombras de colores fuera de la paleta.
- Se elimina la regla actual `.method-select { ... color: var(--green); }` del `<select>` nativo; el ancho y la altura del disparador coinciden con el campo de URL (padding y borde de 1 px).

#### HTTP (`apps/api`) y Persistence (`apps/api/data/store.json`)

- Sin cambios en endpoints, proxy, `store.json` ni `ai-config.json`.
- El método elegido se sigue enviando en `POST /api/proxy` y guardando en colecciones como hoy.

#### Desktop (`apps/desktop`)

- Sin cambios en `main.cjs`, `preload.cjs` ni instaladores. El menú propio se renderiza dentro
  de la ventana web, debajo del botón, y no usa menús nativos de Electron.

### Accessibility

- El botón disparador tiene nombre accesible `Método HTTP` (se conserva el test existente
  `getByLabelText('Método HTTP')`).
- El menú expone `role="listbox"` y cada opción `role="option"` con `aria-selected`; la opción
  activa se referencia con `aria-activedescendant` desde el botón `combobox`.
- Los elementos decorativos (chevron, punto, `✓`) llevan `aria-hidden="true"` para no duplicar
  la lectura.
- El foco visible del botón y de la opción activa usa el token `--accent` con contraste mínimo
  3:1; el foco nunca se elimina con `outline: none` sin sustituto.
- El estado seleccionado se comunica con `✓`, `aria-selected` y la barra interior del color,
  no solo con el color del texto.

### Key Entities *(include if feature involves data)*

- **Método HTTP**: valor de `HttpMethod` (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`,
  `OPTIONS`); orden y etiqueta salen de `HTTP_METHODS`.
- **Color de método**: par `{ color, fondo suave }` de tokens de la spec 007 asociado a cada
  método en el contrato de paleta; se usa en el selector y en `MethodBadge`.
- **Opción activa**: opción resaltada por teclado o ratón antes de seleccionarla; no cambia el
  método hasta que se elige.
- **Estado del menú**: cerrado u abierto; al cerrarse sin elegir no se llama a `onChange`.

### Non-Goals *(mandatory)*

- Añadir, quitar o reordenar métodos HTTP; `HTTP_METHODS` no cambia.
- Cambiar la lógica de envío, el proxy, el API o el formato de `store.json`.
- Añadir tonos nuevos fuera de los tokens de la spec 007, un tema claro o un selector de temas.
- Rediseñar otros `<select>` de la app (por ejemplo, la colección del diálogo `Guardar request`).
- Cambiar textos, tamaños de letra generales, disposición de la barra ni iconos de método.
- Usar una librería de componentes, de menús o de estilos; se mantiene React y CSS propios.
- Añadir animaciones complejas, sonidos o menús contextuales fuera del selector.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: El 100 % de los siete métodos muestra un color distinto en el botón y en el menú,
  con la tabla de contrato y sin reutilizar el verde para todos.
- **SC-002**: El 100 % de las combinaciones de color de método sobre `--input` y `--bg` alcanza
  al menos 4,5:1 de contraste, y el foco visible al menos 3:1.
- **SC-003**: El 100 % de las operaciones de teclado y ratón del contrato (abrir, navegar,
  seleccionar, cerrar sin cambiar, clic fuera) funciona sin pérdida de foco ni cambios
  accidentales del método.
- **SC-004**: El selector conserva el nombre accesible `Método HTTP`, el valor del borrador y
  el envío/guardado, y el menú se ve completo en la ventana mínima de 980 × 640.
- **SC-005**: `rush build`, `rush test` y `rush lint` siguen en verde sin dependencias nuevas y
  cada `AC-001` a `AC-012` tiene una prueba con su ID.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001, AC-011 | `[AC-001] reemplaza el select nativo por un combobox` |
| FR-002 | AC-002 | `[AC-002] color diferenciador por metodo` |
| FR-003 | AC-003 | `[AC-003] diseno del menu de metodos` |
| FR-004 | AC-004, AC-009 | `[AC-004] colores solo con tokens de la paleta` |
| FR-005 | AC-005 | `[AC-005] contraste y seleccion no solo por color` |
| FR-006 | AC-006 | `[AC-006] teclado abre navega selecciona y cierra` |
| FR-007 | AC-007 | `[AC-007] raton selecciona y clic fuera cierra` |
| FR-008 | AC-008 | `[AC-008] roles y nombres accesibles` |
| FR-009 | AC-009 | `[AC-009] badges con el mismo color por metodo` |
| FR-010 | AC-010 | `[AC-010] encaja en la ventana minima` |
| FR-011 | AC-011 | `[AC-011] conserva la seleccion y los textos` |
| FR-012 | AC-012 | `[AC-012] pruebas y dependencias sin cambios` |

## Assumptions

- La paleta de la spec 007 está implementada; sus tokens `--green`, `--yellow`, `--blue`,
  `--accent`, `--red`, `--text-soft`, `--muted`, `--input`, `--bg`, `--border`,
  `--border-strong`, `--panel`, `--panel-strong`, `--shadow`, `--radius-sm` y los fondos
  suaves (`--green-soft`, `--yellow-soft`, `--blue-soft`, `--accent-soft`, `--red-soft`,
  `--neutral-soft`) ya existen y no se modifican.
- La asignación de color por método es: `GET` verde, `POST` amarillo, `PUT` azul, `PATCH`
  naranja, `DELETE` rojo, `HEAD` gris claro y `OPTIONS` gris medio; se acepta que `HEAD` y
  `OPTIONS` sean dos grises distintos porque la paleta solo admite cuatro tonos semánticos más
  el naranja.
- `PATCH` usa el naranja de contraste porque antes compartía el azul de `PUT`; al estar dentro
  del menú desplegado no compite con el botón primario `Enviar`.
- El selector propio se implementa con React y CSS del proyecto, sin añadir dependencias; las
  pruebas se escriben con Testing Library y Vitest en `apps/web/test/method-select.test.tsx`.
- El comportamiento de envío, guardado y carga del método no cambia; solo cambia la forma de
  elegirlo y de pintarlo.
- Las pruebas existentes que buscan `Método HTTP` (por ejemplo
  `apps/web/test/minimal-copy.test.tsx`) se mantienen sin cambios de nombre accesible.
