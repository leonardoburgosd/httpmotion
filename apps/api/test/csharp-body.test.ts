import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { SourceEndpoint } from '@httpmotion/shared';
import { afterEach, describe, expect, it } from 'vitest';

import { scanEndpoints } from '../src/endpoints.js';

const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const tempDirs: string[] = [];

async function fixture(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'httpmotion-csharp-'));
  tempDirs.push(root);

  for (const [relativePath, content] of Object.entries(files)) {
    const target = path.join(root, ...relativePath.split('/'));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
  }

  return root;
}

async function scan(files: Record<string, string>): Promise<SourceEndpoint[]> {
  return scanEndpoints(await fixture(files));
}

function endpointNamed(endpoints: SourceEndpoint[], name: string): SourceEndpoint {
  const found = endpoints.find((endpoint) => endpoint.name === name);
  expect(found, `endpoint ${name}`).toBeDefined();
  return found as SourceEndpoint;
}

function expectJsonBody(endpoint: SourceEndpoint, expected: unknown): void {
  expect(endpoint.body?.mode).toBe('json');
  const raw = endpoint.body?.raw ?? '';
  expect(raw).toBe(JSON.stringify(expected, null, 2));
  expect(raw.endsWith('\n')).toBe(false);
  expect(JSON.parse(raw)).toEqual(expected);
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('body JSON de DTOs C# con [FromBody]', () => {
  it('[AC-001] genera el JSON del DTO del parametro FromBody', async () => {
    const controller = `using System.Threading;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using MyApp.Contracts;
using MyApp.Models;

namespace MyApp.Controllers;

[Route("api/v1/[controller]")]
public class AdministratorController : ControllerBase
{
    [HttpPost]
    [Authorize(Policy = "administrators.create")]
    [ProducesResponseType(typeof(ApiResponse<UserResponse>), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ApiResponse), StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateAdministrator([FromBody] CreateAdministratorRequest request, CancellationToken cancellationToken)
    {
        return await Task.FromResult(Ok());
    }
}
`;
    const dto = `using System.Text.Json.Serialization;

namespace MyApp.Models;

public class CreateAdministratorRequest
{
    public string Sub { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public long RoleId { get; set; }
}
`;

    const endpoints = await scan({
      'Controllers/AdministratorController.cs': controller,
      'Models/CreateAdministratorRequest.cs': dto,
    });

    const endpoint = endpointNamed(endpoints, 'Administrator.CreateAdministrator');
    expect(endpoint).toMatchObject({
      file: 'Controllers/AdministratorController.cs',
      method: 'POST',
      path: '/api/v1/Administrator',
      framework: 'ASP.NET Core',
    });
    expect(endpoint.line).toBeGreaterThan(0);

    const expectedObject = { sub: '', email: '', roleId: 0 };
    const expectedRaw = JSON.stringify(expectedObject, null, 2);
    expect(endpoint.body).toEqual({ mode: 'json', raw: expectedRaw });
    expect(endpoint.body?.raw.endsWith('\n')).toBe(false);
    expect(JSON.parse(endpoint.body?.raw ?? '')).toEqual(expectedObject);
    expect(Object.keys(JSON.parse(endpoint.body?.raw ?? '') as Record<string, unknown>)).toEqual([
      'sub',
      'email',
      'roleId',
    ]);
  });

  it('[AC-002] resuelve DTO en otros archivos namespaces y partial', async () => {
    const longParameters = Array.from(
      { length: 24 },
      (_, index) => `[FromQuery] string queryValue${index}`,
    ).join(', ');
    const controller = `using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Variants.Api
{
    [Route("api/[controller]")]
    public class VariantsController : ControllerBase
    {
        [HttpPost]
        public IActionResult First([FromBodyAttribute] SharedDto request) => Ok();

        [HttpPut]
        [Authorize]
        [ProducesResponseType(typeof(object), 200)]
        public IActionResult Second(
            [FromBody()] SameFileDto request) => Ok();

        [HttpPatch]
        public IActionResult Third([Microsoft.AspNetCore.Mvc.FromBody] GlobalDto request) => Ok();

        [HttpPost]
        public IActionResult Fourth([FromBody, Required] PartialDto request) => Ok();

        [HttpPost]
        public IActionResult Fifth(
            ${longParameters},
            [FromBody] DtoContainer.NestedDto request) => Ok();

        [HttpPost]
        public IActionResult Sixth([FromBody] RecordClassDto request) => Ok();

        [HttpPost]
        public IActionResult Seventh([FromBody] RecordStructDto request) => Ok();
    }

    public class SameFileDto
    {
        public string Title { get; set; } = string.Empty;
    }
}
`;
    const files = {
      'Controllers/VariantsController.cs': controller,
      'Contracts/SharedDto.cs': `namespace Variants.Contracts;

public record SharedDto(string Name, int Count);
`,
      'Contracts/GlobalDto.cs': `namespace Variants.Contracts
{
    public struct GlobalDto
    {
        public decimal Amount { get; set; }
    }
}
`,
      'Contracts/PartialDto.Part1.cs': `namespace Variants.Contracts
{
    public partial class PartialDto
    {
        public string First { get; set; } = string.Empty;
    }
}
`,
      'Contracts/PartialDto.Part2.cs': `namespace Variants.Contracts
{
    public partial class PartialDto
    {
        public int Second { get; set; }
    }
}
`,
      'Contracts/NestedDtos.cs': `namespace Variants.Contracts
{
    public static class DtoContainer
    {
        public class NestedDto
        {
            public string Value { get; set; } = string.Empty;
        }
    }
}
`,
      'Contracts/RecordDtos.cs': `namespace Variants.Contracts
{
    public record class RecordClassDto
    {
        public string Label { get; set; } = string.Empty;
    }

    public record struct RecordStructDto(string Code, int Total);
}
`,
    };

    const endpoints = await scan(files);

    expectJsonBody(endpointNamed(endpoints, 'Variants.First'), { name: '', count: 0 });
    expectJsonBody(endpointNamed(endpoints, 'Variants.Second'), { title: '' });
    expectJsonBody(endpointNamed(endpoints, 'Variants.Third'), { amount: 0 });
    expectJsonBody(endpointNamed(endpoints, 'Variants.Fourth'), { first: '', second: 0 });
    expectJsonBody(endpointNamed(endpoints, 'Variants.Fifth'), { value: '' });
    expectJsonBody(endpointNamed(endpoints, 'Variants.Sixth'), { label: '' });
    expectJsonBody(endpointNamed(endpoints, 'Variants.Seventh'), { code: '', total: 0 });

    expect(longParameters.length).toBeGreaterThan(600);
    expect(endpointNamed(endpoints, 'Variants.Fifth').path).toBe('/api/Variants');
  });

  it('[AC-004] no anade body sin FromBody', async () => {
    const endpoints = await scan({
      'Controllers/PlainController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Plain.Api;

[Route("api/[controller]")]
public class PlainController : ControllerBase
{
    [HttpGet]
    public IActionResult GetAll([FromQuery] string filter) => Ok();

    [HttpPost]
    public IActionResult QueryOnly([FromQuery] string name, [FromRoute] int id) => Ok();
}
`,
      'server.js': `app.get('/api/users', (req, res) => res.json([]));
app.post('/api/users', (req, res) => res.json({}));
`,
      'users.controller.ts': `import { Controller, Get, Post } from '@nestjs/common';

@Controller('users')
export class UsersController {
  @Get()
  findAll() {
    return [];
  }

  @Post()
  create() {
    return {};
  }
}
`,
      'requests.http': `### Create item
POST http://localhost:3000/api/items
Content-Type: application/json

{"name":"demo"}
`,
    });

    for (const name of ['Plain.GetAll', 'Plain.QueryOnly']) {
      const endpoint = endpointNamed(endpoints, name);
      expect(endpoint.framework).toBe('ASP.NET Core');
      expect(endpoint.body).toBeUndefined();
    }

    const expressEndpoints = endpoints.filter((endpoint) => endpoint.framework === 'Express');
    expect(expressEndpoints.map((endpoint) => `${endpoint.method} ${endpoint.path}`)).toEqual([
      'GET /api/users',
      'POST /api/users',
    ]);
    for (const endpoint of expressEndpoints) expect(endpoint.body).toBeUndefined();

    const nestEndpoints = endpoints.filter((endpoint) => endpoint.framework === 'NestJS');
    expect(nestEndpoints.map((endpoint) => endpoint.name)).toEqual([
      'UsersController.findAll',
      'UsersController.create',
    ]);
    for (const endpoint of nestEndpoints) expect(endpoint.body).toBeUndefined();

    const httpEndpoint = endpointNamed(endpoints, 'Create item');
    expect(httpEndpoint.framework).toBe('Archivo .http');
    expect(httpEndpoint.body).toEqual({ mode: 'json', raw: '{"name":"demo"}' });
  });

  it('[AC-005] asigna marcadores por tipo primitivo y nulable', async () => {
    const endpoints = await scan({
      'Models/TypesDto.cs': `namespace Types.Api;

public enum Status
{
    New,
    Active
}

public class TypesDto
{
    public string Text { get; set; } = string.Empty;
    public char Letter { get; set; }
    public Guid Id { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public DateOnly BirthDate { get; set; }
    public TimeOnly StartTime { get; set; }
    public TimeSpan Duration { get; set; }
    public Uri Link { get; set; } = null!;
    public int Count { get; set; }
    public long Total { get; set; }
    public short Small { get; set; }
    public byte Tiny { get; set; }
    public float Ratio { get; set; }
    public double Rate { get; set; }
    public decimal Price { get; set; }
    public bool Enabled { get; set; }
    public Status Status { get; set; }
    public string? OptionalText { get; set; }
    public int? OptionalCount { get; set; }
    public DateTime? OptionalDate { get; set; }
    public Status? OptionalStatus { get; set; }
    public System.Guid OtherId { get; set; }
    public System.Boolean OtherEnabled { get; set; }
    public System.Int32 OtherCount { get; set; }
}
`,
      'Controllers/TypesController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Types.Api;

[Route("api/[controller]")]
public class TypesController : ControllerBase
{
    [HttpPost]
    public IActionResult Save([FromBody] TypesDto request) => Ok();
}
`,
    });

    expectJsonBody(endpointNamed(endpoints, 'Types.Save'), {
      text: '',
      letter: '',
      id: '',
      createdAt: '',
      updatedAt: '',
      birthDate: '',
      startTime: '',
      duration: '',
      link: '',
      count: 0,
      total: 0,
      small: 0,
      tiny: 0,
      ratio: 0,
      rate: 0,
      price: 0,
      enabled: false,
      status: 0,
      optionalText: null,
      optionalCount: null,
      optionalDate: null,
      optionalStatus: null,
      otherId: '',
      otherEnabled: false,
      otherCount: 0,
    });
  });

  it('[AC-006] devuelve listas vacias y diccionarios vacios', async () => {
    const endpoints = await scan({
      'Models/CollectionsDto.cs': `namespace Collections.Contracts;

public class CollectionsDto
{
    public string[] Tags { get; set; }
    public int[] Numbers { get; set; }
    public List<string> Names { get; set; }
    public IList<int> Ids { get; set; }
    public ICollection<string> Items { get; set; }
    public IEnumerable<int> Sequence { get; set; }
    public IReadOnlyList<string> ReadOnlyItems { get; set; }
    public IReadOnlyCollection<int> ReadOnlyNumbers { get; set; }
    public HashSet<string> Unique { get; set; }
    public ISet<int> Set { get; set; }
    public Collection<string> CollectionItems { get; set; }
    public Dictionary<string, int> Map { get; set; }
    public IDictionary<string, string> Lookup { get; set; }
    public IReadOnlyDictionary<string, int> ReadOnlyMap { get; set; }
    public SortedDictionary<string, int> Sorted { get; set; }
}
`,
      'Controllers/CollectionsController.cs': `using System.Collections.Generic;
using Microsoft.AspNetCore.Mvc;
using Collections.Contracts;

namespace Collections.Api;

[Route("api/[controller]")]
public class CollectionsController : ControllerBase
{
    [HttpPost]
    public IActionResult RootArray([FromBody] string[] items) => Ok();

    [HttpPost]
    public IActionResult RootList([FromBody] List<string> items) => Ok();

    [HttpPost]
    public IActionResult RootDictionary([FromBody] Dictionary<string, int> map) => Ok();

    [HttpPost]
    public IActionResult RootDto([FromBody] CollectionsDto request) => Ok();
}
`,
    });

    const rootArray = endpointNamed(endpoints, 'Collections.RootArray');
    expect(rootArray.body).toEqual({ mode: 'json', raw: '[]' });
    const rootList = endpointNamed(endpoints, 'Collections.RootList');
    expect(rootList.body).toEqual({ mode: 'json', raw: '[]' });
    const rootDictionary = endpointNamed(endpoints, 'Collections.RootDictionary');
    expect(rootDictionary.body).toEqual({ mode: 'json', raw: '{}' });

    expectJsonBody(endpointNamed(endpoints, 'Collections.RootDto'), {
      tags: [],
      numbers: [],
      names: [],
      ids: [],
      items: [],
      sequence: [],
      readOnlyItems: [],
      readOnlyNumbers: [],
      unique: [],
      set: [],
      collectionItems: [],
      map: {},
      lookup: {},
      readOnlyMap: {},
      sorted: {},
    });
  });

  it('[AC-007] anida DTO y corta ciclos y profundidad', async () => {
    const endpoints = await scan({
      'Models/NestedDtos.cs': `namespace Nested.Contracts;

public class AddressDto
{
    public string Street { get; set; } = string.Empty;
}

public class UserDto
{
    public string Name { get; set; } = string.Empty;
    public AddressDto Address { get; set; }
}

public class CycleA
{
    public string Name { get; set; } = string.Empty;
    public CycleB B { get; set; }
}

public class CycleB
{
    public string Title { get; set; } = string.Empty;
    public CycleA A { get; set; }
}

public class Depth1
{
    public string Value { get; set; } = string.Empty;
    public Depth2 Next { get; set; }
}

public class Depth2
{
    public string Value { get; set; } = string.Empty;
    public Depth3 Next { get; set; }
}

public class Depth3
{
    public string Value { get; set; } = string.Empty;
    public Depth4 Next { get; set; }
}

public class Depth4
{
    public string Value { get; set; } = string.Empty;
    public Depth5 Next { get; set; }
}

public class Depth5
{
    public string Value { get; set; } = string.Empty;
}

public class EmptyDto
{
    public static string StaticValue { get; set; }
    private string Hidden { get; set; } = string.Empty;
}

public class GenericBox<T>
{
    public T Value { get; set; }
}

public class LooseDto
{
    public ExternalThing External { get; set; }
    public object Anything { get; set; }
    public dynamic DynamicValue { get; set; }
    public GenericBox<string> Boxed { get; set; }
    public UnresolvedThing? OptionalMissing { get; set; }
}
`,
      'Controllers/NestedController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Nested.Api;

[Route("api/[controller]")]
public class NestedController : ControllerBase
{
    [HttpPost]
    public IActionResult User([FromBody] UserDto request) => Ok();

    [HttpPost]
    public IActionResult Cycle([FromBody] CycleA request) => Ok();

    [HttpPost]
    public IActionResult Depth([FromBody] Depth1 request) => Ok();

    [HttpPost]
    public IActionResult Empty([FromBody] EmptyDto request) => Ok();

    [HttpPost]
    public IActionResult Loose([FromBody] LooseDto request) => Ok();
}
`,
    });

    expectJsonBody(endpointNamed(endpoints, 'Nested.User'), {
      name: '',
      address: { street: '' },
    });
    expectJsonBody(endpointNamed(endpoints, 'Nested.Cycle'), {
      name: '',
      b: { title: '', a: null },
    });
    expectJsonBody(endpointNamed(endpoints, 'Nested.Depth'), {
      value: '',
      next: {
        value: '',
        next: {
          value: '',
          next: {
            value: '',
            next: null,
          },
        },
      },
    });
    expect(endpointNamed(endpoints, 'Nested.Empty').body).toEqual({ mode: 'json', raw: '{}' });
    expectJsonBody(endpointNamed(endpoints, 'Nested.Loose'), {
      external: null,
      anything: null,
      dynamicValue: null,
      boxed: null,
      optionalMissing: null,
    });
  });

  it('[AC-008] respeta atributos nombres y herencia', async () => {
    const endpoints = await scan({
      'Models/SerializationDtos.cs': `using System.Text.Json.Serialization;

namespace Attr.Contracts;

public class BaseDto
{
    public string BaseName { get; set; } = string.Empty;
    [JsonPropertyName("base_code")]
    public string BaseCode { get; set; } = string.Empty;
}

public class DerivedDto : BaseDto
{
    public string RoleId { get; set; } = string.Empty;
    [JsonPropertyName("full_name")]
    public string FullName { get; set; } = string.Empty;
    [JsonProperty("mail_alias")]
    public string MailAlias { get; set; } = string.Empty;
    [JsonIgnore]
    public string Secret { get; set; } = string.Empty;
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string NullIgnored { get; set; } = string.Empty;
    public static string StaticValue { get; set; } = string.Empty;
    public string PublicField = string.Empty;
    public string ReadOnlyExpr => "x";
    public string GetOnly { get; }
    public string InitOnly { get; init; } = string.Empty;
    public string URL { get; set; } = string.Empty;
    public string IPAddress { get; set; } = string.Empty;
    public string url { get; set; } = string.Empty;
}
`,
      'Controllers/AttrController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Attr.Api;

[Route("api/[controller]")]
public class AttrController : ControllerBase
{
    [HttpPost]
    public IActionResult Save([FromBody] DerivedDto request) => Ok();
}
`,
    });

    const endpoint = endpointNamed(endpoints, 'Attr.Save');
    expectJsonBody(endpoint, {
      baseName: '',
      base_code: '',
      roleId: '',
      full_name: '',
      mail_alias: '',
      initOnly: '',
      url: '',
      ipAddress: '',
    });

    const parsed = JSON.parse(endpoint.body?.raw ?? '{}') as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual([
      'baseName',
      'base_code',
      'roleId',
      'full_name',
      'mail_alias',
      'initOnly',
      'url',
      'ipAddress',
    ]);
    expect(parsed.secret).toBeUndefined();
    expect(parsed.nullIgnored).toBeUndefined();
    expect(parsed.staticValue).toBeUndefined();
    expect(parsed.publicField).toBeUndefined();
    expect(parsed.readOnlyExpr).toBeUndefined();
    expect(parsed.getOnly).toBeUndefined();
  });

  it('[AC-009] incluye parametros posicionales de records', async () => {
    const endpoints = await scan({
      'Models/RecordDtos.cs': `namespace Records.Contracts;

public record CreateDto(string Sub, string Email)
{
    public string Phone { get; set; } = string.Empty;
}

public record class ClassRecordDto(string Name)
{
    public int Age { get; set; }
}

public record struct StructRecordDto(string Code, int Count);
`,
      'Controllers/RecordsController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Records.Api;

[Route("api/[controller]")]
public class RecordsController : ControllerBase
{
    [HttpPost]
    public IActionResult Create([FromBody] CreateDto request) => Ok();

    [HttpPost]
    public IActionResult ClassRecord([FromBody] ClassRecordDto request) => Ok();

    [HttpPost]
    public IActionResult StructRecord([FromBody] StructRecordDto request) => Ok();
}
`,
    });

    expectJsonBody(endpointNamed(endpoints, 'Records.Create'), {
      sub: '',
      email: '',
      phone: '',
    });
    expectJsonBody(endpointNamed(endpoints, 'Records.ClassRecord'), {
      name: '',
      age: 0,
    });
    expectJsonBody(endpointNamed(endpoints, 'Records.StructRecord'), {
      code: '',
      count: 0,
    });
  });

  it('[AC-010] usa respaldo {} para DTO no resoluble', async () => {
    const endpoints = await scan({
      'Models/FallbackDtos.cs': `namespace Fallback.Contracts;

public interface IShape
{
    string Name { get; set; }
}

public abstract class AbstractDto
{
    public string Name { get; set; } = string.Empty;
}

public class PagedFilter<T>
{
    public int Page { get; set; }
}
`,
      'Controllers/IssuesController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Fallback.Api;

[Route("api/[controller]")]
public class IssuesController : ControllerBase
{
    [HttpGet]
    public IActionResult Ping() => Ok();

    [HttpPost]
    public IActionResult External([FromBody] ExternalDto request) => Ok();

    [HttpPost]
    public IActionResult Interface([FromBody] IShape request) => Ok();

    [HttpPost]
    public IActionResult Abstract([FromBody] AbstractDto request) => Ok();

    [HttpPost]
    public IActionResult OpenGeneric([FromBody] PagedFilter<T> request) => Ok();

    [HttpPost]
    public IActionResult ClosedGeneric([FromBody] PagedFilter<string> request) => Ok();

    [HttpPost]
    public IActionResult Unknown([FromBody] MissingDto request) => Ok();
}
`,
    });

    expect(endpoints.map((endpoint) => endpoint.name)).toEqual([
      'Issues.Ping',
      'Issues.External',
      'Issues.Interface',
      'Issues.Abstract',
      'Issues.OpenGeneric',
      'Issues.ClosedGeneric',
      'Issues.Unknown',
    ]);
    expect(endpointNamed(endpoints, 'Issues.Ping').body).toBeUndefined();

    for (const name of [
      'Issues.External',
      'Issues.Interface',
      'Issues.Abstract',
      'Issues.OpenGeneric',
      'Issues.ClosedGeneric',
      'Issues.Unknown',
    ]) {
      expect(endpointNamed(endpoints, name).body).toEqual({ mode: 'json', raw: '{}' });
    }
  });

  it('[AC-011] prefiere el DTO del namespace del controlador', async () => {
    const endpoints = await scan({
      'Controllers/AdminController.cs': `using Microsoft.AspNetCore.Mvc;
using App.Billing;

namespace App.Admin;

[Route("api/admin")]
public class AdminController : ControllerBase
{
    [HttpPost]
    public IActionResult PickNamespace([FromBody] CreateAdministratorRequest request) => Ok();

    [HttpPost]
    public IActionResult PickQualified([FromBody] App.Billing.CreateAdministratorRequest request) => Ok();
}
`,
      'Models/AdminDto.cs': `namespace App.Admin;

public class CreateAdministratorRequest
{
    public string AdminField { get; set; } = string.Empty;
}
`,
      'Models/BillingDto.cs': `namespace App.Billing;

public class CreateAdministratorRequest
{
    public string BillingField { get; set; } = string.Empty;
}
`,
      'Controllers/LocalController.cs': `using Microsoft.AspNetCore.Mvc;

namespace App.Api
{
    [Route("api/local")]
    public class LocalController : ControllerBase
    {
        [HttpPost]
        public IActionResult PickSameFile([FromBody] HomonymDto request) => Ok();
    }
}

namespace Other.Local
{
    public class LocalHolder
    {
        public class HomonymDto
        {
            public string SameFileValue { get; set; } = string.Empty;
        }
    }
}
`,
      'Models/HomonymOne.cs': `namespace App.Shared
{
    public class OneHolder
    {
        public class HomonymDto
        {
            public string FromOne { get; set; } = string.Empty;
        }
    }
}
`,
      'Models/HomonymTwo.cs': `namespace App.Shared
{
    public class TwoHolder
    {
        public class HomonymDto
        {
            public string FromTwo { get; set; } = string.Empty;
        }
    }
}
`,
      'Controllers/UnmatchedController.cs': `using Microsoft.AspNetCore.Mvc;

namespace App.Api
{
    [Route("api/unmatched")]
    public class UnmatchedController : ControllerBase
    {
        [HttpPost]
        public IActionResult PickUnmatched([FromBody] AmbiguousDto request) => Ok();
    }
}
`,
      'Models/AmbiguousOne.cs': `namespace App.One;

public class AmbiguousDto
{
    public string OneField { get; set; } = string.Empty;
}
`,
      'Models/AmbiguousTwo.cs': `namespace App.Two;

public class AmbiguousDto
{
    public string TwoField { get; set; } = string.Empty;
}
`,
    });

    expectJsonBody(endpointNamed(endpoints, 'Admin.PickNamespace'), { adminField: '' });
    expectJsonBody(endpointNamed(endpoints, 'Admin.PickQualified'), { billingField: '' });
    expectJsonBody(endpointNamed(endpoints, 'Local.PickSameFile'), { sameFileValue: '' });
    expect(endpointNamed(endpoints, 'Unmatched.PickUnmatched').body).toEqual({
      mode: 'json',
      raw: '{}',
    });
  });

  it('[AC-012] ignora comentarios y tolera C# malformado', async () => {
    const endpoints = await scan({
      'Controllers/CommentsController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Comments.Api;

// public class FakeDto { public string Ghost { get; set; } }
/* [HttpPost]
   public IActionResult GhostAction([FromBody] CommentDto request) => Ok(); */

[Route("api/[controller]")]
public class CommentsController : ControllerBase
{
    [HttpPost]
    public IActionResult Save([FromBody] CommentDto request) => Ok();

    [HttpPost]
    public IActionResult SaveUnresolved([FromBody] CommentedOutDto request) => Ok();

    [HttpPost]
    public IActionResult NoBody(
        // [FromBody] CommentDto request,
        [FromQuery] string filter) => Ok();

    // [HttpPost]
    // public IActionResult FakeAction([FromBody] CommentDto request) => Ok();
}

public class CommentDto
{
    // public string HiddenLine { get; set; }
    /* public string HiddenBlock { get; set; } */
    public string Name { get; set; } = string.Empty;
    public string Value { get; set; } = string.Empty;
}

/*
public class CommentedOutDto
{
    public string Ghost { get; set; }
}
*/
`,
      'Broken/MalformedController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Broken.Api
{
    [Route("api/[controller]")]
    public class MalformedController : ControllerBase
    {
        [HttpPost]
        public IActionResult Broken([FromBody] BrokenDto request
        {
            return Ok();
        }

        public class BrokenDto
        {
            public string Name { get; set; }
            // faltan llaves de cierre a propósito
`,
      'Controllers/HealthyController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Healthy.Api;

[Route("api/[controller]")]
public class HealthyController : ControllerBase
{
    [HttpGet]
    public IActionResult Ping() => Ok();
}
`,
    });

    expect(endpointNamed(endpoints, 'Healthy.Ping').body).toBeUndefined();
    expectJsonBody(endpointNamed(endpoints, 'Comments.Save'), { name: '', value: '' });
    expect(endpointNamed(endpoints, 'Comments.SaveUnresolved').body).toEqual({
      mode: 'json',
      raw: '{}',
    });
    expect(endpointNamed(endpoints, 'Comments.NoBody').body).toBeUndefined();

    const namesInCommentsFile = endpoints
      .filter((endpoint) => endpoint.file === 'Controllers/CommentsController.cs')
      .map((endpoint) => endpoint.name);
    expect(namesInCommentsFile).toEqual([
      'Comments.Save',
      'Comments.SaveUnresolved',
      'Comments.NoBody',
    ]);
    expect(endpoints.some((endpoint) => endpoint.name === 'Comments.FakeAction')).toBe(false);
    expect(endpoints.some((endpoint) => endpoint.name === 'Comments.GhostAction')).toBe(false);
  });

  it('[AC-013] respeta el limite de 20000 caracteres y los limites del escaner', async () => {
    const buildProperties = (count: number): string =>
      Array.from(
        { length: count },
        (_, index) => `    public string Property${index} { get; set; }`,
      ).join('\n');
    const mediumCount = 400;
    const hugeCount = 1400;
    const oversizedBody = `// ${'x'.repeat(310_000)}
namespace Limits.Contracts
{
    public class OversizedDto
    {
        public string Name { get; set; } = string.Empty;
    }
}
`;

    const endpoints = await scan({
      'Models/MediumDto.cs': `namespace Limits.Contracts;

public class MediumDto
{
${buildProperties(mediumCount)}
}
`,
      'Models/HugeDto.cs': `namespace Limits.Contracts;

public class HugeDto
{
${buildProperties(hugeCount)}
}
`,
      'Models/OversizedDto.cs': oversizedBody,
      'a/b/c/d/e/f/g/h/i/DeepDto.cs': `namespace Limits.Contracts
{
    public class DeepDto
    {
        public string Name { get; set; } = string.Empty;
    }
}
`,
      'Controllers/LimitsController.cs': `using Microsoft.AspNetCore.Mvc;

namespace Limits.Api;

[Route("api/[controller]")]
public class LimitsController : ControllerBase
{
    [HttpPost]
    public IActionResult Medium([FromBody] MediumDto request) => Ok();

    [HttpPost]
    public IActionResult Huge([FromBody] HugeDto request) => Ok();

    [HttpPost]
    public IActionResult Oversized([FromBody] OversizedDto request) => Ok();

    [HttpPost]
    public IActionResult Deep([FromBody] DeepDto request) => Ok();

    [HttpPost]
    public IActionResult Small([FromBody] SmallDto request) => Ok();
}

public class SmallDto
{
    public string Name { get; set; } = string.Empty;
}
`,
    });

    const medium = endpointNamed(endpoints, 'Limits.Medium');
    const mediumExpected = Object.fromEntries(
      Array.from({ length: mediumCount }, (_, index) => [`property${index}`, '']),
    );
    expect(medium.body?.raw).toBe(JSON.stringify(mediumExpected, null, 2));
    expect((medium.body?.raw ?? '').length).toBeLessThan(20_000);

    expect(endpointNamed(endpoints, 'Limits.Huge').body).toEqual({ mode: 'json', raw: '{}' });
    expect(endpointNamed(endpoints, 'Limits.Oversized').body).toEqual({
      mode: 'json',
      raw: '{}',
    });
    expect(endpointNamed(endpoints, 'Limits.Deep').body).toEqual({ mode: 'json', raw: '{}' });
    expectJsonBody(endpointNamed(endpoints, 'Limits.Small'), { name: '' });

    const endpointsSource = await readFile(
      fileURLToPath(new URL('../src/endpoints.ts', import.meta.url)),
      'utf8',
    );
    expect(endpointsSource).toContain('const MAX_FILES = 400;');
    expect(endpointsSource).toContain('const MAX_FILE_BYTES = 300_000;');
    expect(endpointsSource).toContain('const MAX_DEPTH = 8;');
    expect(endpointsSource).toContain('const MAX_ENDPOINTS = 1000;');

    const packageJson = JSON.parse(
      await readFile(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
    ) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    expect(Object.keys(packageJson.dependencies ?? {}).sort()).toEqual([
      '@httpmotion/shared',
      'express',
    ]);
    expect(Object.keys(packageJson.devDependencies ?? {}).sort()).toEqual([
      '@biomejs/biome',
      '@types/express',
      '@types/node',
      '@types/supertest',
      '@vitest/coverage-v8',
      'supertest',
      'tsx',
      'typescript',
      'vitest',
    ]);
  });

  it('[AC-014] pruebas y contratos actualizados', async () => {
    const apiTest = await readFile(
      fileURLToPath(new URL('./csharp-body.test.ts', import.meta.url)),
      'utf8',
    );
    const webTest = await readFile(path.join(repoRoot, 'apps', 'web', 'test', 'csharp-body.test.tsx'), 'utf8');
    for (let index = 1; index <= 14; index += 1) {
      const label = `[AC-${String(index).padStart(3, '0')}]`;
      expect(apiTest.includes(label) || webTest.includes(label), `${label} tested`).toBe(true);
    }
    expect(webTest).toContain('[AC-003]');

    const spec = await readFile(
      path.join(repoRoot, 'specs', '011-csharp-dto-body', 'spec.md'),
      'utf8',
    );
    expect(spec).toMatch(/\*\*Status\*\*: Implemented/);

    const docs = await readFile(path.join(repoRoot, 'docs', 'flujo-implementacion.md'), 'utf8');
    expect(docs).toContain('`011-csharp-dto-body`');
    expect(docs).toMatch(/011[^\n]*implementad/i);

    const readme = await readFile(path.join(repoRoot, 'README.md'), 'utf8');
    expect(readme).toContain('body JSON derivado del DTO');

    for (const relativePath of [
      'specs/011-csharp-dto-body/data-model.md',
      'specs/011-csharp-dto-body/contracts/openapi.yaml',
      'specs/011-csharp-dto-body/contracts/ui.md',
    ]) {
      const content = await readFile(path.join(repoRoot, relativePath), 'utf8');
      expect(content.trim().length, relativePath).toBeGreaterThan(0);
    }

    const tasks = await readFile(
      path.join(repoRoot, 'specs', '011-csharp-dto-body', 'tasks.md'),
      'utf8',
    );
    expect(tasks).not.toMatch(/^- \[ \]/m);

    const packageJson = JSON.parse(
      await readFile(path.join(repoRoot, 'apps', 'api', 'package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(packageJson.dependencies ?? {}).sort()).toEqual([
      '@httpmotion/shared',
      'express',
    ]);
  });
});
