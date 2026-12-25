# Contrato UI: Variables reutilizables

**Spec**: [spec.md](../spec.md) | **Plan**: [plan.md](../plan.md)

## Componente

- `VariablesPanel` en `apps/web/src/components/VariablesPanel.tsx`, montado en la pestaña
  **Variables** de `RequestBuilder`.
- Props: `variables`, `loading`, `saving`, `error`, `onSave`, `onRetry`, `onDirtyChange`.
- Estado local: lista editable `items`, marca `dirty` y aviso `notice`.

## Estados

| Estado | Comportamiento y copy |
| ------ | --------------------- |
| `loading` | Muestra `Cargando variables…` con `role="status"`; el guardado está deshabilitado. |
| `empty` | Muestra `Todavía no hay variables. Crea una para reutilizarla en tus requests.` y permite añadir filas. |
| `error` | Banner con el mensaje del API y botón `Reintentar` cuando existe `onRetry`. |
| `success` | Tras guardar correctamente anuncia `Variables guardadas.` con `role="status"`. |
| `disabled` | `Guardar variables` está inactivo sin cambios pendientes, mientras carga o mientras guarda. |

## Interacciones

- Alta y borrado de filas mediante `KeyValueEditor`; casilla de habilitada por variable.
- `Guardar variables` envía la lista completa; si el API devuelve la lista normalizada, la
  interfaz la adopta.
- Si hay cambios pendientes, `role="status"` muestra
  `Hay cambios sin guardar en las variables.`; al enviar con `Ctrl/Cmd + Enter` desde otra
  pestaña se avisa sin guardar automáticamente.

## Accesibilidad

- Pestaña con `role="tab"` y `aria-selected` dentro del `tablist` del editor.
- Etiquetas accesibles `Clave`, `Valor`, `Habilitada` y `Eliminar variable`.
- Los avisos de estado usan `role="status"`; los errores usan `role="alert"`.
