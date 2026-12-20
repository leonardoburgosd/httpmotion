# Feature Specification: Icono propio de HttpMotion

**Feature Branch**: `main`

**Created**: 2026-12-20

**Status**: Implemented

**Input**: User description: "Usar este icono (cohete con llaves sobre un cuadrado oscuro redondeado, ignorando el fondo blanco de la imagen) dentro de la aplicación y como icono del sistema en la barra de tareas, accesos directos e instalador."

**Revisión 2026-12-20**: el icono se veía pequeño porque la cabecera lo mostraba a 24 × 24 px y la imagen tenía un margen transparente exterior grande. Se cambia la cabecera a 36 × 36 px (+50 %) y se regeneran todos los iconos para que el cuadrado redondeado llene el 100 % del lienzo y el cohete con llaves crezca 1.5× (50 %) dentro del tamaño fijo que asigna el sistema en la barra de tareas, Alt+Tab, ejecutable, instalador y accesos directos.

**Traceability**: Every `FR-*` MUST map to at least one `AC-*`, one task in `tasks.md`, and
one automated test. Use stable IDs: `FR-001`, `AC-001`, `SC-001`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - El icono dentro de la aplicación (Priority: P1)

Como persona que usa HttpMotion, quiero ver el icono del cohete con llaves en la barra
superior, en lugar de la marca `⇄`, y en la pestaña del navegador, para reconocer la app de un
vistazo y que la cabecera se vea terminada.

**Why this priority**: Es la aplicación más visible para quien usa la app a diario y la base
para reutilizar el mismo archivo en el resto de sitios.

**Independent Test**: Se puede probar abriendo la web y la app de escritorio, y comprobando que
la cabecera muestra el icono sin fondo blanco, junto a `HttpMotion`, y que la pestaña del
navegador muestra el mismo icono.

**Acceptance Scenarios**:

1. **AC-001** — **Given** la cabecera de la app en escritorio o en navegador, **When** se carga la vista, **Then** aparece el icono del cohete con llaves a la izquierda de `HttpMotion`, en lugar de la marca `⇄`, con un tamaño visible de 36 × 36 px.
2. **AC-002** — **Given** el icono adjunto original con fondo blanco, **When** se recorta y se usa en la app, **Then** las esquinas fuera del cuadrado oscuro redondeado son transparentes, no blancas, y el icono se integra con el fondo de la barra (`--panel`) sin halo ni rectángulo blanco visible.
3. **AC-003** — **Given** la web abierta en un navegador, **When** se mira la pestaña, **Then** se muestra el icono de HttpMotion como favicon y no hay peticiones 404 para el icono en la consola de red.
4. **AC-004** — **Given** el icono dentro de la cabecera, **When** se usa un lector de pantalla, **Then** el icono es decorativo (`alt=""`, `aria-hidden="true"`) y el nombre `HttpMotion` se anuncia una sola vez; **When** el archivo del icono no carga, **Then** la cabecera muestra la marca `⇄` como respaldo y sigue usable sin errores visibles.

---

### User Story 2 - El icono del sistema en Windows (Priority: P2)

Como persona que instala HttpMotion en Windows, quiero que el icono aparezca en la barra de
tareas, en Alt+Tab, en el ejecutable, en el instalador NSIS y en los accesos directos del
escritorio y del menú Inicio, para que la app no aparezca con el icono genérico de Electron o
de un archivo sin firma.

**Why this priority**: Sin el icono del sistema, la app instalada se ve como un ejecutable
genérico y cuesta distinguirla en la barra de tareas.

**Independent Test**: Se puede probar ejecutando Electron en desarrollo y, después, instalando
el NSIS y mirando la barra de tareas, Alt+Tab, el acceso del escritorio, el menú Inicio, el
instalador y el `.exe` en el Explorador.

**Acceptance Scenarios**:

