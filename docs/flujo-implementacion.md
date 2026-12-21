# Flujo general de implementación y entrega

Documento de referencia para personas y agentes que implementan specs en HttpMotion. Explica
el estado de las specs, su orden recomendado y las tareas que se ejecutan después de
implementar cualquiera de ellas: pruebas, precompilado de actualización, versión e instaladores
por sistema operativo.

> **Estado**: las specs `003`, `004`, `005`, `006`, `007`, `008`, `009`, `010`,
> `011-csharp-dto-body` y `012-cross-platform-hot-update` están implementadas; `001` y `002`
> siguen en **Draft**. La tooling de actualizaciones (`updates/`, `rushx pack-update`) y
> de instaladores (`installers/`, `rushx installers`, workflow `Installers`) ya está en el
> repositorio. La guía operativa diaria sigue en `AGENTS.md` y los principios en
> `.specify/memory/constitution.md`.

## 1. Catálogo de specs

| Spec | Tema | Prioridad | Afecta a | Depende de |
| ---- | ---- | --------- | -------- | ---------- |
| `001-request-variables` | Variables `{{var}}` en requests, persistencia y panel **Variables** | P1 | shared, api, web, `store.json` | — |
| `002-error-report` | Registro de fallos y reporte con issue prellenado en GitHub | P1 | shared, api, web, desktop (`report.html`) | — |
| `003-desktop-titlebar` | Ventana sin marco nativo y barra propia con controles y tabs a la izquierda | P1 | web, desktop (IPC, `preload.cjs`) | — |
| `004-app-icon` | Icono propio (cohete con llaves) en la app y en el sistema | P1 | web, desktop (assets, instalador) | 003 (para la cabecera) |
| `005-minimal-copy` | Eliminar textos explicativos y reducir estados vacíos a una línea | P2 | web | 003 (subtítulo de cabecera) |
| `006-app-updates` | Actualizaciones precompiladas desde GitHub con botón `Actualizar` | P1 | shared, web, desktop, `updates/`, CI | 003 (barra y estado de ventana) |
| `007-visual-theme` | Paleta `#222222`, naranja de contraste, Montserrat y ventana redondeada | P2 | web, desktop (estado ventana) | 003 (ventana sin marco), 004 (icono) opcional |
| `008-installers-linux-windows` | Instaladores Windows y Linux con versión en `installers/<versión>/` | P2 | desktop, CI, icono | 004 (icono), 006 (versión compartida) |
| `009-method-select-design` | Selector de método HTTP con color por método | P2 | web | 007 (paleta) |
| `010-desktop-ci-fix` | CI de escritorio y verificación de actualizaciones por ancestro y compilación actual | P1 | desktop scripts, CI, docs | 006, 008 |
| `011-csharp-dto-body` | Body JSON derivado del DTO en endpoints C# con `[FromBody]` | P1 | api (escáner), web (pruebas) | — |
| `012-cross-platform-hot-update` | Actualización en caliente en Windows y Linux con bootstrap y runtime escribible | P1 | desktop, updates, docs | 006, 008 |

### Orden recomendado

1. **003** (base de escritorio: ventana sin marco, puente IPC y estado de ventana).
2. **004** (icono en cabecera, favicon, icono de ventana e instalador).
3. **005** (recorte de textos; comparte cabecera con 003).
4. **007** (paleta, Montserrat y esquinas redondeadas; reutiliza el estado de ventana de 003).
5. **001** y **002** (features de producto independientes entre sí).
6. **006** (actualizaciones precompiladas; necesita la ventana y barra de 003).
7. **008** (instaladores por plataforma; reutiliza icono de 004 y versión de 006).
8. **012** (bootstrap y runtime escribible para que las actualizaciones funcionen en Windows y Linux).

Las specs 001, 002, 003, 004, 005, 006 y 007 se pueden implementar de forma incremental; cada
una debe dejar el repositorio en verde y publicada como actualización (sección 3).

## 2. Flujo estándar por spec

```text
spec (Draft) → clarify/plan → tasks → analyze → implement → verificar puertas
→ precompilar actualización → actualizar versión → generar instaladores → commit + push
→ CI en main (build/test/lint + updates al día) → artefacto de instaladores
```

1. **Planificar**: `/speckit.plan` y `/speckit.tasks` a partir de `specs/NNN-*/spec.md`.
   Mantener la trazabilidad `FR-*` → `AC-*` → prueba → tarea.
2. **Implementar**: escribir primero las pruebas con el nombre `[AC-NNN] ...`, luego el código.
3. **Contratos**: actualizar `spec.md`, `contracts/`, `data-model.md`, `README.md` y `AGENTS.md`
   si cambia una regla operativa.
4. **Puertas de calidad** (obligatorias, locales y en CI): `rush build`, `rush test`,
   `rush lint` en verde.
