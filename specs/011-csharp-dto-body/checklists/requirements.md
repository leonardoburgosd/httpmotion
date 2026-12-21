# Specification Quality Checklist: Body JSON del DTO en endpoints C# con `[FromBody]`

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

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

- La sección **Interface Contracts** es obligatoria en la plantilla del proyecto (principio III):
  nombra `apps/api/src/endpoints.ts`, `GET /api/projects/:projectId/endpoints`, `RequestBody` y
  `RequestBuilder` porque son los contratos que toca la feature, no decisiones de diseño.
- El **Contexto y diagnóstico** fija el defecto comprobado en código: `parseCSharp` publica
  `body: { mode: 'json', raw: '{}' }` al ver `[FromBody]` sin mirar el tipo del parámetro
  (`apps/api/src/endpoints.ts:192-204`); la web ya muestra `endpoint.body.raw`.
- Supuestos documentados (no bloquean planificar): camelCase y enums numéricos por defecto de
  ASP.NET Core/System.Text.Json, marcadores por tipo (`""`, `0`, `false`, `null`, `[]`, `{}`),
  profundidad máxima 4 y respaldo `{}` a partir de 20.000 caracteres.
- La entrega se alinea con `docs/flujo-implementacion.md` (FR-014 y AC-014): puertas, `updates/`
  regenerado en el mismo commit, docs y estado de la spec actualizados, versión/instaladores si
  es release.
- Trazabilidad verificada: `FR-001` … `FR-014` aparecen todos en la tabla con al menos un
  `AC-*`; los 14 criterios están referenciados en al menos una fila.
- Lista para `/speckit.plan`; `/speckit.clarify` solo si se quiere debatir los marcadores por
  tipo, la política de nombres camelCase o la profundidad máxima antes de planificar.
