# Feature Specification: Actualizaciones precompiladas desde el repositorio

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Actualizaciones precompiladas que la app instalada descarga desde GitHub: un botón aparece en la interfaz solo cuando hay un commit nuevo, el proyecto se precompila en una carpeta del repositorio y la app descarga y reemplaza solo los archivos necesarios."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enterarse de que hay una actualización (Priority: P1)

Como persona que usa la app instalada, quiero que la interfaz muestre un botón `Actualizar`
solo cuando existe una versión nueva publicada en el repositorio con su compilación, y que no
aparezca nada cuando estoy al día o sin conexión, para enterarme sin revisar GitHub a mano y
sin ruido cuando no hay novedades. HttpMotion es solo de escritorio: no hay versión web.

**Why this priority**: Es el disparador de toda la feature. Sin detección fiable del commit
nuevo no hay forma de ofrecer la descarga, y un falso aviso sería peor que no avisar.

**Independent Test**: Se puede probar ejecutando la app empaquetada con un commit instalado y
un `updates/latest.json` publicado con otro commit, y comprobando que el botón aparece en la
barra superior; al alinear los commits, desaparece.

**Acceptance Scenarios**:

1. **AC-001** — **Given** la app instalada con `build-info.json` de versión `V` y un `updates/latest.json` válido con la misma versión `V` (o una menor), aunque el commit del manifiesto o los hashes de los archivos gestionados sean distintos, **When** la app termina de comprobar, **Then** el botón `Actualizar` no aparece en ninguna parte de la interfaz.
2. **AC-002** — **Given** la app instalada con versión `V` y un `updates/latest.json` válido con versión mayor que `V` (o con `build-info.json` ausente o corrupto), **When** se abre la app (o pasa el intervalo de comprobación), **Then** aparece un único botón `Actualizar` en la zona derecha de la barra superior, a la izquierda de `+ Nueva request`, sin acción previa del usuario y sin recargar la página.
3. **AC-003** — **Given** el escritorio en desarrollo con `electron .` (sin empaquetar) o cualquier página sin el puente de escritorio (no existe versión web publicada), **When** existe una versión nueva en el repositorio, **Then** el botón `Actualizar` no se renderiza y no se hace ninguna petición a GitHub.
4. **AC-004** — **Given** la app instalada sin conexión o con error de GitHub (404, 500, JSON inválido o manifiesto inexistente), **When** termina la comprobación, **Then** no aparece el botón, no se muestra ningún error ni aviso en pantalla, la app sigue funcionando y la comprobación se reintenta en el siguiente ciclo.

---

### User Story 2 - Descargar y aplicar solo los archivos necesarios (Priority: P1)

Como persona que usa la app instalada, quiero que al pulsar `Actualizar` la app descargue solo
los archivos que cambiaron, compruebe su integridad, reemplace únicamente esos archivos en la
carpeta de la app y se reinicie con la versión nueva, sin tocar mis colecciones, proyectos,
historial ni la configuración de IA.

**Why this priority**: Es el valor central. Una actualización que descarga todo, pisa datos de
usuario o deja la app a medias es peor que actualizar a mano.

**Independent Test**: Se puede probar publicando dos compilaciones con un archivo de la web
distinto, pulsando `Actualizar` en la app instalada y comprobando qué URLs se descargan, que
los archivos sin cambios conservan su fecha, que los obsoletos se borran, que los datos de
usuario quedan intactos y que la app se reabre con el commit nuevo.

**Acceptance Scenarios**:

