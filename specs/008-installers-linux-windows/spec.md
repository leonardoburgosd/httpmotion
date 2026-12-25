# Feature Specification: Instaladores de Windows y Linux con versión actualizada

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Generar los instaladores con su versión actualizada para Linux y Windows en una carpeta nueva."

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Instalador de Windows en la carpeta nueva (Priority: P1)

Como persona que distribuye HttpMotion en Windows, quiero que un comando genere el instalador
NSIS con la versión actual de la app dentro de una carpeta nueva del repositorio
(`installers/<versión>/`), con sumas de verificación, para publicarlo sin buscar archivos en
`apps/desktop/release` ni renombrar nada a mano.

**Why this priority**: El instalador de Windows ya existe y es la plataforma principal; llevarlo
a la carpeta nueva con la versión correcta es la base del resto del trabajo.

**Independent Test**: Se puede probar en Windows ejecutando `rush build` y `rushx installers` en
`apps/desktop`, e instalando el `.exe` resultante para ver la versión en el instalador y en la
app.

**Acceptance Scenarios**:

1. **AC-001** — **Given** el repositorio en Windows con `rush build` recién ejecutado y la versión `X.Y.Z` en `apps/desktop/package.json`, **When** se ejecuta `rushx installers` en `apps/desktop`, **Then** se crea `installers/X.Y.Z/HttpMotion-Setup-X.Y.Z.exe` junto a los archivos de verificación, y el instalador muestra la versión `X.Y.Z` en su nombre y en «Aplicaciones instaladas» de Windows.
2. **AC-002** — **Given** el instalador generado, **When** se instala en Windows, **Then** crea los accesos directos con el nombre `HttpMotion`, usa el icono de la app (spec 004), la app arranca, muestra la versión `X.Y.Z` y sus datos viven en `%APPDATA%\HttpMotion\data`.

---

### User Story 2 - Instaladores de Linux en la misma carpeta (Priority: P1)

Como persona que usa HttpMotion en Linux, quiero que el mismo comando en Linux genere un
AppImage y un paquete `.deb` con la versión actual en `installers/<versión>/`, para instalar o
ejecutar la app sin compilar ni depender de Node.js.

**Why this priority**: Linux es la plataforma nueva. Sin sus instaladores, la feature solo
cumple la mitad del pedido.

**Independent Test**: Se puede probar en Linux (o en el job de CI de Ubuntu), ejecutando
`rush build` y `rushx installers` en `apps/desktop`, y ejecutando el AppImage o instalando el
`.deb`.

**Acceptance Scenarios**:

1. **AC-003** — **Given** el repositorio en Linux con `rush build` recién ejecutado y la versión `X.Y.Z`, **When** se ejecuta `rushx installers` en `apps/desktop`, **Then** se crean `installers/X.Y.Z/HttpMotion-X.Y.Z-x64.AppImage` (con permiso de ejecución) y `installers/X.Y.Z/HttpMotion-X.Y.Z-amd64.deb`, y ambos tienen `X.Y.Z` en sus metadatos (nombre, control del paquete y versión mostrada por la app).
2. **AC-004** — **Given** el AppImage y el `.deb` generados, **When** se ejecuta el AppImage o se instala el `.deb` con `dpkg`/`apt` en una máquina Linux limpia sin Node.js, **Then** la app abre la ventana `HttpMotion`, arranca su API local, guarda los datos en `~/.config/HttpMotion/data` y aparece en el menú de aplicaciones con su icono y nombre.

---

### User Story 3 - Carpeta nueva, versión única y verificación (Priority: P2)

Como persona que distribuye la app, quiero que todos los instaladores salgan de la versión de
`apps/desktop/package.json`, se junten en `installers/<versión>/` con un manifiesto y sumas
SHA-256, y que la carpeta no se suba a Git, para publicar artefactos verificables sin mezclar
versiones ni enviar binarios al repositorio.

**Why this priority**: Evita instaladores con versiones viejas o mezcladas y permite verificar
la descarga; sin esto la entrega no es fiable.

**Independent Test**: Se puede probar generando instaladores para dos versiones distintas,
comprobando las carpetas `installers/0.1.0/` y `installers/0.2.0/`, el manifiesto, las sumas con
`sha256sum -c`, y que `git status` no muestra los binarios.

**Acceptance Scenarios**:

