# Tasks: Actualizaciones precompiladas desde el repositorio

**Spec**: [`spec.md`](spec.md)

**Checklist**: [`checklists/requirements.md`](checklists/requirements.md)

**Estado**: Implementada (`rush build`, `rush test` y `rush lint` en verde)

**Tests**: `packages/shared/test/update.test.ts` (funciones puras),
`apps/api/test/updater-detection.test.ts` (detección por versión y hashes) y
`apps/web/test/update-button.test.tsx` (botón y confirmación con puente simulado). Los scripts
`pack-update` y `verify-update` se probaron ejecutándolos; la descarga real desde GitHub y el
reinicio de una app instalada se comprobaron al publicar la versión `0.4.0`.

## Formato

- `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas.
- `[US1]` a `[US4]` historia a la que pertenece la tarea.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Contratos y funciones puras (base)

- [x] T001 Definir `BuildInfo`, `UpdateFile`, `UpdateManifest`, `UpdatePhase`, `UpdateState`,
  `UpdateBridge`, límites y URL base en `packages/shared/src/index.ts`
- [x] T002 Implementar `validUpdateUrl`, `isAllowedUpdatePath`, `parseUpdateManifest` y
  `diffUpdateFiles` en `packages/shared/src/index.ts`
- [x] T003 [P] Pruebas de rutas, URLs, manifiestos inválidos, límites y diferencia de archivos
  `[AC-014]` y `[AC-006]` en `packages/shared/test/update.test.ts`

---

## Phase 2: User Story 1 - Detectar un commit nuevo (P1) 🎯 MVP

**Goal**: comprobar `updates/latest.json` en GitHub y mostrar el botón solo si el commit
publicado difiere del instalado.

**Independent Test**: probar con el puente simulado que el botón aparece con `available` y no
aparece en `idle`, sin puente ni en navegador.

- [x] T004 Implementar en `apps/desktop/main.cjs` las constantes del canal, validación del
  manifiesto, lectura de `build-info.json`, comprobación cada 30 minutos y al arrancar (solo
  `app.isPackaged`), y comparación de commits
- [x] T005 Exponer `window.httpmotionUpdater` con `getState`, `check`, `install` y
  `onStateChange` solo cuando la ventana se abre empaquetada
  (`--httpmotion-updates=1`) y validar el estado recibido en `apps/desktop/preload.cjs`
- [x] T006 Registrar los canales `update:get-state`, `update:check`, `update:install` y emitir
  `update:state-changed` en `apps/desktop/main.cjs`
- [x] T007 [P] [US1] Pruebas `[AC-002]` (botón con commit nuevo), `[AC-003]` (sin puente no hay
  botón) y `[AC-004]` (al día no hay botón) en `apps/web/test/update-button.test.tsx`
- [x] T008 [P] [US1] Lectura del puente en `apps/web/src/lib/updater.ts`

---

## Phase 3: User Story 2 - Descargar y aplicar solo lo necesario (P1)

**Goal**: confirmar, descargar solo archivos cambiados, verificar hashes, reemplazar archivos
gestionados con respaldo, reiniciar y tolerar fallos.

**Independent Test**: pruebas del botón con estados simulados; ejecución real de
`pack-update` y `verify-update`; la aplicación real en una instalación empaquetada queda
pendiente.

- [x] T009 Descarga en `apps/desktop/main.cjs`: calcular hashes locales, descargar solo la
  diferencia, timeout por archivo y total, verificar tamaño y SHA-256 antes de aplicar
- [x] T010 Aplicación en `apps/desktop/main.cjs`: respaldo de archivos reemplazados y
  obsoletos, copiar nuevos, borrar `web/**` obsoletos, escribir `build-info.json` al final y
  rollback si falla la escritura
- [x] T011 Limpieza al arrancar en `apps/desktop/main.cjs`: restaurar copias de respaldo
  pendientes y borrar temporales `httpmotion-update-*`
- [x] T012 Reinicio tras aplicar en `apps/desktop/main.cjs`: cerrar el API, `app.relaunch()` y
  `app.quit()` después de anunciar `installed`
- [x] T013 Bloqueo de instalaciones concurrentes (`updateBusy`) y comprobaciones en curso
  (`checkInFlight`) en `apps/desktop/main.cjs`
- [x] T014 [P] [US2] Pruebas `[AC-005]` (confirmación, cancelar, Escape), `[AC-006]`
  (descarga/aplicación deshabilitadas), `[AC-007]` (instalada), `[AC-008]` (errores dañado,
  permisos y resultado fallido) y `[AC-010]` (ignora mientras descarga) en
  `apps/web/test/update-button.test.tsx`
- [x] T015 Componente `UpdateButton` con confirmación, estados y avisos en
  `apps/web/src/components/UpdateButton.tsx`
- [x] T016 Montar `UpdateButton` en la barra, después de `+ Nueva request` en el DOM y antes de
  los controles de ventana, y a la izquierda de `+ Nueva request` visualmente con `order` en
  `apps/web/src/components/TitleBar.tsx` y `apps/web/src/styles.css`

---

## Phase 4: User Story 3 - Publicar la actualización precompilada (P2)

**Goal**: generar `updates/` con `rushx pack-update`, validar en CI y no tocar `updates/` ante
errores.

**Independent Test**: ejecutar `rushx pack-update` y `rushx verify-update`; romper la
compilación y comprobar que `pack-update` falla sin tocar `updates/`.

- [x] T017 [US3] `apps/desktop/scripts/pack-update.mjs`: validar compilación, versión semántica,
  commit de Git y notas; copiar `main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json` y
  `web/**` a `updates/files/`; escribir `updates/latest.json` con hashes y tamaños
- [x] T018 [US3] `apps/desktop/scripts/verify-update.mjs`: comparar manifiesto, commit y hashes
  con `GITHUB_SHA` o `HEAD`, con el mensaje definido en el contrato
- [x] T019 [P] [US3] Añadir scripts `pack-update` y `verify-update` en `apps/desktop/package.json`
- [x] T020 [P] [US3] Paso `Verify updates` en `push` a `main` en `.github/workflows/ci.yml`
- [x] T021 [US3] Generar `build-info.json` en `apps/desktop/scripts/prepare.mjs` e incluirlo en
  `build.files` y en `.gitignore`
- [x] T022 [US3] Prueba manual de `pack-update`: genera 8 archivos (1.584.868 bytes) y
  `verify-update` pasa; con `apps/api/dist/desktop.js` ausente, `pack-update` falla con
  `Falta apps/api/dist/desktop.js. Ejecuta "rush build" antes de empaquetar.` y `updates/`
  sigue válido
- [x] T023 [US3] Prueba manual de `verify-update` con `GITHUB_SHA` distinto: falla con
  `La carpeta updates/ no corresponde al commit actual. Ejecuta "rushx pack-update" en apps/desktop y sube los cambios.`
- [x] T024 [US3] Generar `updates/latest.json` y `updates/files/**` con `rushx pack-update`
  como parte de esta entrega

---

## Phase 5: User Story 4 - Estados y accesibilidad (P3)

- [x] T025 [P] [US4] Prueba `[AC-015]` de nombre accesible, textos por estado y orden de
  tabulación (después de `+ Nueva request`, antes de los botones de ventana) en
  `apps/web/test/update-button.test.tsx`
- [x] T026 [US4] `aria-label="Instalar actualización"`, `title` con commit corto y versión,
  `aria-busy`, `disabled` y avisos con `role="status"` en
  `apps/web/src/components/UpdateButton.tsx`
- [x] T027 [US4] Estilos del botón, aviso de éxito y error en `apps/web/src/styles.css`

---

## Phase 6: Polish y verificación

- [x] T028 Ejecutar `rush build`, `rush test` (45 pruebas web + shared y api) y `rush lint` en
  verde
- [x] T029 Comprobar que en desarrollo (`electron .` sin empaquetar) no se expone el puente y
  no hay peticiones a GitHub
- [x] T030 Marcar `specs/006-app-updates/spec.md` con estado `Implemented`

---

## Corrección de la detección (repositorio público y versión/archivos)

- [x] T031 Extraer `isUpdateAvailable` a `apps/desktop/updater-lib.cjs`, usarlo en
  `apps/desktop/main.cjs` comparando versión y hashes locales de los archivos gestionados
  (ignorando `build-info.json`) en lugar de comparar el commit del manifiesto
- [x] T032 Copiar `updater-lib.cjs` a `web/updater-lib.cjs` en `prepare.mjs` para que viaje
  dentro de `web/**` (ruta aceptada por versiones anteriores) e incluirlo en `build.files`
- [x] T033 Subir la versión de `apps/desktop/package.json` a `0.4.0`, regenerar `updates/` y los
  instaladores de Windows y Linux
- [x] T034 Añadir pruebas `[AC-001]`, `[AC-002]`, `[AC-013]`, `[AC-014]` y `[AC-017]` en
  `apps/api/test/updater-detection.test.ts` y actualizar fixtures/contratos de las specs 006 y
  010 y `docs/flujo-implementacion.md`
- [x] T035 Hacer público el repositorio `leonardoburgosd/httpmotion` para que la app pueda
  descargar `raw.githubusercontent.com/.../updates/latest.json` sin token

## Nota de la spec 010 (verificación de actualizaciones)

La regla de CI de `T018` y `T023` (`latest.json.commit === GITHUB_SHA`) quedó corregida por la
spec 010: CI acepta el commit actual o un ancestro (`fetch-depth: 0`) y exige que
`updates/files/**` coincida con la compilación actual de `apps/desktop`. El mensaje de error no
cambia; los detalles están en `specs/010-desktop-ci-fix/spec.md`.

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba automatizada | Verificación manual |
| -- | --------- | -------- | ------------------- | ------------------- |
| AC-001 | FR-005 | T004, T007, T031, T034 | `[AC-001] no muestra actualización si versión y archivos gestionados coinciden aunque cambie el commit` | — |
| AC-002 | FR-006 | T004, T007, T015, T016, T031, T034 | `[AC-002] muestra Actualizar cuando hay un commit nuevo` y `[AC-002] muestra actualización si un archivo cambia o falta aunque la versión sea la misma` | — |
| AC-003 | FR-006 | T005, T007 | `[AC-003] no renderiza nada sin puente de actualizaciones` | `electron .` en desarrollo sin botón |
| AC-004 | FR-006 | T004, T007 | `[AC-004] no muestra nada cuando está al día` | No verificado sin conexión/error real |
| AC-005 | FR-007 | T014, T015 | `[AC-005] pide confirmación y cancelar no descarga nada` y `[AC-005] cierra la confirmación con Escape sin instalar` | — |
| AC-006 | FR-008 | T009, T014 | `[AC-006] al confirmar llama a install y muestra descarga y aplicación deshabilitadas` y pruebas de `diffUpdateFiles` | No verificado con descarga real; `pack-update` calcula solo los archivos presentes |
| AC-007 | FR-010, FR-012 | T010, T012, T014 | `[AC-007] anuncia la actualización instalada antes de reiniciar` | No verificado en app instalada |
| AC-008 | FR-009 | T010, T014 | `[AC-008] muestra el error de archivo dañado y permite reintentar` | — |
| AC-009 | FR-011 | T010 | — (rollback fuera de jsdom) | No verificado en app instalada; lógica de respaldo implementada |
| AC-010 | FR-014 | T013, T014 | `[AC-010] ignora la instalación mientras descarga` | — |
| AC-011 | FR-001, FR-002 | T017, T019, T022, T024 | — (script sin Vitest) | `rushx pack-update` genera `updates/latest.json` y 8 archivos con hashes |
| AC-012 | FR-003 | T017, T022 | — (script sin Vitest) | Falla sin `apps/api/dist/desktop.js` con el mensaje del contrato y `updates/` intacta |
| AC-013 | FR-004 | T018, T020, T023 | — (CI y script) | `verify-update` falla con `GITHUB_SHA` distinto; el paso de CI no se ejecutó en GitHub |
| AC-014 | FR-013 | T002, T003 | Pruebas `[AC-014]` de `packages/shared/test/update.test.ts` | — |
| AC-015 | FR-015 | T025, T026 | `[AC-015] respeta el orden de tabulación después de Nueva request y antes de los botones de ventana` | — |
| AC-016 | FR-014 | T011 | — (arranque real) | No verificado en app instalada |
| AC-017 | FR-016 | T004, T031, T034 | `[AC-017] muestra actualización con build-info ausente o corrupto` | Lectura tolerante a `build-info.json` ausente |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-011 | T017, T024 |
| FR-002 | AC-011 | T017, T019 |
| FR-003 | AC-012 | T017 |
| FR-004 | AC-013 | T018, T020 |
| FR-005 | AC-001, AC-002 | T004, T031, T034 |
| FR-006 | AC-002, AC-003, AC-004 | T005, T007, T016, T031, T034 |
| FR-007 | AC-005 | T015 |
| FR-008 | AC-006 | T009 |
| FR-009 | AC-008 | T009, T010 |
| FR-010 | AC-007 | T010 |
| FR-011 | AC-009 | T010 |
| FR-012 | AC-007 | T012 |
| FR-013 | AC-014 | T002, T003 |
| FR-014 | AC-010, AC-016 | T011, T013 |
| FR-015 | AC-015 | T026, T027 |
| FR-016 | AC-004, AC-017 | T004 |

---

## Limitaciones y pendientes

- **Orden de commit y CI**: `updates/latest.json` guarda el commit `HEAD` en el momento de
  ejecutar `pack-update`, pero CI exige que coincida con el `GITHUB_SHA` del commit subido.
  El commit que añade los cambios de una spec cambia el `SHA`, así que el flujo tal como está
  en la spec no puede cumplirse en un solo commit: hace falta decidir si CI acepta el commit
  padre, si el manifiesto se publica en un commit posterior o si se ajusta la spec. En local,
  `verify-update` pasa con `updates/latest.json.commit === HEAD` y falla con otro `SHA`.
- No se probó la app empaquetada ni la descarga real desde
  `raw.githubusercontent.com/leonardoburgosd/httpmotion/main/updates/latest.json`.
- Las pruebas automatizadas de `pack-update`/`verify-update` no existen (el proyecto de
  escritorio no tiene Vitest); se ejecutaron a mano.
- La ventana de reporte de fallos (spec 002) no existe todavía; no participa.
- El instalador NSIS/i.e. el empaquetado del escritorio todavía no incluye los archivos nuevos
  en `release` (spec 008).
