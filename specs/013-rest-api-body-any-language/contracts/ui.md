# UI Contract: Body de endpoints REST en cualquier lenguaje

**Spec**: [../spec.md](../spec.md) | **Plan**: [../plan.md](../plan.md)

Esta feature **no añade ni modifica componentes, props, estado, copy ni estilos** en la web.
El contrato fija el comportamiento existente que debe permanecer: al abrir un endpoint
detectado en Proyectos (NestJS o de cualquier otro lenguaje/framework), el `body.raw` que
devuelve el API se copia al borrador y se muestra en la pestaña **Body** con el modo **JSON**.

## Componentes y responsabilidades

| Componente / archivo | Responsabilidad en el flujo | Cambios |
| -------------------- | --------------------------- | ------- |
| `apps/web/src/components/ProjectsView.tsx` | Lista los endpoints del proyecto y llama `onOpenEndpoint(endpoint, baseUrl)` al pulsar una fila. | Ninguno. |
| `apps/web/src/App.tsx` (`openEndpoint`) | Construye la URL con `baseUrl` + `endpoint.path`, copia `method`, `name`, `headers` y `body` (`{ ...endpoint.body }`) en `createEmptyRequest`, deja `activeTab` en `'params'` y muestra el editor. | Ninguno. |
| `apps/web/src/components/RequestBuilder.tsx` | Pinta las pestañas `Params`, `Headers`, `Body`, `Auth`; en `Body` ofrece los modos `none`, `JSON`, `Texto`, `Form` y el `<textarea class="body-textarea">` con `value={draft.body.raw}`. | Ninguno. |

- **Props/state**: sin cambios. `RequestBuilder` sigue recibiendo `draft: RequestDef` y
  `activeTab: RequestTab`; `draft.body` es `RequestBody` (`mode`, `raw`). No se añade ningún
  estado ni prop nuevo.
- **No cambios de contrato**: `SourceEndpoint.body?: RequestBody` ya existía; la web no
  necesita lógica adicional para mostrar el JSON generado por el API.

## Estados

Todos los estados ya existen y se mantienen sin cambios; esta feature no añade estados
nuevos. La tabla sirve de checklist para las pruebas y la revisión.

| Estado | Cuándo ocurre | UI esperada |
| ------ | ------------- | ----------- |
| `loading` | Cargando proyectos o endpoints del proyecto activo. | Textos existentes `Cargando proyectos.` o `Buscando endpoints en el código.`; no se muestra un estado vacío falso. |
| `empty` | No hay proyectos o el proyecto no tiene endpoints. | `Todavía no hay proyectos` con botón `Elegir carpeta`, o `Sin endpoints.` en el panel de endpoints. |
| `error` | Falla la carga de proyectos o de endpoints. | Mensaje en `<p class="error-text">` con el error del API; el resto de la vista sigue usable. |
| `success` | Se cargan los endpoints y el usuario pulsa uno. | Se abre el editor con el borrador del endpoint; la pestaña activa inicial es `Params`. Al pulsar `Body`, el modo activo es `JSON` y el `<textarea>` contiene el `raw` devuelto por el API (no `{}` si el DTO se resolvió). |
| `disabled` | Envío en curso (`sending`) o body en modo `none`. | Botón `Enviar` deshabilitado mientras se envía; `<textarea>` deshabilitado si el modo es `none`. No cambia por esta feature. |

## Interacciones

1. En **Proyectos**, el usuario pulsa el proyecto NestJS y luego la fila del endpoint
   `POST /users` (`UsersController.create`).
2. `App.openEndpoint` crea el borrador con `endpoint.body` copiado y activa `Params`.
3. El usuario pulsa la pestaña **Body**; el modo mostrado es `JSON` (si el endpoint trae
   `body.mode === 'json'`) y el `<textarea class="body-textarea">` muestra `draft.body.raw`.
4. El usuario puede editar el texto del textarea, cambiar de modo, guardar o enviar como
   cualquier request; `Ctrl/Cmd + Enter` y el resto de atajos existentes no cambian.
5. Si un endpoint no tiene body (`endpoint.body` ausente), el borrador usa
   `{ mode: 'none', raw: '' }` como hasta ahora.

## Accesibilidad

- Sin cambios: no se añaden ni quitan etiquetas, roles ni atributos ARIA.
- La pestaña **Body** sigue siendo un botón con `role="tab"` y `aria-selected`; el panel
  mantiene el `<textarea class="body-textarea">` con su `placeholder` y `spellCheck={false}`
  actuales.
- El foco y el orden de tabulación existentes no se alteran.

## Copy (es)

No se añaden textos nuevos ni se modifica el copy existente. Textos relevantes que deben
seguir apareciendo tal cual:

- Pestañas: `Params`, `Headers`, `Body`, `Auth`.
- Modos de body: `none`, `JSON`, `Texto`, `Form`.
- Estados: `Cargando proyectos.`, `Todavía no hay proyectos`, `Elegir carpeta`,
  `Buscando endpoints en el código.`, `Sin endpoints.`
- Acción de guardar: `Guardar`, `Guardar cambios`, `Guardado`; estado sin guardar:
  `request sin guardar`.

## Prueba de contrato

`apps/web/test/rest-body.test.tsx` debe cubrir `[AC-010] muestra el body del endpoint en el
editor`:

- Monta `App` con `api` simulado (`state`, `projects`, `endpoints`).
- Simula un proyecto con un endpoint `SourceEndpoint` NestJS cuyo `body` es
  `{ mode: 'json', raw }` con el JSON generado del DTO.
- Pulsa el proyecto y el endpoint; comprueba que la pestaña `Params` es la activa
  inicialmente.
- Pulsa `Body`; comprueba que el modo `JSON` está activo y que el valor del
  `<textarea class="body-textarea">` es exactamente `raw` y no `'{}'`.