1. **AC-005** — **Given** el botón `Actualizar` visible, **When** el usuario pulsa `Cerrar`/`Cancelar` en la confirmación, **Then** no se descarga ni se modifica ningún archivo, el botón sigue visible y no cambia el estado de la app.
2. **AC-006** — **Given** el botón `Actualizar` visible, **When** el usuario confirma la instalación, **Then** la app descarga solo los archivos del manifiesto cuyo hash SHA-256 no coincide con el archivo local o que faltan localmente, no pide los archivos idénticos, muestra `Descargando…` con el botón deshabilitado y después `Aplicando…` mientras reemplaza archivos.
3. **AC-007** — **Given** una descarga y verificación correctas, **When** la app aplica la actualización, **Then** la carpeta de la app contiene los archivos nuevos, los archivos de `web/` que ya no están en el manifiesto se eliminan, `build-info.json` queda con el commit y la versión nuevos, los archivos de `%APPDATA%\HttpMotion\data` no cambian ni en contenido ni en fecha, y la app se reinicia sola; tras el reinicio el botón ya no aparece.
4. **AC-008** — **Given** una descarga cuyo hash o tamaño no coincide con el manifiesto, **When** la app verifica los archivos, **Then** no se reemplaza ningún archivo de la app, se borra la descarga temporal, se muestra `El archivo descargado está dañado. Inténtalo de nuevo.` y el botón pasa a `Reintentar`.
5. **AC-009** — **Given** un fallo al escribir en la carpeta de la app (permisos, disco lleno o archivo bloqueado), **When** la app intenta aplicar la actualización, **Then** restaura los archivos que ya había reemplazado o borrado, borra la descarga temporal, muestra `No se pudo escribir en la carpeta de la app. Reinstala HttpMotion.` y el botón pasa a `Reintentar`.
6. **AC-010** — **Given** una instalación en curso, **When** el usuario pulsa de nuevo el botón o llega otra comprobación de actualización, **Then** no se inicia una segunda descarga ni se pisan archivos y el botón permanece deshabilitado hasta terminar o fallar.

---

### User Story 3 - Publicar cada cambio como actualización precompilada (Priority: P2)

Como persona que mantiene el repositorio, quiero que cada funcionalidad o spec implementada se
precompile en una carpeta versionada del repositorio con un comando, y que al subir los cambios
a `main` la app instalada pueda encontrarlos, para no compilar a mano ni publicar archivos a
mano en cada entrega.

**Why this priority**: Sin el paso de publicación no hay nada que la app instalada pueda
descargar. El botón y la descarga dependen de que `updates/` exista y corresponda al commit
subido.

**Independent Test**: Se puede probar ejecutando `rush build` y `rushx pack-update` en
`apps/desktop`, revisando `updates/latest.json` y `updates/files/**`, subiendo el commit y
comprobando que la app instalada muestra el botón y que CI acepta el commit.

**Acceptance Scenarios**:

1. **AC-011** — **Given** el repositorio con `rush build` recién ejecutado, **When** se ejecuta `rushx pack-update` en `apps/desktop`, **Then** se crea o actualiza `updates/latest.json` con `schema: 1`, el hash completo del commit `HEAD`, la versión de `apps/desktop/package.json`, `publishedAt`, `notes` y la lista completa de archivos con `path`, `sha256` y `size`; y `updates/files/` contiene `main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json` y `web/**` (incluido `web/updater-lib.cjs`) con hashes iguales a los del manifiesto; los archivos viejos de `updates/files/` que ya no existen se eliminan.
2. **AC-012** — **Given** falta la compilación del API o de la web, o no se puede determinar el commit de Git, **When** se ejecuta `rushx pack-update`, **Then** el comando falla con código distinto de cero y un mensaje en español que nombra lo que falta (por ejemplo `Falta apps/api/dist/desktop.js. Ejecuta "rush build" antes de empaquetar.` o `No se pudo determinar el commit de Git.`), sin modificar `updates/`.
3. **AC-013** — **Given** un push a `main`, **When** CI ejecuta la verificación de actualizaciones con `fetch-depth: 0`, **Then** acepta el manifiesto si su `commit` es igual o ancestro de `GITHUB_SHA` y los archivos de runtime de `updates/files/**` (`main.cjs`, `preload.cjs`, `api.cjs` y `web/**`) coinciden byte a byte con la compilación actual de `apps/desktop` (de `build-info.json` solo valida que la versión coincida con `apps/desktop/package.json`); falla con el mensaje `La carpeta updates/ no corresponde al commit actual. Ejecuta "rushx pack-update" en apps/desktop y sube los cambios.` si el manifiesto falta, no es válido, el `commit` no es actual ni ancestro o los archivos no coinciden; en éxito pasa.
4. **AC-014** — **Given** un manifiesto con una ruta no permitida (`../`, ruta absoluta, `main.cjs` fuera de la lista o extensión no permitida) o con más de 400 archivos o más de 20 MB en total, **When** la app o el empaquetador lo valida, **Then** se rechaza: la app no muestra el botón y `pack-update` no genera manifiestos inválidos.

