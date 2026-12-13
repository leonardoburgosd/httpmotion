<!--
Sync Impact Report
- Version change: template → 1.0.0 (ratificación inicial)
- Modified principles: N/A (primera versión)
- Added sections: Core Principles (I–VI), Additional Constraints, Development Workflow & Quality Gates, Governance
- Removed sections: none
- Follow-up TODOs:
  - TODO(RATIFICATION_DATE): confirmar la fecha si la adopción formal es posterior a 2026-12-13.
-->
# HttpMotion Constitution

## Core Principles

### I. Contratos compartidos como única fuente de verdad (NON-NEGOTIABLE)

Todo contrato de dominio (request, colección, proyecto, IA, historial) vive en
`packages/shared`. Las apps `api`, `web` y `desktop` consumen esos contratos y MUST NOT
redefinir tipos equivalentes.

Cada contrato expone:

- un tipo TypeScript;
- un esquema de validación en runtime (Zod) cuando cruza la frontera del API;
- pruebas de contrato que fijen su forma.

Cambiar un contrato es un cambio de API pública: MUST actualizar consumidores y pruebas en
el mismo PR.

Rationale: una sola definición evita que el proxy, la UI y el escritorio se desincronicen.

### II. Validación en la frontera y secretos del lado del servidor (NON-NEGOTIABLE)

Todo dato que llega al API desde el navegador MUST reconstruirse y validarse campo a campo;
MUST NOT confiarse en el JSON recibido.

Los errores de validación MUST devolver `{ "error": string }` con status 400 y un mensaje en
español. Los errores inesperados MUST devolver 500 sin filtrar detalles internos.

La API key de IA MUST permanecer en el proceso del API y MUST NOT incluirse en respuestas,
logs ni en el bundle web. Ningún endpoint MUST exponer rutas absolutas, secretos o detalles
internos que la UI no necesite.

Rationale: el proxy puede alcanzar cualquier host de la red local; la superficie de confianza
es el navegador.

### III. Interfaces completas antes de implementar (NON-NEGOTIABLE)

Toda spec MUST declarar sus interfaces antes de generar tareas:

- **dominio**: tipos y esquemas compartidos;
- **HTTP**: método, ruta, payload, respuesta y errores;
- **UI**: pantallas/componentes, props, estados `loading`, `empty`, `error`, `success`,
  `disabled`, accesibilidad y copy;
- **persistencia**: forma en `store.json` y migración si cambia.

Ninguna tarea de implementación MUST comenzar sin contratos aprobados. La UI MUST
implementar todos los estados declarados, no solo el camino feliz.

Rationale: los bugs de HttpMotion suelen aparecer en estados vacíos, errores del proxy y
datos corruptos, no en el happy path.

### IV. Test-first verificable (NON-NEGOTIABLE)

Cada requisito funcional (`FR-*`) MUST tener al menos un criterio de aceptación (`AC-*`) y
una prueba automatizada que lo cubra.

Las pruebas MUST escribirse antes de la implementación y MUST fallar primero. Cada PR MUST
pasar `rush build`, `rush test` y `rush lint`.

Cobertura mínima: 80% en `packages/shared` y `apps/api`; 60% en `apps/web` al cierre de cada
feature. Las pruebas MUST nombrarse con el ID del criterio (`[AC-012] ...`) para mantener
trazabilidad.

Rationale: sin verificación automática, la especificación es documentación muerta.

### V. Local-first y simplicidad operativa

HttpMotion MUST funcionar sin servicios en la nube ni base de datos externa. Los datos MUST
vivir en `HTTPMOTION_DATA_DIR` (por defecto `apps/api/data`; en escritorio
`%APPDATA%\HttpMotion\data`).

La app de escritorio MUST seguir siendo instalable sin Node.js en la máquina del usuario.
Nuevas dependencias, servicios o capas MUST justificarse en `plan.md`; si una solución más
simple cumple la spec, MUST elegirse.

Rationale: el valor del producto es ser un cliente HTTP ligero, local y portable.

### VI. Compatibilidad y evolución del contrato

Los cambios de forma en `store.json` MUST incluir migración tolerante (leer datos antiguos
sin perderlos). Los cambios incompatibles en el API MUST documentarse en
`contracts/openapi.yaml` y en la spec.

La app MUST mantener los métodos HTTP, modos de body y tipos de auth documentados; añadir uno
nuevo requiere spec y pruebas.

Rationale: los usuarios ya tienen colecciones e historial guardados; romperlos sin migración
es una regresión.

## Additional Constraints

### Stack

- Node.js >= 24 < 26, Rush 5 con pnpm 9.
- `apps/api`: Express 5 + TypeScript, compilado con `tsc`; bundle de escritorio con esbuild.
- `apps/web`: React 19 + Vite 7 + TypeScript.
- `apps/desktop`: Electron + electron-builder (NSIS).
- `packages/shared`: TypeScript puro; sin dependencias de Node ni del DOM.

### Rendimiento y límites

- Timeout de request: 30 s.
- Respuesta truncada a 2 MB.
- Historial: 50 entradas.
- Lectura de proyectos: hasta 400 archivos, excluyendo `node_modules`, `.git`, `dist` y
  similares.

### Seguridad

- El proxy MUST NOT publicarse en internet tal cual.
- La IA MUST usar solo los proveedores declarados en `AI_PROVIDERS`.
- Los logs MUST NOT incluir API keys ni credenciales.

## Development Workflow & Quality Gates

### Flujo SDD

1. `/speckit.constitution` solo cuando cambie un principio.
2. `/speckit.specify` → `specs/NNN-feature/spec.md` con `FR-*`, `AC-*`, no-goals e
   interfaces.
3. `/speckit.clarify` si hay ambigüedades.
4. `/speckit.plan` → `plan.md`, `research.md`, `data-model.md`, `contracts/`.
5. `/speckit.tasks` → `tasks.md` ordenado por historias.
6. `/speckit.analyze` antes de implementar.
7. `/speckit.implement` y `/speckit.converge` hasta que no queden tareas.

### Definition of Ready

- Historia con criterios de aceptación medibles.
- Interfaces de dominio, HTTP, UI y persistencia definidas.
- No-goals y riesgos explícitos.

### Definition of Done

- `rush build`, `rush test` y `rush lint` en verde.
- Todos los `AC-*` con prueba pasando.
- Contratos y documentación actualizados.
- `tasks.md` completo.
- Sin secretos ni datos locales en el diff.

### Revisión

- Cada PR MUST enlazar su spec y marcar las tareas completadas.
- Los cambios de contrato MUST revisarse con especial atención.
- La complejidad añadida MUST justificarse en `plan.md`.

## Governance

Esta constitución prevalece sobre prácticas informales y sobre las plantillas de Spec Kit.

Las enmiendas MUST documentarse en un PR con:

1. el principio o sección modificada;
2. la razón del cambio;
3. el impacto en specs y código existentes;
4. la actualización de versión.

Versionado semántico:

- **MAJOR**: eliminación o redefinición incompatible de un principio.
- **MINOR**: nuevo principio o sección, o ampliación material.
- **PATCH**: aclaraciones o correcciones de redacción.

Cumplimiento:

- Toda spec y plan MUST incluir un `Constitution Check`.
- Una violación justificada MUST registrarse en `Complexity Tracking` del plan.
- El incumplimiento no justificado bloquea el merge.

**Version**: 1.0.0 | **Ratified**: 2026-12-13 | **Last Amended**: 2026-12-13
