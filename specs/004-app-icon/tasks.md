# Tasks: Icono propio de HttpMotion

**Spec**: [`spec.md`](spec.md)

**Checklist**: [`checklists/requirements.md`](checklists/requirements.md)

**Estado**: Implementada (`rush build`, `rush test` y `rush lint` en verde)

**Tests**: `apps/web/test/brand-icon.test.tsx` y `apps/web/test/title-bar.test.tsx` con doble
del puente de escritorio. Los archivos de icono, su transparencia, el `.ico` multirresolución,
el favicon servido y la ventana/instalador reales se verificaron a mano.

## Formato

- `[x]` tarea completada.
- `[P]` podía ejecutarse en paralelo con otras tareas.
- Rutas exactas de los archivos tocados.

---

## Phase 1: Setup y generación de assets

- [x] T001 [P] Copiar la imagen fuente del cohete con llaves a
  `apps/desktop/assets/icon-source.png` (1024 × 1024, versionada)
- [x] T002 Generar los PNG con fondo transparente fuera del cuadrado redondeado, limpiando el
  halo claro del borde y conservando los blancos interiores del cohete:
  `apps/desktop/assets/icon.png` (512 × 512) y `apps/web/public/icon.png` (256 × 256); revisado el
  2026-12-20 a cuadrado a sangre y motivo 1.5×
- [x] T003 Generar el `.ico` multirresolución con los tamaños 16, 20, 24, 32, 40, 48, 64, 128 y 256 px
  (DIB de 32 bits hasta 128 y PNG en 256) en `apps/desktop/assets/icon.ico`
- [x] T004 Verificar la transparencia del PNG: esquina `(0, 0)` alpha 0, borde superior alpha 0,
  interior del cuadrado alpha 255 y blanco del casco alpha 255 en `apps/desktop/assets/icon.png`
- [x] T005 Verificar el `.ico`: 7 entradas de 16 a 256 px con tamaños de imagen válidos en
  `apps/desktop/assets/icon.ico`

---

## Phase 2: User Story 1 - El icono dentro de la aplicación (P1) 🎯 MVP

**Goal**: el icono sustituye a la marca `⇄` en la cabecera (web y escritorio) y se usa como
favicon; si falla, vuelve `⇄`.

**Independent Test**: abrir la web y el escritorio y ver el icono en la cabecera y en la
pestaña del navegador, sin fondo blanco; simular error de carga y ver el respaldo.

### Pruebas

- [x] T006 [P] Pruebas `[AC-001]` (icono a 36 × 36 en la cabecera), `[AC-004]` (decorativo y
  respaldo `⇄` si falla) y `[AC-011]` (tamaños 16, 24 y 32 px) en
  `apps/web/test/brand-icon.test.tsx`
- [x] T007 [P] Actualizar la prueba `[AC-002]` de `apps/web/test/title-bar.test.tsx` para
  comprobar la imagen `/icon.png` en lugar del texto `⇄`

### Implementación

- [x] T008 Crear `BrandIcon` con `<img src="/icon.png" alt="" aria-hidden="true">`, tamaño por
  defecto 36 y respaldo `⇄` con `onError` en `apps/web/src/components/BrandIcon.tsx`
- [x] T009 Usar `BrandIcon` en el bloque de marca de `TitleBar` en
  `apps/web/src/components/TitleBar.tsx`
- [x] T010 Declarar el favicon `<link rel="icon" type="image/png" href="/icon.png" />` en
  `apps/web/index.html`
- [x] T011 Estilos del icono sin fondo naranja detrás, 36 × 36 px, y respaldo `⇄` con el estilo
  anterior en `apps/web/src/styles.css`

---

## Phase 3: User Story 2 - El icono del sistema en Windows (P2)

**Goal**: icono en barra de tareas/Alt+Tab, ejecutable, instalador NSIS, desinstalador y
accesos directos.

**Independent Test**: ejecutar Electron en desarrollo y comprobar el icono de la ventana; el
instalador y los accesos se verifican al generar el NSIS.

- [x] T012 Usar `assets/icon.png` como icono de `BrowserWindow` en `apps/desktop/main.cjs`
- [x] T013 Configurar `win.icon`, `nsis.installerIcon` y `nsis.uninstallerIcon` con
  `assets/icon.ico`, e incluir `assets/icon.png` en `build.files` de
  `apps/desktop/package.json`
- [x] T014 Mantener el nombre `HttpMotion`, `appId` y accesos directos sin cambios en
  `apps/desktop/main.cjs` y `apps/desktop/package.json`

---

## Phase 4: User Story 3 - Origen único y build que avisa (P3)

**Goal**: todos los iconos derivan de la misma fuente y el empaquetado falla si falta uno.

**Independent Test**: ejecutar `rushx build` en `apps/desktop` con los iconos presentes; el
caso de icono ausente está cubierto por la comprobación de `prepare.mjs` (no probado borrando
un archivo del repo).

- [x] T015 Comprobar en `apps/desktop/scripts/prepare.mjs` que existen
  `apps/desktop/assets/icon.png`, `apps/desktop/assets/icon.ico` y `apps/web/dist/icon.png`, y
  fallar con `Falta el icono <ruta>. Genera los iconos desde apps/desktop/assets/icon-source.png.`

---

## Phase 5: Polish y verificación

- [x] T016 Ejecutar `rush build`, `rush test` y `rush lint` en verde
- [x] T017 Ejecutar `rushx build` en `apps/desktop` y comprobar que el icono llega a
  `apps/desktop/web/icon.png`
- [x] T018 Abrir Electron y comprobar la cabecera con el icono nuevo y el icono de ventana en la
  barra de tareas (visible en la captura de la aplicación)