1. **AC-005** — **Given** la app de escritorio abierta (en desarrollo con Electron o instalada), **When** se mira la barra de tareas y el selector Alt+Tab, **Then** la ventana muestra el icono del cohete con llaves y no el icono por defecto de Electron.
2. **AC-006** — **Given** el instalador `HttpMotion-Setup-0.1.0.exe` generado, **When** se ejecuta y se instala, **Then** el instalador muestra el icono de HttpMotion, y el acceso directo del escritorio y el del menú Inicio apuntan al ejecutable con ese mismo icono.
3. **AC-007** — **Given** el ejecutable instalado, **When** se ve en el Explorador de Windows en tamaño grande, mediano y pequeño, **Then** el icono se ve nítido en todos porque el `.ico` incluye los tamaños 16, 20, 24, 32, 40, 48, 64, 128 y 256 px.
4. **AC-008** — **Given** el título de la ventana principal en la barra de tareas o Alt+Tab, **When** se muestra junto al icono, **Then** el nombre sigue siendo `HttpMotion` (sin cambios respecto a la spec 003).
5. **AC-012** — **Given** los iconos de sistema (barra de tareas, Alt+Tab, ejecutable, instalador y accesos directos), **When** se comparan con la versión anterior, **Then** el cuadrado redondeado ocupa el 100 % del lienzo sin margen transparente exterior y el cohete con llaves ocupa un 50 % más (escala 1.5 respecto al icono anterior), de modo que el icono aprovecha todo el hueco que le asigna el sistema; el tamaño de ese hueco en la barra de tareas lo fija Windows y no se cambia.

---

### User Story 3 - Un único origen y un build que avisa si falta el icono (Priority: P3)

Como persona que mantiene el repositorio, quiero que todos los iconos salgan del mismo archivo
fuente y que el empaquetado falle con un mensaje claro si falta un archivo, para no publicar un
instalador con el icono por defecto ni duplicar imágenes sin control.

**Why this priority**: Evita que el icono del sistema y el de la interfaz se desincronicen con
el tiempo.

**Independent Test**: Se puede probar borrando o renombrando un archivo de icono y ejecutando
el empaquetado de escritorio, y comprobando que falla con un mensaje que nombra el archivo.

**Acceptance Scenarios**:

1. **AC-009** — **Given** el proyecto sin `apps/desktop/assets/icon.ico` o sin `apps/web/public/icon.png`, **When** se ejecuta `rushx build` o `rushx installer` en `apps/desktop`, **Then** el proceso falla con un mensaje en español que nombra el archivo que falta.
2. **AC-010** — **Given** los archivos de icono versionados en el repositorio, **When** se revisan, **Then** todos derivan de la imagen fuente del cohete con llaves, tienen fondo transparente fuera del cuadrado redondeado y no incluyen el fondo blanco original.
3. **AC-011** — **Given** el icono en la cabecera a 24, 36 y 48 px, **When** se ve en la barra, **Then** el cohete y las llaves siguen siendo reconocibles y el cuadrado redondeado no se deforma.

---

### Edge Cases

