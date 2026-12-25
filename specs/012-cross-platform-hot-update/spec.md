# Feature Specification: Actualización en caliente en Windows y Linux

**Feature Branch**: `main`

**Created**: 2026-12-21

**Status**: Implemented

**Input**: User description: "Replicar el flujo de actualización de VisualCodeSharp en HttpMotion para
Windows y Linux: publicar cambios, generar el precompilado y el instalador, subir a GitHub y que la
app instalada detecte la versión nueva y la descargue mientras está abierta."

**Traceability**: Every `FR-*` maps to at least one `AC-*`, one task in `tasks.md`, and one
automated test.

## Contexto

La spec 006 dejó el actualizador precompilado funcionando en Windows, pero la spec 008 documentó
que en Linux el AppImage es de solo lectura y el `.deb` se instala en `/opt`, por lo que la app no
podía aplicar `updates/files/**`. Esta spec añade un arranque estable (`bootstrap.cjs`) que carga
la app desde una carpeta escribible del usuario (`<userData>/runtime`) en ambos sistemas, de modo
que la misma descarga verificada de `updates/` funciona en Windows y en Linux.

## User Stories

### US-1 — Detección y descarga mientras la app está abierta (P1)

Como usuario de la app instalada en Windows o Linux, quiero que al publicar una versión nueva en
`main` la app la detecte al arrancar o en la siguiente comprobación periódica y me ofrezca el botón
`Actualizar` para descargar solo los archivos cambiados y reiniciarse.

### US-2 — Arranque desde una carpeta escribible en ambas plataformas (P1)

Como usuario de Linux (AppImage o `.deb`) o de Windows (NSIS), quiero que la app copie su runtime a
una carpeta de mi usuario y lo cargue desde ahí, para poder actualizar sin permisos de administrador
ni reescribir la carpeta de instalación de solo lectura.

### US-3 — Instalador nuevo y publicación documentada (P2)

Como mantenedor, quiero que el instalador nuevo incluya el bootstrap y que la documentación
describa el flujo completo para generar `updates/`, generar los instaladores de Windows y Linux y
subir los cambios a GitHub en `main`.

## Acceptance Scenarios

1. **AC-001** — **Given** el paquete de escritorio, **When** se inicia la app instalada en Windows
   o Linux, **Then** Electron arranca `bootstrap.cjs`, que resuelve `runtime` dentro de
   `app.getPath('userData')`, copia `main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json` y `web/**`
   desde la instalación cuando falta o está desactualizado, define `HTTPMOTION_RUNTIME_DIR` y
   `HTTPMOTION_APP_ROOT`, y carga `runtime/main.cjs`.
2. **AC-002** — **Given** `main.cjs` en ejecución, **When** comprueba o aplica una actualización,
   **Then** lee `build-info.json`, calcula hashes, sirve `web/`, carga `api.cjs` y reemplaza
   archivos en `runtime`, y conserva el respaldo a `app.getAppPath()` para instalaciones anteriores
   sin bootstrap.
3. **AC-003** — **Given** un installer nuevo con versión mayor que el runtime actual, **When** se
   abre la app, **Then** el bootstrap vuelve a copiar el runtime desde la instalación; si el runtime
   ya es igual o más nuevo, lo conserva.
4. **AC-004** — **Given** la actualización precompilada, **When** se ejecuta `pack-update` y se
   valida en CI, **Then** `updates/files/**` sigue conteniendo solo `main.cjs`, `preload.cjs`,
   `api.cjs`, `build-info.json` y `web/**`; `bootstrap.cjs` y `runtime-lib.cjs` viajan en el
   instalador y no se reemplazan por la actualización.
5. **AC-005** — **Given** la documentación del repositorio, **When** se consulta `README.md`,
   `docs/flujo-implementacion.md`, `AGENTS.md` y las specs 006 y 008, **Then** describe el runtime
   escribible en Windows y Linux, la detección al arrancar y cada 30 minutos, y los pasos para
   generar `updates/`, los instaladores y subir a GitHub.

## Functional Requirements

- **FR-001**: La app MUST arrancar con `bootstrap.cjs` como entrada de Electron y MUST cargar
  `main.cjs` desde `<userData>/runtime` cuando esté empaquetada.
- **FR-002**: El bootstrap MUST copiar el runtime desde la instalación si falta, está incompleto o
  la versión incluida en el instalador es mayor que la del runtime; MUST conservar el runtime si
  ya es igual o más nuevo y MUST limpiar temporales `runtime.tmp-*`.
- **FR-003**: `main.cjs` MUST usar `HTTPMOTION_RUNTIME_DIR` (con respaldo `app.getAppPath()`) para
  `build-info.json`, hashes, `api.cjs`, `preload.cjs`, `web/` y la aplicación de archivos, y MUST
  usar `HTTPMOTION_APP_ROOT` solo para recursos fijos como el icono.
- **FR-004**: El canal de actualización (`updates/latest.json` y `updates/files/**`) MUST seguir
  igual: comprobación al arrancar y cada 30 minutos mientras la app está abierta, botón solo si
  la versión publicada es mayor que la instalada, descarga de archivos con hash distinto,
  verificación SHA-256, respaldo, rollback y reinicio. El proyecto es solo de escritorio: no hay
  versión web.
- **FR-005**: El instalador MUST incluir `bootstrap.cjs` y `runtime-lib.cjs`; `pack-update` MUST NOT
  incluirlos en `updates/files/**`; la documentación MUST explicar cómo publicar cambios en GitHub
  para Windows y Linux.

## Non-Goals

- Recompilar el proyecto en la máquina del usuario (se usa el precompilado de `updates/`).
- Cambiar el formato del manifiesto, las URLs de GitHub o el flujo de CI de verificación.
- Publicar releases desde el flujo de actualizaciones (`ci.yml`); los instaladores los publica
  automáticamente el flujo `Installers` en GitHub Releases.
- Actualizar el propio `bootstrap.cjs` por el canal de actualizaciones (requiere instalador nuevo).

## Success Criteria

- La app instalada en Windows y Linux aplica una actualización publicada en `main` sin permisos de
  administrador y conserva los datos en `data`.
- Las pruebas de bootstrap, detección y documentación pasan con `rush test`, `rush build` y
  `rush lint`.

## Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001 | `[AC-001] bootstrap arranca el runtime escribible en Windows y Linux` |
| FR-002 | AC-003 | `[AC-003] bootstrap actualiza el runtime con un instalador más nuevo` |
| FR-003 | AC-002 | `[AC-002] main usa el runtime escribible y conserva el respaldo a appPath` |
| FR-004 | AC-004 | `[AC-004] el bootstrap no se reemplaza por la actualización y los instaladores siguen completos` |
| FR-005 | AC-004, AC-005 | `[AC-005] la documentación cubre publicar cambios y detectar novedades en Windows y Linux` |
