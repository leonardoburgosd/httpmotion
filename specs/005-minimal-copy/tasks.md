# Tasks: Textos explicativos reducidos al mínimo

**Spec**: [`spec.md`](spec.md)

**Checklist**: [`checklists/requirements.md`](checklists/requirements.md)

**Estado**: Implementada (`rush build`, `rush test` y `rush lint` en verde)

**Tests**: `apps/web/test/minimal-copy.test.tsx` (10 pruebas) y
`apps/web/test/response-panel.test.tsx` actualizado. La revisión visual de las vistas en la app
de escritorio se hizo a mano.

## Formato

- `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas.
- `[US1]`, `[US2]`, `[US3]` historia a la que pertenece la tarea.
- Rutas exactas de los archivos tocados.

---

## Phase 1: User Story 1 - Pantallas sin párrafos explicativos (P1) 🎯 MVP

**Goal**: eliminar párrafos y ayudas largas en Proyectos, IA, el editor y el diálogo Guardar
request.

**Independent Test**: abrir cada vista y diálogo y comprobar que los textos eliminados no
están en el DOM.

### Pruebas

- [x] T001 [P] [US1] Pruebas `[AC-001]`, `[AC-002]`, `[AC-003]` y `[AC-004]` en
  `apps/web/test/minimal-copy.test.tsx`
- [x] T002 [P] [US1] Actualizar la prueba de estado vacío de `ResponsePanel` a
  `Sin respuesta todavía.` en `apps/web/test/response-panel.test.tsx`

### Implementación

- [x] T003 [US1] Quitar el subtítulo de Proyectos, el párrafo del estado vacío y reducir el
  texto de endpoints vacíos a `Sin endpoints.` en `apps/web/src/components/ProjectsView.tsx`
- [x] T004 [US1] Quitar el párrafo de IA, las ayudas de `API key` y `Modelo`, el párrafo final
  y las descripciones de proveedor; dejar solo `Sin /v1` bajo `URL base` para Claude y OpenAI en
  `apps/web/src/components/AiView.tsx`
- [x] T005 [US1] Quitar el párrafo explicativo del diálogo en
  `apps/web/src/components/SaveDialog.tsx`
- [x] T006 [US1] Quitar las ayudas de Body (salvo `clave=valor` en modo Form) y de Auth en
  `apps/web/src/components/RequestBuilder.tsx`

---

## Phase 2: User Story 2 - Estados vacíos y de ayuda en una línea corta (P2)

**Goal**: estados vacíos y ayudas en una línea de 40 caracteres como máximo y una sola frase.

**Independent Test**: vaciar colecciones, historial, endpoints y respuesta, y abrir una carpeta
sin subcarpetas y comprobar que cada estado muestra el texto corto del contrato.

- [x] T007 [P] [US2] Pruebas `[AC-005]`, `[AC-006]` y `[AC-007]` en
  `apps/web/test/minimal-copy.test.tsx`
- [x] T008 [US2] Estados vacíos `Sin colecciones.` y `Sin historial.` en
  `apps/web/src/components/Sidebar.tsx`
- [x] T009 [US2] Panel de respuesta: `Sin respuesta todavía.` (sin instrucciones ni frase de
  CORS) y `Sin headers.` en `apps/web/src/components/ResponsePanel.tsx`
- [x] T010 [US2] Estado vacío `Sin subcarpetas.` en `apps/web/src/components/FolderPicker.tsx`
- [x] T011 [US2] Estado vacío de endpoints `Sin endpoints.` ya aplicado en T003

---

## Phase 3: User Story 3 - No perder lo necesario ni romper la UI (P3)

**Goal**: conservar errores, confirmaciones, cargas, títulos, nombres accesibles y flujos.

**Independent Test**: ejecutar las pruebas existentes y las nuevas de errores, cargas, nombres
accesibles y límite de longitud.

- [x] T012 [P] [US3] Pruebas `[AC-008]` (errores y cargas), `[AC-009]` (nombres accesibles) y
  `[AC-010]` (límite de 40 caracteres y una frase) en `apps/web/test/minimal-copy.test.tsx`
- [x] T013 [US3] Comprobar que errores, confirmaciones, cargas y `placeholder`, `title` y
  `aria-label` no cambiaron en `apps/web/src/components/*`
- [x] T014 [US3] Comprobar que ningún flujo ni endpoint cambió (solo textos y elementos de
  párrafo/ayuda) en todo `apps/web/src`

---

## Phase 4: Polish y verificación

- [x] T015 [P] Eliminar reglas CSS sin uso `.ai-provider-desc` y `.ai-note`; mantener
  `.empty-hint` y `.editor-hint` en `apps/web/src/styles.css`
- [x] T016 [P] Comprobar que `.brand-sub` sigue eliminado de `apps/web/src/styles.css`
- [x] T017 Ejecutar las puertas de calidad: `rush build`, `rush test` y `rush lint` en verde
- [x] T018 Revisar que ninguno de los textos marcados como «eliminar» queda en `apps/web/src`
- [x] T019 Verificar a mano en la app de escritorio la vista Proyectos sin subtítulo ni párrafo
  del estado vacío, y la vista IA con `Sin /v1`
- [x] T020 Marcar `specs/005-minimal-copy/spec.md` con estado `Implemented`

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba automatizada | Verificación manual |
| -- | --------- | -------- | ------------------- | ------------------- |
| AC-001 | FR-001 | T001, T003, T018 | `[AC-001] quita los párrafos explicativos de Proyectos` | Vista Proyectos en escritorio sin subtítulo ni párrafo |
| AC-002 | FR-002 | T001, T004, T018 | `[AC-002] quita las ayudas explicativas de IA` | Vista IA en escritorio sin ayuda larga |
| AC-003 | FR-004 | T001, T005 | `[AC-003] quita la ayuda del diálogo Guardar request` | — |
| AC-004 | FR-005 | T001, T006 | `[AC-004] quita las ayudas del editor y deja clave=valor en Form` | — |
| AC-005 | FR-006 | T007, T008 | `[AC-005] muestra estados vacíos de una línea en la barra lateral` | — |
| AC-006 | FR-006 | T007, T009, T010, T011 | `[AC-006] usa textos cortos en respuesta, headers, endpoints y subcarpetas` | Vista Proyectos en escritorio (`Sin endpoints.` no aplica sin proyecto) |
| AC-007 | FR-003 | T007, T004 | `[AC-007] deja Sin /v1 en URL base para Claude y OpenAI, no en OmniRoute` | Vista IA en escritorio con `Sin /v1` |
| AC-008 | FR-007 | T012, T013 | `[AC-008] conserva errores, cargas y mensajes de éxito` y pruebas existentes de `ResponsePanel` | — |
| AC-009 | FR-008 | T012, T013 | `[AC-009] conserva nombres accesibles y etiquetas` | — |
| AC-010 | FR-009 | T012 | `[AC-010] los textos de ayuda y estados vacíos no superan 40 caracteres ni una frase` | — |
| AC-011 | FR-010 | T015, T016 | — (layout no comprobable en jsdom) | Revisión visual de la barra y vistas en escritorio sin huecos ni solapes |
| AC-012 | FR-011 | T017, T014 | Pruebas existentes de `apps/web` (33 en verde) | — |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-001 | T003 |
| FR-002 | AC-002 | T004 |
| FR-003 | AC-007 | T004 |
| FR-004 | AC-003 | T005 |
| FR-005 | AC-004 | T006 |
| FR-006 | AC-005, AC-006 | T008, T009, T010, T011 |
| FR-007 | AC-008 | T013 |
| FR-008 | AC-009 | T013 |
| FR-009 | AC-010 | T012 |
| FR-010 | AC-011 | T015, T016 |
| FR-011 | AC-012 | T014, T017 |

---

## Pendiente fuera de esta spec

- Specs 001 y 002 no implementadas: sus textos propios se revisarán cuando se implementen.
- Paleta y tipografía nuevas (spec 007).
- Precompilado de actualización e instaladores (specs 006 y 008).
