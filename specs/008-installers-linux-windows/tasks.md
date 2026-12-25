# Tasks: Instaladores de Windows y Linux con versión actualizada

**Spec**: [`spec.md`](spec.md)

**Checklist**: [`checklists/requirements.md`](checklists/requirements.md)

**Estado**: Implementada (`rush build`, `rush test` y `rush lint` en verde; instaladores
generados para Windows y Linux en `installers/0.7.0/`)

**Tests**: `apps/api/test/installers.test.ts` (20 pruebas con archivos simulados para
normalización, manifiesto, sumas, versiones, fallos sin archivos parciales y configuración de
CI, incluida la publicación en GitHub Releases).

## Formato

- `[x]` tarea completada.
- `[ ]` tarea pendiente de verificación.
- `[P]` podía ejecutarse en paralelo con otras tareas.
- `[US1]` a `[US4]` historia a la que pertenece la tarea.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Configuración de empaquetado y carpeta de salida

- [x] T001 Añadir script `installers` (`node scripts/installers.mjs`) y configuración Linux
  (AppImage y deb x64, `executableName`, `category`, `icon`, `desktop.entry`, `deb.depends`) en
  `apps/desktop/package.json`
- [x] T002 [P] Ignorar `installers/` en `.gitignore`

---

## Phase 2: User Story 1 - Instalador de Windows en la carpeta nueva (P1) 🎯 MVP

**Goal**: `rushx installers` en Windows genera el NSIS x64 en
`installers/<versión>/HttpMotion-Setup-<versión>.exe` con manifiesto y sumas.

**Independent Test**: ejecutar `rushx installers` en Windows y verificar la carpeta, las sumas y
el manifiesto.

- [x] T003 [US1] Validar compilación previa (`apps/api/dist/desktop.js`,
  `apps/web/dist/index.html`), iconos y versión semántica antes de compilar en
  `apps/desktop/scripts/installers-lib.mjs` (`validateInstallerInputs`, `isValidVersion`)
- [x] T004 [US1] Ejecutar `prepare` y `electron-builder` en una carpeta temporal con
  `--win nsis --x64 --publish never` en `apps/desktop/scripts/installers.mjs`
- [x] T005 [US1] Normalizar el nombre del `.exe` y publicar en `installers/<versión>/` solo si
  la compilación termina bien en `apps/desktop/scripts/installers-lib.mjs`
  (`normalizeBuiltArtifacts`, `publishArtifacts`)
- [x] T006 [US1] Regenerar `SHA256SUMS.txt` e `installers.json` desde los archivos presentes en
  `apps/desktop/scripts/installers-lib.mjs` (`regenerateDistribution`)
- [x] T007 [P] [US1] Pruebas `[AC-001] genera instalador de Windows`, `[AC-002] instalador NSIS
  con version` y `[AC-002] funciona sin Node` en `apps/api/test/installers.test.ts`
- [x] T008 [US1] Ejecución real en Windows: `rushx installers` generó
  `installers/0.1.0/HttpMotion-Setup-0.1.0.exe` (102 644 662 bytes), `SHA256SUMS.txt` e
  `installers.json`; `sha256sum -c SHA256SUMS.txt` pasa

---

## Phase 3: User Story 2 - Instaladores de Linux en la misma carpeta (P1)

**Goal**: en Linux, `rushx installers` genera AppImage x64 ejecutable y `.deb` amd64 con
metadatos `HttpMotion` y los publica en `installers/<versión>/`.

**Independent Test**: ejecutar `rushx installers` en Linux o en CI y comprobar nombres,
permisos y control del paquete.

- [x] T009 [US2] Configurar `linux` y `deb` en `apps/desktop/package.json`: objetivo AppImage y
  deb x64, `productName`/`appId`, icono `assets/icon.png`, `executableName: httpmotion`,
  `category: Development`, sinopsis, maintainer, entrada de escritorio y dependencias
  (`libgtk-3-0`, `libnss3`, `libasound2`, `libgbm1` y similares)
- [x] T010 [US2] Ejecutar `electron-builder --linux AppImage deb --x64 --publish never` en
  `apps/desktop/scripts/installers.mjs` y normalizar los nombres a
  `HttpMotion-<versión>-x64.AppImage` (permiso de ejecución en Linux) y
  `HttpMotion-<versión>-amd64.deb` en `apps/desktop/scripts/installers-lib.mjs`
- [x] T011 [P] [US2] Pruebas `[AC-003] genera AppImage y deb` y `[AC-004] configuracion Linux`
  en `apps/api/test/installers.test.ts`
- [x] T012 [US2] Documentar instaladores de Windows y Linux y la ruta de datos en Linux en
  `README.md`

---

## Phase 4: User Story 3 - Carpeta nueva, versión única y verificación (P2)