5. **Publicar** (sección 3): actualización precompilada, versión e instaladores.
6. **Cerrar**: `tasks.md` completo, `spec.md` en estado `Implemented` (o el estado que use el
   flujo), cambios en un commit en español (`feat(scope): ...`).

## 3. Tareas automáticas después de implementar una spec

Estas tareas se ejecutan **siempre** al terminar una spec que cambie código de ejecución
(shared, api, web o desktop). Las que son de plataforma se generan en su sistema o en CI.

### 3.1 Puertas de calidad

| Tarea | Comando | Resultado esperado |
| ----- | ------- | ------------------ |
| Compilar todo (incluye typecheck de pruebas) | `rush build` | 4 proyectos en verde |
| Ejecutar pruebas | `rush test` | Todo `[AC-*]` de la spec en verde |
| Lint | `rush lint` | Biome sin errores |

### 3.2 Precompilado para actualizaciones (spec 006)

| Tarea | Comando | Resultado |
| ----- | ------- | --------- |
| Preparar escritorio | `rush build` y luego `cd apps/desktop && rushx build` | `api.cjs`, `web/`, `build-info.json` al día |
| Generar carpeta `updates/` | `cd apps/desktop && rushx pack-update` | `updates/latest.json` + `updates/files/**` con el commit `HEAD` |
| Commit de la actualización | Incluir `updates/` en el **mismo commit** que la spec | CI en `main` (`fetch-depth: 0`) acepta `latest.json.commit` igual o ancestro de `GITHUB_SHA` y comprueba que `updates/files/**` coincide con la compilación actual |

Reglas:

- `updates/` **se versiona** en Git; `updates/latest.json` y `updates/files/**` nunca quedan
  fuera del commit de la spec.
- `pack-update` se ejecuta **antes** de crear el commit; por eso `latest.json.commit` suele ser el
  `HEAD` anterior (el padre) y no el SHA del commit que añade `updates/`. CI lo acepta si es igual
  o ancestro del commit subido.
- El precompilado se regenera en **cada** spec o cambio de código, aunque sea solo interfaz o
  documentación de la app. Para publicar un cambio hay que subir `version` en
  `apps/desktop/package.json`: la app muestra el botón solo si la versión de `updates/latest.json`
  es mayor que la instalada en `build-info.json`. Los hashes de los archivos gestionados deciden
  qué archivos se descargan, no si aparece el botón.
- CI (`push` a `main`, con `fetch-depth: 0`) falla si `updates/latest.json` no existe, no es
  válido, su `commit` no es actual ni ancestro, o `updates/files/**` no coincide con la
  compilación actual de `apps/desktop`; de `build-info.json` solo valida la versión. El mensaje
  de error es el de la spec 006.
- La app instalada muestra el botón `Actualizar` solo cuando el manifiesto publicado tiene una
  versión mayor que la instalada; si se olvida `pack-update`, CI bloquea el push (spec 006,
  `FR-004`, corregido en la spec 010). La comprobación se hace al arrancar y cada 30 minutos
  mientras la app sigue abierta. El actualizador es exclusivo de la app de escritorio: no hay
  versión web publicada.
- La app instalada arranca con `apps/desktop/bootstrap.cjs`, que carga `main.cjs` desde una
  carpeta escribible del usuario (`<userData>/runtime`: `%APPDATA%\HttpMotion\runtime` en Windows y
  `~/.config/HttpMotion/runtime` en Linux). Así la misma actualización precompilada se aplica en
  Windows NSIS, AppImage y `.deb` sin permisos de administrador (spec 012). `bootstrap.cjs` y
  `runtime-lib.cjs` viajan en el instalador y no en `updates/files/**`.

### 3.3 Versión de la aplicación (specs 006 y 008)

| Tarea | Dónde | Regla |
| ----- | ----- | ----- |
| Subir la versión | `apps/desktop/package.json` (`version` semántica `X.Y.Z`) | Antes de generar instaladores de una entrega; origen único de nombres, metadatos y `build-info.json` |
| Coherencia | `updates/latest.json`, `build-info.json`, `installers/<versión>/`, control del `.deb` y «Aplicaciones instaladas» de Windows | Todos muestran la misma versión |

No hay subida automática de versión: la persona que implementa decide el nuevo `X.Y.Z` y lo
cambia en `apps/desktop/package.json` antes de empaquetar. Cada entrega que modifica
`updates/files/**` debe llevar una versión nueva y mayor que la publicada, porque el botón
`Actualizar` solo aparece cuando la versión publicada es mayor que la instalada. Si se agrupan
varias specs en una misma entrega, se sube la versión una sola vez al final del grupo y se
regeneran actualización e instaladores.

### 3.4 Instaladores por sistema operativo (spec 008)