1. **AC-005** — **Given** ejecuciones de `rushx installers` en Windows y en Linux para la versión `X.Y.Z`, **When** se revisa `installers/X.Y.Z/`, **Then** contiene el instalador de Windows, el AppImage y el `.deb`, `SHA256SUMS.txt` con una línea por archivo y `installers.json` con `version`, `commit`, `builtAt` y la lista de archivos con `name`, `platform`, `arch`, `size` y `sha256`; todas las sumas coinciden con los bytes reales.
2. **AC-006** — **Given** la versión cambia de `0.1.0` a `0.2.0` en `apps/desktop/package.json`, **When** se vuelve a ejecutar `rushx installers`, **Then** los archivos nuevos se crean en `installers/0.2.0/` con `0.2.0` en nombres y metadatos, la app empaquetada informa `0.2.0`, y `installers/0.1.0/` queda intacta.
3. **AC-007** — **Given** falta la compilación del API o de la web, o la versión de `apps/desktop/package.json` no es semántica válida (`X.Y.Z`), **When** se ejecuta `rushx installers`, **Then** el comando falla con código distinto de cero y un mensaje en español que nombra el problema, sin crear ni modificar archivos en `installers/<versión>/`.
4. **AC-008** — **Given** la carpeta `installers/` con instaladores generados, **When** se ejecuta `git status`, **Then** los binarios y los archivos generados de `installers/` no aparecen como cambios pendientes porque la carpeta está ignorada por Git.
5. **AC-011** — **Given** una compilación repetida de la misma versión en la misma plataforma, **When** se ejecuta `rushx installers` otra vez, **Then** los archivos de esa plataforma se reemplazan sin duplicar entradas en `installers.json` ni en `SHA256SUMS.txt`, y los archivos de la otra plataforma se conservan.

---

### User Story 4 - Generar ambos instaladores desde CI (Priority: P3)

Como persona que mantiene el repositorio, quiero un flujo que se ejecute al subir a `main`, de
forma manual o por etiqueta, compile en Windows y en Linux, junte los instaladores en
`installers/<versión>/` y publique siempre una GitHub Release `v<versión>` con todos los
artefactos, para no depender de tener a mano una máquina de cada sistema ni de descargar
artefactos temporales de Actions.

**Why this priority**: Windows y Linux no se pueden compilar de forma fiable en el mismo equipo;
CI es la forma reproducible de obtener y distribuir la carpeta completa desde GitHub.

**Independent Test**: Se puede probar subiendo un cambio a `main`, lanzando el flujo manual o
creando un tag `vX.Y.Z` en GitHub Actions, y comprobando que la release `vX.Y.Z` contiene las
tres variantes, el manifiesto y las sumas verificables.

**Acceptance Scenarios**:

1. **AC-009** — **Given** el flujo de trabajo de instaladores, **When** se ejecuta por un push a `main`, manualmente o por un tag `vX.Y.Z`, **Then** corre en `windows-latest` y `ubuntu-latest`, cada uno ejecuta `rush install`, `rush build` y `rushx installers` en `apps/desktop`, y el job final junta ambos resultados en un artefacto único `HttpMotion-installers-X.Y.Z` con `installers/X.Y.Z/` completo (Windows, AppImage, deb, `SHA256SUMS.txt`, `installers.json`); si falta una plataforma, el flujo falla.
2. **AC-010** — **Given** un tag `vX.Y.Z` cuyo valor no coincide con la versión de `apps/desktop/package.json`, **When** el flujo se ejecuta, **Then** falla antes de compilar con el mensaje `La etiqueta vX.Y.Z no coincide con la versión Y.Y.Y de apps/desktop/package.json.`; el flujo no usa secretos externos.
3. **AC-012** — **Given** un push a `main`, una ejecución manual o un tag `vX.Y.Z` que termina de juntar y verificar los instaladores, **When** el job final se ejecuta, **Then** publica o actualiza la GitHub Release `vX.Y.Z` con `HttpMotion-Setup-X.Y.Z.exe`, `HttpMotion-X.Y.Z-x64.AppImage`, `HttpMotion-X.Y.Z-amd64.deb`, `SHA256SUMS.txt` e `installers.json` usando el token integrado de GitHub (`github.token`), sin secretos externos, de modo que los instaladores quedan siempre disponibles en GitHub.

---

### Edge Cases