**Goal**: versión única desde `apps/desktop/package.json`, carpeta `installers/<versión>/`
ignorada por Git, manifiesto y sumas sin duplicados, y fallos sin archivos parciales.

**Independent Test**: ejecutar el script con archivos simulados para dos versiones, recompilar
la misma plataforma y provocar fallos de validación.

- [x] T013 [US3] Manifiesto `installers.json` con `schema: 1`, `version`, `commit`, `builtAt` y
  `files` con `name`, `platform`, `arch`, `size`, `sha256` en
  `apps/desktop/scripts/installers-lib.mjs`
- [x] T014 [US3] Conservar archivos de la otra plataforma y versiones anteriores; recompilar la
  misma versión reemplaza solo sus artefactos y regenera manifiesto y sumas sin duplicados en
  `apps/desktop/scripts/installers-lib.mjs`
- [x] T015 [P] [US3] Pruebas `[AC-005]` (carpeta, manifiesto y sumas, nombres normalizados),
  `[AC-006]` (versión única y versiones anteriores), `[AC-007]` (falla sin build o versión, sin
  archivos parciales), `[AC-008]` (ignorada por Git) y `[AC-011]` (recompila sin duplicados) en
  `apps/api/test/installers.test.ts`
- [x] T016 [US3] Comprobación manual de fallo sin compilación: sin
  `apps/api/dist/desktop.js`, `node scripts/installers.mjs` sale con código 1, muestra
  `Falta apps/api/dist/desktop.js. Ejecuta "rush build" antes de generar los instaladores.` y no
  toca `installers/0.1.0/` (`sha256sum -c` sigue pasando)
- [x] T017 [US3] Comprobar que `git status --short installers` no muestra archivos y que
  `git check-ignore` confirma la regla `installers/` de `.gitignore`

---

## Phase 5: User Story 4 - Generar ambos instaladores desde CI (P3)

**Goal**: workflow `Installers` en cada push a `main`, manual o por tag `vX.Y.Z` que compile
Windows y Linux, junte los tres instaladores en `HttpMotion-installers-<versión>`, valide el tag
sin secretos externos y publique siempre la GitHub Release `v<versión>`.

**Independent Test**: subir un cambio a `main`, lanzar el workflow manualmente o con tag y
comprobar la release y el artefacto.

- [x] T035 [P] [US4] Crear `.github/workflows/installers.yml` con disparadores
  `push` a `main` y tags `v*`, `workflow_dispatch`, job `check-tag`, matriz
  `windows-latest`/`ubuntu-latest` con `rush install`, `rush build` y
  `node scripts/installers.mjs`, y job `collect` que descarga y fusiona ambos artefactos
- [x] T036 [US4] Script `apps/desktop/scripts/merge-installers.mjs`: exige los tres instaladores
  (`HttpMotion-Setup-*.exe`, `*.AppImage`, `*.deb`), regenera `SHA256SUMS.txt` e
  `installers.json`, valida las sumas con `sha256sum --check` y falla si falta una plataforma
- [x] T037 [US4] Publicar siempre en la GitHub Release `v<versión>` con
  `gh release create/upload --clobber`, `GH_TOKEN: ${{ github.token }}` y permiso
  `contents: write` en `collect`, además de subir `HttpMotion-installers-<versión>` sin secretos
  externos y sin `git push` en `.github/workflows/installers.yml`
- [x] T038 [P] [US4] Pruebas `[AC-009] CI junta ambas plataformas`, `[AC-010] CI valida tag
  sin secretos` y `[AC-012] publica instaladores en GitHub Release siempre` en
  `apps/api/test/installers.test.ts`
- [x] T039 [P] [US4] Actualizar el estado del flujo en `docs/flujo-implementacion.md` y
  `README.md`
- [x] T043 [US4] Añadir `push` a `main` y publicación/actualización de la release `vX.Y.Z`
  con `SHELL` bash, notas de `updates/latest.json` y los cinco archivos de
  `installers/<versión>/` en `.github/workflows/installers.yml`
- [x] T044 [US4] Actualizar las pruebas de workflows en
  `apps/api/test/verify-update.test.ts` y `apps/api/test/installers.test.ts`
- [x] T045 [US4] Documentar en `README.md`, `AGENTS.md`, `docs/flujo-implementacion.md` y
  `specs/008-installers-linux-windows/spec.md` que los instaladores se publican siempre en
  GitHub Releases mediante `github.token`
- [x] T046 [US4] Hacer push a `main`, esperar el workflow `Installers` y verificar con
  `gh release view v0.7.0` que la release contiene los tres instaladores, `SHA256SUMS.txt` e
  `installers.json` con los hashes correctos (release verificada el 2026-12-25)

---

## Phase 6: Polish y verificación