- Fondo blanco de la imagen original: solo se elimina lo que está fuera del cuadrado oscuro redondeado; el blanco interior del cohete (casco y base) se conserva.
- Bordes del cuadrado: al recortar se elimina el halo blanco del borde exterior (píxeles semitransparentes mezclados con blanco); no deben quedar puntos claros en el contorno.
- Icono no disponible en desarrollo: la cabecera usa `⇄` como respaldo y la app sigue funcionando.
- Instalación anterior: Windows puede mantener el icono antiguo en caché; desinstalar e instalar de nuevo, o reiniciar el Explorador, debe mostrar el icono nuevo. No se requiere desinstalador propio en esta feature.
- Varias escalas de Windows (100 %, 125 %, 150 %, 200 %): el `.ico` multirresolución debe verse nítido en cada una.
- Ventana minimizada y restaurada: la barra de tareas conserva el icono de la app.
- Pantalla sin `apps/web/public/icon.png` durante `rush dev`: la web responde 404 al favicon, la cabecera muestra el respaldo `⇄` y no se rompe nada.
- La ventana de reporte de la spec 002 no existe todavía; cuando exista, usará el mismo icono.
- El icono no se convierte en logotipo con texto: no se añade texto ni lema dentro de la imagen.
- Barra de tareas: Windows fija el tamaño del icono (24 o 32 px según la escala); la app no puede dibujar más grande que ese hueco. Para que se vea un 50 % más grande, el cuadrado llena todo el lienzo y el motivo crece 1.5× dentro de él.
- Icono anterior en caché: después de actualizar los assets hay que regenerar el instalador y, en una instalación existente, reinstalar o reiniciar el Explorador de Windows para ver el icono nuevo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: El sistema MUST usar la imagen del cohete con llaves sobre cuadrado oscuro redondeado como icono oficial de HttpMotion, ignorando el fondo blanco exterior.
- **FR-002**: La interfaz MUST mostrar ese icono a la izquierda de `HttpMotion` en la barra superior, en escritorio y en navegador, sustituyendo la marca `⇄` de la spec 003.
- **FR-003**: El icono de la interfaz MUST mostrar fondo transparente fuera del cuadrado redondeado, sin halo blanco y sin el fondo blanco original.
- **FR-004**: La web MUST declarar el icono como favicon en `index.html` y servirlo en una ruta estable, sin errores 404 en uso normal.
- **FR-005**: El icono de la cabecera MUST ser decorativo para lectores de pantalla y MUST mostrar la marca `⇄` como respaldo si el archivo no carga.
- **FR-006**: La ventana principal de escritorio MUST usar el icono en la barra de tareas y en Alt+Tab, tanto en desarrollo con Electron como instalada.
- **FR-007**: El ejecutable de Windows, el instalador NSIS, el desinstalador y los accesos directos de escritorio y menú Inicio MUST mostrar el mismo icono.
- **FR-008**: El archivo `.ico` de Windows MUST incluir los tamaños 16, 20, 24, 32, 40, 48, 64, 128 y 256 px, generados desde la misma imagen fuente.
- **FR-009**: Todos los archivos de icono MUST derivar del mismo archivo fuente versionado en el repositorio y estar versionados como assets finales (sin generarlos en tiempo de build).
- **FR-010**: El empaquetado de escritorio MUST fallar con un mensaje en español que nombre el archivo faltante si no existe algún icono requerido.
- **FR-011**: La cabecera MUST conservar su altura de 44 px y el orden icono → nombre → tabs de la spec 003 con el nuevo icono a 36 × 36 px.
- **FR-012**: El nombre de la app, el `appId` (`com.httpmotion.app`), el `productName` (`HttpMotion`) y el nombre de los accesos directos MUST NOT cambiar.
- **FR-013**: Todos los iconos de sistema MUST derivar de la misma fuente con el cuadrado redondeado ocupando el 100 % del lienzo (sin margen transparente exterior) y el cohete con llaves escalado 1.5× respecto a la versión anterior, para que el motivo se vea un 50 % más grande dentro del tamaño fijo que asigna el sistema.

### Interface Contracts *(mandatory)*

#### Domain (`packages/shared`)

- Sin cambios. No se añaden tipos, esquemas ni lógica compartida.
- `BuildInfo` (spec 002, no implementada) no cambia.

#### Assets (`apps/desktop/assets` y `apps/web/public`)

| Archivo | Formato | Tamaño | Uso |
| ------- | ------- | ------ | --- |
| `apps/desktop/assets/icon-source.png` | PNG RGB | original (1024 × 1024) | Fuente versionada del icono; solo referencia, no se empaqueta |
| `apps/desktop/assets/icon.png` | PNG RGBA, fondo transparente solo fuera de las esquinas | 512 × 512 | Icono de `BrowserWindow` en desarrollo y en la app empaquetada; cuadrado a sangre y motivo 1.5× |
| `apps/desktop/assets/icon.ico` | ICO multirresolución | 16, 20, 24, 32, 40, 48, 64, 128, 256 px | Icono del `.exe`, instalador, desinstalador y accesos directos |
| `apps/web/public/icon.png` | PNG RGBA, fondo transparente solo fuera de las esquinas | 256 × 256 | Icono de la cabecera y favicon servido por Vite y por el API |