| Plataforma | Comando | Salida |
| ---------- | ------- | ------ |
| Windows x64 | `cd apps/desktop && rushx installers` (en Windows) | `installers/<versión>/HttpMotion-Setup-<versión>.exe` |
| Linux x64 | `cd apps/desktop && rushx installers` (en Linux) | `installers/<versión>/HttpMotion-<versión>-x64.AppImage` y `HttpMotion-<versión>-amd64.deb` |
| Windows + Linux | Workflow `Installers` (manual o tag `v<versión>`) | Artefacto único `HttpMotion-installers-<versión>` (zip) con `installers/<versión>/` completo |

Reglas:

- `rushx installers` requiere `rush build` previo y compila solo la plataforma actual. Los
  instaladores de Linux no se compilan en Windows ni al revés.
- Cada ejecución validada escribe además `installers/<versión>/SHA256SUMS.txt` e
  `installers.json` (versión, commit, fecha y archivos con plataforma, arquitectura, tamaño y
  hash).
- La carpeta `installers/` está ignorada por Git: **no se sube** al repositorio. La entrega es
  la carpeta local o el artefacto de CI.
- Recompilar la misma versión y plataforma reemplaza solo esa plataforma y regenera manifiesto
  y sumas sin duplicados. Cambiar la versión crea una carpeta nueva y no toca las anteriores.
- Los instaladores incluyen `bootstrap.cjs` y `runtime-lib.cjs` para que Windows y Linux apliquen
  actualizaciones en `<userData>/runtime`; al instalar una versión mayor, el bootstrap refresca el
  runtime desde el instalador (spec 012).
- Al generar un tag `vX.Y.Z`, CI falla si el tag no coincide con `apps/desktop/package.json`.
- No hay publicación automática en GitHub Releases, firma de instaladores ni subida de
  binarios a Git.

### 3.5 Verificación del artefacto publicado

Después de generar y antes de cerrar la spec:

1. `sha256sum -c installers/<versión>/SHA256SUMS.txt` (o `Get-FileHash` en Windows) pasa.
2. En Windows: instalar el `.exe` y comprobar versión, icono y arranque.
3. En Linux: ejecutar el AppImage e instalar el `.deb` en un entorno limpio sin Node.js.
4. En escritorio: comprobar en Windows y en Linux que la app instalada detecta la actualización
   (botón `Actualizar`) al arrancar o en la siguiente comprobación de 30 minutos, y que
   desaparece tras aplicarla y reiniciar.
5. Comprobar que `%APPDATA%\HttpMotion\data` (Windows) o `~/.config/HttpMotion/data` (Linux)
   sigue intacto y que `store.json` no cambió de forma incompatible; el runtime actualizado está en
   `%APPDATA%\HttpMotion\runtime` o `~/.config/HttpMotion/runtime`.

### 3.6 Qué cambia cada spec en los artefactos

| Spec | `updates/files/**` | `installers/<versión>/` | Ficheros de código/contrato a actualizar |
| ---- | ------------------ | ----------------------- | --------------------------------------- |
| 001 | sí (web, api, shared va dentro del bundle) | sí | `store.json` migración tolerante, README |
| 002 | sí | sí | `failures.json`, `preload`/desktop, README |
| 003 | sí (web + `main.cjs` + `preload.cjs`) | sí | README, AGENTS si cambia el flujo |
| 004 | sí (web y `assets/icon.png`) | sí (icono NSIS/deb/AppImage) | README |
| 005 | sí | sí | — |
| 006 | sí (`updates/` es la entrega) | sí | README, CI, versión |
| 007 | sí (web; fuente en `public/fonts`) | sí | README si cambia stack |
| 008 | sí | sí (es su objetivo) | README (instalación Linux), CI |
| 009 | sí (web) | sí | — |
| 010 | sí (solo `build-info.json` al regenerar) | no | CI, docs, spec 006 |
| 011 | sí (api dentro del bundle) | sí | README |
| 012 | sí (`main.cjs` usa el runtime escribible) | sí (incluye `bootstrap.cjs` y `runtime-lib.cjs`) | README, AGENTS, docs, specs 006/008 |

### 3.7 Publicar cambios en GitHub (Windows y Linux)

Pasos para que una versión nueva llegue a la app instalada:

```bash
rush install                          # solo la primera vez o si cambian dependencias
rush build
rush test
rush lint
```

HttpMotion es solo de escritorio: no hay versión web publicada. `updates/` se versiona en Git y
lleva la versión nueva de cada entrega.

1. Subir `version` (`X.Y.Z`, mayor que la publicada) en `apps/desktop/package.json`.
2. Generar el precompilado versionado:

   ```bash
   cd apps/desktop
   rushx pack-update
   rushx verify-update
   ```

