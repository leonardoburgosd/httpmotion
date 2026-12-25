import { isHttpMethod, type RequestBody, type SourceEndpoint } from '@httpmotion/shared';

import {
  BOOLEAN_TYPE,
  MAP_TYPE,
  NULL_TYPE,
  NUMBER_TYPE,
  STRING_TYPE,
  UNKNOWN_TYPE,
  bodyFromCatalog,
  matchingDelimiter,
  type BodyDefinition,
  type BodyField,
  type BodyType,
  type JsonValue,
} from './body-schema.js';
import {
  indentedBlock,
  joinEndpointPath,
  lineNumberAtText,
  maskLanguageSource,
  parseLanguageLiteral,
  readStringAt,
  splitTopLevelText,
  type LanguageSourceFile,
} from './language-syntax.js';

/* ----------------------------------------------------------------- Rust */

interface RustModel {
  name: string;
  file: string;
  kind: 'struct' | 'enum';
  fields: Array<{ name: string; typeText: string; excluded?: boolean }>;
  enumValues: JsonValue[];
}

interface RustFunction {
  name: string;
  params: string;
  body: string;
  file: string;
}

function renameRustField(name: string, style: string): string {
  switch (style) {
    case 'camelCase': {
      const parts = name.split('_').filter((part) => part !== '');
      return parts
        .map((part, index) => (index === 0 ? part : `${part.charAt(0).toUpperCase()}${part.slice(1)}`))
        .join('');
    }
    case 'PascalCase':
      return name
        .split('_')
        .filter((part) => part !== '')
        .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
        .join('');
    case 'kebab-case':
      return name.replace(/_/g, '-');
    case 'lowercase':
      return name.toLowerCase();
    case 'UPPERCASE':
      return name.toUpperCase();
    case 'SCREAMING_SNAKE_CASE':
      return name.toUpperCase();
    default:
      return name;
  }
}

function rustSerdeAttrs(text: string): { rename?: string; skip?: boolean; renameAll?: string } {
  const result: { rename?: string; skip?: boolean; renameAll?: string } = {};
  const rename = /\brename\s*=\s*"([^"]+)"/.exec(text);
  if (rename) result.rename = rename[1];
  if (/\bskip(?:_serializing)?\b/.test(text)) result.skip = true;
  const renameAll = /\brename_all\s*=\s*"([^"]+)"/.exec(text);
  if (renameAll) result.renameAll = renameAll[1];
  return result;
}

function rustTypeToBody(
  rawType: string,
  file: string,
  resolveNamed: (name: string, file: string) => BodyType,
): BodyType {
  const type = rawType.trim();
  if (type === '') return UNKNOWN_TYPE;
  const generic = /^([A-Za-z_][\w:]*)\s*<([\s\S]*)>$/.exec(type);
  if (generic) {
    const base = (generic[1] ?? '').split('::').pop() ?? '';
    const inner = generic[2] ?? '';
    const args = splitTopLevelText(inner).map((part) => part.trim());
    switch (base) {
      case 'Option':
        return NULL_TYPE;
      case 'Vec':
      case 'HashSet':
      case 'BTreeSet':
        return { kind: 'array', item: rustTypeToBody(args[0] ?? '()', file, resolveNamed) };
      case 'HashMap':
      case 'BTreeMap':
        return MAP_TYPE;
      case 'Box':
      case 'Arc':
      case 'Rc':
        return rustTypeToBody(args[0] ?? '()', file, resolveNamed);
      case 'DateTime':
      case 'NaiveDateTime':
      case 'NaiveDate':
        return STRING_TYPE;
      default:
        return resolveNamed(base, file);
    }
  }
  const name = type.split('::').pop() ?? type;
  switch (name) {
    case 'String':
    case 'str':
    case 'Uuid':
    case 'Url':
      return STRING_TYPE;
    case 'i8':
    case 'i16':
    case 'i32':
    case 'i64':
    case 'i128':
    case 'isize':
    case 'u8':
    case 'u16':
    case 'u32':
    case 'u64':
    case 'u128':
    case 'usize':
    case 'f32':
    case 'f64':
      return NUMBER_TYPE;
    case 'bool':
      return BOOLEAN_TYPE;
    case 'Value':
    case 'JsonValue':
    case '()':
      return UNKNOWN_TYPE;
    default:
      break;
  }
  if (/^[A-Za-z_]\w*$/.test(name)) return resolveNamed(name, file);
  return UNKNOWN_TYPE;
}

