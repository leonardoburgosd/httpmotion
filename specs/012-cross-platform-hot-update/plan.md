# Plan técnico 012 — Actualización en caliente en Windows y Linux

- **Spec**: [`spec.md`](spec.md)
- **Estado**: Implementado

## Enfoque

Electron arranca siempre `apps/desktop/bootstrap.cjs` (campo `main` de `package.json`). En la app
empaquetada, el bootstrap prepara `<userData>/runtime` con los archivos gestionados
(`main.cjs`, `preload.cjs`, `api.cjs`, `build-info.json`, `web/**`) y carga `runtime/main.cjs`.
`main.cjs` usa `HTTPMOTION_RUNTIME_DIR` como carpeta de la app para comprobar hashes y aplicar
actualizaciones; si no existe la variable (instalaciones 0.4.0 anteriores), usa
`app.getAppPath()` como hasta ahora.

## Decisiones

| Decisión | Motivo |
| -------- | ------ |
| Runtime en `<userData>/runtime` | Es escribible en Windows (`%APPDATA%\HttpMotion\runtime`) y Linux (`~/.config/HttpMotion/runtime`); no depende de permisos de `/opt` ni del AppImage de solo lectura. |
| `bootstrap.cjs` y `runtime-lib.cjs` fuera de `updates/files/**` | El bootstrap debe ser estable; la actualización reemplaza solo el runtime y CI no cambia. |
| Copia desde el instalador si la versión del instalador es mayor | Instalar un instalador nuevo refresca el runtime; un runtime ya actualizado no se degrada. |
| Fallback a `app.getAppPath()` en `main.cjs` | Compatibilidad con instalaciones Windows 0.4.0 que no tienen bootstrap. |
| En desarrollo (`!app.isPackaged`) se carga `appRoot/main.cjs` | Evita runtime obsoleto al desarrollar. |

## Archivos

- `apps/desktop/bootstrap.cjs` (nuevo)
- `apps/desktop/runtime-lib.cjs` (nuevo)
- `apps/desktop/main.cjs`
- `apps/desktop/package.json`
- `apps/api/test/bootstrap-runtime.test.ts` (nuevo)
- `specs/006-app-updates/spec.md`, `specs/008-installers-linux-windows/spec.md`
- `README.md`, `docs/flujo-implementacion.md`, `AGENTS.md`

## Verificación

`rush build`, `rush test`, `rush lint`, `cd apps/desktop && rushx pack-update` y
`rushx verify-update`.
