# Tasks: Actualización en caliente en Windows y Linux

**Spec**: [`spec.md`](spec.md)
**Plan**: [`plan.md`](plan.md)
**Estado**: Implementada

- [x] T001 Crear `apps/desktop/runtime-lib.cjs` con `RUNTIME_FILES`, `compareVersions`,
  `runtimeDirFor` y `shouldSeedRuntime`
- [x] T002 Crear `apps/desktop/bootstrap.cjs`: bloqueo de instancia, runtime en
  `<userData>/runtime`, copia atómica desde el instalador si falta o la versión del instalador es
  mayor, limpieza de `runtime.tmp-*`, variables `HTTPMOTION_RUNTIME_DIR`, `HTTPMOTION_APP_ROOT` y
  `HTTPMOTION_BOOTSTRAPPED`, y carga de `runtime/main.cjs`
- [x] T003 Cambiar `main` de `apps/desktop/package.json` a `bootstrap.cjs`, añadir
  `bootstrap.cjs` y `runtime-lib.cjs` a `build.files` y subir la versión a `0.5.0`
- [x] T004 Usar `runtimeDir` en `apps/desktop/main.cjs` para `build-info.json`, hashes, `api.cjs`,
  `preload.cjs`, `web/`, respaldo y aplicación, con respaldo a `app.getAppPath()` y `appRoot` para
  el icono
- [x] T005 Añadir pruebas `[AC-001]` a `[AC-005]` en
  `apps/api/test/bootstrap-runtime.test.ts`
- [x] T006 Actualizar `specs/006-app-updates/spec.md` y
  `specs/008-installers-linux-windows/spec.md` para referir la spec 012 y eliminar la limitación
  de Linux sin actualización en caliente
- [x] T007 Actualizar `README.md`, `docs/flujo-implementacion.md` y `AGENTS.md` con el flujo de
  publicación en GitHub, runtime por sistema y detección mientras la app está abierta
- [x] T008 Ejecutar `rush build`, `rush test` y `rush lint`
- [x] T009 Regenerar `updates/` con `rushx pack-update` y validar con `rushx verify-update`
