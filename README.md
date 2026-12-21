# HttpMotion

Cliente HTTP para probar endpoints, al estilo Postman pero ligero y local. Construido como
monorepo con [Rush](https://rushjs.io/).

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

```bash
rush dev
```

- Web: <http://localhost:5173>
- API: <http://localhost:4000>

También puedes arrancar cada mitad por separado:

```bash
cd apps/api && rushx dev     # API con recarga automática
cd apps/web && rushx dev     # Vite dev server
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

Con la web compilada, la API sirve también el frontend en <http://localhost:4000>.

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
solo compila la plataforma en la que se ejecuta: para tener Windows y Linux en la misma carpeta,
usa el workflow **Installers** de GitHub Actions (manual o tag `vX.Y.Z`, que debe coincidir con
la versión de `apps/desktop/package.json`) y descarga el artefacto
`HttpMotion-installers-X.Y.Z`.

Los instaladores no necesitan Node.js en la máquina destino. El instalador de Windows crea
accesos directos en el escritorio y el menú Inicio y guarda los datos en
`%APPDATA%\HttpMotion\data`; en Linux los datos viven en `~/.config/HttpMotion/data`. El
instalador no está firmado: Windows SmartScreen puede pedir confirmación la primera vez.

La app empaquetada arranca el API en `127.0.0.1` sobre un puerto libre y abre una ventana que
carga esa URL; el servidor se cierra al salir. El API se compila con esbuild en un único
`api.cjs` (Express incluido), así que el instalador no depende de `node_modules`.

## Funcionalidad

- Métodos `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`.
- **Params**: query string con pares activables.
- **Headers**: pares clave/valor activables.
- **Body**: `none`, `JSON`, `Texto` o `Form` (`application/x-www-form-urlencoded`);
  el `Content-Type` se rellena solo si no lo defines.
- **Auth**: Bearer token o Basic (usuario/contraseña).
- Respuesta con status, tiempo, tamaño, body formateado (JSON pretty / raw) y headers; botón de copiar.
- Colecciones para guardar, renombrar y borrar requests.
- **Proyectos**: vista principal donde eliges una carpeta del sistema; HttpMotion lee su
  código (hasta 400 archivos, sin `node_modules`, `.git`, `dist`…) y extrae los endpoints:
  - **C# / ASP.NET Core**: `[HttpGet]`, `[HttpPost]`… con `[Route]` de clase y de método
    (incluido `[controller]`), `[Authorize]` (añade `Authorization: Bearer`) y `[FromBody]`
    (body JSON derivado del DTO del parámetro); también minimal APIs (`MapGet`, `MapPost`…).
  - **TypeScript / JavaScript**: `app.get`, `router.post`, `fastify.put`, `hono.patch`… y
    decoradores de NestJS (`@Controller` + `@Get`, `@Post`…).
  - También se siguen leyendo los archivos `.http`, `.rest` y `.https`.
  Cada endpoint se abre en el editor con método, URL (`URL base` del proyecto + ruta),
  headers y body detectados.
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

Las colecciones, los proyectos y el historial se guardan en `apps/api/data/store.json` (no versionado).
La configuración de IA y su clave viven en `apps/api/data/ai-config.json`, también fuera del repo.
En la app instalada, ambos archivos están en `%APPDATA%\HttpMotion\data`.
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