- Construir el instalador de Linux en Windows: no se intenta; `rushx installers` en Windows genera solo los de Windows y avisa en el resumen de que faltan los de Linux, que se generan en Linux o en CI.
- Construir el instalador de Windows en Linux: no se intenta; `rushx installers` en Linux genera solo AppImage y `.deb`.
- La carpeta `installers/<versión>/` no existe todavía: se crea. Si existe con archivos de otra versión, se deja intacta.
- Fallo a mitad de `electron-builder`: la carpeta nueva no queda con archivos parciales; se usa una carpeta temporal y solo se copia al terminar bien.
- Espacios o caracteres especiales en la ruta del repositorio: el script funciona igual.
- Recompilar tras cambiar solo los archivos fuente (misma versión): los artefactos de esa plataforma se reemplazan; `installers.json` y `SHA256SUMS.txt` se regeneran desde los archivos presentes.
- AppImage en sistemas sin FUSE: el AppImage funciona con `--appimage-extract-and-run`; no se cambia el formato.
- Sin conexión a internet en la primera compilación: `electron-builder` necesita descargar binarios de Electron y puede fallar; el mensaje de error se muestra tal cual y no deja archivos parciales.
- Actualizaciones precompiladas (spec 006 y spec 012): el AppImage es de solo lectura y el `.deb` se instala en `/opt`, pero el bootstrap carga la app desde `<userData>/runtime` (`~/.config/HttpMotion/runtime`), por lo que los instaladores de Linux también aplican actualizaciones desde `updates/` sin permisos de administrador. El instalador incluye `bootstrap.cjs` y `runtime-lib.cjs`.
- Icono en Linux: se reutiliza el PNG de `apps/desktop/assets/icon.png` (spec 004) como icono del escritorio y la ventana; si falta, falla el empaquetado con el mensaje de la spec 004.
- La versión de la app en ejecución (`build-info.json`) coincide con la del instalador generado; `updates/latest.json` (spec 006) usa la misma versión de `apps/desktop/package.json`.
- El `.deb` declara como dependencias lo que pide Electron en Ubuntu/Debian (`libgtk-3-0`, `libnss3`, `libasound2`, `libgbm1` y similares) para que `apt` las resuelva al instalar.
- El nombre de archivo del AppImage y del `.deb` se normaliza en el paso de recogida aunque `electron-builder` use otro nombre interno.
- La carpeta `apps/desktop/release/` sigue siendo la salida temporal de `electron-builder` y sigue ignorada; `installers/` es la carpeta entregable.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `apps/desktop/package.json` MUST ser la única fuente de la versión de los instaladores; MUST ser semántica `X.Y.Z`.
- **FR-002**: `rushx installers` en `apps/desktop` MUST requerir `rush build` y los artefactos de `prepare` y generar los instaladores de la plataforma actual con la versión vigente.
- **FR-003**: En Windows, el comando MUST generar un instalador NSIS x64 `HttpMotion-Setup-<versión>.exe` con la versión en el nombre, en el instalador y en la app.
- **FR-004**: En Linux, el comando MUST generar `HttpMotion-<versión>-x64.AppImage` (ejecutable) y `HttpMotion-<versión>-amd64.deb` x64, con la versión en el nombre, en el control del paquete y en la app.
- **FR-005**: Todos los artefactos MUST publicarse en la carpeta nueva `installers/<versión>/` en la raíz del repositorio, nunca directamente en `apps/desktop/release/`.
- **FR-006**: La carpeta MUST contener `SHA256SUMS.txt` (una línea `<sha256>  <archivo>` por artefacto) e `installers.json` con `{ version, commit, builtAt, files: [{ name, platform, arch, size, sha256 }] }`.
- **FR-007**: El comando MUST fallar con un mensaje en español y sin tocar `installers/` si falta la compilación, la versión no es válida o un icono obligatorio falta.
- **FR-008**: El comando MUST ser seguro ante fallos parciales: primero compila en una carpeta temporal y solo copia a `installers/<versión>/` cuando la compilación termina bien.
- **FR-009**: Recompilar la misma versión y plataforma MUST reemplazar los archivos de esa plataforma y regenerar `installers.json` y `SHA256SUMS.txt` sin duplicados, conservando los archivos de la otra plataforma.
- **FR-010**: Versiones anteriores en `installers/<otra-versión>/` MUST NOT modificarse ni borrarse.
- **FR-011**: `installers/` MUST estar en `.gitignore`; ningún binario de instalador se versiona.
- **FR-012**: La configuración de `electron-builder` MUST añadir los objetivos Linux (AppImage y deb, x64) con `productName` `HttpMotion`, `appId` `com.httpmotion.app`, icono de la spec 004, categoría de desarrollo y nombre de ejecutable `httpmotion`.
- **FR-013**: El flujo de CI de instaladores MUST ejecutarse en cada push a `main`, además de `workflow_dispatch` y tags `v*`, compilar Windows y Linux en matriz, juntar los resultados en un artefacto único con la estructura `installers/<versión>/` y fallar si falta una plataforma o si un tag `vX.Y.Z` no coincide con la versión de `apps/desktop/package.json`.
- **FR-014**: El flujo de CI MUST usar solo el token integrado de GitHub (`github.token`, con permiso `contents: write` en el job final para publicar la release) y MUST NOT requerir secretos externos ni hacer `git push`.
- **FR-015**: Los instaladores MUST incluir todo lo necesario para funcionar sin Node.js en la máquina destino, con el API compilado, la web y el icono, y los datos del usuario fuera de la carpeta de la app.
- **FR-016**: Los archivos generados MUST mantener el nombre de artefacto y el manifiesto coherentes aunque `electron-builder` use nombres internos distintos.
- **FR-017**: El flujo de CI MUST publicar o actualizar siempre la GitHub Release `v<versión>` con el `.exe`, el `.AppImage`, el `.deb`, `SHA256SUMS.txt` e `installers.json`; si la release ya existe, MUST reemplazar los assets con `--clobber` y MUST verificar las sumas antes de publicar.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- Sin cambios de tipos ni lógica. `BuildInfo` (spec 006) lleva la misma `version` que
  `apps/desktop/package.json`.