---

### User Story 4 - Estados, avisos y accesibilidad del botón (Priority: P3)

Como persona que actualiza con teclado o lector de pantalla, quiero que el botón y sus estados
sean claros, accesibles y no bloqueen el trabajo, para saber qué está pasando y poder
reintentar sin reiniciar a mano.

**Why this priority**: La actualización descarga, reemplaza archivos y reinicia la app; el
usuario necesita saber en qué paso está y qué hacer si falla.

**Independent Test**: Se puede probar con un lector de pantalla y teclado recorriendo la barra
con actualización disponible, durante la descarga, durante el error y tras confirmar.

**Acceptance Scenarios**:

1. **AC-015** — **Given** la barra superior con cualquier estado de actualización, **When** se usa el teclado y el lector de pantalla, **Then** el botón se alcanza con Tab después de `+ Nueva request` y antes de los botones de ventana (en escritorio), tiene nombre accesible `Instalar actualización` y muestra los textos `Actualizar`, `Descargando…`, `Aplicando…` o `Reintentar` según el estado; mientras descarga o aplica tiene `aria-busy="true"` y está deshabilitado; el anuncio `Actualización instalada. Reiniciando…` usa `role="status"`.
2. **AC-016** — **Given** la app se cerró a mitad de una descarga o aplicación, **When** se vuelve a abrir, **Then** las carpetas temporales de esa actualización se limpian, la app arranca normal y, si quedan archivos a medio reemplazar, se restauran desde la copia de respaldo antes de mostrarse.
3. **AC-017** — **Given** la app instalada con `build-info.json` ausente o corrupto, **When** hace la comprobación de actualización, **Then** trata el commit instalado como desconocido, muestra el botón si hay manifiesto válido y, tras aplicar, escribe un `build-info.json` válido.

---

### Edge Cases