function extractRustStructFields(body: string, renameAll: string | undefined): RustModel['fields'] {
  const fields: RustModel['fields'] = [];
  let rename: string | undefined;
  let skip = false;
  for (const rawLine of body.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (line === '') continue;
    if (line.startsWith('#')) {
      const attrEnd = line.indexOf(']');
      if (attrEnd === -1) continue;
      const attr = line.slice(0, attrEnd + 1);
      const parsed = rustSerdeAttrs(attr);
      if (parsed.rename) rename = parsed.rename;
      if (parsed.skip) skip = true;
      line = line.slice(attrEnd + 1).trim();
      if (line === '') continue;
    }
    if (line.startsWith('//')) continue;
    const match = /^(?:pub(?:\([^)]*\))?\s+)?([a-z_]\w*)\s*:\s*([\s\S]+?),?\s*$/.exec(line);
    if (!match) continue;
    const fieldName = match[1] ?? '';
    const typeText = (match[2] ?? '').replace(/,\s*$/, '').trim();
    const finalName = rename ?? (renameAll ? renameRustField(fieldName, renameAll) : fieldName);
    fields.push({
      name: finalName,
      typeText,
      ...(skip ? { excluded: true } : {}),
    });
    rename = undefined;
    skip = false;
  }
  return fields;
}

export class RustProject {
  private readonly sources: LanguageSourceFile[];
  private readonly cleanByFile = new Map<string, string>();
  private readonly codeByFile = new Map<string, string>();
  private readonly modelsByName = new Map<string, RustModel[]>();
  private readonly functions = new Map<string, RustFunction>();

  constructor(sources: LanguageSourceFile[]) {
    this.sources = [...sources].sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
    for (const source of this.sources) {
      const masked = maskLanguageSource(source.content, 'rust');
      this.cleanByFile.set(source.relativePath, masked.clean);
      this.codeByFile.set(source.relativePath, masked.code);
      this.indexFile(source.relativePath, masked.clean, masked.code);
    }
  }

  private indexFile(file: string, clean: string, code: string): void {
    const structRegex = /\bstruct\s+([A-Za-z_]\w*)\s*\{/g;
    for (let match = structRegex.exec(code); match !== null; match = structRegex.exec(code)) {
      const open = match.index + match[0].length - 1;
      const close = matchingDelimiter(code, open, '{', '}');
      if (close === -1) continue;
      const before = clean.slice(Math.max(0, match.index - 400), match.index);
      const renameAll = /\brename_all\s*=\s*"([^"]+)"/.exec(before)?.[1];
      const model: RustModel = {
        name: match[1] ?? '',
        file,
        kind: 'struct',
        fields: extractRustStructFields(clean.slice(open + 1, close), renameAll),
        enumValues: [],
      };
      const list = this.modelsByName.get(model.name) ?? [];
      list.push(model);
      this.modelsByName.set(model.name, list);
    }

