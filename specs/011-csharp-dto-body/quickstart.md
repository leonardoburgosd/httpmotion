# Quickstart: Validar el body JSON de DTOs C# con `[FromBody]`

**Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Guía para verificar de punta a punta que un endpoint C# con `[FromBody]` llega al editor con
el JSON de su DTO y no con `{}`.

## Prerrequisitos

- Node.js 24 y Rush instalados (`rush --version`).
- Dependencias instaladas con `rush update` si aún no lo están.
- No hace falta .NET SDK, red ni un proyecto C# real: el escáner analiza los `.cs` como
  texto y las pruebas usan directorios temporales.

## Comandos de verificación

```bash
rush build
rush test
rush lint
```

Resultado esperado: los cuatro proyectos compilan, todas las pruebas pasan y Biome no
reporta errores. Las pruebas nuevas son:

- `apps/api/test/csharp-body.test.ts`: `[AC-001]`, `[AC-002]`, `[AC-004]` a `[AC-014]`.
- `apps/web/test/csharp-body.test.tsx`: `[AC-003]`.

## Validación automatizada del caso reportado

1. Ejecuta `apps/api/test/csharp-body.test.ts` (incluido en `rush test`).
2. Comprueba que la prueba `[AC-001]` crea un proyecto temporal con:
   - un controlador `AdministratorController` con
     `[Route("api/v1/[controller]")]` y la acción
     `[HttpPost] CreateAdministrator([FromBody] CreateAdministratorRequest request, CancellationToken cancellationToken)`;
   - un archivo distinto con la clase `CreateAdministratorRequest` y las propiedades
     `Sub` (`string`), `Email` (`string`) y `RoleId` (`long`).
3. El endpoint resultante debe ser `POST /api/v1/Administrator`
   (`Administrator.CreateAdministrator`) con `body.mode === 'json'` y `body.raw`:

```json
{
  "sub": "",
  "email": "",
  "roleId": 0
}
```

4. Ejecuta `apps/web/test/csharp-body.test.tsx`: la prueba `[AC-003]` abre el proyecto y el
   endpoint con un `api` simulado, comprueba que la pestaña inicial es `Params`, pulsa
   `Body` y verifica que el `<textarea class="body-textarea">` contiene ese mismo `raw` y no
   `{}`.

## Validación manual en la app

1. Crea una carpeta temporal, por ejemplo `C:\Temp\httpmotion-csharp-demo` o
   `/tmp/httpmotion-csharp-demo`, con dos archivos `.cs`:

   `Controllers/AdministratorController.cs`:

   ```csharp
   using Microsoft.AspNetCore.Mvc;

   namespace Demo.Api.Controllers;

   [ApiController]
   [Route("api/v1/[controller]")]
   public class AdministratorController : ControllerBase
   {
       [HttpPost]
       public async Task<IActionResult> CreateAdministrator(
           [FromBody] CreateAdministratorRequest request,
           CancellationToken cancellationToken)
       {
           return Ok();
       }
   }
   ```

   `Models/CreateAdministratorRequest.cs`:

   ```csharp
   namespace Demo.Api.Models;

   public class CreateAdministratorRequest
   {
       public string Sub { get; set; } = string.Empty;
       public string Email { get; set; } = string.Empty;
       public long RoleId { get; set; }
   }
   ```

2. Arranca la app en desarrollo con `rush dev` (API en 4000 y web en 5173) o usa la app de
   escritorio.
3. En **Proyectos**, añade la carpeta temporal y abre el proyecto.
4. Comprueba que aparece `POST /api/v1/Administrator` con el nombre
   `Administrator.CreateAdministrator`.
5. Pulsa el endpoint: el editor se abre con la pestaña **Params** activa.
6. Pulsa **Body**: el modo activo debe ser **JSON** y el textarea debe mostrar el objeto con
   `sub`, `email` y `roleId` (`""`, `""` y `0`), no `{}`.
7. Edita un valor (por ejemplo `sub`), guarda o envía la request; el resto del editor
   (Params, Headers, Auth, atajos) debe comportarse como antes.

## Casos de borde para comprobar con las pruebas

- DTO en otro archivo, con namespace con o sin llaves, tipo anidado o `partial class`.
- Variantes `[FromBodyAttribute]`, `[FromBody()]`, `[Microsoft.AspNetCore.Mvc.FromBody]` y
  listas `[FromBody, Required]`.
- Nulables (`string?`, `int?`), colecciones (`[]`), diccionarios (`{}`), enums (`0`), DTO
  anidados (hasta 4 niveles; ciclo o nivel 5 → `null`), records posicionales y herencia.
- `[JsonPropertyName]`, `[JsonProperty]` y `[JsonIgnore]`; propiedades estáticas, campos y
  solo lectura excluidos.
- Tipo externo, interfaz, `abstract`, genérico o ambiguo → `body.raw === '{}'` y el endpoint
  sigue apareciendo.
- Comentarios con `[FromBody]` o propiedades, C# malformado y DTO con JSON de más de 20.000
  caracteres → sin excepciones y con respaldo `{}` cuando aplica.
- Endpoints sin `[FromBody]`, JS/NestJS y `.http` conservan su forma anterior.

## Entrega (solo al implementar y cerrar la spec)

Según `docs/flujo-implementacion.md`:

```bash
rush build
rush test
rush lint
cd apps/desktop && rushx build
cd apps/desktop && rushx pack-update
```

Incluye `updates/latest.json` y `updates/files/**` en el mismo commit que la spec; si se
entrega como release, sube la versión en `apps/desktop/package.json` y ejecuta
`rushx installers` en la plataforma actual (los instaladores no se versionan).