- Reglas del recorte: se elimina todo píxel fuera del cuadrado redondeado (alpha 0), se limpia el halo claro del borde exterior, y se conservan los blancos interiores del cohete.
- Revisión 2026-12-20: desde el icono anterior de 512 px se toma la región central de 341.33 px (equivale a 682.67 px de la fuente de 1024), se escala 1.5× a 512 px y se aplica una máscara de esquinas redondeadas con radio 20.4 % del lado; el cuadrado llena el lienzo completo y el cohete con llaves mide 1.5× respecto a la primera versión. Los tamaños menores se generan por reducción de alta calidad desde ese máster.
- El motivo mantiene un margen interno respecto al borde del cuadrado para que no se corte a 16 px; el margen transparente exterior ya no existe.
- No se añaden scripts ni dependencias de generación de imágenes al build: los archivos finales se versionan ya procesados.

#### Desktop (`apps/desktop`)

- `main.cjs`: las `BrowserWindow` principales se crean con `icon: path.join(__dirname, 'assets', 'icon.png')`; `app.setAppUserModelId('com.httpmotion.app')` no cambia.
- `package.json` (`build`): `win.icon: "assets/icon.ico"`, `nsis.installerIcon: "assets/icon.ico"`, `nsis.uninstallerIcon: "assets/icon.ico"`; `files` incluye `assets/icon.png` (no `icon-source.png` ni `icon.ico`).
- `scripts/prepare.mjs`: antes de empaquetar, comprueba que existan `apps/desktop/assets/icon.png`, `apps/desktop/assets/icon.ico` y `apps/web/dist/icon.png`; si falta alguno, lanza un error con el texto `Falta el icono <ruta>. Genera los iconos desde apps/desktop/assets/icon-source.png.` y termina con código distinto de cero.

#### HTTP (`apps/api`)

- Sin endpoints nuevos. El API sigue sirviendo la web compilada, que ahora incluye `icon.png` en la raíz estática (`/icon.png` → `200 image/png`).
- No se sirven `icon-source.png` ni `icon.ico`.

#### UI (`apps/web`)

- **Screen/component**: nuevo componente `BrandIcon` (`apps/web/src/components/BrandIcon.tsx`), usado por `TitleBar` (spec 003) o por el bloque de marca actual de `App.tsx` mientras la spec 003 no esté implementada.
- **Props/state**: `{ size?: number }` (por defecto `36`), renderiza `<img src="/icon.png" width={size} height={size} alt="" aria-hidden="true" draggable={false} />` dentro de un contenedor de `size × size`; estado interno `failed: boolean`, que pasa a `true` en `onError` y muestra la marca `⇄` con las mismas dimensiones.
- **States**: normal con el icono cargado; `error` con el respaldo `⇄`; no hay `loading` visible (se reserva el cuadrado para evitar saltos de layout); `empty`, `success` y `disabled` no aplican.
- **Accessibility**: el icono es decorativo; el nombre `HttpMotion` queda como único texto accesible de la marca; el respaldo `⇄` también es decorativo (`aria-hidden="true"`).
- **Copy (es)**: `HttpMotion` sin cambios; no se añade texto alternativo visible.
- **Estilo**: `.brand-mark` muestra la imagen con `border-radius: 9px` (sin fondo `--accent` detrás); tamaño 36 × 36 px en la barra de 44 px (4 px de margen arriba y abajo); el respaldo `⇄` conserva el estilo anterior con `font-size: 22px`.

#### Persistence (`apps/api/data/store.json`)

- Sin cambios. No se guardan preferencias de icono ni migraciones.

### Key Entities *(include if feature involves data)*

- **Icono fuente**: imagen original del cohete con llaves sobre cuadrado oscuro redondeado con fondo blanco exterior.
- **Set de iconos**: archivos derivados (`icon.png`, `icon.ico`, favicon) con fondo transparente y tamaños definidos.
- **Marca de la cabecera**: icono más el texto `HttpMotion` en la barra superior, con respaldo `⇄` si el icono falla.

### Non-Goals *(mandatory)*

