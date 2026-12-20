# Tasks: Barra de título propia en la app de escritorio

**Spec**: [`spec.md`](spec.md)

**Estado**: Implementada (`rush build`, `rush test` y `rush lint` en verde)

**Tests**: escritos en `apps/web/test/title-bar.test.tsx` con el nombre `[AC-NNN] ...` y un
doble del puente `window.httpmotionDesktop`. El comportamiento real de la ventana sin marco se
verificó a mano en Electron.

## Formato

- `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas.
- `[US1]`, `[US2]`, `[US3]` historia a la que pertenece la tarea.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Setup

- [x] T001 [P] [US1] Definir `DesktopWindowState` y `DesktopBridge` en `packages/shared/src/index.ts`

---

## Phase 2: Foundational (bloquea todas las historias)

- [x] T002 [P] Crear el preload con el puente validado `window.httpmotionDesktop` y los canales
  `window:minimize`, `window:toggle-maximize`, `window:close`, `window:is-maximized` y
  `window:state-changed` en `apps/desktop/preload.cjs`
- [x] T003 [P] [US1] Cambiar la ventana principal a sin marco (`frame: false`), título
  `HttpMotion`, carga de `preload.cjs`, manejadores IPC y eventos `maximize`, `unmaximize`,
  `focus` y `blur` en `apps/desktop/main.cjs`
- [x] T004 [P] [US1] Incluir `preload.cjs` en `build.files` de `apps/desktop/package.json`
- [x] T005 [P] [US2] Crear `getDesktopBridge()` y la declaración de `window.httpmotionDesktop` en
  `apps/web/src/lib/desktop.ts`

---

## Phase 3: User Story 1 - Ventana sin barra nativa y con barra propia (P1) 🎯 MVP

**Goal**: ventana sin marco con barra propia: icono y nombre a la izquierda, tabs a la
izquierda, `+ Nueva request` a la derecha y controles de ventana en escritorio.

**Independent Test**: abrir la app de escritorio y comprobar que no hay barra nativa, que los
controles están en orden y que minimizar, maximizar/restaurar y cerrar funcionan.

### Pruebas

- [x] T006 [P] [US1] Pruebas `[AC-002]` (icono, nombre y orden de controles), `[AC-003]`
  (minimizar, maximizar, restaurar y cerrar), `[AC-004]` (doble clic en zona vacía y no en un
  tab), `[AC-005]` (sin texto descriptivo) y `[AC-006]` (tabs a la izquierda, `+ Nueva request`
  y controles a la derecha) en `apps/web/test/title-bar.test.tsx`

### Implementación

- [x] T007 [US1] Crear `TitleBar` con marca, tabs, `+ Nueva request`, zona de arrastre y doble
  clic para maximizar en `apps/web/src/components/TitleBar.tsx`
- [x] T008 [US1] Montar `TitleBar` en `App.tsx`, eliminar el `<header>` anterior y el texto
  `Cliente HTTP para probar endpoints`, y mover `View` a `TitleBar.tsx` en `apps/web/src/App.tsx`
- [x] T009 [US1] Poner el título de la página en `HttpMotion` en `apps/web/index.html`
- [x] T010 [US1] Estilos de la barra de 44 px, zona de arrastre (`-webkit-app-region`), botones
  de ventana de 44 × 44 px, cierre en rojo al pasar el ratón y foco visible en
  `apps/web/src/styles.css`

**Checkpoint**: barra propia funcionando en escritorio y en navegador (US1 + US2).

---

## Phase 4: User Story 2 - La misma cabecera en el navegador (P2)

**Goal**: en navegador se ve la misma cabecera sin botones de ventana y sin errores si el
puente falta o falla.

**Independent Test**: abrir la web sin `window.httpmotionDesktop` y comprobar que no hay
controles de ventana; simular un puente que lanza errores y comprobar que la app sigue usable.

- [x] T011 [P] [US2] Pruebas `[AC-007]` (sin controles en el navegador) y `[AC-008]` (tolera
  fallos del puente) en `apps/web/test/title-bar.test.tsx`
- [x] T012 [US2] Ocultar los controles de ventana cuando no hay puente y envolver las llamadas
  al puente en `try/catch` y `.catch()` en `apps/web/src/components/TitleBar.tsx`

---

## Phase 5: User Story 3 - Estado y accesibilidad de la barra (P3)

**Goal**: nombres accesibles, orden de foco, estado maximizado/restaurado y activo/inactivo
sincronizados con la ventana real.

**Independent Test**: recorrer la barra con teclado y lector de pantalla y emitir cambios de
estado desde el puente simulado.

- [x] T013 [P] [US3] Pruebas `[AC-009]` (nombres accesibles y orden de foco), `[AC-010]`
  (cambio de estado externo) y `[AC-012]` (barra inactiva al perder el foco) en
  `apps/web/test/title-bar.test.tsx`
- [x] T014 [US3] Suscripción a `onWindowStateChange`, consulta inicial con `isMaximized`,
  limpieza al desmontar y bloqueo de pulsaciones repetidas mientras hay un cambio pendiente en
  `apps/web/src/components/TitleBar.tsx`
- [x] T015 [US3] `aria-label` y `title` en `Minimizar`, `Maximizar`/`Restaurar` y `Cerrar`;
  `aria-current="page"` en el tab activo; `data-focused` y `data-maximized` en el `<header>` en
  `apps/web/src/components/TitleBar.tsx`
- [x] T016 [US3] Estilo atenuado de la barra inactiva con `data-focused='false'` en
  `apps/web/src/styles.css`

---

## Phase 6: Polish y verificación

- [x] T017 [P] Eliminar la regla CSS sin uso `.brand-sub` en `apps/web/src/styles.css`
- [x] T018 Ejecutar las puertas de calidad: `rush build`, `rush test`, `rush lint` en verde
- [x] T019 Marcar `specs/003-desktop-titlebar/spec.md` con estado `Implemented`
- [x] T020 Verificar a mano en Electron: ventana sin barra nativa, barra con icono y nombre a
  la izquierda, tabs a la izquierda, controles a la derecha; maximizar cambia el botón a
  `Restaurar` y restaura a 1380 × 900 desde 1920 × 1040
- [x] T021 [P] Documentar el flujo de entrega general en `docs/flujo-implementacion.md` y
  enlazarlo en `README.md` (tarea transversal previa)

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba automatizada | Verificación manual |
| -- | --------- | -------- | ------------------- | ------------------- |
| AC-001 | FR-001 | T003, T004, T020 | — (requiere Electron real) | Ventana Electron abierta sin barra nativa, tamaño 1380 × 900 |
| AC-002 | FR-002, FR-003, FR-004 | T006, T007, T010 | `[AC-002] muestra icono, nombre y botones de ventana en orden` | Captura de la app en escritorio |
| AC-003 | FR-005 | T003, T006, T007, T020 | `[AC-003] minimiza, maximiza, restaura y cierra la ventana` | Maximizar y restaurar en Electron; `Minimizar` y `Cerrar` solo en prueba con puente simulado |
| AC-004 | FR-006 | T006, T007, T010 | `[AC-004] maximiza con doble clic en la zona vacía y no en un tab` y `[AC-004] el doble clic en el fondo de la barra alterna maximizado` | Arrastre de ventana pendiente de probar a mano en Electron |
| AC-005 | FR-007 | T006, T008 | `[AC-005] no muestra el texto descriptivo de la cabecera` | Captura de la app en escritorio |
| AC-006 | FR-008, FR-009 | T006, T007, T010 | `[AC-006] coloca los tabs a la izquierda y Nueva request a la derecha` | Captura de la app en escritorio |
| AC-007 | FR-010 | T005, T011, T012 | `[AC-007] oculta los controles de ventana en el navegador` | — |
| AC-008 | FR-013 | T011, T012 | `[AC-008] tolera fallos del puente de ventana sin romper la app` | — |
| AC-009 | FR-012 | T013, T015 | `[AC-009] expone nombres accesibles y orden de foco visual` | Árbol de accesibilidad UIA de Electron: botones `Proyectos`, `Editor`, `IA`, `+ Nueva request`, `Minimizar`, `Maximizar`, `Cerrar` |
| AC-010 | FR-011 | T013, T014, T015 | `[AC-010] actualiza el botón cuando el estado cambia por fuera` | Botón pasó a `Restaurar` al maximizar en Electron |
| AC-011 | FR-014 | T010, T017 | — (no hay prueba de layout en jsdom) | Captura de la app: barra de 44 px sin solapes |
| AC-012 | FR-011, FR-015 | T013, T015, T016 | `[AC-012] marca la barra como inactiva al perder el foco` | — |
| AC-013 | FR-001, FR-012 | T003, T009, T020 | — (requiere sistema operativo) | Título de ventana `HttpMotion` en el proceso de Electron; Alt+Tab y barra de tareas no comprobados a mano |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-001, AC-013 | T003, T004, T009, T020 |
| FR-002 | AC-002 | T007, T010 |
| FR-003 | AC-002 | T007 |
| FR-004 | AC-002 | T007, T010 |
| FR-005 | AC-003 | T003, T007 |
| FR-006 | AC-004 | T007, T010 |
| FR-007 | AC-005 | T008 |
| FR-008 | AC-006 | T007, T010 |
| FR-009 | AC-006 | T007 |
| FR-010 | AC-007 | T005, T012 |
| FR-011 | AC-010, AC-012 | T003, T014, T015, T016 |
| FR-012 | AC-009 | T015 |
| FR-013 | AC-008 | T012 |
| FR-014 | AC-011 | T010 |
| FR-015 | AC-012 | T016 |

---

## Pendiente fuera de esta spec

- Verificación manual en Electron de `Minimizar`, `Cerrar`, `Alt+F4`, arrastre de la barra y
  doble clic real en la barra, más Alt+Tab y barra de tareas.
- Sustituir la marca `⇄` por el icono propio (spec 004).
- Aplicar la paleta nueva y las esquinas redondeadas (spec 007).
- Generar `updates/` e `installers/` cuando existan las specs 006 y 008; todavía no hay
  precompilado ni instaladores de esta spec.