- Sin conexión al arrancar: la comprobación falla en silencio; se reintenta cada 30 minutos mientras la app esté abierta y no se muestra error.
- `updates/latest.json` devuelto por la caché de GitHub: la comprobación usa la URL con un parámetro anticaché o `cache: 'no-store'` para evitar manifiestos viejos.
- Commit nuevo sin `updates/` actualizado: CI en `main` lo bloquea; la app instalada no muestra botón si el manifiesto no existe o no es válido.
- Commit que solo cambia documentación o specs: `pack-update` también se ejecuta; si la versión publicada en `updates/latest.json` es igual o menor que la instalada, la app no muestra el botón aunque cambien los hashes o el commit del manifiesto. Si se sube la versión en `apps/desktop/package.json`, el botón aparece y la app descarga solo los archivos con hash distinto, actualiza `build-info.json` y se reinicia.
- Empate o carrera entre dos comprobaciones: solo hay una comprobación en curso; una comprobación no pisa el estado `downloading` ni `applying`.
- El usuario está enviando una request o tiene cambios sin guardar cuando pulsa `Actualizar`: la confirmación avisa de que la app se reiniciará; si cancela, no pasa nada.
- Instalación por máquina en `Program Files` sin permisos de escritura: la aplicación falla al aplicar y muestra el error de permisos; no deja archivos a medias.
- Antivirus o Windows bloquean `main.cjs` o `api.cjs` durante el reemplazo: se trata como fallo de escritura y se hace rollback.
- Archivo local en `web/` que no está en el manifiesto nuevo (asset con hash viejo): se borra al aplicar; solo dentro de `web/`.
- El manifiesto tiene `notes` largas o caracteres raros: se aceptan como texto plano, máximo 200 caracteres, sin mostrar HTML.
- Usuario con la app abierta dos veces: el bloqueo de segunda instancia existente evita dos actualizadores a la vez.
- El instalador NSIS no cambia en esta feature: una actualización no reemplaza el `.exe`, Electron, Node ni el desinstalador.
- En Linux (AppImage y `.deb`), la carpeta de instalación es de solo lectura; desde la spec 012 el bootstrap carga el runtime escribible de `<userData>/runtime`, así que la misma actualización precompilada se aplica sin permisos de administrador.
- La carpeta del repositorio con los archivos precompilados crece con cada commit: solo se guarda el último conjunto en `updates/files/`; el historial queda en Git.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El repositorio MUST incluir una carpeta `updates/` versionada con `latest.json` y `files/` que contenga la compilación del proyecto (`main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json` y `web/**`).
- **FR-002**: El proyecto MUST ofrecer un comando `rushx pack-update` en `apps/desktop` que compile la salida a `updates/` desde los artefactos de `rush build`, con el commit de `HEAD` y hashes SHA-256 de cada archivo.
- **FR-003**: `pack-update` MUST fallar con un mensaje en español y sin tocar `updates/` si falta la compilación, no hay commit de Git o el manifiesto resultante excede límites.
- **FR-004**: CI en `main` MUST usar `fetch-depth: 0` y fallar si `updates/latest.json` no existe, no es válido, su `commit` no es actual ni ancestro de `GITHUB_SHA` o los archivos de runtime de `updates/files/**` (`main.cjs`, `preload.cjs`, `api.cjs` y `web/**`) no coinciden con la compilación actual de `apps/desktop`; el mensaje de error es el mismo de AC-013.
- **FR-005**: La app de escritorio empaquetada MUST comprobar `updates/latest.json` del repositorio público `leonardoburgosd/httpmotion` al arrancar y cada 30 minutos, y MUST comparar la versión semántica de `build-info.json` con la versión del manifiesto.
- **FR-006**: La app MUST mostrar un único botón `Actualizar` en la zona derecha de la barra superior solo cuando hay un manifiesto válido con versión mayor que la instalada (o si `build-info.json` falta o está corrupto); MUST ocultarlo en desarrollo, al día, con versión igual o menor, sin conexión o con error de comprobación. No existe versión web del producto.
- **FR-007**: El botón MUST pedir confirmación antes de instalar y, si se cancela, MUST NOT descargar ni modificar nada.
- **FR-008**: Al confirmar, la app MUST descargar desde GitHub solo los archivos del manifiesto cuyo hash no coincide con el local o que faltan, y MUST NOT descargar los idénticos.
- **FR-009**: La app MUST verificar SHA-256 y tamaño de cada archivo descargado antes de reemplazar nada; si falla, MUST abortar sin tocar la instalación y mostrar el error de archivo dañado.
- **FR-010**: La app MUST reemplazar únicamente archivos gestionados dentro de su carpeta (`main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json`, `web/**`), eliminar los de `web/**` que ya no estén en el manifiesto y no tocar nunca el directorio de datos de usuario.
- **FR-011**: La app MUST hacer rollback de los archivos reemplazados o borrados si falla la escritura y mostrar el error de permisos.
- **FR-012**: Tras aplicar, la app MUST cerrar el API local y reiniciarse; el reinicio MUST escribir el nuevo `build-info.json` como último paso de la aplicación.
- **FR-013**: La app MUST aceptar únicamente URLs HTTPS del repositorio `leonardoburgosd/httpmotion` y rutas del manifiesto dentro de la lista permitida; cualquier otra ruta o URL MUST rechazarse.
- **FR-014**: La app MUST impedir actualizaciones concurrentes y MUST limpiar restos temporales de actualizaciones interrumpidas al arrancar.
- **FR-015**: El botón MUST representar los estados oculto, disponible, descargando, aplicando, error y éxito, con textos, `aria-busy`, `disabled` y anuncio `role="status"` según el contrato de UI.
- **FR-016**: La app MUST seguir funcionando normal si el manifiesto, el `build-info.json` o la comprobación fallan, sin guardar fallos de red esperables como reportes ni bloquear el trabajo.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- **Types**:
  - `BuildInfo = { version: string; commit: string; builtAt?: string }` (compatible con la forma de la spec 002; `builtAt` es aditivo).
  - `UpdateFile = { path: string; sha256: string; size: number }`.
  - `UpdateManifest = { schema: 1; commit: string; version: string; publishedAt: string; notes: string; files: UpdateFile[] }`.
  - `UpdatePhase = 'checking' | 'idle' | 'available' | 'downloading' | 'applying' | 'installed' | 'error'`.
  - `UpdateState = { phase: UpdatePhase; available: { commit: string; version: string; notes: string } | null; progress: { done: number; total: number } | null; error: string | null }`.
