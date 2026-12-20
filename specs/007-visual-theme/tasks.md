# Tasks: Paleta oscura, tipografía Montserrat y ventana redondeada

**Spec**: [`spec.md`](spec.md)

**Checklist**: [`checklists/requirements.md`](checklists/requirements.md)

**Estado**: Implementada (`rush build`, `rush test` y `rush lint` en verde)

**Tests**: `apps/web/test/visual-theme.test.tsx` (paleta, contraste, tipografía y estados de
ventana), `apps/api/test/theme-assets.test.ts` (fuente local servida por el API, licencia,
empaquetado y opciones de la ventana) y `apps/web/test/title-bar.test.tsx` (actualizado con
`fullscreen`).

## Formato

- `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas.
- `[US1]` a `[US3]` historia a la que pertenece la tarea.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Contratos y tokens (base)

- [x] T001 [P] Ampliar `DesktopWindowState` con `fullscreen: boolean` en
  `packages/shared/src/index.ts`
- [x] T002 [P] Definir la paleta neutra derivada de `#222222`, el naranja de contraste, los
  tonos semánticos, los radios (`--radius-window`, `--radius-lg`, `--radius-md`, `--radius-sm`)
  y las fuentes en `apps/web/src/styles.css`
- [x] T003 [P] Sustituir en `apps/web/src/styles.css` todos los colores sueltos por tokens y
  eliminar los fondos antiguos (`#101317`, `#171b21`, `#1d222a`, `#11151a`)

---

## Phase 2: User Story 1 - Paleta oscura con naranja de contraste (P1) 🎯 MVP

**Goal**: fondo `#222222`, superficies y textos grises neutros, naranja como único contraste
de marca y colores semánticos solo en estados y badges.

**Independent Test**: revisar los tokens en `:root`, el contraste calculado y las reglas de
botón primario, tab activo, selección y foco.

- [x] T004 [US1] Fondo base `#222222` en `body` y `.app` y eliminación de los fondos previos
  en `apps/web/src/styles.css`
- [x] T005 [US1] Escala neutra `R = G = B`: `--input`, `--panel`, `--panel-strong`, `--border`,
  `--border-strong`, `--text`, `--text-soft`, `--muted`, `--placeholder` en
  `apps/web/src/styles.css`
- [x] T006 [US1] Naranja `--accent` / `--accent-hover` / `--accent-soft` / `--on-accent` en
  botón primario, tab activo, request seleccionada, foco de campos y botones, `.kv-add`,
  `.header-key` y marca en `apps/web/src/styles.css`
- [x] T007 [US1] Colores semánticos acotados a estados, errores, avisos y badges de método con
  fondos `--green-soft`, `--yellow-soft`, `--red-soft`, `--blue-soft`, `--neutral-soft` y
  textos `--green-tint` / `--red-tint` en `apps/web/src/styles.css`
- [x] T008 [US1] Selección de texto (`--accent-soft` y `--text`) y barras de desplazamiento
  oscuras (`--border-strong` sobre `--input`) en `apps/web/src/styles.css`
- [x] T009 [P] [US1] Pruebas `[AC-001]` a `[AC-006]` en `apps/web/test/visual-theme.test.tsx`

---

## Phase 3: User Story 2 - Tipografía Montserrat servida en local (P2)

**Goal**: Montserrat variable (400–800) servida desde `/fonts/` con su licencia OFL, sin
peticiones externas, manteniendo la monoespaciada para código y URLs.

**Independent Test**: comprobar `@font-face`, el preload en `index.html`, la respuesta del API
para `/fonts/Montserrat-Variable.woff2` y que el instalador copia `web/**/*`.

- [x] T010 [P] [US2] Añadir `apps/web/public/fonts/Montserrat-Variable.woff2` (37 956 bytes,
  subconjunto latin variable) y `apps/web/public/fonts/Montserrat-OFL.txt` desde la fuente
  oficial de Google Fonts / Fontsource