- [x] T040 Ejecutar `rush build`, `rush test` y `rush lint` en verde
- [x] T041 Regenerar `updates/` con `rushx pack-update` y validar con `rushx verify-update`
- [x] T042 Marcar `specs/008-installers-linux-windows/spec.md` con estado `Implemented`

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba | Verificación manual |
| -- | --------- | -------- | ------ | ------------------- |
| AC-001 | FR-002 | T001, T004, T005, T007, T008 | `[AC-001] genera instalador de Windows` | `rushx installers` en Windows generó `installers/0.1.0/HttpMotion-Setup-0.1.0.exe` |
| AC-002 | FR-003, FR-015 | T003, T007 | `[AC-002] instalador NSIS con version` y `[AC-002] funciona sin Node` | No se instaló el `.exe` en Windows |
| AC-003 | FR-002, FR-004 | T009, T010, T011 | `[AC-003] genera AppImage y deb` | No se ejecutó en Linux; los instaladores de Linux quedan pendientes en `installers/0.1.0/` |
| AC-004 | FR-015 | T009, T010, T011 | `[AC-004] configuracion Linux` | No se probó AppImage ni `.deb` en Linux limpio |
| AC-005 | FR-005, FR-006, FR-016 | T005, T006, T013, T015, T008 | `[AC-005] carpeta installers version`, `[AC-005] manifiesto y sumas validos` y `[AC-005] nombres normalizados` | `installers/0.1.0/` tiene el `.exe`, `SHA256SUMS.txt` e `installers.json`; `sha256sum -c` pasa |
| AC-006 | FR-001, FR-010 | T003, T015 | `[AC-006] version unica en package.json` y `[AC-006] conserva versiones anteriores` | No se cambió la versión a 0.2.0 en el paquete real; se simuló en las pruebas |
| AC-007 | FR-007, FR-008 | T003, T015, T016 | `[AC-007] falla sin build o version` y `[AC-007] sin archivos parciales` | Sin `desktop.js`, el CLI salió con código 1, mensaje en español y `installers/` intacta |
| AC-008 | FR-011 | T002, T015, T017 | `[AC-008] installers ignorada por git` | `git status --short installers` vacío; `git check-ignore` confirma `.gitignore:137` |
| AC-009 | FR-013 | T035, T036, T038 | `[AC-009] CI junta ambas plataformas` | Workflow ejecutado en GitHub |
| AC-010 | FR-013, FR-014 | T035, T037, T038 | `[AC-010] CI valida tag sin secretos` | Workflow ejecutado en GitHub |
| AC-011 | FR-009 | T014, T015 | `[AC-011] recompila sin duplicados` | No se recompiló el `.exe` real una segunda vez; se simuló en las pruebas |
| AC-012 | FR-014, FR-017 | T037, T043, T044, T046 | `[AC-012] publica instaladores en GitHub Release siempre` | Release `v0.7.0` publicada en GitHub con los cinco archivos |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-006 | T003 |
| FR-002 | AC-001, AC-003 | T001, T004, T010 |
| FR-003 | AC-001, AC-002 | T001, T004, T005 |
| FR-004 | AC-003, AC-004 | T009, T010 |
| FR-005 | AC-001, AC-005 | T005, T013 |
| FR-006 | AC-005 | T006, T013 |
| FR-007 | AC-007 | T003, T016 |
| FR-008 | AC-007 | T004, T005, T016 |
| FR-009 | AC-011 | T014 |
| FR-010 | AC-006 | T005, T014 |
| FR-011 | AC-008 | T002 |
| FR-012 | AC-003, AC-004 | T001, T009 |
| FR-013 | AC-009, AC-010 | T035, T036 |
| FR-014 | AC-010, AC-012 | T037, T043 |
| FR-015 | AC-002, AC-004 | T007, T011 |
| FR-016 | AC-005 | T005, T010 |
| FR-017 | AC-012 | T037, T043, T044 |

---

## Limitaciones y pendientes

- **Linux**: los instaladores AppImage y `.deb` se generaron y verificaron en Linux; falta probar
  el AppImage/`.deb` en una máquina Linux limpia.
- **Workflow de CI**: `.github/workflows/installers.yml` se ejecuta en cada push a `main` y
  publica la release `v<versión>`; la verificación de sus hashes se hace con
  `sha256sum --check` en el propio job.
- **Instalación real del `.exe`**: no se ejecutó el instalador NSIS para no modificar el sistema
  del usuario; se verificaron el archivo, su hash y la configuración NSIS.
- **Versión**: la versión vigente es `0.7.0` (`apps/desktop/package.json`);
  `installers/0.7.0/` contiene los tres instaladores.
- La compilación de AppImage en sistemas sin FUSE no se probó (`--appimage-extract-and-run`).
