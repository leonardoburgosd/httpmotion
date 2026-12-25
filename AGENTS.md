# AGENTS.md — HttpMotion

Guía operativa para agentes y personas que trabajen en este repositorio. La fuente de
verdad de los principios de ingeniería es `.specify/memory/constitution.md`; este archivo
explica cómo aplicarlos en el día a día.

## Proyecto

Cliente HTTP local (estilo Postman ligero) construido como monorepo Rush.

- `packages/shared` — contratos de dominio, esquemas de validación y lógica de composición.
- `apps/api` — Express 5: proxy HTTP, persistencia JSON y configuración de IA.
- `apps/web` — React 19 + Vite 7.
- `apps/desktop` — host Electron + instalador NSIS.

## Comandos

```bash
rush update          # instalar dependencias
rush dev             # API (4000) + web (5173)
rush build           # compilar todo (incluye typecheck de las pruebas)
rush test            # pruebas con Vitest
rush lint            # lint con Biome
cd apps/api && rushx start
cd apps/desktop && rushx installer
cd apps/desktop && rushx build
cd apps/desktop && rushx pack-update
cd apps/desktop && rushx verify-update
cd apps/desktop && rushx installers
```

La entrega de cada spec que cambie código de ejecución es obligatoria: subir la versión en
`apps/desktop/package.json`, regenerar `updates/` con `rushx pack-update`, validarla con
`rushx verify-update` y generar los instaladores de la plataforma actual con `rushx installers`.
Al hacer push a `main`, el workflow `Installers` compila Windows y Linux y publica siempre la
GitHub Release `v<versión>` con los instaladores, `SHA256SUMS.txt`, `installers.json` y el
artefacto `HttpMotion-installers-<versión>`. Ver `docs/flujo-implementacion.md`.

## Reglas de arquitectura

- Los tipos de dominio viven solo en `packages/shared`. No dupliques interfaces en `api` ni
  en `web`.
- Toda entrada del API se valida en runtime campo a campo. Nunca confíes en el JSON del
  navegador.
- Los errores del API usan `{ "error": string }`; los mensajes visibles van en español.
- La API key de IA nunca sale del proceso del API.
- La UI implementa siempre `loading`, `empty`, `error`, `success` y `disabled` cuando
  apliquen.
- La app instalada arranca con `apps/desktop/bootstrap.cjs` y carga `main.cjs` desde
  `<userData>/runtime` (`HTTPMOTION_RUNTIME_DIR`), escribible en Windows y Linux; `main.cjs`
  mantiene el respaldo `app.getAppPath()` para instalaciones anteriores.
- `store.json` es dato de usuario: cualquier cambio de forma necesita migración tolerante.
- HttpMotion es solo de escritorio: no hay versión web publicada. `apps/web` es la interfaz que se
  empaqueta en Electron y el actualizador solo funciona en la app instalada.
- Los instaladores se publican siempre en la GitHub Release `v<versión>` desde el workflow
  `Installers` al hacer push a `main` (también manual o por tag `v*`), usando `github.token` con
  `contents: write`. No se versionan binarios en Git ni se usan secretos externos.
- Publicar un cambio en `updates/` exige subir la versión de `apps/desktop/package.json`; el botón
  `Actualizar` solo aparece cuando la versión publicada es mayor que la instalada, y los hashes
  solo deciden qué archivos se descargan.

## Flujo Spec Kit

Los comandos se ejecutan en el chat del agente, uno a uno:

1. `/speckit.constitution` — solo si cambia un principio.
2. `/speckit.specify` — crea `specs/NNN-feature/spec.md`.
3. `/speckit.clarify` — resuelve ambigüedades (opcional).
4. `/speckit.plan` — crea `plan.md`, `research.md`, `data-model.md`, `contracts/`.
5. `/speckit.tasks` — crea `tasks.md` ordenado por historias.
6. `/speckit.analyze` — verifica consistencia (opcional pero recomendado).
7. `/speckit.implement` — implementa las tareas.
8. `/speckit.converge` — detecta trabajo pendiente y lo añade a `tasks.md`.

Las plantillas están en `.specify/templates/` y ya exigen contratos de dominio, HTTP, UI y
persistencia. No las edites desde los comandos generados en `.opencode/`.

## Definition of Done

- `rush build`, `rush test` y `rush lint` en verde.
- Cada `AC-*` tiene una prueba que lo cubre.
- Contratos (`spec.md`, `contracts/`, `data-model.md`) actualizados.
- `tasks.md` completo, incluida la fase final obligatoria de entrega (versión, `updates/`, `verify-update` e instaladores).
- Sin secretos, datos de usuario ni artefactos de build en el diff; `updates/` en el mismo commit que la spec.

## Convenciones

- TypeScript estricto; evita `any` en `shared`.
- Componentes React con props tipadas y estados explícitos.
- Nombres de prueba con el ID del criterio: `[AC-001] ...`.
- Commits en español, imperativo y con alcance: `feat(api): validar body con Zod`.

## Pruebas y lint

- Las pruebas viven en `packages/shared/test`, `apps/api/test` y `apps/web/test`
  (`*.test.ts` / `*.test.tsx`); `rush build` también las typechequea.
- Contratos runtime con Zod en `packages/shared/src/schemas.ts`, expuestos como
  `@httpmotion/shared/schemas` para que la web no cargue Zod.
- Los clientes usan `@httpmotion/shared` (tipos y lógica) y el API importa además el subpath
  `/schemas` para validar.
- Si una regla de Biome no aplica, usa `// biome-ignore <regla>: motivo` en ese punto. No
  desactives reglas globalmente salvo decisión documentada en este archivo.
- `test` y `lint` permiten warnings porque Biome y Vitest escriben progreso en stderr; los
  errores reales siguen rompiendo la compilación.

## Datos y secretos

- `apps/api/data/` y `apps/desktop/release/` están ignorados por Git.
- En escritorio, los datos viven en `%APPDATA%\HttpMotion\data`.
- No añadas claves reales a fixtures, pruebas ni documentación.