- [x] T011 [US2] `@font-face` con `font-display: swap`, `font-weight: 400 800` y
  `url('/fonts/Montserrat-Variable.woff2')`; `body` con
  `'Montserrat', 'Segoe UI', system-ui, -apple-system, sans-serif`; pesos 400, 500, 600, 700 y
  800 diferenciados; `white-space: nowrap` en botones, tabs y navegación en
  `apps/web/src/styles.css`
- [x] T012 [US2] Preload de la fuente y ausencia de enlaces externos en `apps/web/index.html`
- [x] T013 [US2] Mantener `--mono` y su aplicación en URL, textareas, respuesta, headers,
  claves/valores, chips, rutas de proyecto, endpoints y carpeta actual en
  `apps/web/src/styles.css`
- [x] T014 [P] [US2] Verificar en `apps/desktop/scripts/prepare.mjs` que la fuente y la licencia
  están en la web compilada antes de empaquetar (el instalador ya incluye `web/**/*`)
- [x] T015 [P] [US2] Pruebas `[AC-007]` a `[AC-010]` en `apps/web/test/visual-theme.test.tsx` y
  `[AC-009]`, `[AC-011]` en `apps/api/test/theme-assets.test.ts`

---

## Phase 4: User Story 3 - Ventana redondeada en escritorio (P3)

**Goal**: esquinas redondeadas de 12 px con borde interior en ventana restaurada, sin
redondeo maximizada o a pantalla completa, sin romper el redimensionado.

**Independent Test**: abrir Electron en desarrollo, ver las esquinas redondeadas con el
escritorio en las esquinas y comprobar las transiciones de estado con el puente simulado.

- [x] T016 [US3] Ventana transparente (`transparent: true`, `backgroundColor: '#00000000'`),
  `frame: false`, `resizable: true`, `minWidth: 980`, `minHeight: 640` en
  `apps/desktop/main.cjs`
- [x] T017 [US3] Emitir `fullscreen: win.isFullScreen()` y escuchar `maximize`, `unmaximize`,
  `enter-full-screen`, `leave-full-screen`, `focus` y `blur` en `apps/desktop/main.cjs`
- [x] T018 [US3] Validar `fullscreen` booleano en `apps/desktop/preload.cjs`
- [x] T019 [US3] Aplicar `data-window-state` (`restored`, `maximized`, `fullscreen`) y
  `data-focused` en `.app` solo con `window.httpmotionDesktop` en `apps/web/src/App.tsx`; la
  barra informa del estado con `onWindowStateChange` en `apps/web/src/components/TitleBar.tsx`
- [x] T020 [US3] Clase `desktop-host` en `html` para fondo transparente en escritorio
  (`apps/web/src/main.tsx`); estilos de `.app[data-window-state=...]`, borde atenuado inactivo y
  recorte `overflow: hidden` en `apps/web/src/styles.css`
- [x] T021 [P] [US3] Pruebas `[AC-012]`, `[AC-013]`, `[AC-015]` y `[AC-016]` en
  `apps/web/test/visual-theme.test.tsx`; `[AC-012]`, `[AC-013]` y `[AC-014]` (opciones de
  ventana) en `apps/api/test/theme-assets.test.ts`; `title-bar.test.tsx` actualizado con
  `fullscreen`
- [x] T022 [US3] Habilitar `css: true` en Vitest para poder importar `styles.css?raw` en las
  pruebas (`apps/web/vite.config.ts`)
- [x] T023 [US3] Revisión visual en Windows 10: Electron en desarrollo muestra la ventana
  restaurada con esquinas redondeadas, borde interior y fondo `#222222` con Montserrat

---

## Phase 5: Polish y verificación

- [x] T024 Ejecutar `rush build`, `rush test` y `rush lint` en verde
- [x] T025 Verificar que el API sirve `/fonts/Montserrat-Variable.woff2` con `200` y
  `font/woff2` (`apps/api/test/theme-assets.test.ts`)
- [x] T026 Regenerar `updates/` con `rushx pack-update` y validar con `rushx verify-update`
  para que la actualización publicada incluya el tema nuevo