- Rediseñar la interfaz, cambiar la paleta de colores o el logotipo de texto.
- Iconos para macOS, Linux, Android o iOS; el objetivo de escritorio actual es Windows (NSIS).
- Pantalla de bienvenida, splash animado o instalador con imágenes personalizadas.
- Manifest de aplicación web (PWA), iconos de notificación ni iconos de bandeja del sistema.
- Firmar el ejecutable o el instalador (sigue sin firma, como hoy).
- Convertir el icono en SVG vectorial o animarlo.
- Desinstalar versiones anteriores de forma automática para refrescar la caché de iconos de Windows.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: En el 100 % de las vistas (web y escritorio) la cabecera muestra el icono nuevo en lugar de `⇄` y sin fondo blanco visible.
- **SC-002**: En la app instalada, el 100 % de los puntos de Windows (barra de tareas, Alt+Tab, acceso del escritorio, menú Inicio, instalador, `.exe`) muestra el icono de HttpMotion y no el de Electron ni uno genérico.
- **SC-003**: El `.ico` contiene los 9 tamaños definidos y el icono se reconoce a 16 px.
- **SC-004**: Quitar cualquier archivo de icono hace fallar el empaquetado con un mensaje que nombra el archivo, en el 100 % de los casos.
- **SC-005**: La consola de red de la web no muestra 404 para el favicon en el 100 % de las cargas.
- **SC-006**: Ningún `AC-*` de esta feature rompe `rush build`, `rush test` ni `rush lint`, y no se añaden dependencias nuevas.
- **SC-007**: La cabecera muestra el icono a 36 × 36 px (50 % más que los 24 × 24 px anteriores) y los iconos de sistema llenan el 100 % del lienzo con el motivo 1.5× más grande.

### Traceability

| Requirement | Acceptance criteria | Test |
| ----------- | ------------------- | ---- |
| FR-001 | AC-001, AC-002 | `[AC-001] muestra el icono en la cabecera` |
| FR-002 | AC-001 | `[AC-001] sustituye la marca por el icono` |
| FR-003 | AC-002 | `[AC-002] recorta el fondo blanco del icono` |
| FR-004 | AC-003 | `[AC-003] declara el favicon` |
| FR-005 | AC-004 | `[AC-004] usa respaldo si el icono falla` |
| FR-006 | AC-005 | `[AC-005] usa el icono en la ventana` |
| FR-007 | AC-006 | `[AC-006] usa el icono en instalador y accesos` |
| FR-008 | AC-007 | `[AC-007] incluye los nueve tamanos del ico` |
| FR-009 | AC-010 | `[AC-010] los iconos derivan de la fuente` |
| FR-010 | AC-009 | `[AC-009] falla si falta un icono` |
| FR-011 | AC-001, AC-011 | `[AC-011] respeta el tamaño solicitado del icono` |
| FR-012 | AC-008 | `[AC-008] conserva nombre e identificador` |
| FR-013 | AC-012 | `[AC-012] icono de sistema a sangre y motivo 1.5x` |

## Assumptions

- La imagen adjunta es la única fuente del icono; su fondo blanco exterior no forma parte del diseño y se vuelve transparente.
- El recorte y la conversión a PNG/ICO se hacen una vez al implementar la feature, con herramientas locales; los archivos resultantes se versionan en el repositorio para no añadir dependencias al build.
- La revisión de dimensiones se hizo con PowerShell y `System.Drawing` sobre el icono ya limpio de 512 px; no se añadió ningún script ni dependencia al build.
- Windows usa el `.ico` del ejecutable y del instalador; Electron en desarrollo y la ventana principal usan el PNG de 512 px. El tamaño fijo del hueco de la barra de tareas lo controla Windows; el icono solo puede aprovechar todo ese hueco llenando el lienzo y haciendo el motivo 1.5× más grande.
- El instalador `installers/0.1.0/HttpMotion-Setup-0.1.0.exe` existente se generó con el icono anterior; hay que regenerarlo con `rushx installers` para que el `.exe`, el instalador y los accesos directos muestren el icono nuevo.
- Mientras la spec 003 no esté implementada, el icono sustituye a la marca `⇄` en la cabecera actual (`apps/web/src/App.tsx`); cuando la 003 se implemente, `TitleBar` usará el componente `BrandIcon` con el mismo contrato.
- La ventana de reporte de la spec 002, cuando se implemente, reutilizará `apps/web/public/icon.png` y el icono de ventana.
- La caché de iconos de Windows puede retrasar la aparición del icono nuevo en instalaciones ya existentes; la verificación se hace en una instalación limpia.
- No se requiere cambiar el nombre del producto (`HttpMotion`), el `appId` (`com.httpmotion.app`) ni el nombre de los accesos directos.