- **Pure functions** (sin red ni disco): `parseUpdateManifest(value: unknown): UpdateManifest | null` valida el JSON campo a campo; `isAllowedUpdatePath(path: string): boolean` acepta `main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json` y `web/<ruta relativa>` sin `..`, sin `\` y sin rutas absolutas; `diffUpdateFiles(manifest, localHashes): UpdateFile[]` devuelve solo los archivos a descargar; `validUpdateUrl(url: string): boolean` acepta solo `https://raw.githubusercontent.com/leonardoburgosd/httpmotion/` seguido de `main/` o un SHA de 40 hex.
- **Validation rules**: `schema === 1`; `commit` 40 hex; `version` texto corto; `notes` ≤ 200; `files` 1–400 entradas; `path` único y permitido; `sha256` 64 hex; `size` entero 0–10 MB; suma de `size` ≤ 20 MB; sin campos extra obligatorios.
- **Breaking change**: no. Todo es aditivo.

#### External HTTP (GitHub, solo lectura)

| Método | URL | Respuesta | Uso |
| ------ | --- | --------- | --- |
| `GET` | `https://raw.githubusercontent.com/leonardoburgosd/httpmotion/main/updates/latest.json` (con `cache: 'no-store'` o parámetro anticaché) | `200` JSON `UpdateManifest` | Comprobar si hay commit nuevo |
| `GET` | `https://raw.githubusercontent.com/leonardoburgosd/httpmotion/main/updates/files/<path>` | `200` bytes del archivo | Descargar cada archivo a actualizar |

- Sin token, sin autenticación y sin telemetría. Solo HTTPS. Tiempo máximo por petición: 15 s; la descarga total, 60 s.
- Errores de red o HTTP se tratan como «sin actualización» en la comprobación y como error visible durante la descarga.

#### Desktop (`apps/desktop`)

| Canal IPC | Dirección | Payload | Respuesta |
| --------- | --------- | ------- | --------- |
| `update:get-state` | web → principal | — | `UpdateState` |
| `update:check` | web → principal | — | `UpdateState` (comprueba ahora) |
| `update:install` | web → principal | — | `{ ok: true }` o `{ ok: false, error: string }` |
| `update:state-changed` | principal → web | `UpdateState` | — |

