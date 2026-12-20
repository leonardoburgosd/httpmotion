# Specification Quality Checklist: CI de escritorio y verificación de actualizaciones sin falsos fallos

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-20
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] Every functional requirement has a clear acceptance criterion
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- **Diagnóstico de partida**: el job `CI` falla en `Verify updates` porque
  `verify-update.mjs` exige `updates/latest.json.commit === GITHUB_SHA`, pero `pack-update`
  guarda el `HEAD` anterior y el commit que añade `updates/` cambia el `SHA`. Es la limitación
  documentada en la spec 006; no hay ningún job de despliegue web en los workflows.
- **Enfoque**: aceptar `commit` igual o ancestro del commit esperado (`GITHUB_SHA` en CI,
  `HEAD` en local) con `fetch-depth: 0`, y comprobar que `updates/files/**` (excepto
  `build-info.json`, del que solo se valida la versión) coincide byte a byte con la compilación
  actual de `apps/desktop` tras `Rush build`.
- **Solo escritorio**: el spec exige que los workflows no tengan despliegue web, hosting,
  secretos, `git push` ni releases; `apps/web` es el renderer empaquetado en Electron. Se
  mantiene `Installers` como único artefacto publicado (instaladores de escritorio).
- La sección **Interface Contracts** es obligatoria en la plantilla del proyecto (principio III
  de la constitución): define `verify-update-lib.mjs`, el CLI, el workflow `ci.yml`, los
  mensajes exactos y la actualización de la spec 006 y `docs/flujo-implementacion.md`.
- Trazabilidad verificada: `FR-001` … `FR-008` aparecen todos en la tabla `Traceability` con al
  menos un `AC-*` y un nombre de prueba; los 8 criterios (`AC-001` a `AC-008`) están cubiertos.
- Implementada en local: `verify-update-lib.mjs`, nuevo `verify-update.mjs`, `fetch-depth: 0` en
  `.github/workflows/ci.yml`, pruebas `[AC-001]` a `[AC-008]` en
  `apps/api/test/verify-update.test.ts`, spec 006 y `docs/flujo-implementacion.md`
  actualizados. `rush build`, `rush test`, `rush lint`, `rushx pack-update` y
  `rushx verify-update` pasan. Pendiente: ver el workflow `CI` real en GitHub Actions tras el
  push a `main`.