- [x] T027 Marcar `specs/007-visual-theme/spec.md` con estado `Implemented`

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba | Verificación manual |
| -- | --------- | -------- | ------ | ------------------- |
| AC-001 | FR-001 | T004, T009 | `[AC-001] fondo 222222 en todas las vistas` | Electron en desarrollo muestra fondo `#222222` |
| AC-002 | FR-002 | T005, T009 | `[AC-002] grises derivados de 222222` | — |
| AC-003 | FR-003 | T006, T009 | `[AC-003] naranja como contraste` | Tab activo y borde de la barra visibles en Electron |
| AC-004 | FR-005 | T003, T009 | `[AC-004] colores solo como tokens` | — |
| AC-005 | FR-006 | T008, T015 | `[AC-005] contraste minimo` | — |
| AC-006 | FR-004 | T007, T009 | `[AC-006] colores semanticos acotados` | — |
| AC-007 | FR-007 | T011, T015 | `[AC-007] usa Montserrat en la interfaz` | Textos de Electron se ven con Montserrat |
| AC-008 | FR-009 | T013, T015 | `[AC-008] codigo en monoespaciada` | — |
| AC-009 | FR-008 | T010, T012, T015 | `[AC-009] fuente local con licencia` y `[AC-009] el API sirve la fuente local con tipo woff2` | — |
| AC-010 | FR-007, FR-015 | T011, T015 | `[AC-010] layout sin recortes` | No se probó a 980 × 640 con captura |
| AC-011 | FR-008 | T010, T014, T015 | `[AC-011] fuente local con licencia` | — |
| AC-012 | FR-010 | T016, T019, T020, T021, T023 | `[AC-012] esquinas redondeadas restaurada` y `[AC-012] la ventana de escritorio permite esquinas transparentes y redondeadas` | Esquinas redondeadas con el escritorio visible en Windows 10 |
| AC-013 | FR-011 | T017, T018, T019, T021 | `[AC-013] sin redondeo maximizada` y `[AC-013] emite pantalla completa y maximizado al renderer` | El cambio a maximizada no se verificó con captura |
| AC-014 | FR-012 | T016, T021 | `[AC-014] redimensionar con esquinas` | Redimensionado real no probado en esta sesión |
| AC-015 | FR-013 | T019, T020, T021 | `[AC-015] sin radio de ventana en navegador` | — |
| AC-016 | FR-014 | T020, T021 | `[AC-016] borde atenuado inactiva` | — |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-001 | T004 |
| FR-002 | AC-002 | T005 |
| FR-003 | AC-003 | T006 |
| FR-004 | AC-006 | T007 |
| FR-005 | AC-004 | T003 |
| FR-006 | AC-005 | T008 |
| FR-007 | AC-007, AC-010 | T011 |
| FR-008 | AC-009, AC-011 | T010, T012, T014 |
| FR-009 | AC-008 | T013 |
| FR-010 | AC-012 | T016, T019, T020 |
| FR-011 | AC-013 | T017, T018, T019 |
| FR-012 | AC-014 | T016 |
| FR-013 | AC-015 | T019, T020 |
| FR-014 | AC-016 | T020 |
| FR-015 | AC-010 | T011 |

---

## Limitaciones y pendientes

- **Mecanismo de ventana redondeada**: se usó ventana transparente (`transparent: true`,
  `backgroundColor: '#00000000'`, `hasShadow: false`) con `resizable: true`. En Windows 10 la
  ventana restaurada se vio redondeada y con el escritorio visible en las esquinas, pero no se
  probó el redimensionado por los bordes ni la maximización con captura; el cambio de estado se
  cubre con pruebas de unidad sobre `TitleBar`/`App` y la emisión de `fullscreen` en
  `main.cjs`.
- No se probó en Windows 11, ni a DPI 125 %, 150 % y 200 %, ni el ajuste a media pantalla.
- La fuente variable descargada es el subconjunto latin de Fontsource (37 956 bytes); no se
  verificó glifo a glifo que incluya `✓` (si falta, el sistema usa el respaldo).
- El paso visual de maximizar/restaurar con doble clic y `Win+flechas` no se ejecutó en esta
  sesión.
