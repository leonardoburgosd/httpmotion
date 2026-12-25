# Data Model: Reporte de fallos enviado a GitHub

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-22

## Entidades de dominio

### `AppFailure`

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `id` | string | Identificador único. |
| `sequence` | integer | Entero creciente; define el orden sin depender del reloj. |
| `at` | string ISO | Momento del primer registro. |
| `kind` | `'startup' \| 'main' \| 'renderer' \| 'api'` | Origen del fallo. |
| `fatal` | boolean | `true` si abre la ventana de reporte por sí solo. |
| `message` | string | Obligatorio; máximo 1.000 caracteres tras redactar. |
| `stack` | string opcional | Máximo 20.000 caracteres y 40 líneas tras redactar/recortar. |
| `context` | string opcional | Últimas 50 líneas de log redactadas. |
| `count` | integer ≥ 1 | Repeticiones agrupadas. |
| `lastAt` | string ISO | Momento de la última repetición. |

### `BuildInfo`

`{ version, commit, builtAt? }`; `version` y `commit` caen a `desconocido` si no se encuentra
`build-info.json`.

### `FailureInput`

`{ kind, fatal, message, stack?, context? }`; validado por `failureInputSchema`.

### `ReportDraft`

`{ description, contact, includeTrace, failureId }`; descripción 10–4.000 caracteres y
contacto máximo 200.

### `ReportPayload`

`{ title, labels, body, url, truncated }`. Título `[Reporte] <mensaje del fallo o primeros 80
caracteres de la descripción>`; etiqueta `bug`; cuerpo ≤ 7.000 caracteres; URL
`https://github.com/leonardoburgosd/httpmotion/issues/new?title=...&labels=bug&body=...`.

### `ReportContext` y `ReportBridge`

`ReportContext` entrega `failures`, `build`, `platform`, `initialFailureId`, `autoOpen` y
`warning?` a la página de reporte. `ReportBridge` expone `getContext`, `openExternal`,
`copyText`, `clearFailures` y `discard`.

## Reglas de composición

- `redactSecrets` reemplaza autorizaciones, tokens Bearer/Basic, claves `apiKey`/`token`/
  `password`/`secret`, claves `sk-*`, `sk_live_*`, `ghp_*`, `xox*` y `AKIA...` por
  `[oculto]`; no vuelve a redactar valores que ya son `[oculto]`.
- `truncateTrace(text, maxLines)` conserva las primeras líneas y añade
  `… (traza recortada)`; el marcador siempre queda presente si hubo corte.
- `mergeFailure` agrupa fallos idénticos dentro de una ventana de 2 minutos, incrementa
  `count`, actualiza `lastAt`, asigna un `sequence` nuevo y conserva los 20 más recientes.
- `buildReport` neutraliza markdown/HTML de descripción y contacto, incluye `### Qué pasó`,
  `### Contacto`, `### Detalles técnicos` (tabla `Versión`, `Commit`, `Sistema`, `Origen`,
  `Cuándo`, sección `**Mensaje**`, bloques de stack y últimas líneas de log) y marca
  `truncated` cuando recorta. Nunca incluye cuerpos de request/respuesta.

## Persistencia `apps/api/data/failures.json`

- Forma: `{ "failures": AppFailure[] }`, más recientes primero.
- Límites: 20 entradas, 20 KB por entrada, 200 KB totales; las entradas se recortan y las
  sobrantes se descartan.
- Ausencia del archivo → lista vacía. JSON inválido o forma incorrecta → se renombra a
  `failures.corrupt.json` y se empieza de cero.
- Si no se puede escribir, el fallo se conserva en memoria y se devuelve el aviso
  `No se pudo guardar el fallo en el disco.` sin romper la aplicación.
