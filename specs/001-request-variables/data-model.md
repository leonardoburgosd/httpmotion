# Data Model: Variables reutilizables en requests

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Fecha**: 2026-12-22

## Entidades

### `Variable` (`KeyValue`)

Cada variable reutilizable se representa con el tipo compartido `KeyValue`.

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `id` | string | Obligatorio en la UI y al guardar; si falta en una entrada persistida se genera uno nuevo. |
| `key` | string | No vacía tras `trim()`; máximo 120 caracteres; única entre las variables habilitadas; sensible a mayúsculas. |
| `value` | string | Máximo 4.000 caracteres; se conserva literal, incluidos espacios y símbolos. |
| `enabled` | boolean | `false` deshabilita la variable sin borrarla; deja de resolver referencias. |

### `AppState.variables`

| Field | Type | Constraints |
| ----- | ---- | ----------- |
| `variables` | `KeyValue[]` | Lista global; máximo 100 entradas; ausente en un `store.json` anterior se interpreta como `[]`. |

## Reglas de resolución

- Patrón de referencia: `{{` + espacios opcionales + nombre `[A-Za-z_][A-Za-z0-9_.-]{0,63}`
  + espacios opcionales + `}}`.
- Una sola pasada: el valor insertado no se vuelve a analizar; `{{a}}` con `a = "{{b}}"` y
  `b = "hola"` produce `{{b}}`.
- Referencias inválidas (`{{baseUrl`, `{{1abc}}`, `{{a b}}`, `{{ }}`) quedan literales.
- Una variable con valor vacío resuelve a cadena vacía.
- La sustitución se aplica a URL, claves y valores de params, claves y valores de headers,
  body (en cualquier modo activo) y campos de auth (`token`, `username`, `password`).
- Si falta una variable referenciada o está deshabilitada, `composeRequest` lanza un error
  con todos los nombres faltantes en un solo mensaje y el API responde
  `400 { ok: false, error }` sin contactar al destino.
- El nombre de la request no se sustituye.

## Normalización al guardar

`normalizeVariables(value)` rechaza listas con más de 100 entradas, claves vacías, claves de
más de 120 caracteres, valores de más de 4.000 caracteres, tipos inválidos y claves
duplicadas entre variables habilitadas. Recorta espacios de `key` y no modifica `value`.

## Persistencia y migración

- `store.json` añade `variables: KeyValue[]` en la raíz.
- Al leer, una ausencia de `variables` produce `[]`; las entradas con clave vacía, tipos
  inválidos o más allá de 100 se descartan sin impedir la carga de colecciones, proyectos e
  historial.
- El historial sigue guardando la URL final resuelta.
