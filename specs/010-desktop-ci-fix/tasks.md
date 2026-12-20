# Tasks: CI de escritorio y verificación de actualizaciones sin falsos fallos

**Spec**: [`spec.md`](spec.md)

**Checklist**: [`checklists/requirements.md`](checklists/requirements.md)

**Estado**: Implementada en local (`rush build`, `rush test`, `rush lint`, `rushx pack-update` y
`rushx verify-update` en verde). El workflow corregido todavía no se ha ejecutado en GitHub
Actions.

**Tests**: `apps/api/test/verify-update.test.ts` (8 pruebas, una por `AC-001` a `AC-008`). Las
pruebas de CLI crean un repositorio Git temporal con dos commits y ejecutan el script real sin
red ni remoto. Las pruebas existentes de shared, api y web siguen pasando.

## Formato

- `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Librería y CLI de verificación

- [x] T001 Crear `apps/desktop/scripts/verify-update-lib.mjs` con
  `VERIFICATION_ERROR_MESSAGE`, `VERIFICATION_OK_MESSAGE`, `isAcceptedCommit`,
  `compareManifestWithFiles` y `compareRuntimeArtifacts`
- [x] T002 Reescribir `apps/desktop/scripts/verify-update.mjs` para usar la librería: commit
  esperado desde `GITHUB_SHA` o `git rev-parse HEAD`, ancestría con
  `git merge-base --is-ancestor`, comparación de manifiesto, artefactos y mensajes exactos

---

## Phase 2: User Story 1 - El push a main pasa la verificación (P1) 🎯 MVP

**Goal**: aceptar `commit` igual o ancestro del commit subido y exigir que `updates/files/**`
coincida con la compilación actual de `apps/desktop`.

**Independent Test**: ejecutar `rush build`, `rushx pack-update` y `rushx verify-update`; probar
commits aceptados/rechazados y archivos faltantes, sobrantes o distintos con pruebas sin red.

- [x] T003 [US1] Implementar `isAcceptedCommit` con validación de 40 hex para manifiesto y
  commit esperado, aceptación de igualdad y de ancestro, y rechazo si `isAncestor` falla
- [x] T004 [US1] Implementar `compareManifestWithFiles`: schema, commit, versión, rutas
  permitidas, ausencia de duplicados, tamaño/SHA-256 de cada archivo y archivos no listados
- [x] T005 [US1] Implementar `compareRuntimeArtifacts`: igualdad byte a byte de `main.cjs`,
  `preload.cjs`, `api.cjs` y `web/**`, mismo conjunto de archivos web, sin sobrantes en
  `updates/files/`, y validación de `build-info.json` solo por JSON y versión de
  `apps/desktop/package.json`
- [x] T006 [US1] Definir los mensajes exactos de error y éxito y el código de salida 1/0 sin
  modificar archivos en `apps/desktop/scripts/verify-update-lib.mjs` y
  `apps/desktop/scripts/verify-update.mjs`
- [x] T007 [P] [US1] Pruebas `[AC-001]`, `[AC-002]` y `[AC-003]` en
  `apps/api/test/verify-update.test.ts`

---

## Phase 3: User Story 2 - CI enfocado en la app de escritorio (P2)

**Goal**: CI con historial completo y orden correcto, sin despliegue web ni secretos.

**Independent Test**: revisar `.github/workflows/ci.yml` e `installers.yml` y comprobar
`fetch-depth: 0`, orden de pasos y ausencia de publicación web.

- [x] T008 [US2] Cambiar `fetch-depth: 2` por `fetch-depth: 0` en
  `.github/workflows/ci.yml`; mantener `Rush build` antes de `Verify updates`
- [x] T009 [US2] Verificar que los workflows solo validan/entregan la app de escritorio, sin
  secretos, `git push`, releases ni despliegue web; no se toca
  `.github/workflows/installers.yml`
- [x] T010 [P] [US2] Pruebas `[AC-004]`, `[AC-005]` y `[AC-006]` en
  `apps/api/test/verify-update.test.ts`

---

## Phase 4: User Story 3 - Verificación local y mensajes claros (P3)

**Goal**: `rushx verify-update` local usa `HEAD`, y los contratos quedan actualizados.

**Independent Test**: ejecutar el script en un repo temporal sin `GITHUB_SHA` con el manifiesto
apuntando al commit padre; debe pasar. Cambiar un archivo o `GITHUB_SHA` por uno no ancestro
debe fallar con el mensaje exacto.

- [x] T011 [US3] Usar `git rev-parse HEAD` cuando no existe `GITHUB_SHA` en
  `apps/desktop/scripts/verify-update.mjs`
- [x] T012 [US3] Actualizar `specs/006-app-updates/spec.md` (AC-013, FR-004, contrato de
  escritorio y trazabilidad) y `specs/006-app-updates/tasks.md` (nota de la spec 010)
- [x] T013 [US3] Actualizar `docs/flujo-implementacion.md`: estado, catálogo, tabla 3.2,
  reglas, tabla 3.6 y resumen de CI; `README.md` no menciona la regla anterior y no cambia
- [x] T014 [P] [US3] Pruebas `[AC-007]` y `[AC-008]` en `apps/api/test/verify-update.test.ts`

---

## Phase 5: Polish y verificación

- [x] T015 Ejecutar `rush build`, `rush test` y `rush lint` en verde
- [x] T016 Regenerar `updates/` con `rushx pack-update` y validar con `rushx verify-update`
- [x] T017 [P] Marcar `specs/010-desktop-ci-fix/spec.md` con estado `Implemented` y actualizar
  el checklist
- [ ] T018 Verificar el workflow `CI` en GitHub Actions tras el push a `main`; no se pudo
  ejecutar ni leer logs privados desde este entorno

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba |
| -- | --------- | -------- | ------ |
| AC-001 | FR-001 | T003, T007 | `[AC-001] acepta commit actual o ancestro y rechaza otros` |
| AC-002 | FR-002 | T004, T005, T007 | `[AC-002] compara archivos con la compilacion actual` |
| AC-003 | FR-003 | T006, T007 | `[AC-003] mensaje exacto y codigo de salida` |
| AC-004 | FR-001, FR-004 | T008, T010 | `[AC-004] workflow usa historial completo y orden correcto` |
| AC-005 | FR-005 | T009, T010 | `[AC-005] workflows solo de escritorio sin despliegue web` |
| AC-006 | FR-005 | T009, T010 | `[AC-006] CI compila y prueba todos los proyectos` |
| AC-007 | FR-006 | T011, T014 | `[AC-007] verificacion local usa HEAD` |
| AC-008 | FR-007, FR-008 | T012, T013, T014 | `[AC-008] pruebas y contratos actualizados` |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-001, AC-004 | T003, T008 |
| FR-002 | AC-002 | T004, T005 |
| FR-003 | AC-003 | T006 |
| FR-004 | AC-004 | T008 |
| FR-005 | AC-005, AC-006 | T009 |
| FR-006 | AC-007 | T011 |
| FR-007 | AC-008 | T001, T007, T010, T014 |
| FR-008 | AC-008 | T012, T013 |

---

## Pendientes y notas

- **GitHub Actions**: el fallo original no se pudo confirmar con logs porque el repositorio no
  es accesible desde este entorno; la causa documentada (`latest.json.commit === GITHUB_SHA`)
  coincide con el código anterior. Falta ver el run real en verde tras el push.
- **Pruebas**: las pruebas de CLI usan un repo Git temporal local; no prueban el runner de
  GitHub ni el clon real.
- **Sin dependencias nuevas**: la librería solo importa `node:crypto`, `node:fs/promises` y
  `node:path`; el CLI usa `node:child_process`, `node:fs/promises`, `node:path` y
  `node:url`.
- **Solo escritorio**: no se añadió ningún paso de despliegue web, hosting, secretos ni
  releases; `apps/web` sigue empaquetada dentro de Electron.