- `preload.cjs` expone `window.httpmotionUpdater: UpdateBridge` con `getState()`, `check()`, `install()` y `onStateChange(cb)`; no expone `ipcRenderer` ni APIs de Node.
- La comprobación, descarga y aplicación viven en el proceso principal de Electron; la web solo pinta el estado. En desarrollo (`app.isPackaged === false`) el puente no se expone y no se hace ninguna petición.
- Desde la spec 012, la app instalada arranca con `apps/desktop/bootstrap.cjs`, que carga `main.cjs` desde `<userData>/runtime` (`%APPDATA%\HttpMotion\runtime` en Windows y `~/.config/HttpMotion/runtime` en Linux) y expone `HTTPMOTION_RUNTIME_DIR`; `main.cjs` usa esa carpeta como raíz de archivos gestionados y conserva `app.getAppPath()` como respaldo para instalaciones 0.4.0 anteriores. El directorio de datos (`HTTPMOTION_DATA_DIR`) queda fuera.
- Aplicar: descargar a `<temp>/httpmotion-update-<id>/`, verificar, copiar los archivos actuales que se van a reemplazar o borrar a `<temp>/httpmotion-update-<id>-backup/`, mover los nuevos, borrar obsoletos de `web/`, escribir `build-info.json`, borrar temporales y hacer `app.relaunch()` + `app.quit()` tras cerrar el API. Al arrancar se limpian temporales y se restaura el backup si existe uno sin completar.
- `pack-update`: script `scripts/pack-update.mjs` añadido a los scripts de `apps/desktop/package.json`; requiere `rush build` y `prepare` previos; escribe `updates/latest.json` y `updates/files/**` en la raíz del repo y elimina el contenido anterior de `updates/files/`. `updates/` no está en `.gitignore`.
- CI: `.github/workflows/ci.yml` usa `fetch-depth: 0` y añade un paso en `push` a `main` (después de `Rush build`) que ejecuta `scripts/verify-update.mjs`. La lógica vive en `scripts/verify-update-lib.mjs`: acepta `latest.json.commit === GITHUB_SHA` o un ancestro alcanzable con `git merge-base --is-ancestor`, compara `updates/files/**` con el manifiesto y con los artefactos recién construidos de `apps/desktop` (`main.cjs`, `preload.cjs`, `api.cjs`, `web/**`), y de `build-info.json` solo exige JSON válido con la versión de `apps/desktop/package.json`. En local usa `HEAD` cuando no existe `GITHUB_SHA`. El mensaje de error no cambia.
- `prepare.mjs` copia `apps/desktop/updater-lib.cjs` a `apps/desktop/web/updater-lib.cjs`; `main.cjs` lo requiere desde `./web/updater-lib.cjs`. Así el archivo viaja dentro de `web/**` y las versiones anteriores instaladas (`0.3.0`) aceptan el manifiesto y el archivo al actualizar. `updater-lib.cjs` expone la función pura `isUpdateAvailable({ manifest, installedVersion })`: devuelve verdadero solo si la versión del manifiesto es semánticamente mayor que la instalada, o si la instalada falta o es inválida. Los hashes de los archivos no deciden la visibilidad del botón: solo qué archivos se descargan al confirmar.
- El instalador NSIS, `main.cjs` sin empaquetar y el icono del ejecutable no se actualizan por este canal.

#### HTTP (`apps/api`)

- Sin cambios. No hay endpoints nuevos ni cambios en los existentes.
- El API local se cierra antes de reiniciar y vuelve a arrancar en el nuevo proceso; no gestiona actualizaciones.

#### UI (`apps/web`)

- **Screen/component**: nuevo componente `UpdateButton` (`apps/web/src/components/UpdateButton.tsx`), montado en la zona derecha de la barra superior (en `TitleBar` de la spec 003 o en el `<header>` actual) a la izquierda de `+ Nueva request`. Lee el puente desde `window.httpmotionUpdater`; si no existe, no renderiza nada.
- **Props/state**: sin props obligatorias; estado local `UpdateState` (inicial `phase: 'idle'`) y `confirming: boolean`; se suscribe a `onStateChange` al montar y pide el estado inicial con `getState()`; al montar en escritorio llama a `check()` una vez.
- **States**: `hidden` en `idle`, `checking` e instalado después de reiniciar; `available` botón `Actualizar`; `downloading` botón `Descargando…` deshabilitado con `aria-busy="true"`; `applying` botón `Aplicando…` deshabilitado con `aria-busy="true"`; `error` botón `Reintentar` más texto de error visible junto al botón; `success` texto `Actualización instalada. Reiniciando…` con `role="status"` antes del reinicio.
- **Interactions**: clic en `Actualizar` abre una confirmación en la propia UI (diálogo modal con `role="dialog"` y `aria-modal="true"`) con el texto `¿Instalar la actualización? La app se reiniciará.` y botones `Cancelar` y `Instalar`; confirmar llama a `install()`; cancelar cierra sin hacer nada. `Reintentar` llama a `install()` de nuevo. Escape cierra la confirmación sin instalar.
- **Accessibility**: botón con `type="button"`, `aria-label="Instalar actualización"`, `title` con el commit corto y la versión (`Actualización disponible: <commit7> · v<version>`), `disabled` y `aria-busy` en descarga/aplicación; foco visible; orden de tabulación: `+ Nueva request` → `Actualizar` → botones de ventana; estados de error y éxito anunciados con `role="status"`.
- **Copy (es)**: `Actualizar`, `Descargando…`, `Aplicando…`, `Reintentar`, `Actualización instalada. Reiniciando…`, `¿Instalar la actualización? La app se reiniciará.`, `Instalar`, `Cancelar`, `Instalar actualización`, `El archivo descargado está dañado. Inténtalo de nuevo.`, `No se pudo escribir en la carpeta de la app. Reinstala HttpMotion.`, `No se pudo comprobar la actualización.` (solo si el usuario pulsa `Reintentar` y vuelve a fallar la red).

