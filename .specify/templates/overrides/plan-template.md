# Implementation Plan: [FEATURE]

**Branch**: `[###-feature-name]` | **Date**: [DATE] | **Spec**: [link]

**Input**: Feature specification from `/specs/[###-feature-name]/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command; its definition describes the execution workflow.

## Summary

[Extract from feature spec: primary requirement + technical approach from research]

## Technical Context

<!--
  ACTION REQUIRED: Replace the content in this section with the technical details
  for the project. The structure here is presented in advisory capacity to guide
  the iteration process.
-->

**Language/Version**: [e.g., Python 3.11, Swift 5.9, Rust 1.75 or NEEDS CLARIFICATION]

**Primary Dependencies**: [e.g., FastAPI, UIKit, LLVM or NEEDS CLARIFICATION]

**Storage**: [if applicable, e.g., PostgreSQL, CoreData, files or N/A]

**Testing**: [e.g., pytest, XCTest, cargo test or NEEDS CLARIFICATION]

**Target Platform**: [e.g., Linux server, iOS 15+, WASM or NEEDS CLARIFICATION]

**Project Type**: [e.g., library/cli/web-service/mobile-app/compiler/desktop-app or NEEDS CLARIFICATION]

**Performance Goals**: [domain-specific, e.g., 1000 req/s, 10k lines/sec, 60 fps or NEEDS CLARIFICATION]

**Constraints**: [domain-specific, e.g., <200ms p95, <100MB memory, offline-capable or NEEDS CLARIFICATION]

**Scale/Scope**: [domain-specific, e.g., 10k users, 1M LOC, 50 screens or NEEDS CLARIFICATION]

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

[Gates determined based on constitution file]

## Project Structure

### Documentation (this feature)

```text
specs/[###-feature]/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
apps/
  api/
    src/            # Express 5: proxy, store, endpoints, ai, app
    data/           # store.json + ai-config.json (no versionado)
  web/
    src/
      components/   # vistas y componentes React
      lib/client.ts # cliente HTTP tipado
  desktop/
    main.cjs        # host Electron
    api.cjs         # bundle esbuild (generado)
    scripts/        # prepare.mjs
packages/
  shared/
    src/
      contracts/    # tipos de dominio
      schemas/      # validación runtime (Zod)
      logic/        # composición de requests y parseo .http
specs/
  NNN-feature/
    spec.md
    plan.md
    tasks.md
    research.md
    data-model.md
    quickstart.md
    contracts/
```

**Structure Decision**: [Indica qué proyectos toca la feature y qué archivos concretos se
crean o modifican. Mantén los cambios dentro de `packages/shared`, `apps/api` y `apps/web`
salvo que la spec justifique tocar `apps/desktop`.]

## Interface Implementation Plan

<!--
  ACTION REQUIRED: Describe how each interface from spec.md becomes code, in this order.
  No implementation task starts until the contracts are approved.
-->

1. **Contratos de dominio** — tipos y esquemas Zod en `packages/shared/src/contracts` y
   `packages/shared/src/schemas`; re-exportar desde `index.ts` sin romper imports.
2. **Pruebas de contrato** — pruebas que fallen primero y fijen la forma de los esquemas y
   del API.
3. **API** — validación en la frontera y handlers en `apps/api/src/app.ts`.
4. **UI** — estados y componentes en `apps/web/src/components`, cliente en `lib/client.ts`.
5. **Persistencia** — forma de `store.json` y migración tolerante si aplica.
6. **E2E (si aplica)** — flujo web → proxy → respuesta.

| Interface | Contract source | Files | Tests |
| --------- | --------------- | ----- | ----- |
| Domain | `spec.md#interface-contracts` | `packages/shared/src/...` | `...test.ts` |
| HTTP | `contracts/openapi.yaml` | `apps/api/src/app.ts` | `...test.ts` |
| UI | `contracts/ui.md` | `apps/web/src/components/...` | `...test.tsx` |

## Verification Plan

- `rush build`
- `rush test`
- `rush lint`
- Prueba manual descrita en `quickstart.md`
- [Comprobaciones específicas: migración, instalador, timeout, etc.]

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| [e.g., 4th project] | [current need] | [why 3 projects insufficient] |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient] |