    const enumRegex = /\benum\s+([A-Za-z_]\w*)\s*\{/g;
    for (let match = enumRegex.exec(code); match !== null; match = enumRegex.exec(code)) {
      const open = match.index + match[0].length - 1;
      const close = matchingDelimiter(code, open, '{', '}');
      if (close === -1) continue;
      const body = clean.slice(open + 1, close);
      const before = clean.slice(Math.max(0, match.index - 400), match.index);
      const renameAll = /\brename_all\s*=\s*"([^"]+)"/.exec(before)?.[1];
      const values: JsonValue[] = [];
      for (const rawPart of splitTopLevelText(body)) {
        let part = rawPart.trim();
        if (part === '') continue;
        let rename: string | undefined;
        for (;;) {
          const attr = /^#\[([^\]]*)\]\s*/.exec(part);
          if (!attr) break;
          const parsed = rustSerdeAttrs(attr[1] ?? '');
          if (parsed.rename) rename = parsed.rename;
          part = part.slice(attr[0].length).trim();
        }
        const variant = /^([A-Za-z_]\w*)/.exec(part)?.[1];
        if (!variant) continue;
        values.push(rename ?? (renameAll ? renameRustField(variant, renameAll) : variant));
      }
      const model: RustModel = {
        name: match[1] ?? '',
        file,
        kind: 'enum',
        fields: [],
        enumValues: values,
      };
      const list = this.modelsByName.get(model.name) ?? [];
      list.push(model);
      this.modelsByName.set(model.name, list);
    }

    const fnRegex = /\bfn\s+([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*\(/g;
    for (let match = fnRegex.exec(code); match !== null; match = fnRegex.exec(code)) {
      const open = match.index + match[0].length - 1;
      const close = matchingDelimiter(code, open, '(', ')');
      if (close === -1) continue;
      let cursor = close + 1;
      while (cursor < code.length && code[cursor] !== '{' && code[cursor] !== ';') cursor += 1;
      if (code[cursor] !== '{') continue;
      const bodyEnd = matchingDelimiter(code, cursor, '{', '}');
      if (bodyEnd === -1) continue;
      const fn: RustFunction = {
        name: match[1] ?? '',
        params: clean.slice(open + 1, close),
        body: clean.slice(cursor + 1, bodyEnd),
        file,
      };
      this.functions.set(`${file}#${fn.name}`, fn);
    }
  }

  private findModel(name: string, file: string): RustModel | null {
    const same = (this.modelsByName.get(name) ?? []).find((model) => model.file === file);
    if (same) return same;
    return (this.modelsByName.get(name) ?? [])[0] ?? null;
  }

  private resolveNamed(
    name: string,
    file: string,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): BodyType {
    const model = this.findModel(name, file);
    if (!model) return UNKNOWN_TYPE;
    const key = `${model.file}#${model.name}`;
    if (model.kind === 'enum') {
      if (!definitions.has(key)) {
        definitions.set(key, { key, kind: 'enum', enumValues: model.enumValues });
      }
      return { kind: 'ref', key };
    }
    if (definitions.has(key)) return { kind: 'ref', key };
    if (building.has(key)) return { kind: 'ref', key };
    building.add(key);
    definitions.set(key, { key, kind: 'object', fields: [] });
    const fields: BodyField[] = model.fields.map((field) => ({
      name: field.name,
      type: rustTypeToBody(field.typeText, model.file, (n, f) =>
        this.resolveNamed(n, f, definitions, building),
      ),
      ...(field.excluded ? { excluded: true } : {}),
    }));
    definitions.set(key, { key, kind: 'object', fields });
    building.delete(key);
    return { kind: 'ref', key };
  }

  private buildBody(typeText: string, file: string): RequestBody {
    const definitions = new Map<string, BodyDefinition>();
    const root = rustTypeToBody(typeText, file, (n, f) =>
      this.resolveNamed(n, f, definitions, new Set()),
    );
    return bodyFromCatalog({ root, definitions });
  }

  private jsonTypeInParams(params: string): string | null {
    const match = /(?:web::)?Json\s*</.exec(params);
    if (!match) return null;
    const open = match.index + match[0].length - 1;
    const close = matchingDelimiter(params, open, '<', '>');
    if (close === -1) return null;
    return params.slice(open + 1, close).trim();
  }

  private bodyFromFunction(fn: RustFunction | null): RequestBody | undefined {
    if (!fn) return undefined;
    const typeText = this.jsonTypeInParams(fn.params);
    if (typeText === null) return undefined;
    return typeText !== '' ? this.buildBody(typeText, fn.file) : { mode: 'json', raw: '{}' };
  }

  parseFile(file: string): SourceEndpoint[] {
    const clean = this.cleanByFile.get(file) ?? '';
    const code = this.codeByFile.get(file) ?? '';
    const endpoints: SourceEndpoint[] = [];

    // Axum: .route("/users", post(handler))
    const routeRegex = /\.route\s*\(\s*(['"])\s*\1\s*,/g;
    for (let match = routeRegex.exec(code); match !== null && endpoints.length < 1000; match = routeRegex.exec(code)) {
      const quoteIndex = match.index + match[0].indexOf(match[1] ?? '"');
      const routePath = readStringAt(clean, quoteIndex)?.value;
      if (!routePath) continue;
      const open = code.indexOf('(', match.index);
      if (open === -1) continue;
      const close = matchingDelimiter(code, open, '(', ')');
      if (close === -1) continue;
      const args = clean.slice(open + 1, close);
      const handlerRegex = /(?:^|[^A-Za-z0-9_])(get|post|put|patch|delete|head|options)\s*\(\s*([A-Za-z_]\w*)/gi;
      for (let handler = handlerRegex.exec(args); handler !== null; handler = handlerRegex.exec(args)) {
        const verb = (handler[1] ?? 'GET').toUpperCase();
        if (!isHttpMethod(verb)) continue;
        const fnName = handler[2] ?? '';
        const fn = this.functions.get(`${file}#${fnName}`) ?? null;
        const body = verb !== 'GET' && verb !== 'HEAD' ? this.bodyFromFunction(fn) : undefined;
        endpoints.push({
          file,
          line: lineNumberAtText(code, match.index),
          method: verb,
          path: routePath.startsWith('/') ? routePath : `/${routePath}`,
          name: fnName !== '' ? fnName : `${verb} ${routePath}`,
          framework: 'Axum',
          ...(body ? { body } : {}),
        });
      }
    }

    // Actix: #[post("/users")] async fn create_user(...)
    const actixRegex = /#\[\s*(get|post|put|patch|delete|head|options)\s*(?:\(([^)]*)\))?\s*\]/gi;
    for (let match = actixRegex.exec(code); match !== null && endpoints.length < 1000; match = actixRegex.exec(code)) {
      const verb = (match[1] ?? 'GET').toUpperCase();
      if (!isHttpMethod(verb)) continue;
      let routePath = '';
      if (match[2] !== undefined) {
        const argsStart = match.index + match[0].indexOf('(');
        const args = clean.slice(argsStart + 1, argsStart + 1 + match[2].length);
        const quote = args.search(/['"]/);
        if (quote !== -1) routePath = readStringAt(args, quote)?.value ?? '';
      }
      const fnRegex = /\bfn\s+([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*\(/g;
      fnRegex.lastIndex = match.index + match[0].length;
      const fnMatch = fnRegex.exec(code);
      if (!fnMatch) continue;
      const fnName = fnMatch[1] ?? '';
      const fn = this.functions.get(`${file}#${fnName}`) ?? null;
      const body = verb !== 'GET' && verb !== 'HEAD' ? this.bodyFromFunction(fn) : undefined;
      endpoints.push({
        file,
        line: lineNumberAtText(code, match.index),
        method: verb,
        path: routePath === '' ? '/' : routePath.startsWith('/') ? routePath : `/${routePath}`,
        name: fnName,
        framework: 'Actix',
        ...(body ? { body } : {}),
      });
    }

    return endpoints;
  }
}

/* --------------------------------------------------------------- Elixir */

interface ElixirSchema {
  moduleName: string;
  file: string;
  fields: Array<{ name: string; typeText: string }>;
}

interface ElixirMethod {
  controller: string;
  action: string;
  params: string;
  body: string;
  file: string;
  line: number;
}

interface ElixirRoute {
  verb: string;
  path: string;
  controller: string;
  action: string;
}

function elixirTypeToBody(
  rawType: string,
  file: string,
  resolveNamed: (name: string, file: string) => BodyType,
): BodyType {
  const type = rawType.trim();
  if (type === '') return UNKNOWN_TYPE;
  if (type.startsWith('{:')) {
    const close = matchingDelimiter(type, 0, '{', '}');
    const inner = close === -1 ? '' : type.slice(1, close);
    const parts = splitTopLevelText(inner);
    const tag = (parts[0] ?? '').trim();
    if (tag === ':array') return { kind: 'array', item: elixirTypeToBody(parts[1] ?? '', file, resolveNamed) };
    if (tag === ':map') return MAP_TYPE;
    if (tag === ':ok' || tag === ':error') return elixirTypeToBody(parts[1] ?? '', file, resolveNamed);
    return UNKNOWN_TYPE;
  }
  switch (type) {
    case ':string':
    case ':date':
    case ':datetime':
    case ':naive_datetime':
    case ':utc_datetime':
    case ':time':
    case ':uuid':
    case ':binary_id':
    case ':binary':
      return STRING_TYPE;
    case ':integer':
    case ':float':
    case ':decimal':
      return NUMBER_TYPE;
    case ':boolean':
      return BOOLEAN_TYPE;
    case ':map':
    case 'map':
      return MAP_TYPE;
    case ':any':
    case ':term':
      return UNKNOWN_TYPE;
    default:
      break;
  }
  const moduleName = type.split('.').pop() ?? type;
  if (/^[A-Z][A-Za-z0-9_]*$/.test(moduleName)) return resolveNamed(moduleName, file);
  return UNKNOWN_TYPE;
}

function extractElixirBlock(lines: string[], startLine: number, startIndent: number): { body: string; end: number } {
  let end = startLine + 1;
  while (end < lines.length) {
    const line = lines[end] ?? '';
    const indent = /^\s*/.exec(line)?.[0].length ?? 0;
    if (indent <= startIndent && /^\s*end\b/.test(line)) break;
    end += 1;
  }
  return { body: lines.slice(startLine + 1, end).join('\n'), end };
}

function parseElixirSchemas(file: string, clean: string): ElixirSchema[] {
  const schemas: ElixirSchema[] = [];
  const lines = clean.split(/\r?\n/);
  let moduleName = '';
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex] ?? '';
    const moduleMatch = /^\s*defmodule\s+([A-Za-z_][\w.]*)\s+do/.exec(line);
    if (moduleMatch) {
      moduleName = (moduleMatch[1] ?? '').split('.').pop() ?? '';
      continue;
    }
    const schemaMatch = /^\s*schema\s+["'][^"']+["']\s+do\s*$/.exec(line);
    if (!schemaMatch) continue;
    const indent = /^\s*/.exec(line)?.[0].length ?? 0;
    const block = extractElixirBlock(lines, lineIndex, indent);
    const fields: Array<{ name: string; typeText: string }> = [];
    for (const bodyLine of block.body.split(/\r?\n/)) {
      const fieldMatch = /^\s*(field|embeds_one|embeds_many)\s+:([a-z_]\w*)\s*,\s*([\s\S]+?)\s*$/.exec(
        bodyLine,
      );
      if (!fieldMatch) continue;
      const kind = fieldMatch[1] ?? 'field';
      const name = fieldMatch[2] ?? '';
      const typeText = (fieldMatch[3] ?? '').replace(/,\s*$/, '').trim();
      fields.push({
        name,
        typeText: kind === 'embeds_many' ? `{:array, ${typeText}}` : typeText,
      });
    }
    schemas.push({ moduleName, file, fields });
  }
  return schemas;
}

export class ElixirProject {
  private readonly sources: LanguageSourceFile[];
  private readonly cleanByFile = new Map<string, string>();
  private readonly codeByFile = new Map<string, string>();
  private readonly schemasByName = new Map<string, ElixirSchema[]>();
  private readonly methods = new Map<string, ElixirMethod>();
  private readonly routes: ElixirRoute[] = [];

  constructor(sources: LanguageSourceFile[]) {
    this.sources = [...sources].sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
    for (const source of this.sources) {
      const masked = maskLanguageSource(source.content, 'elixir');
      this.cleanByFile.set(source.relativePath, masked.clean);
      this.codeByFile.set(source.relativePath, masked.code);
      for (const schema of parseElixirSchemas(source.relativePath, masked.clean)) {
        const list = this.schemasByName.get(schema.moduleName) ?? [];
        list.push(schema);
        this.schemasByName.set(schema.moduleName, list);
      }
      this.indexControllers(source.relativePath, masked.clean, masked.code);
      this.indexRoutes(masked.clean);
    }
  }

  private indexControllers(file: string, clean: string, code: string): void {
    const lines = clean.split(/\r?\n/);
    let controller = '';
    let moduleIndent = 0;
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex] ?? '';
      const moduleMatch = /^\s*defmodule\s+([A-Za-z_][\w.]*)\s+do/.exec(line);
      if (moduleMatch) {
        controller = (moduleMatch[1] ?? '').split('.').pop() ?? '';
        moduleIndent = /^\s*/.exec(line)?.[0].length ?? 0;
        continue;
      }
      if (controller === '') continue;
      const indent = /^\s*/.exec(line)?.[0].length ?? 0;
      if (indent <= moduleIndent && /^\s*end\b/.test(line)) {
        controller = '';
        continue;
      }
      const defMatch = /^\s*def\s+([a-z_]\w*!?)\s*\(/.exec(line);
      if (!defMatch) continue;
      const open = line.indexOf('(');
      const close = matchingDelimiter(line, open, '(', ')');
      const params = close === -1 ? '' : line.slice(open + 1, close);
      const doIndex = line.lastIndexOf(' do');
      if (doIndex === -1) continue;
      const block = extractElixirBlock(lines, lineIndex, indent);
      const method: ElixirMethod = {
        controller,
        action: defMatch[1] ?? '',
        params,
        body: block.body,
        file,
        line: lineIndex + 1,
      };
      this.methods.set(`${controller}#${method.action}`, method);
    }
  }

  private indexRoutes(clean: string): void {
    const lines = clean.split(/\r?\n/);
    const scopes: Array<{ indent: number; prefix: string }> = [];
    const addRoute = (
      verb: string,
      path: string,
      controllerRaw: string,
      action: string,
    ): void => {
      const controller = (controllerRaw.split('.').pop() ?? controllerRaw).trim();
      const prefix = scopes.map((scope) => scope.prefix).join('/');
      const joined = joinEndpointPath(prefix, path);
      this.routes.push({
        verb: verb.toUpperCase(),
        path: joined,
        controller,
        action,
      });
    };

    for (const line of lines) {
      const indent = /^\s*/.exec(line)?.[0].length ?? 0;
      while (scopes.length > 0 && indent <= (scopes[scopes.length - 1]?.indent ?? 0)) {
        scopes.pop();
      }
      if (/^\s*end\b/.test(line)) continue;

      const scopeMatch = /^\s*scope\s+["']([^"']*)["']/.exec(line);
      if (scopeMatch) {
        scopes.push({ indent, prefix: scopeMatch[1] ?? '' });
        continue;
      }

      const routeRegex =
        /^\s*(post|put|patch|delete|get)\s+["']([^"']+)["']\s*,\s*([A-Za-z_][\w.]*)\s*,\s*:([a-z_]+)/;
      const routeMatch = routeRegex.exec(line);
      if (routeMatch) {
        addRoute(routeMatch[1] ?? 'get', routeMatch[2] ?? '/', routeMatch[3] ?? '', routeMatch[4] ?? '');
        continue;
      }

      const resourcesMatch =
        /^\s*resources\s+["']([^"']+)["']\s*,\s*([A-Za-z_][\w.]*)([^\n]*)/.exec(line);
      if (resourcesMatch) {
        const path = resourcesMatch[1] ?? '/';
        const controller = resourcesMatch[2] ?? '';
        const rest = resourcesMatch[3] ?? '';
        const onlyMatch = /only:\s*\[([^\]]*)\]/.exec(rest);
        const only = onlyMatch
          ? Array.from((onlyMatch[1] ?? '').matchAll(/:([a-z_]+)/g)).map((item) => item[1] ?? '')
          : null;
        const include = (action: string): boolean => only === null || only.includes(action);
        const base = path.replace(/\/+$/, '');
        const item = `${base}/:id`;
        if (include('index')) addRoute('GET', base, controller, 'index');
        if (include('show')) addRoute('GET', item, controller, 'show');
        if (include('create')) addRoute('POST', base, controller, 'create');
        if (include('update')) {
          addRoute('PATCH', item, controller, 'update');
          addRoute('PUT', item, controller, 'update');
        }
        if (include('delete')) addRoute('DELETE', item, controller, 'delete');
      }
    }
  }

  private findSchema(name: string, file: string): ElixirSchema | null {
    const same = (this.schemasByName.get(name) ?? []).find((schema) => schema.file === file);
    if (same) return same;
    return (this.schemasByName.get(name) ?? [])[0] ?? null;
  }

  private resolveNamed(
    name: string,
    file: string,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): BodyType {
    const schema = this.findSchema(name, file);
    if (!schema) return UNKNOWN_TYPE;
    const key = `${schema.file}#${schema.moduleName}`;
    if (definitions.has(key)) return { kind: 'ref', key };
    if (building.has(key)) return { kind: 'ref', key };
    building.add(key);
    definitions.set(key, { key, kind: 'object', fields: [] });
    const fields: BodyField[] = schema.fields.map((field) => ({
      name: field.name,
      type: elixirTypeToBody(field.typeText, schema.file, (n, f) =>
        this.resolveNamed(n, f, definitions, building),
      ),
    }));
    definitions.set(key, { key, kind: 'object', fields });
    building.delete(key);
    return { kind: 'ref', key };
  }

  private buildBody(fields: BodyField[]): RequestBody {
    return bodyFromCatalog({
      root: { kind: 'object', fields },
      definitions: new Map<string, BodyDefinition>(),
    });
  }

  private patternKeys(params: string): string[] {
    const second = splitTopLevelText(params)[1] ?? '';
    const keys: string[] = [];
    const mapMatch = /%\{([\s\S]*)\}/.exec(second);
    if (!mapMatch) return keys;
    for (const rawPart of splitTopLevelText(mapMatch[1] ?? '')) {
      const part = rawPart.trim();
      const stringKey = /^["']([^"']+)["']\s*=>/.exec(part);
      if (stringKey) {
        keys.push(stringKey[1] ?? '');
        continue;
      }
      const atomKey = /^([a-z_]\w*)\s*:/.exec(part);
      if (atomKey) keys.push(atomKey[1] ?? '');
    }
    return keys;
  }

  private bodyFromMethod(method: ElixirMethod, verb: string): RequestBody | undefined {
    if (verb === 'GET' || verb === 'HEAD') return undefined;
    const castMatch =
      /(?:([A-Z][A-Za-z0-9_]*)\s*\.\s*changeset|cast\s*\(\s*\w+\s*,\s*)(?:\[([^\]]*)\]|~w\(([^)]*)\)a?)?/.exec(
        method.body,
      );
    const schemaName = /([A-Z][A-Za-z0-9_]*)\s*\.\s*changeset/.exec(method.body)?.[1] ?? '';
    const castListRaw = /cast\s*\(\s*\w+\s*,\s*(?:\[([^\]]*)\]|~w\(([^)]*)\)a?)/.exec(method.body);
    const castNames: string[] = [];
    if (castListRaw) {
      const source = castListRaw[1] ?? castListRaw[2] ?? '';
      if (castListRaw[1] !== undefined) {
        for (const item of source.matchAll(/:([a-z_]\w*)/g)) castNames.push(item[1] ?? '');
      } else {
        for (const item of source.split(/\s+/)) if (item !== '') castNames.push(item);
      }
    }
    const schema = schemaName !== '' ? this.findSchema(schemaName, method.file) : null;
    if (schema) {
      const definitions = new Map<string, BodyDefinition>();
      const root = this.resolveNamed(schema.moduleName, schema.file, definitions, new Set());
      const filtered =
        castNames.length === 0
          ? undefined
          : schema.fields.filter((field) => castNames.includes(field.name)).map((field) => field.name);
      if (!filtered) return bodyFromCatalog({ root, definitions });
      // Reconstruye con los campos filtrados por cast.
      const fields: BodyField[] = filtered.map((name) => {
        const field = schema.fields.find((item) => item.name === name);
        return {
          name,
          type: field
            ? elixirTypeToBody(field.typeText, schema.file, (n, f) =>
                this.resolveNamed(n, f, definitions, new Set()),
              )
            : STRING_TYPE,
        };
      });
      return this.buildBody(fields);
    }
    const patternKeys = this.patternKeys(method.params);
    if (castNames.length > 0) {
      return this.buildBody(castNames.map((name) => ({ name, type: STRING_TYPE })));
    }
    if (patternKeys.length > 0) {
      return this.buildBody(patternKeys.map((name) => ({ name, type: STRING_TYPE })));
    }
    if (/\bparams\b/.test(method.body)) {
      return { mode: 'json', raw: '{}' };
    }
    return undefined;
  }

  parseFile(file: string): SourceEndpoint[] {
    const endpoints: SourceEndpoint[] = [];
    for (const route of this.routes) {
      const method = this.methods.get(`${route.controller}#${route.action}`);
      if (!method || method.file !== file) continue;
      if (!isHttpMethod(route.verb)) continue;
      const body = this.bodyFromMethod(method, route.verb);
      endpoints.push({
        file,
        line: method.line,
        method: route.verb,
        path: route.path.startsWith('/') ? route.path : `/${route.path}`,
        name: `${route.controller}.${route.action}`,
        framework: 'Phoenix',
        ...(body ? { body } : {}),
      });
    }
    return endpoints;
  }
}