#### Carpeta de salida (`installers/<versión>/`, raíz del repositorio)

| Archivo | Plataforma | Descripción |
| ------- | ---------- | ----------- |
| `HttpMotion-Setup-<versión>.exe` | windows x64 | Instalador NSIS |
| `HttpMotion-<versión>-x64.AppImage` | linux x64 | AppImage ejecutable (`chmod +x`) |
| `HttpMotion-<versión>-amd64.deb` | linux x64 | Paquete Debian/Ubuntu |
| `SHA256SUMS.txt` | — | `sha256sum` de cada artefacto, formato `<64 hex>  <nombre>` |
| `installers.json` | — | `{ schema: 1, version, commit, builtAt, files }` |

- `installers.json`: `schema === 1`; `version` semántica; `commit` SHA de 40 hex o `desconocido`; `builtAt` ISO; `files` con `name` único, `platform` `windows` o `linux`, `arch` `x64`, `size` entero y `sha256` de 64 hex. Solo lista archivos presentes en la carpeta que correspondan a la versión.
- Regeneración: tras copiar los artefactos de la plataforma compilada, el script recalcula `SHA256SUMS.txt` e `installers.json` recorriendo los archivos presentes en `installers/<versión>/`; nunca deja entradas duplicadas ni de archivos inexistentes.
- `.gitignore`: se añade `installers/`.

#### Desktop (`apps/desktop`)

- Script nuevo `scripts/installers.mjs` (llamado por `rushx installers` en `apps/desktop`):
  1. Comprueba `apps/desktop/package.json` (`version` semántica `X.Y.Z`) y la existencia de `apps/api/dist/desktop.js`, `apps/web/dist/index.html` y los iconos requeridos; si falta algo, falla antes de compilar.
  2. Ejecuta `prepare` (bundle de `api.cjs` y copia de `web/`).
  3. Limpia o usa una carpeta temporal de salida; ejecuta `electron-builder` con la configuración de la plataforma actual: en Windows `--win nsis --x64`; en Linux `--linux AppImage deb --x64`.
  4. Comprueba que los artefactos esperados existen; normaliza los nombres a la tabla anterior; copia a `installers/<versión>/`; recalcula `SHA256SUMS.txt` e `installers.json`.
  5. Imprime un resumen en español con la carpeta de salida, los archivos y las plataformas generadas o pendientes.
- `package.json` (`build`):
  - `directories.output` sigue siendo `release` (temporal).
  - `win.target`: `[{ target: "nsis", arch: ["x64"] }]`; `nsis.artifactName`: `HttpMotion-Setup-${version}.${ext}`.
  - `linux`: `{ "target": [{ "target": "AppImage", "arch": ["x64"] }, { "target": "deb", "arch": ["x64"] }], "executableName": "httpmotion", "category": "Development", "synopsis": "Cliente HTTP local", "maintainer": "HttpMotion", "icon": "assets/icon.png", "desktop": { "entry": { "Name": "HttpMotion", "StartupWMClass": "HttpMotion" } } }`.
  - `deb`: `artifactName`: `HttpMotion-${version}-amd64.${ext}` (se admite normalizar en el script si `electron-builder` no aplica la plantilla); dependencias estándar de Electron en Debian/Ubuntu.
