# HttpMotion

Cliente HTTP de escritorio para probar endpoints, al estilo Postman pero ligero y local.
Construido como monorepo con [Rush](https://rushjs.io/); se distribuye solo como app de
escritorio para Windows y Linux.

Elige método, escribe la URL, añade params/headers/body/auth y mira la respuesta con su
status, tiempo y tamaño. Las requests se pueden guardar en colecciones y cada envío queda
en el historial.

## Estructura

```
apps/
  api/      Servidor Express: proxy HTTP + persistencia (JSON en disco)
  web/      Cliente React + Vite
  desktop/  Host Electron + instalador NSIS (genera api.cjs, web/ y release/ aquí)
packages/
  shared/   Tipos y lógica compartida (composición de la request)
```

La web nunca llama directamente al endpoint: se lo pasa al proxy local (`POST /api/proxy`),
así que **no te bloquea el CORS** y funciona con cualquier método, header o body.

## Requisitos

- Node.js 24 o superior
- Rush (`npm install -g @microsoft/rush`)

## Instalación

```bash
rush update
```

## Desarrollo

HttpMotion es **solo de escritorio**: no hay versión web publicada. `apps/web` es la interfaz React
que se empaqueta dentro de Electron; `rush dev` solo sirve para desarrollar el API y la interfaz
en local.

```bash
rush dev
```

- API: <http://localhost:4000>
- Interfaz de desarrollo: <http://localhost:5173>

También puedes arrancar cada mitad por separado:

```bash
cd apps/api && rushx dev     # API con recarga automática
cd apps/web && rushx dev     # interfaz en modo desarrollo
```

## Desarrollo guiado por especificaciones (SDD)

El repo usa [GitHub Spec Kit](https://github.com/github/spec-kit) con la integración de
OpenCode. La constitución y las plantillas viven en `.specify/`; cada feature se documenta en
`specs/NNN-feature/`.

```bash
uv tool install specify-cli       # una vez
specify integration status        # comprueba la integración con OpenCode
```

Después, en el chat del agente y por cada feature:

```text
/speckit.specify <descripción>
/speckit.plan
/speckit.tasks
/speckit.implement
```

Las reglas no negociables están en `.specify/memory/constitution.md`, la guía operativa en
`AGENTS.md` y el flujo de entrega (actualizaciones precompiladas e instaladores por sistema)
en [`docs/flujo-implementacion.md`](docs/flujo-implementacion.md).

## Build y uso local

```bash
rush build
cd apps/api && rushx start
```

La app de escritorio sirve esa misma interfaz desde la API local en `127.0.0.1`; no existe una
versión web publicada.

## Calidad

Las tres puertas se ejecutan en local y en CI:

```bash
rush build           # tipos + bundle de API, web y escritorio
rush test            # Vitest (shared, api, web)
rush lint            # Biome
```

- `rush test` ejecuta los `*.test.ts(x)` de cada proyecto; los nombres incluyen el criterio
  que cubren (`[AC-001] ...`).
- `rush lint` usa Biome con el preset `recommended`. Las excepciones puntuales se marcan con
  `// biome-ignore <regla>: motivo` junto al código, nunca desactivando la regla en global.
- Biome escribe su resumen en stderr; por eso `test`/`lint` declaran
  `allowWarningsInSuccessfulBuild` en `common/config/rush/command-line.json`. Un fallo real
  sigue devolviendo código de salida distinto de cero.

## Instaladores (Windows y Linux)

`apps/desktop` envuelve el API y la web en Electron y genera los instaladores de la plataforma
actual en `installers/<versión>/`:

```bash
rush build
cd apps/desktop && rushx installers
```

- En Windows crea `installers/<versión>/HttpMotion-Setup-<versión>.exe` (NSIS x64).
- En Linux crea `installers/<versión>/HttpMotion-<versión>-x64.AppImage` y
  `installers/<versión>/HttpMotion-<versión>-amd64.deb`.
- Junto a los instaladores se generan `SHA256SUMS.txt` e `installers.json` con versión, commit,
  fecha, tamaño y hash de cada archivo.

La versión sale de `apps/desktop/package.json`; `installers/` está ignorada por Git. El comando
solo compila la plataforma en la que se ejecuta. El workflow **Installers** de GitHub Actions se
ejecuta en cada push a `main`, manualmente o por tag `vX.Y.Z` (que debe coincidir con la versión
de `apps/desktop/package.json`), compila Windows y Linux, verifica las sumas y publica o actualiza
siempre la GitHub Release `vX.Y.Z` con los tres instaladores, `SHA256SUMS.txt` e
`installers.json` usando el token integrado de GitHub. También deja el artefacto
`HttpMotion-installers-X.Y.Z` en Actions. Los instaladores quedan disponibles en
<https://github.com/leonardoburgosd/httpmotion/releases>.

Los instaladores no necesitan Node.js en la máquina destino. El instalador de Windows crea
accesos directos en el escritorio y el menú Inicio y guarda los datos en
`%APPDATA%\HttpMotion\data`; en Linux los datos viven en `~/.config/HttpMotion/data`. El
instalador no está firmado: Windows SmartScreen puede pedir confirmación la primera vez.

La app empaquetada arranca el API en `127.0.0.1` sobre un puerto libre y abre una ventana que
carga esa URL; el servidor se cierra al salir. El API se compila con esbuild en un único
`api.cjs` (Express incluido), así que el instalador no depende de `node_modules`.

## Actualizaciones y publicación de cambios

La app instalada, tanto en **Windows** (NSIS) como en **Linux** (AppImage y `.deb`), comprueba
`updates/latest.json` del repositorio `leonardoburgosd/httpmotion` al arrancar y **cada 30
minutos mientras sigue abierta**. El botón **Actualizar** aparece en la barra superior solo
cuando la versión publicada en `updates/latest.json` es mayor que la versión instalada
(`build-info.json`); cambiar archivos sin subir la versión no muestra el botón. Al confirmar,
descarga solo los archivos gestionados (`main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json`
y `web/**`) con hash distinto o ausentes, verifica tamaño y SHA-256, aplica los cambios con
copia de respaldo y rollback, y reinicia la app. Los datos de usuario
(`%APPDATA%\HttpMotion\data` en Windows y `~/.config/HttpMotion/data` en Linux) no se tocan.
El actualizador solo existe en la app de escritorio empaquetada: no hay versión web y el botón
no se muestra en desarrollo ni en un navegador.

En ambas plataformas la app instalada arranca con `apps/desktop/bootstrap.cjs`, que carga el
runtime desde una carpeta escribible del usuario:

- Windows: `%APPDATA%\HttpMotion\runtime`
- Linux: `~/.config/HttpMotion/runtime`

El bootstrap copia ahí la compilación incluida en el instalador la primera vez o cuando la
versión del instalador es mayor que la del runtime; si el runtime ya está igual o más
actualizado, lo conserva. Las actualizaciones reemplazan solo los archivos de esa carpeta, nunca
la carpeta de instalación de solo lectura del AppImage ni `/opt` en Linux. `bootstrap.cjs` y
`runtime-lib.cjs` son estables y no viajan en `updates/files/**`.

### Generar y subir una versión nueva a GitHub

1. Implementar y validar los cambios:

   ```bash
   rush build
   rush test
   rush lint
   ```

2. Subir la versión en `apps/desktop/package.json` (`X.Y.Z`, única fuente de versión para la app,
   `updates/`, instaladores y `build-info.json`). Cada cambio en `updates/files/**` debe llevar
   una versión nueva mayor que la publicada; el botón solo aparece con una versión nueva.
3. Generar el precompilado que consume la app instalada:

   ```bash
   cd apps/desktop
   rushx pack-update
   rushx verify-update
   ```

   Esto actualiza `updates/latest.json` y `updates/files/**` con el commit `HEAD`, la versión y
   los hashes. `updates/` **se versiona** y va en el mismo commit que el código.
4. Opcionalmente, generar los instaladores de la plataforma actual (la carpeta `installers/` está
   ignorada por Git):

   ```bash
   # En Windows -> installers/<versión>/HttpMotion-Setup-<versión>.exe
   cd apps/desktop && rushx installers

   # En Linux -> installers/<versión>/HttpMotion-<versión>-x64.AppImage y .deb
   cd apps/desktop && rushx installers
   ```

   Para obtener Windows y Linux juntos sin tener ambas máquinas no hace falta ejecutar nada más:
   el workflow **Installers** se dispara automáticamente al hacer push a `main`, compila ambas
   plataformas y publica o actualiza la GitHub Release `vX.Y.Z` con los instaladores, sumas y
   manifiesto. El tag `vX.Y.Z` debe coincidir con la versión de `apps/desktop/package.json`.
5. Subir los cambios a `main`:

   ```bash
   git add .
   git commit -m "feat(desktop): describir el cambio"
   git push origin main
   ```

   CI ejecuta `rush build`, `rush test`, `rush lint` y `Verify updates` (comprueba que
   `updates/files/**` coincide con la compilación actual). El workflow **Installers** publica la
   release `vX.Y.Z` con los instaladores de Windows y Linux y sus hashes.
6. En la app instalada ya abierta, la siguiente comprobación (cada 30 minutos) o el siguiente
   arranque detecta la versión nueva y muestra **Actualizar**. Si la versión no sube, el botón no
   aparece aunque cambien archivos de `updates/`.

## Funcionalidad

- Métodos `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`.
- **Params**: query string con pares activables.
- **Headers**: pares clave/valor activables.
- **Body**: `none`, `JSON`, `Texto` o `Form` (`application/x-www-form-urlencoded`);
  el `Content-Type` se rellena solo si no lo defines.
- **Auth**: Bearer token o Basic (usuario/contraseña).
- **Variables**: referencias `{{nombre}}` reutilizables en URL, params, headers, body y auth desde
  la pestaña **Variables**; se guardan en `store.json`, se resuelven en una sola pasada y, si
  falta una variable o está deshabilitada, el envío se bloquea indicando cuáles faltan.
- Respuesta con status, tiempo, tamaño, body formateado (JSON pretty / raw) y headers; botón de copiar.
- Colecciones para guardar, renombrar y borrar requests.
- **Proyectos**: vista principal donde eliges una carpeta del sistema; HttpMotion lee su
  código (hasta 400 archivos, sin `node_modules`, `.git`, `dist`…) y extrae los endpoints:
  - **C# / ASP.NET Core**: `[HttpGet]`, `[HttpPost]`… con `[Route]` de clase y de método
    (incluido `[controller]`), `[Authorize]` (añade `Authorization: Bearer`) y `[FromBody]`
    (body JSON derivado del DTO del parámetro); también minimal APIs (`MapGet`, `MapPost`…).
  - **TypeScript / JavaScript**: `app.get`, `router.post`, `fastify.put`, `hono.patch`… y
    decoradores de NestJS (`@Controller` + `@Get`, `@Post`…), con DTOs, validadores y esquemas
    Zod/Joi/Yup/JSON Schema.
  - **Cualquier API REST**: FastAPI, Flask y Django REST (Python); Spring y JAX-RS (Java/Kotlin);
    Gin, Echo y Fiber (Go); Laravel (PHP); Rails (Ruby); Axum y Actix (Rust); Phoenix (Elixir) y
    un respaldo genérico para otros frameworks. Para cada endpoint con cuerpo se genera un
    **body JSON** de ejemplo a partir de sus DTOs, esquemas, validadores o structs (reglas
    deterministas, profundidad máxima 4, 20.000 caracteres y respaldo `{}` si no se puede
    resolver), ignorando comentarios, strings, tests y código generado.
  - También se siguen leyendo los archivos `.http`, `.rest` y `.https`.
  Cada endpoint se abre en el editor con método, URL (`URL base` del proyecto + ruta),
  headers y body detectados.
- **Reporte de fallos**: botón fijo **Reportar un problema** y ventana de reporte con el último
  fallo o una descripción, vista previa del issue, **Copiar reporte** y **Abrir issue en GitHub**.
  Los fallos se guardan en `failures.json` (máximo 20, agrupados y con credenciales redactadas)
  y la app de escritorio abre el reporte directamente si el API o la ventana fallan al arrancar.
- Al añadir un proyecto se detecta su stack (`package.json`, `go.mod`, `requirements.txt`,
  `pom.xml`, `Cargo.toml`, `*.csproj`, `composer.json`, `Gemfile`, `mix.exs`, `pubspec.yaml`,
  `index.html`) y se marca como **Frontend**, **Backend** o **Frontend + Backend**, con sus
  lenguajes y frameworks. También revisa dos niveles para entender monorepos.
- **IA**: pestaña propia para configurar el proveedor que usará HttpMotion:
  - **Claude** (Anthropic, `https://api.anthropic.com`, formato Messages, cabecera
    `x-api-key`), **OpenAI** (`https://api.openai.com`, Chat Completions) y **OmniRoute**
    (gateway autoalojado compatible con OpenAI en `http://localhost:20128`, modelo `auto`).
  - La API key se guarda solo en el API local (`apps/api/data/ai-config.json`, no versionado)
    y nunca se devuelve al navegador: la web solo sabe si hay una clave guardada.
  - Modelo y URL base editables (se acepta la base con o sin `/v1`).
  - **Probar conexión** guarda la configuración y envía un mensaje corto al modelo para
    verificar clave, URL base y modelo, mostrando la latencia y la respuesta o el error exacto.
  - Al cambiar de proveedor no se reutiliza la clave del anterior.
- Historial de las últimas 50 requests (clic para reenviarlas).
- `Ctrl/Cmd + Enter` para enviar.
- Timeout de 30 s y respuestas truncadas a 2 MB.

## Datos

Las colecciones, los proyectos, las variables y el historial se guardan en `apps/api/data/store.json` (no versionado).
Los fallos recientes para el reporte viven en `apps/api/data/failures.json`.
La configuración de IA y su clave viven en `apps/api/data/ai-config.json`, también fuera del repo.
En la app instalada, estos archivos están en `%APPDATA%\HttpMotion\data` (Windows) o
`~/.config/HttpMotion/data` (Linux); el runtime actualizable vive en `%APPDATA%\HttpMotion\runtime`
o `~/.config/HttpMotion/runtime`.
Quitar un proyecto de la vista solo lo olvida: no borra la carpeta del disco.
Puedes cambiar la carpeta con la variable de entorno `HTTPMOTION_DATA_DIR`.

## Variables de entorno

| Variable               | Por defecto        | Descripción                      |
| ---------------------- | ------------------ | -------------------------------- |
| `HTTPMOTION_PORT`      | `4000`             | Puerto de la API                 |
| `HTTPMOTION_DATA_DIR`  | `apps/api/data`    | Carpeta donde se guarda el estado |

## Aviso

El proxy permite peticiones a cualquier host, incluida la red local. Está pensado para
ejecutarse en tu máquina; no lo publiques en internet tal cual.