3. Generar los instaladores de la plataforma actual (`installers/<versión>/`):

   ```bash
   cd apps/desktop && rushx installers
   ```

   - En Windows produce `HttpMotion-Setup-X.Y.Z.exe`; en Linux produce
     `HttpMotion-X.Y.Z-x64.AppImage` y `HttpMotion-X.Y.Z-amd64.deb`.
   - Para ambos sistemas a la vez, ejecutar el workflow `Installers` (manual o tag `vX.Y.Z`) y
     descargar el artefacto `HttpMotion-installers-X.Y.Z`.
4. Confirmar y subir incluyendo `updates/` (nunca `installers/`, que está ignorada):

   ```bash
   git add .
   git commit -m "feat(desktop): describir el cambio"
   git push origin main
   ```

5. CI en `main` valida `rush build`, `Verify updates`, `rush test` y `rush lint`.
6. La app instalada en Windows o Linux detecta la versión nueva al arrancar o en la siguiente
   comprobación de 30 minutos, muestra `Actualizar`, descarga solo los archivos cambiados en
   `<userData>/runtime` y se reinicia conservando `data`. Si la versión no cambia, el botón no
   aparece.

## 4. Resumen de tareas automáticas

Lista corta para copiar al cerrar cualquier spec (cambiar `NNN` y `X.Y.Z`):

```bash
rush build
rush test
rush lint
cd apps/desktop && rushx build        # prepara api.cjs, web/ y build-info.json
cd apps/desktop && rushx pack-update  # genera updates/latest.json y updates/files/**
cd apps/desktop && rushx installers   # instaladores de la plataforma actual en installers/X.Y.Z/
```

Y en Git / CI:

- Commit en español que incluya `specs/NNN-*/`, código, documentación y `updates/`.
- Push a `main`: CI ejecuta build, test, lint y verifica que `updates/latest.json` corresponde a
  la compilación actual (commit igual o ancestro de `GITHUB_SHA` y archivos coincidentes).
- Para entrega completa Windows + Linux: ejecutar el workflow `Installers` (manual o tag
  `vX.Y.Z` con la versión igual a `apps/desktop/package.json`) y descargar el artefacto
  `HttpMotion-installers-X.Y.Z`.
- No subir `installers/` ni binarios, no usar secretos y no publicar releases desde CI.

## 5. Lo que sigue siendo manual o no automático

- Subir la versión `X.Y.Z` en `apps/desktop/package.json` (no hay bump automático).
- Decidir el texto de `notes` de la actualización (`updates/latest.json`).
- Probar de verdad en Windows y Linux: instalación limpia, icono, arranque sin Node.js y sin
  internet, y actualización desde la app abierta.
- Verificar el comportamiento real de la ventana sin marco (arrastrar, maximizar, redimensionar
  con esquinas redondeadas).
- Generar el instalador de Linux: hace falta Linux (máquina, WSL o el workflow de CI).
- Publicar el instalador (adjuntarlo a una release de GitHub, tienda o web): queda fuera del
  alcance de las specs 006 y 008.
- Cambiar `bootstrap.cjs` o `runtime-lib.cjs`: como no viajan en `updates/files/**`, requiere
  publicar un instalador nuevo para que el cambio llegue a las instalaciones existentes.
- Firmar instaladores y manifiestos: no se hace en esta versión.

## 6. Riesgos y decisiones vigentes

- **Confianza en `main`**: quien puede subir a `main` puede ejecutar código en las apps
  instaladas al publicar una actualización (spec 006). No hay firma.
- **Runtime escribible y bootstrap estable**: Windows y Linux aplican actualizaciones en
  `<userData>/runtime` mediante `bootstrap.cjs`, así que el AppImage de solo lectura y el `.deb`
  en `/opt` no impiden actualizar (spec 012). Un cambio en el bootstrap o en `runtime-lib.cjs`
  solo llega con un instalador nuevo.
- **Dependencias de orden**: la 006 depende de la 003 para barra y estado de ventana; la 007 usa
  la 003 para las esquinas; la 008 usa la 004 para iconos. Si una spec previa no está
  implementada, dejar constancia en `specs/NNN-*/plan.md` y no forzar el artefacto.
- **Una fuente de verdad por dato**: versión en `apps/desktop/package.json`, colores y radios
  en tokens `:root`, contratos en `packages/shared`, estado del flujo en `specs/`.
- **Sin binarios ni secretos en Git**: `installers/` ignorada; `updates/` versionada solo con
  la compilación; `apps/api/data/` y `apps/desktop/release/` ignoradas.
- **Definition of Done**: `rush build`, `rush test` y `rush lint` en verde; cada `AC-*` con
  prueba; contratos y `spec.md` actualizados; `tasks.md` completo; `updates/` al día; versión
  coherente; instalador generado y verificado en su sistema.