- `main.cjs`: sin cambios funcionales; en Linux `app.getPath('userData')` resuelve `~/.config/HttpMotion` y los datos quedan en `~/.config/HttpMotion/data`; el icono de la ventana se toma de `assets/icon.png`.
- CI: nuevo `.github/workflows/installers.yml`:
  - Disparadores: `push` a `main` y a tags `v*`, y `workflow_dispatch`.
  - Job `build` en matriz `[windows-latest, ubuntu-latest]`: checkout, Node 24, Rush install/build y `rushx installers` en `apps/desktop`; sube artefacto por plataforma.
  - Job `collect` en `ubuntu-latest` (necesita `[check-tag, build]` y permiso `contents: write`): descarga ambos artefactos, fusiona en `installers/<versión>/`, exige los tres instaladores (`HttpMotion-Setup-*.exe`, `*.AppImage`, `*.deb`), valida `sha256sum --check SHA256SUMS.txt` y sube `HttpMotion-installers-<versión>` (zip).
  - Publicación: en el mismo job `collect`, usa `gh release view` y `gh release create v<versión> --target <commit> --title "HttpMotion <versión>" --notes <notes de updates/latest.json>` o `gh release upload --clobber` con `GH_TOKEN: ${{ github.token }}` para adjuntar los cinco archivos de `installers/<versión>/` a la GitHub Release `v<versión>`.
  - Comprobación de tag: si el disparador es un tag `v*`, compara el tag con `apps/desktop/package.json.version`; si no coincide, falla con `La etiqueta v<tag> no coincide con la versión <versión> de apps/desktop/package.json.`
  - Sin secretos externos y sin `git push`.
- Sin dependencias nuevas en `apps/desktop` (se usa `electron-builder` ya presente y `node:fs`/`node:crypto`/`node:child_process`).

#### HTTP (`apps/api`)

- Sin cambios en endpoints ni en el API. En Linux la app empaquetada arranca el mismo `api.cjs` en `127.0.0.1` y sirve la web compilada.
- No se toca `store.json` ni `ai-config.json`.

#### UI (`apps/web`)

- Sin cambios de interfaz ni de componentes. La versión mostrada en cualquier punto de la app
  (actual o futuro, por ejemplo reporte de fallos) debe coincidir con `apps/desktop/package.json`.
- Estados, accesibilidad y textos quedan igual.

#### Persistence

- Sin cambios en `apps/api/data/store.json` ni `ai-config.json`.
- En Windows, los datos siguen en `%APPDATA%\HttpMotion\data`; en Linux, en `~/.config/HttpMotion/data` (o `$XDG_CONFIG_HOME/HttpMotion/data`).
- `installers.json` y `SHA256SUMS.txt` son archivos de distribución, no datos de usuario; no se guardan en el directorio de datos.

### Key Entities *(include if feature involves data)*

- **Versión**: valor semántico `X.Y.Z` en `apps/desktop/package.json`; origen único de nombres de archivo, metadatos de instaladores y `build-info.json`.
- **Instalador**: artefacto por plataforma (NSIS en Windows; AppImage y deb en Linux) con la app empaquetada sin Node.js.
- **Carpeta de entrega**: `installers/<versión>/` con los instaladores, `SHA256SUMS.txt` e `installers.json`.
- **Manifiesto de entrega**: `installers.json` con versión, commit, fecha y lista de archivos con plataforma, arquitectura, tamaño y hash.

### Non-Goals *(mandatory)*

