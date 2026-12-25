import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { SourceEndpoint } from '@httpmotion/shared';
import { afterEach, describe, expect, it } from 'vitest';

import { scanEndpoints } from '../src/endpoints.js';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

const tempDirs: string[] = [];

async function fixture(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'httpmotion-rest-'));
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

function findEndpoint(
  endpoints: SourceEndpoint[],
  criteria: { method?: string; path?: string; framework?: string; name?: string },
): SourceEndpoint {
  const found = endpoints.find(
    (endpoint) =>
      (criteria.method === undefined || endpoint.method === criteria.method) &&
      (criteria.path === undefined || endpoint.path === criteria.path) &&
      (criteria.framework === undefined || endpoint.framework === criteria.framework) &&
      (criteria.name === undefined || endpoint.name === criteria.name),
  );
  expect(
    found,
    `endpoint ${JSON.stringify(criteria)} en ${JSON.stringify(
      endpoints.map((endpoint) => `${endpoint.method} ${endpoint.path} (${endpoint.name})`),
    )}`,
  ).toBeDefined();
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

describe('body JSON REST en cualquier lenguaje', () => {
  it('[AC-001] genera el body JSON de un DTO NestJS', async () => {
    const endpoints = await scan({
      'src/users/create-user.dto.ts': `import { IsArray, IsBoolean, IsEmail, IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEmail()
  email!: string;

  @IsInt()
  @Min(1)
  age!: number;

  @IsBoolean()
  active!: boolean;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsArray()
  @IsString({ each: true })
  roles!: string[];
}
`,
      'src/users/users.controller.ts': `import { Body, Controller, Post } from '@nestjs/common';
import { CreateUserDto } from './create-user.dto';

@Controller('users')
export class UsersController {
  @Post()
  create(@Body() dto: CreateUserDto) {
    return dto;
  }
}
`,
    });

    const endpoint = findEndpoint(endpoints, { method: 'POST', path: '/users' });
    expect(endpoint.name).toBe('UsersController.create');
    expect(endpoint.framework).toBe('NestJS');
    expectJsonBody(endpoint, {
      name: '',
      email: '',
      age: 0,
      active: false,
      phone: '',
      roles: [],
    });
    expect(endpoint.body?.raw).toBe(
      JSON.stringify(
        {
          name: '',
          email: '',
          age: 0,
          active: false,
          phone: '',
          roles: [],
        },
        null,
        2,
      ),
    );
  });

  it('[AC-002] resuelve DTOs anidados mapped types y aliases', async () => {
    const endpoints = await scan({
      'src/common/address.dto.ts': `export class AddressDto {
  @ApiProperty({ example: 'Madrid' })
  city: string;

  @IsUUID()
  id: string;

  @IsUrl()
  website: string;

  @IsDateString()
  bornAt: Date;
}
`,
      'src/users/create-user.dto.ts': `import { Exclude, Expose, Type } from 'class-transformer';
import { IsEnum, IsInt, IsNumber, IsObject, ValidateNested } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { AddressDto } from '../common/address.dto';

export enum Role {
  Admin = 'admin',
  User = 'user',
}

export enum Level {
  Low = 0,
  High = 1,
}

interface TagDto {
  label: string;
}

type AliasDto = {
  code: string;
  score: number;
  enabled: boolean;
};

export class CreateUserDto {
  @Expose({ name: 'full_name' })
  fullName: string;

  @Exclude()
  secret: string;

  @ApiProperty({ example: 'x' })
  nickname: string;

  @ApiProperty({ default: 5 })
  retries: number;

  @ValidateNested()
  @Type(() => AddressDto)
  address: AddressDto;

  @ValidateNested({ each: true })
  @Type(() => AddressDto)
  addresses: AddressDto[];

  @IsEnum(Role)
  role: Role;

  @IsEnum(Level)
  level: Level;

  nicknameNullable: string | null;

  @IsObject()
  metadata: Record<string, string>;

  tags: TagDto[];

  alias: AliasDto;

  withDefault: string = 'abc';

  numeric: number;

  flag: boolean;

  createdAt: Date;
}
`,
      'src/users/users.controller.ts': `import { Body, Controller, Post } from '@nestjs/common';
import { CreateUserDto } from './create-user.dto';

@Controller('users')
export class UsersController {
  @Post()
  create(@Body() dto: CreateUserDto) {
    return dto;
  }
}
`,
    });

    const endpoint = findEndpoint(endpoints, { method: 'POST', path: '/users' });
    expectJsonBody(endpoint, {
      full_name: '',
      nickname: 'x',
      retries: 5,
      address: {
        city: 'Madrid',
        id: '',
        website: '',
        bornAt: '',
      },
      addresses: [],
      role: 'admin',
      level: 0,
      nicknameNullable: null,
      metadata: {},
      tags: [],
      alias: {
        code: '',
        score: 0,
        enabled: false,
      },
      withDefault: 'abc',
      numeric: 0,
      flag: false,
      createdAt: '',
    });
  });

  it('[AC-003] combina mapped types y usa respaldo {}', async () => {
    const endpoints = await scan({
      'src/users/base.dto.ts': `export class UserDto {
  name: string;
  email: string;
  age: number;
}
`,
      'src/users/users.controller.ts': `import { Body, Controller, Post } from '@nestjs/common';
import { PartialType, PickType, OmitType, IntersectionType } from '@nestjs/mapped-types';
import { UserDto } from './base.dto';

export class UpdateUserDto extends PartialType(UserDto) {}

export class PickedUserDto extends PickType(UserDto, ['name'] as const) {}

export class OmittedUserDto extends OmitType(UserDto, ['email'] as const) {}

export class CombinedUserDto extends IntersectionType(
  PickType(UserDto, ['name'] as const),
  OmitType(UserDto, ['name', 'email'] as const),
) {}

@Controller('users')
export class UsersController {
  @Post('update')
  update(@Body() dto: UpdateUserDto) {
    return dto;
  }

  @Post('pick')
  pick(@Body() dto: PickedUserDto) {
    return dto;
  }

  @Post('omit')
  omit(@Body() dto: OmittedUserDto) {
    return dto;
  }

  @Post('combine')
  combine(@Body() dto: CombinedUserDto) {
    return dto;
  }

  @Post('external')
  external(@Body() dto: ExternalDto) {
    return dto;
  }

  @Post('any')
  any(@Body() dto: any) {
    return dto;
  }

  @Post('untyped')
  untyped(@Body() dto) {
    return dto;
  }

  @Post('missing')
  missing(@Body() dto: MissingDto) {
    return dto;
  }

  @Post('paged')
  paged(@Body() dto: PagedResult<UserDto>) {
    return dto;
  }
}
`,
    });

    expectJsonBody(findEndpoint(endpoints, { path: '/users/update' }), {
      name: '',
      email: '',
      age: 0,
    });
    expectJsonBody(findEndpoint(endpoints, { path: '/users/pick' }), { name: '' });
    expectJsonBody(findEndpoint(endpoints, { path: '/users/omit' }), { name: '', age: 0 });
    expectJsonBody(findEndpoint(endpoints, { path: '/users/combine' }), { name: '', age: 0 });
    for (const pathName of [
      '/users/external',
      '/users/any',
      '/users/untyped',
      '/users/missing',
      '/users/paged',
    ]) {
      expectJsonBody(findEndpoint(endpoints, { path: pathName }), {});
    }
    expect(endpoints.filter((endpoint) => endpoint.path === '/users/paged')).toHaveLength(1);
  });

  it('[AC-004] Express Fastify Hono y Koa', async () => {
    const endpoints = await scan({
      'src/fastify.ts': `import Fastify from 'fastify';

const fastify = Fastify();
fastify.post('/users', {
  schema: {
    body: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'integer' },
        tags: { type: 'array', items: { type: 'string' } },
        address: { type: 'object', properties: { city: { type: 'string' } } },
      },
      required: ['name'],
    },
  },
}, async (request, reply) => {
  return { ok: true };
});
`,
      'src/express.ts': `import express from 'express';
import { z } from 'zod';
import { Request } from 'express';

const app = express();

interface CreateUserDto {
  name: string;
  age: number;
}

const schema = z.object({
  email: z.string().email(),
  active: z.boolean(),
});

app.post('/zod', (req, res) => {
  const parsed = schema.parse(req.body);
  res.json(parsed);
});

app.post('/typed', (req: Request<{}, {}, CreateUserDto>, res) => {
  res.json(req.body);
});

app.post('/cast', (req, res) => {
  const body = req.body as CreateUserDto;
  res.json(body);
});

app.post('/plain', (req, res) => {
  res.json(req.body);
});

app.get('/plain-get', (req, res) => {
  res.json([]);
});
`,
      'src/hono.ts': `import { Hono } from 'hono';

const app = new Hono();

app.post('/users', async (c) => {
  const body = await c.req.json();
  return c.json(body);
});
`,
      'src/koa.ts': `import Router from '@koa/router';

const router = new Router();

router.post('/users', async (ctx) => {
  const body = ctx.request.body;
  ctx.body = body;
});
`,
    });

    const fastify = findEndpoint(endpoints, { method: 'POST', path: '/users', framework: 'Fastify' });
    expectJsonBody(fastify, {
      name: '',
      age: 0,
      tags: [],
      address: { city: '' },
    });

    expectJsonBody(findEndpoint(endpoints, { path: '/zod', framework: 'Express' }), {
      email: '',
      active: false,
    });
    expectJsonBody(findEndpoint(endpoints, { path: '/typed' }), { name: '', age: 0 });
    expectJsonBody(findEndpoint(endpoints, { path: '/cast' }), { name: '', age: 0 });
    expectJsonBody(findEndpoint(endpoints, { path: '/plain' }), {});

    const get = findEndpoint(endpoints, { method: 'GET', path: '/plain-get' });
    expect(get.body).toBeUndefined();

    const hono = findEndpoint(endpoints, { method: 'POST', path: '/users', framework: 'Hono' });
    expectJsonBody(hono, {});
    const koa = findEndpoint(endpoints, { method: 'POST', path: '/users', framework: 'Koa' });
    expectJsonBody(koa, {});
  });

  it('[AC-005] conserva C# y cubre minimal APIs', async () => {
    const endpoints = await scan({
      'Models/CreateUserDto.cs': `namespace Demo.Models;

public class CreateUserDto
{
    public string Name { get; set; } = string.Empty;
    public int Age { get; set; }
}
`,
      'Program.cs': `using Demo.Models;

var app = WebApplication.CreateBuilder(args).Build();

app.MapPost("/users", (CreateUserDto dto) => Results.Ok(dto));
app.MapPut("/users/{id}", ([FromBody] CreateUserDto dto) => Results.Ok(dto));
app.MapPatch("/users/{id}", (CreateUserDto dto) => Results.Ok(dto));
app.MapDelete("/users/{id}", (int id) => Results.NoContent());
app.MapPost("/search", (string query, int page) => Results.Ok());
`,
      'Controllers/UsersController.cs': `using Microsoft.AspNetCore.Mvc;
using Demo.Models;

namespace Demo.Controllers;

[Route("api/[controller]")]
public class UsersController : ControllerBase
{
    [HttpPost]
    public IActionResult Create([FromBody] CreateUserDto dto) => Ok();
}
`,
    });

    const controller = findEndpoint(endpoints, {
      method: 'POST',
      path: '/api/Users',
      framework: 'ASP.NET Core',
    });
    expect(controller.name).toBe('Users.Create');
    expectJsonBody(controller, { name: '', age: 0 });

    const minimal = findEndpoint(endpoints, { method: 'POST', path: '/users' });
    expect(minimal.framework).toContain('minimal');
    expectJsonBody(minimal, { name: '', age: 0 });

    const put = findEndpoint(endpoints, { method: 'PUT', path: '/users/{id}' });
    expectJsonBody(put, { name: '', age: 0 });

    const patch = findEndpoint(endpoints, { method: 'PATCH', path: '/users/{id}' });
    expectJsonBody(patch, { name: '', age: 0 });

    const del = findEndpoint(endpoints, { method: 'DELETE', path: '/users/{id}' });
    expect(del.body).toBeUndefined();

    const search = findEndpoint(endpoints, { method: 'POST', path: '/search' });
    expect(search.body).toBeUndefined();
  });

  it('[AC-006] FastAPI y Python', async () => {
    const endpoints = await scan({
      'app/models.py': `from pydantic import BaseModel, Field
from typing import Optional, List

class Address(BaseModel):
    city: str
    zip_code: str = Field(alias="zipCode")

class CreateUser(BaseModel):
    name: str
    age: int = Field(default=0, example=3)
    nickname: Optional[str] = None
    tags: List[str] = []
    address: Address
    role: str = "user"
    score: float = Field(default=1.5)
    active: bool = False
`,
      'app/main.py': `from fastapi import FastAPI, Body
from app.models import CreateUser

app = FastAPI()

@app.post("/users")
def create_user(payload: CreateUser):
    return payload

@app.get("/users")
def list_users():
    return []

@app.post("/echo")
def echo(payload: dict = Body(...)):
    return payload
`,
      'flask_app.py': `from flask import Flask, request, jsonify

app = Flask(__name__)

@app.post("/flask-users")
def create_flask_user():
    data = request.get_json()
    return jsonify(data)

@app.get("/flask-users")
def list_flask_users():
    return jsonify([])
`,
      'shop/serializers.py': `from rest_framework import serializers

class ProductSerializer(serializers.Serializer):
    name = serializers.CharField()
    price = serializers.DecimalField(max_digits=8, decimal_places=2)
    active = serializers.BooleanField()
`,
      'shop/urls.py': `from django.urls import path
from .views import ProductView

urlpatterns = [
    path('products/', ProductView.as_view()),
]
`,
      'shop/views.py': `from rest_framework.views import APIView
from rest_framework.response import Response
from .serializers import ProductSerializer

class ProductView(APIView):
    serializer_class = ProductSerializer

    def post(self, request):
        serializer = ProductSerializer(data=request.data)
        return Response({})
`,
    });

    const fastapi = findEndpoint(endpoints, {
      method: 'POST',
      path: '/users',
      framework: 'FastAPI',
    });
    expectJsonBody(fastapi, {
      name: '',
      age: 3,
      nickname: null,
      tags: [],
      address: { city: '', zipCode: '' },
      role: 'user',
      score: 1.5,
      active: false,
    });

    const list = findEndpoint(endpoints, { method: 'GET', path: '/users', framework: 'FastAPI' });
    expect(list.body).toBeUndefined();

    const echo = findEndpoint(endpoints, { method: 'POST', path: '/echo' });
    expectJsonBody(echo, {});

    const flask = findEndpoint(endpoints, { method: 'POST', path: '/flask-users' });
    expectJsonBody(flask, {});
    expect(findEndpoint(endpoints, { method: 'GET', path: '/flask-users' }).body).toBeUndefined();

    const django = findEndpoint(endpoints, { method: 'POST', path: '/products' });
    expectJsonBody(django, { name: '', price: 0, active: false });
  });

  it('[AC-007] Spring y Go', async () => {
    const endpoints = await scan({
      'src/main/java/com/demo/User.java': `package com.demo;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record User(@NotBlank String name, @Min(1) @JsonProperty("user_age") int age) {}
`,
      'src/main/java/com/demo/UserController.java': `package com.demo;

import org.springframework.web.bind.annotation.*;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/users")
public class UserController {
    @PostMapping
    public User create(@Valid @RequestBody User user) {
        return user;
    }

    @GetMapping
    public User list() {
        return null;
    }

    @PutMapping("/{id}")
    public User update(@PathVariable long id, @RequestBody User user) {
        return user;
    }
}
`,
      'src/main/kotlin/User.kt': `package com.demo

data class UserDto(val name: String, val age: Int)
`,
      'src/main/kotlin/UserController.kt': `package com.demo

import org.springframework.web.bind.annotation.*

@RestController
@RequestMapping("/api/kt/users")
class UserController {
    @PostMapping
    fun create(@RequestBody user: UserDto): UserDto = user
}
`,
      'main.go': `package main

import "github.com/gin-gonic/gin"

type CreateUser struct {
    Name string \`json:"name"\`
    Age int \`json:"age"\`
    Active bool \`json:"active"\`
}

func main() {
    r := gin.Default()
    r.POST("/users", func(c *gin.Context) {
        var user CreateUser
        if err := c.ShouldBindJSON(&user); err != nil {
            return
        }
        c.JSON(200, user)
    })
    r.GET("/users", func(c *gin.Context) {
        c.JSON(200, []string{})
    })
    r.POST("/raw", func(c *gin.Context) {
        var body map[string]interface{}
        c.ShouldBindJSON(&body)
        c.JSON(200, body)
    })
}
`,
    });

    const spring = findEndpoint(endpoints, {
      method: 'POST',
      path: '/api/users',
      framework: 'Spring',
    });
    expectJsonBody(spring, { name: '', user_age: 0 });
    expect(findEndpoint(endpoints, { method: 'GET', path: '/api/users' }).body).toBeUndefined();
    expectJsonBody(findEndpoint(endpoints, { method: 'PUT', path: '/api/users/{id}' }), {
      name: '',
      user_age: 0,
    });

    expectJsonBody(findEndpoint(endpoints, { method: 'POST', path: '/api/kt/users' }), {
      name: '',
      age: 0,
    });

    const gin = findEndpoint(endpoints, { method: 'POST', path: '/users', framework: 'Gin' });
    expectJsonBody(gin, { name: '', age: 0, active: false });
    expect(findEndpoint(endpoints, { method: 'GET', path: '/users' }).body).toBeUndefined();
    expectJsonBody(findEndpoint(endpoints, { method: 'POST', path: '/raw' }), {});
  });

  it('[AC-008] Laravel Rails Axum y Phoenix', async () => {
    const endpoints = await scan({
      'app/Http/Controllers/UserController.php': `<?php

namespace App\\Http\\Controllers;

use Illuminate\\Http\\Request;

class UserController extends Controller
{
    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string',
            'age' => 'integer',
            'active' => 'boolean',
        ]);
        return response()->json($validated);
    }

    public function update(Request $request, $id)
    {
        $validated = $request->validate([
            'name' => ['required', 'string'],
        ]);
        return response()->json($validated);
    }
}
`,
      'routes/api.php': `<?php

use Illuminate\\Support\\Facades\\Route;
use App\\Http\\Controllers\\UserController;

Route::get('/users', [UserController::class, 'index']);
Route::post('/users', [UserController::class, 'store']);
Route::put('/users/{id}', [UserController::class, 'update']);
`,
      'db/schema.rb': `ActiveRecord::Schema.define do
  create_table "users" do |t|
    t.string "name"
    t.integer "age"
    t.boolean "active"
  end
end
`,
      'app/controllers/users_controller.rb': `class UsersController < ApplicationController
  def create
    user = User.new(params.require(:user).permit(:name, :age, :active))
    render json: user
  end

  def index
    render json: []
  end
end
`,
      'config/routes.rb': `Rails.application.routes.draw do
  resources :users, only: [:create, :index]
end
`,
      'src/main.rs': `use axum::{routing::post, Json, Router};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
struct CreateUser {
    name: String,
    #[serde(rename = "user_age")]
    age: i32,
    active: bool,
}

async fn create_user(Json(payload): Json<CreateUser>) -> Json<CreateUser> {
    Json(payload)
}

async fn list_users() -> &'static str {
    "[]"
}

fn app() -> Router {
    Router::new()
        .route("/users", post(create_user))
        .route("/users", axum::routing::get(list_users))
}
`,
      'lib/app_web/controllers/user_controller.ex': `defmodule AppWeb.User do
  use Ecto.Schema

  schema "users" do
    field :name, :string
    field :age, :integer
  end
end

defmodule AppWeb.UserController do
  use AppWeb, :controller

  def create(conn, %{"name" => name, "age" => age} = params) do
    changeset = User.changeset(%User{}, params)
    json(conn, %{name: name, age: age})
  end

  def index(conn, _params) do
    json(conn, [])
  end
end
`,
      'lib/app_web/router.ex': `defmodule AppWeb.Router do
  use AppWeb, :router

  scope "/api", AppWeb do
    post "/users", UserController, :create
    get "/users", UserController, :index
  end
end
`,
    });

    const laravel = findEndpoint(endpoints, {
      method: 'POST',
      path: '/users',
      framework: 'Laravel',
    });
    expectJsonBody(laravel, { name: '', age: 0, active: false });
    expectJsonBody(findEndpoint(endpoints, { method: 'PUT', path: '/users/{id}' }), { name: '' });
    expect(findEndpoint(endpoints, { method: 'GET', path: '/users', framework: 'Laravel' }).body).toBeUndefined();

    const rails = findEndpoint(endpoints, {
      method: 'POST',
      path: '/users',
      framework: 'Rails',
    });
    expectJsonBody(rails, { name: '', age: 0, active: false });
    expect(findEndpoint(endpoints, { method: 'GET', path: '/users', framework: 'Rails' }).body).toBeUndefined();

    const axum = findEndpoint(endpoints, { method: 'POST', path: '/users', framework: 'Axum' });
    expectJsonBody(axum, { name: '', user_age: 0, active: false });
    expect(findEndpoint(endpoints, { method: 'GET', path: '/users', framework: 'Axum' }).body).toBeUndefined();

    const phoenix = findEndpoint(endpoints, {
      method: 'POST',
      path: '/api/users',
      framework: 'Phoenix',
    });
    expectJsonBody(phoenix, { name: '', age: 0 });
    expect(findEndpoint(endpoints, { method: 'GET', path: '/api/users', framework: 'Phoenix' }).body).toBeUndefined();
  });

  it('[AC-009] respaldo generico para frameworks no listados', async () => {
    const endpoints = await scan({
      'lib/api.dart': `import 'package:dio/dio.dart';

Future<void> main() async {
  final dio = Dio();
  await dio.post('/users', data: {'name': ''});
}
`,
      'lib/custom_routes.dart': `// POST /commented
final routes = [
  ['POST', '/items', (req, res) { res.json(req.body); }],
  ['GET', '/items', (req, res) { res.json([]); }],
  ['POST', '/quiet', (req, res) { res.json({ ok: true }); }],
];

void setup(Router router) {
  router.add('POST', '/registered', (req, res) { res.json(req.body); });
  router.get('/registered-get', (req, res) { res.json([]); });
}

const route = "POST /in-string";
`,
      'weird.ts': `app.post('/broken', (req, res) => {
  res.json(req.body);
`,
      'src/users/users.controller.ts': `import { Body, Controller, Post } from '@nestjs/common';

@Controller('untyped')
export class UntypedController {
  @Post()
  create(@Body() body) {
    return body;
  }
}
`,
      'src/express.ts': `const app = express();
app.post('/plain', (req, res) => res.json(req.body));
app.post('/json', async (req, res) => res.json(req.body));
app.get('/get', (req, res) => res.json([]));
`,
    });

    const item = findEndpoint(endpoints, { method: 'POST', path: '/items' });
    expectJsonBody(item, {});
    const get = findEndpoint(endpoints, { method: 'GET', path: '/items' });
    expect(get.body).toBeUndefined();
    const quiet = findEndpoint(endpoints, { method: 'POST', path: '/quiet' });
    expect(quiet.body).toBeUndefined();
    expectJsonBody(findEndpoint(endpoints, { method: 'POST', path: '/registered' }), {});
    expect(
      findEndpoint(endpoints, { method: 'GET', path: '/registered-get' }).body,
    ).toBeUndefined();
    expect(endpoints.some((endpoint) => endpoint.path === '/in-string')).toBe(false);

    expectJsonBody(findEndpoint(endpoints, { path: '/untyped' }), {});
    expectJsonBody(findEndpoint(endpoints, { path: '/plain' }), {});
    expectJsonBody(findEndpoint(endpoints, { path: '/json' }), {});
    expect(findEndpoint(endpoints, { method: 'GET', path: '/get' }).body).toBeUndefined();
    expect(endpoints.some((endpoint) => endpoint.path === '/commented')).toBe(false);
    expect(endpoints.some((endpoint) => endpoint.path === '/broken')).toBe(true);
  });

  it('[AC-011] reglas comunes de formato valores y profundidad', async () => {
    const files: Record<string, string> = {
      'src/edge/edge.dto.ts': `export class NodeA {
  name: string;
  child: NodeB;
  level2: Level2;
}

export class NodeB {
  title: string;
  parent: NodeA;
}

export class Level2 {
  level3: Level3;
}

export class Level3 {
  level4: Level4;
}

export class Level4 {
  level5: Level5;
}

export class Level5 {
  tooDeep: string;
}

export class EdgeDto {
  text: string;
  date: Date;
  time: string;
  id: string;
  url: string;
  amount: number;
  active: boolean;
  list: string[];
  map: Record<string, number>;
  nullable: string | null;
  unknownType: any;
  emptyObject: object;
  node: NodeA;
  level: Level2;
  renamedA: string;
}
`,
      'src/edge/edge.controller.ts': `import { Body, Controller, Post } from '@nestjs/common';
import { Expose } from 'class-transformer';
import { EdgeDto } from './edge.dto';

@Controller('edge')
export class EdgeController {
  @Post()
  create(@Body() dto: EdgeDto) {
    return dto;
  }
}
`,
    };
    const endpoints = await scan(files);
    const second = await scan(files);

    const endpoint = findEndpoint(endpoints, { method: 'POST', path: '/edge' });
    expectJsonBody(endpoint, {
      text: '',
      date: '',
      time: '',
      id: '',
      url: '',
      amount: 0,
      active: false,
      list: [],
      map: {},
      nullable: null,
      unknownType: null,
      emptyObject: null,
      node: {
        name: '',
        child: {
          title: '',
          parent: null,
        },
        level2: {
          level3: {
            level4: null,
          },
        },
      },
      level: {
        level3: {
          level4: {
            level5: null,
          },
        },
      },
      renamedA: '',
    });
    expect(endpoint.body?.raw).toBe(
      findEndpoint(second, { method: 'POST', path: '/edge' }).body?.raw,
    );
  });

  it('[AC-012] ignora comentarios tolera fallos y respeta limites', async () => {
    const files: Record<string, string> = {
      'src/app.ts': `// app.post('/commented', handler)
/* app.get('/block-comment', handler) */
const text = "app.post('/string-route', handler)";
const template = \`
app.put('/template-route', handler)
\`;

app.post('/real', (req, res) => {
  res.json(req.body);
});
`,
      'src/broken.ts': `app.post('/broken', (req, res) => {
  const x = {
`,
      'src/frontend.tsx': `export function App() {
  const hint = "POST /fake-frontend";
  return <div>POST /fake-jsx</div>;
}
`,
      'src/commented.dto.ts': `export class CommentedDto {
  name: string;
  // commented: string;
  /* block: number; */
  static hint = "fake: string";
}
`,
      'src/commented.controller.ts': `import { Body, Controller, Post } from '@nestjs/common';
import { CommentedDto } from './commented.dto';

@Controller('commented-dto')
export class CommentedController {
  @Post()
  create(@Body() dto: CommentedDto) {
    return dto;
  }
}
`,
      'node_modules/pkg/index.ts': `app.post('/ignored-node-modules', handler);`,
      'dist/index.js': `app.post('/ignored-dist', handler);`,
      'vendor/lib.php': `Route::post('/ignored-vendor', [A::class, 'b']);`,
      'src/large.ts': `// ${'x'.repeat(310_000)}\napp.post('/too-large', handler);`,
      'src/deep/a/b/c/d/e/f/g/h/i/too-deep.ts': `app.post('/too-deep', handler);`,
    };
    for (let index = 0; index < 410; index += 1) {
      files[`src/many/f${index}.ts`] = `// archivo ${index}\nconst x = ${index};\n`;
    }
    files['src/many/last.ts'] = `app.post('/after-400-files', (req, res) => res.json(req.body));`;

    const endpoints = await scan(files);

    const real = findEndpoint(endpoints, { method: 'POST', path: '/real' });
    expectJsonBody(real, {});
    for (const forbidden of [
      '/commented',
      '/block-comment',
      '/string-route',
      '/template-route',
      '/ignored-node-modules',
      '/ignored-dist',
      '/ignored-vendor',
      '/too-large',
      '/too-deep',
      '/after-400-files',
    ]) {
      expect(endpoints.some((endpoint) => endpoint.path === forbidden), forbidden).toBe(false);
    }
    expect(endpoints.some((endpoint) => endpoint.path === '/broken')).toBe(true);
    expectJsonBody(findEndpoint(endpoints, { method: 'POST', path: '/commented-dto' }), {
      name: '',
    });
    expect(endpoints.some((endpoint) => endpoint.path.includes('fake'))).toBe(false);
    expect(endpoints.length).toBeLessThanOrEqual(1000);
  });

  it('[AC-012] respaldo {} cuando el body supera 20000 caracteres', async () => {
    const properties = Array.from(
      { length: 1500 },
      (_, index) => `  property${index}: string;`,
    ).join('\n');
    const endpoints = await scan({
      'src/huge.dto.ts': `export class HugeDto {\n${properties}\n}\n`,
      'src/huge.controller.ts': `import { Body, Controller, Post } from '@nestjs/common';
import { HugeDto } from './huge.dto';

@Controller('huge')
export class HugeController {
  @Post()
  create(@Body() dto: HugeDto) {
    return dto;
  }
}
`,
    });
    const endpoint = findEndpoint(endpoints, { method: 'POST', path: '/huge' });
    expectJsonBody(endpoint, {});
  });

  it('[AC-013] pruebas y contratos actualizados', async () => {
    const apiTest = await readFile(
      fileURLToPath(new URL('./rest-body.test.ts', import.meta.url)),
      'utf8',
    );
    const webTest = await readFile(
      path.join(repoRoot, 'apps', 'web', 'test', 'rest-body.test.tsx'),
      'utf8',
    );
    for (let index = 1; index <= 13; index += 1) {
      const label = `[AC-${String(index).padStart(3, '0')}]`;
      expect(apiTest.includes(label) || webTest.includes(label), `${label} tested`).toBe(true);
    }
    expect(webTest).toContain('[AC-010]');
    for (const label of [
      '[AC-001]',
      '[AC-002]',
      '[AC-003]',
      '[AC-004]',
      '[AC-005]',
      '[AC-006]',
      '[AC-007]',
      '[AC-008]',
      '[AC-009]',
      '[AC-011]',
      '[AC-012]',
    ]) {
      expect(apiTest, `${label} in API tests`).toContain(label);
    }

    const spec = await readFile(
      path.join(repoRoot, 'specs', '013-rest-api-body-any-language', 'spec.md'),
      'utf8',
    );
    expect(spec).toMatch(/\*\*Status\*\*: Implemented/);

    const docs = await readFile(path.join(repoRoot, 'docs', 'flujo-implementacion.md'), 'utf8');
    expect(docs).toContain('`013-rest-api-body-any-language`');
    expect(docs).toMatch(/013[^\n]*implementad/i);
    expect(docs).toMatch(/\|\s*013\s*\|/);

    const readme = await readFile(path.join(repoRoot, 'README.md'), 'utf8');
    expect(readme).toMatch(/body JSON/i);
    expect(readme).toMatch(/FastAPI/);

    for (const relativePath of [
      'specs/013-rest-api-body-any-language/plan.md',
      'specs/013-rest-api-body-any-language/research.md',
      'specs/013-rest-api-body-any-language/data-model.md',
      'specs/013-rest-api-body-any-language/contracts/openapi.yaml',
      'specs/013-rest-api-body-any-language/contracts/ui.md',
    ]) {
      const content = await readFile(path.join(repoRoot, relativePath), 'utf8');
      expect(content.trim().length, relativePath).toBeGreaterThan(0);
    }

    const tasks = await readFile(
      path.join(repoRoot, 'specs', '013-rest-api-body-any-language', 'tasks.md'),
      'utf8',
    );
    expect(tasks).toContain('[AC-013] pruebas y contratos actualizados');
    expect(tasks).toMatch(/Entrega obligatoria/);

    const packageJson = JSON.parse(
      await readFile(path.join(repoRoot, 'apps', 'api', 'package.json'), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(packageJson.dependencies ?? {}).sort()).toEqual([
      '@httpmotion/shared',
      'express',
    ]);
  });
});
