# Tasks: Selector de método HTTP con un color por método

**Spec**: [`spec.md`](spec.md)

**Checklist**: [`checklists/requirements.md`](checklists/requirements.md)

**Estado**: Implementada (`rush build`, `rush test` y `rush lint` en verde; `updates/` regenerado
y verificado)

**Tests**: `apps/web/test/method-select.test.tsx` (12 pruebas, una por `AC-001` a `AC-012`).
La prueba existente `getByLabelText('Método HTTP')` de `apps/web/test/minimal-copy.test.tsx`
sigue pasando. El aspecto visual del menú no se revisó en un navegador real.

## Formato

- `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Setup y componente base

- [x] T001 Crear `apps/web/src/components/MethodSelect.tsx` con props `value`/`onChange`,
  botón `role="combobox"`, menú `role="listbox"` y opciones `role="option"` generadas desde
  `HTTP_METHODS`
- [x] T002 Sustituir el `<select className="method-select">` de
  `apps/web/src/components/RequestBuilder.tsx` por `<MethodSelect value={draft.method}
  onChange={(method) => onChange({ method })} />`

---

## Phase 2: User Story 1 - Selector propio con color por método (P1) 🎯 MVP

**Goal**: selector oscuro propio, un color por método y menú con opción activa/seleccionada.

**Independent Test**: abrir el menú y comprobar las siete opciones con su color, punto, `✓` y
fondo oscuro sin resaltado nativo.

- [x] T003 [US1] Estilos de `.method-select`, `.method-trigger` (116 px, monoespaciada,
  negrita, chevrón, foco `--accent`), `.method-menu` (fondo `--input`, borde
  `--border-strong`, radio `--radius-sm`, sombra `--shadow`, `min-width: 148px`) y
  `.method-option` (fondo `--bg`, barra interior de 2 px con `currentColor`) en
  `apps/web/src/styles.css`
- [x] T004 [US1] Reglas de color por `data-method` para los siete métodos en
  `.method-trigger`, `.method-option` y `.badge`, con `.method-dot` en `currentColor` y
  `.method-check` a la derecha, en `apps/web/src/styles.css`
- [x] T005 [P] [US1] Pruebas `[AC-001]`, `[AC-002]`, `[AC-003]`, `[AC-004]` y `[AC-005]` en
  `apps/web/test/method-select.test.tsx`

---

## Phase 3: User Story 2 - Teclado, ratón y lector de pantalla (P2)

**Goal**: operar el selector completo con teclado, ratón y ARIA.

**Independent Test**: abrir con Enter/Espacio/Flecha abajo, navegar con flechas/Inicio/Fin,
elegir con Enter/Espacio, cerrar con Escape/Tab sin cambiar y usar ratón y clic fuera.

- [x] T006 [US2] Manejo de teclado en `MethodSelect` (`Enter`, `Espacio`, `Flecha abajo`,
  `Flecha arriba`, `Inicio`, `Fin`, `Escape`, `Tab`) con foco en el botón y opción activa
- [x] T007 [US2] Manejo de ratón (`click` alterna, `click` en opción selecciona, `pointerdown`
  fuera cierra, clic en el mismo método no llama a `onChange`, `onMouseEnter` actualiza la
  opción activa)
- [x] T008 [US2] ARIA completa: `aria-label="Método HTTP"`, `aria-haspopup`, `aria-expanded`,
  `aria-controls`, `aria-selected`, `aria-activedescendant` y elementos decorativos con
  `aria-hidden="true"`
- [x] T009 [P] [US2] Pruebas `[AC-006]`, `[AC-007]` y `[AC-008]` en
  `apps/web/test/method-select.test.tsx`

---

## Phase 4: User Story 3 - Coherencia con los badges (P3)

**Goal**: `MethodBadge` usa la misma tabla de colores; `PATCH` deja de ser azul como `PUT` y
`HEAD`/`OPTIONS` usan grises distintos.

**Independent Test**: renderizar los siete badges y un método desconocido y revisar sus reglas
CSS por `data-method`.

- [x] T010 [US3] Actualizar `.badge` y las reglas `.badge[data-method='...']` en
  `apps/web/src/styles.css` (`PATCH` en `--accent`/`--accent-soft`, `HEAD` en
  `--text-soft`/`--neutral-soft`, `OPTIONS` en `--muted`/`--neutral-soft` y desconocido con
  `--muted`/`--neutral-soft`)
- [x] T011 [P] [US3] Prueba `[AC-009]` en `apps/web/test/method-select.test.tsx`

---

## Phase 5: User Story 4 - Comportamiento y encaje (P3)

**Goal**: conservar el borrador, el envío, el guardado, los textos y el ancho de 116 px.

**Independent Test**: elegir `PATCH` en el editor, enviar/guardar y cambiar el método desde
fuera con el menú abierto; comprobar reglas CSS de ancho y menú.

- [x] T012 [US4] Mantener el valor controlado de `MethodSelect` sincronizado con el borrador y
  cerrar el menú si el método cambia por fuera en `apps/web/src/components/MethodSelect.tsx`
- [x] T013 [P] [US4] Pruebas `[AC-010]`, `[AC-011]` y `[AC-012]` en
  `apps/web/test/method-select.test.tsx`
- [x] T014 [US4] Documentar el cambio en `docs/flujo-implementacion.md` (fila de la spec 009)

---

## Phase 6: Polish y verificación

- [x] T015 Ejecutar `rush build`, `rush test` y `rush lint` en verde
- [x] T016 Regenerar `updates/` con `rushx pack-update` y validar con `rushx verify-update`
- [x] T017 [P] Marcar `specs/009-method-select-design/spec.md` con estado `Implemented` y
  actualizar el checklist
- [x] T018 Revisión visual del selector abierto en navegador a 980 × 640: menú de 148 px
  debajo del botón, 7 opciones con colores correctos, sin errores de consola y botón de 116 px
  con la misma altura que el campo URL

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba |
| -- | --------- | -------- | ------ |
| AC-001 | FR-001 | T001, T002, T003, T005 | `[AC-001] reemplaza el select nativo por un combobox` |
| AC-002 | FR-002 | T004, T005 | `[AC-002] color diferenciador por metodo` |
| AC-003 | FR-003 | T003, T005 | `[AC-003] diseno del menu de metodos` |
| AC-004 | FR-004 | T004, T005 | `[AC-004] colores solo con tokens de la paleta` |
| AC-005 | FR-005 | T003, T005 | `[AC-005] contraste y seleccion no solo por color` |
| AC-006 | FR-006 | T006, T009 | `[AC-006] teclado abre navega selecciona y cierra` |
| AC-007 | FR-007 | T007, T009 | `[AC-007] raton selecciona y clic fuera cierra` |
| AC-008 | FR-008 | T008, T009 | `[AC-008] roles y nombres accesibles` |
| AC-009 | FR-009 | T010, T011 | `[AC-009] badges con el mismo color por metodo` |
| AC-010 | FR-010 | T003, T013 | `[AC-010] encaja en la ventana minima` |
| AC-011 | FR-001, FR-011 | T002, T012, T013 | `[AC-011] conserva la seleccion y los textos` |
| AC-012 | FR-012 | T013, T015, T016 | `[AC-012] pruebas y dependencias sin cambios` |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-001, AC-011 | T001, T002 |
| FR-002 | AC-002 | T004 |
| FR-003 | AC-003 | T003 |
| FR-004 | AC-004, AC-009 | T004, T010 |
| FR-005 | AC-005 | T003, T005 |
| FR-006 | AC-006 | T006 |
| FR-007 | AC-007 | T007 |
| FR-008 | AC-008 | T008 |
| FR-009 | AC-009 | T010 |
| FR-010 | AC-010 | T003, T005 |
| FR-011 | AC-011 | T002, T012 |
| FR-012 | AC-012 | T005, T009, T011, T013, T015, T016 |

---

## Pendientes y notas

- No se añadieron dependencias; el selector usa solo React y CSS del proyecto.
- La verificación visual del menú desplegado y del encaje en 980 × 640 queda pendiente de una
  revisión manual en navegador o Electron.
- La regla de Biome `a11y/noStaticElementInteractions` y las de la opción no enfocable están
  desactivadas solo en las líneas de `MethodSelect.tsx` con justificación: el foco permanece
  en el combobox y las opciones se manejan con `aria-activedescendant` y teclado en el botón.