- Compilar instaladores de Linux en Windows o de Windows en Linux; para eso está CI.
- macOS, Windows ARM, Linux ARM, `rpm`, `snap`, `flatpak` o versión portable en zip.
- Firmar los instaladores con certificado o notarizar; siguen sin firma.
- Publicar en una tienda o en un servidor de descargas distinto de GitHub Releases; la publicación automática en GitHub Releases la hace el flujo `Installers`.
- Actualizar la versión automáticamente o crear commits de versión; el cambio de versión se hace a mano en `apps/desktop/package.json`.
- Actualizaciones precompiladas (spec 006) para Linux; solo aplican en la instalación de Windows.
- Añadir un instalador web, MSI, instalador por máquina para todos los usuarios o desinstalador personalizado.
- Cambiar el instalador NSIS actual, su flujo de instalación o su nombre de accesos directos.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En el 100 % de las ejecuciones completas, `installers/<versión>/` contiene el instalador de Windows, el AppImage y el `.deb` con la versión vigente en nombres y metadatos.
- **SC-002**: `sha256sum -c SHA256SUMS.txt` pasa para el 100 % de los artefactos, y cada entrada de `installers.json` coincide con el archivo real.
- **SC-003**: Cambiar de versión en `apps/desktop/package.json` produce una carpeta nueva con esa versión y deja intacta la anterior en el 100 % de los casos.
- **SC-004**: Ante falta de compilación, versión inválida o fallo de empaquetado, no queda ningún archivo parcial en `installers/` en el 100 % de los casos.
- **SC-005**: `git status` no muestra binarios de `installers/` después de generar instaladores.
- **SC-006**: En CI, el flujo por push a `main`, manual o por tag termina en verde solo si están las tres variantes (exe, AppImage, deb) con la versión de `package.json`, falla si el tag no coincide, y deja la GitHub Release `v<versión>` con los cinco archivos publicados o actualizados.
- **SC-007**: Tanto el instalador de Windows como el AppImage y el `.deb` arrancan la app sin Node.js instalado y sin conexión a internet, y `rush build`, `rush test` y `rush lint` siguen en verde sin dependencias nuevas.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-006 | `[AC-006] version unica en package.json` |
| FR-002 | AC-001, AC-003 | `[AC-001] genera instalador de Windows` |
| FR-003 | AC-001, AC-002 | `[AC-002] instalador NSIS con version` |
| FR-004 | AC-003, AC-004 | `[AC-003] genera AppImage y deb` |
| FR-005 | AC-001, AC-005 | `[AC-005] carpeta installers version` |
| FR-006 | AC-005 | `[AC-005] manifiesto y sumas validos` |
| FR-007 | AC-007 | `[AC-007] falla sin build o version` |
| FR-008 | AC-007 | `[AC-007] sin archivos parciales` |
| FR-009 | AC-011 | `[AC-011] recompila sin duplicados` |
| FR-010 | AC-006 | `[AC-006] conserva versiones anteriores` |
| FR-011 | AC-008 | `[AC-008] installers ignorada por git` |
| FR-012 | AC-003, AC-004 | `[AC-004] configuracion Linux` |
| FR-013 | AC-009, AC-010 | `[AC-009] CI junta ambas plataformas` |
| FR-014 | AC-010, AC-012 | `[AC-010] CI valida tag sin secretos` |
| FR-015 | AC-002, AC-004 | `[AC-002] funciona sin Node` |
| FR-016 | AC-005 | `[AC-005] nombres normalizados` |
| FR-017 | AC-012 | `[AC-012] publica instaladores en GitHub Release siempre` |

## Assumptions

- La versión vigente se lee siempre de `apps/desktop/package.json`; actualizarla es un cambio manual de ese archivo antes de generar los instaladores. No hay incremento automático de versión.
- `rushx installers` en Windows solo genera Windows y en Linux solo genera Linux; la carpeta completa con ambas plataformas se obtiene ejecutando el comando en cada sistema o con el flujo de CI. El script resumen en pantalla qué plataformas generó y cuáles faltan.
- En CI, Windows compila el `.exe` y Ubuntu compila AppImage y `.deb`; el job final solo junta artefactos y verifica, sin volver a compilar.
- `installers/` no se versiona en Git para no subir binarios de ~100 MB por versión; el flujo `Installers` los publica siempre como assets de la GitHub Release `v<versión>` además del artefacto de CI. La carpeta local queda como salida de desarrollo.
- Los instaladores siguen sin firma: Windows SmartScreen puede avisar en Windows y Linux puede mostrar un aviso de origen si se descarga por navegador.
- El AppImage y el `.deb` no aplican actualizaciones precompiladas de la spec 006 en esta versión; se actualizan reinstalando el instalador nuevo.
- El icono de la app en Linux es el PNG de la spec 004; si la spec 004 no está implementada, se usa el icono PNG/ICO provisional actual del escritorio.
- Las pruebas automatizadas cubren el script de recogida, validación de versión, manifiesto y sumas con archivos simulados; la ejecución real de los instaladores y la app sin Node/Internet se verifica a mano en Windows y Linux (o en CI).
- El flujo de CI usa el token integrado de GitHub sin secretos externos para publicar la release; subir el artefacto como zip permite además descargarlo y descomprimirlo en cualquier equipo.