#### Persistence (`apps/desktop/build-info.json` y `updates/latest.json`)

- **`apps/desktop/build-info.json`** (en la carpeta de la app instalada, incluido en `files` del manifiesto): `{ "version": "0.1.0", "commit": "<40 hex>", "builtAt": "<ISO>" }`. Ausencia o archivo corrupto: se trata como commit desconocido, no impide arrancar.
- **`updates/latest.json`** (raíz del repo, versionado): `UpdateManifest` con `schema: 1`. Se sobrescribe en cada publicación; `updates/files/**` contiene el conjunto completo actual.
- **`updates/files/**`**: copia exacta de `apps/desktop/main.cjs`, `apps/desktop/preload.cjs`, `apps/desktop/api.cjs`, `apps/desktop/build-info.json` y `apps/desktop/web/**` (incluido `web/updater-lib.cjs`) tras `prepare`.
- No cambia `apps/api/data/store.json` ni `ai-config.json`; el actualizador no lee ni escribe en el directorio de datos.
- No se persiste el estado de la actualización entre reinicios; tras reiniciar se vuelve a comprobar desde cero.

### Key Entities *(include if feature involves data)*

- **Manifiesto de actualización**: describe el commit, la versión, las notas y la lista de archivos con tamaño y hash de la compilación publicada.
- **Compilación instalada**: archivos de la app en `resources/app` más `build-info.json` con la versión y el commit actuales.
- **Estado de actualización**: fase visible del actualizador (`checking`, `idle`, `available`, `downloading`, `applying`, `installed`, `error`), con el commit disponible, el progreso y el error.
- **Conjunto gestionado**: archivos que el actualizador puede reemplazar o borrar (`main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json`, `web/**`, incluido `web/updater-lib.cjs`).

### Non-Goals *(mandatory)*