- [x] T019 Comprobar que el API sirve `/icon.png` con 200 y tipo `image/png`
- [x] T020 Marcar `specs/004-app-icon/spec.md` con estado `Implemented`
- [x] T021 [P] Revisar que la marca `⇄` no queda en la cabecera (`TitleBar`) salvo como respaldo

---

## Trazabilidad AC → tarea → prueba

| AC | Requisito | Tarea(s) | Prueba automatizada | Verificación manual |
| -- | --------- | -------- | ------------------- | ------------------- |
| AC-001 | FR-001, FR-002, FR-011 | T006, T008, T009, T011 | `[AC-001] muestra el icono en la cabecera a 36 × 36 px` | Captura de la app en escritorio; icono a la izquierda de `HttpMotion` |
| AC-002 | FR-001, FR-003 | T002, T004 | — (verificación de píxeles fuera de jsdom) | Muestreo alpha: esquina 0, borde 0, interior 255; imagen revisada sin halo blanco |
| AC-003 | FR-004 | T010, T019 | — (requiere servidor) | `apps/web/dist/icon.png` presente y servido por el API |
| AC-004 | FR-005 | T006, T008 | `[AC-004] marca el icono como decorativo` y `[AC-004] usa el respaldo ⇄ si el icono no carga` | — |
| AC-005 | FR-006 | T012, T018 | — (requiere Electron real) | Ventana Electron con icono en la barra de tareas |
| AC-006 | FR-007 | T003, T013 | — (requiere generar el instalador NSIS) | Configuración de `electron-builder` revisada; instalador NSIS no regenerado en esta entrega |
| AC-007 | FR-008 | T003, T005 | — (requiere Windows/Explorador) | `.ico` con 9 tamaños de 16 a 256 px (incluye 20 y 40) verificado por cabecera |
| AC-008 | FR-012 | T012, T014 | — (requiere sistema operativo) | Nombre de ventana `HttpMotion` ya verificado en spec 003 |
| AC-009 | FR-010 | T015, T017 | — (script de build sin Vitest) | `prepare.mjs` con los tres iconos presentes pasa; la rama de error no se ejecutó a mano |
| AC-010 | FR-001, FR-009 | T001, T002, T003 | — (assets binarios) | Los tres archivos derivan de `icon-source.png` y tienen transparencia |
| AC-011 | FR-011, FR-008 | T006, T008 | `[AC-011] respeta el tamaño solicitado del icono` | Icono revisado a 512 px; nitidez a 16/20/24/32/40 px no revisada en pantalla |
| AC-012 | FR-013 | T022, T023 | — (assets binarios) | Icono nuevo revisado a 512 y 256 px: cuadrado a sangre y motivo 1.5×; barra de tareas no verificada en pantalla |

### Cobertura de FR

| FR | AC | Tareas |
| -- | -- | ------ |
| FR-001 | AC-001, AC-002, AC-010 | T001, T002, T003, T008 |
| FR-002 | AC-001 | T009, T011 |
| FR-003 | AC-002 | T002, T004 |
| FR-004 | AC-003 | T010, T019 |
| FR-005 | AC-004 | T006, T008 |
| FR-006 | AC-005 | T012, T018 |
| FR-007 | AC-006 | T003, T013 |
| FR-008 | AC-007, AC-011 | T003, T005 |
| FR-009 | AC-010 | T001, T002, T003 |
| FR-010 | AC-009 | T015 |
| FR-011 | AC-001, AC-011 | T008, T011 |
| FR-012 | AC-008 | T012, T014 |

---

---

## Revisión 2026-12-20: icono 50 % más grande

- [x] T022 Regenerar `apps/desktop/assets/icon.png` (512) y `apps/web/public/icon.png` (256)
  con recorte central 1.5× y máscara de esquinas redondeadas; cuadrado a sangre y motivo 50 %
  más grande
- [x] T023 Regenerar `apps/desktop/assets/icon.ico` con 9 tamaños: 16, 20, 24, 32, 40, 48, 64,
  128 y 256 px
- [x] T024 Subir `BrandIcon` por defecto de 24 a 36 px y ajustar `.brand-mark`/`.brand-icon` en
  `apps/web/src/styles.css` (36 px, radio 9 px, respaldo 22 px)
- [x] T025 Actualizar `apps/web/test/brand-icon.test.tsx`: `[AC-001]` espera 36 × 36 px y
  `[AC-004]` comprueba el respaldo a 36 px; `[AC-011]` prueba 24, 36 y 48 px
- [x] T026 Ejecutar `rush build`, `rush test` y `rush lint` en verde
- [x] T027 Regenerar `updates/` con `rushx pack-update` en `apps/desktop` tras cambiar
  `apps/web/public/icon.png`
- [x] T028 Regenerar instaladores (`rushx installers`) para que el `.exe`, instalador y accesos
  directos usen el icono nuevo; generado `installers/0.2.0/HttpMotion-Setup-0.2.0.exe` con
  `sha256sum -c` en verde

**Cobertura de la revisión**: `FR-008`, `FR-011`, `FR-013`; `AC-001`, `AC-007`, `AC-011`,
`AC-012`; `SC-007`.

---

## Pendiente fuera de esta spec

- Regenerar el instalador NSIS (`rushx installer`) para ver el icono del ejecutable, instalador,
  desinstalador y accesos directos; corresponde a la spec 008 con la carpeta `installers/`.
- Verificación manual del icono a 16, 20, 24, 32 y 40 px y de la caché de iconos de Windows en una
  instalación limpia.
- Sustituir la paleta y fuentes (spec 007).