- Actualizar automáticamente sin que la persona pulse el botón y confirme.
- Parches binarios diferenciales, compresión delta ni descarga reanudable.
- Firmar manifiestos o archivos, verificar autoría con claves o usar tokens de GitHub.
- Actualizar el `.exe`, Electron, Node, el instalador NSIS, el desinstalador o el icono del ejecutable.
- Canales beta, alfa, ramas distintas de `main`, rollback a versiones anteriores desde la interfaz ni historial de actualizaciones.
- Soportar repositorios privados, otros propietarios del repositorio o URLs configurables por el usuario.
- Publicar o actualizar una versión web: el proyecto es solo de escritorio y el actualizador solo funciona en la app empaquetada.
- Mostrar notas de la versión completas, changelog ni barra de progreso con porcentaje.
- Guardar logs de actualización en el directorio de datos del usuario.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En el 100 % de los arranques de la app instalada con una versión publicada mayor que la instalada, el botón `Actualizar` aparece sin acción del usuario; con la misma versión o una menor, sin conexión o en error, no aparece ningún botón ni aviso, aunque cambien archivos o el commit.
- **SC-002**: En una actualización con archivos sin cambios, la app descarga solo los archivos con hash distinto o faltantes; 0 archivos idénticos se descargan.
- **SC-003**: Tras aplicar una actualización fallida por hash o por escritura, el 100 % de los archivos gestionados queda como antes de intentarlo y los datos de usuario no se modifican en ningún caso.
- **SC-004**: Tras una actualización correcta y el reinicio, la app muestra el commit nuevo en `build-info.json`, el botón desaparece y los flujos existentes funcionan.
- **SC-005**: El 100 % de los commits subidos a `main` con `updates/latest.json` desactualizado es rechazado por CI con el mensaje definido; `rushx pack-update` genera un manifiesto válido en el 100 % de los casos con `rush build` previo.
- **SC-006**: Ningún `AC-*` de esta feature rompe `rush build`, `rush test` ni `rush lint`, y no se añaden dependencias de red ni de terceros: se usa `fetch` y `node:fs`/`node:crypto`.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-011 | `[AC-011] genera carpeta updates` |
| FR-002 | AC-011 | `[AC-011] pack-update escribe manifiesto` |
| FR-003 | AC-012 | `[AC-012] pack-update falla sin build` |
| FR-004 | AC-013 | `[AC-013] CI acepta ancestro y exige la compilacion actual` |
| FR-005 | AC-001, AC-002 | `[AC-001] oculta el boton al dia` |
| FR-006 | AC-002, AC-003, AC-004 | `[AC-002] muestra el boton si cambian version o archivos` |
| FR-007 | AC-005 | `[AC-005] cancelar no descarga` |
| FR-008 | AC-006 | `[AC-006] descarga solo archivos cambiados` |
| FR-009 | AC-008 | `[AC-008] aborta si el hash no coincide` |
| FR-010 | AC-007 | `[AC-007] reemplaza solo archivos gestionados` |
| FR-011 | AC-009 | `[AC-009] restaura archivos si falla la escritura` |
| FR-012 | AC-007 | `[AC-007] reinicia tras aplicar` |
| FR-013 | AC-014 | `[AC-014] rechaza rutas y manifiestos invalidos` |
| FR-014 | AC-010, AC-016 | `[AC-010] ignora instalaciones concurrentes` |
| FR-015 | AC-015 | `[AC-015] estados accesibles del boton` |
| FR-016 | AC-004, AC-017 | `[AC-017] tolera build-info ausente` |

## Assumptions

- El repositorio `leonardoburgosd/httpmotion` es público y la rama de publicación es `main`; `raw.githubusercontent.com` sirve `updates/` y los archivos sin autenticación.
- Quien puede subir a `main` puede ejecutar código en las apps instaladas al publicar una actualización; es el mismo nivel de confianza que el instalador. No se añade firma en esta versión.
- La app instalada con NSIS se instala por usuario en una carpeta escribible; si se instala por máquina sin permisos, la actualización falla con el error de permisos y se pide reinstalar.
- El instalador NSIS sigue siendo el mismo de la versión `0.1.0`; las actualizaciones no cambian la versión del ejecutable ni del instalador.
- `updates/files/` guarda solo la última compilación completa (sin subcarpetas por commit) y el historial queda en Git; la verificación por SHA-256 evita aplicar archivos de una caché vieja.
- La ventana de reporte de fallos (spec 002) no participa en las actualizaciones; solo la ventana principal muestra el botón.
- Las pruebas automatizadas de la web y del actualizador usan dobles para el puente y para la red; la descarga real desde GitHub y el reinicio de Electron se verifican a mano en una instalación empaquetada.
- Las comprobaciones periódicas cada 30 minutos se hacen mientras la app está abierta, sin temporizador en segundo plano cuando la app está cerrada.
- La carpeta `updates/` se actualiza en el mismo commit que la funcionalidad o spec implementada, ejecutando `rushx pack-update` después de `rush build`; CI en `main` lo comprueba.
