import type { RequestBody } from '@httpmotion/shared';

import {
  BOOLEAN_TYPE,
  MAP_TYPE,
  NULL_TYPE,
  NUMBER_TYPE,
  STRING_TYPE,
  UNKNOWN_TYPE,
  bodyFromCatalog,
  matchingDelimiter,
  normalizeTypeText,
  parseLiteralValue,
  splitTopLevel,
  type BodyCatalog,
  type BodyDefinition,
  type BodyField,
  type BodyType,
  type JsonValue,
} from './body-schema.js';
import {
  callArgumentsAt,
  objectBodyAt,
  parseJsValue,
  parseLiteralAt,
  parseObjectPropertyTexts,
  skipValue,
  splitCallArguments,
  stripJsComments,
  maskJsStrings,
} from './js-syntax.js';

export interface JsSourceFile {
  relativePath: string;
  content: string;
}

interface DecoratorInfo {
  name: string;
  shortName: string;
  args: string;
}

interface RawField {
  name: string;
  typeText: string;
  optional: boolean;
  initializer: string;
  decorators: DecoratorInfo[];
  isStatic: boolean;
}

type JsDeclKind = 'class' | 'interface' | 'type' | 'enum';

interface JsDecl {
  name: string;
  kind: JsDeclKind;
  file: string;
  typeParams: string[];
  extendsText: string;
  fields: RawField[];
  typeText: string;
  enumValues: JsonValue[];
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*/;

function parseDecorators(body: string, start: number): { decorators: DecoratorInfo[]; end: number } {
  const decorators: DecoratorInfo[] = [];
  let index = start;
  for (;;) {
    let cursor = index;
    while (cursor < body.length && /\s/.test(body[cursor] ?? '')) cursor += 1;
    if (body[cursor] !== '@') break;
    const match = IDENTIFIER.exec(body.slice(cursor + 1));
    if (!match) break;
    const fullName = match[0];
    cursor += 1 + fullName.length;
    while (cursor < body.length && /\s/.test(body[cursor] ?? '')) cursor += 1;
    let args = '';
    if (body[cursor] === '(') {
      const closing = matchingDelimiter(body, cursor, '(', ')');
      if (closing === -1) break;
      args = body.slice(cursor + 1, closing);
      cursor = closing + 1;
    }
    const parts = fullName.split('.');
    decorators.push({
      name: fullName,
      shortName: parts[parts.length - 1] ?? fullName,
      args,
    });
    index = cursor;
  }
  return { decorators, end: index };
}

function skipBlock(body: string, start: number): number {
  let cursor = start;
  while (cursor < body.length && /\s/.test(body[cursor] ?? '')) cursor += 1;
  if (body[cursor] !== '{') return cursor;
  const closing = matchingDelimiter(body, cursor, '{', '}');
  return closing === -1 ? body.length : closing + 1;
}

function parseConstructorParams(args: string): RawField[] {
  const fields: RawField[] = [];
  for (const rawParam of splitCallArguments(args)) {
    const decorated = parseDecorators(rawParam, 0);
    let text = rawParam.slice(decorated.end).trim();
    const isPublic = /\b(?:public|readonly)\b/.test(text);
    const isPrivate = /\b(?:private|protected)\b/.test(text);
    text = text
      .replace(/\b(?:public|private|protected|readonly|override)\b/g, ' ')
      .replace(/^\s+/, '');
    const nameMatch = IDENTIFIER.exec(text);
    if (!nameMatch) continue;
    const name = nameMatch[0];
    let rest = text.slice(name.length).trim();
    let optional = false;
    if (rest.startsWith('?')) {
      optional = true;
      rest = rest.slice(1).trim();
    }
    let typeText = '';
    let initializer = '';
    if (rest.startsWith(':')) {
      rest = rest.slice(1).trim();
      const eq = topLevelIndex(rest, '=');
      if (eq === -1) typeText = rest;
      else {
        typeText = rest.slice(0, eq).trim();
        initializer = rest.slice(eq + 1).trim();
      }
    } else if (rest.startsWith('=')) {
      initializer = rest.slice(1).trim();
    }
    if (!isPublic || isPrivate) continue;
    fields.push({ name, typeText, optional, initializer, decorators: decorated.decorators, isStatic: false });
  }
  return fields;
}

function topLevelIndex(text: string, needle: string): number {
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let angle = 0;
  let quote: string | null = null;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index] ?? '';
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '(') paren += 1;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '{') brace += 1;
    else if (ch === '}') brace = Math.max(0, brace - 1);
    else if (ch === '<') angle += 1;
    else if (ch === '>') angle = Math.max(0, angle - 1);
    else if (
      ch === needle &&
      !(needle === '=' && text[index + 1] === '>') &&
      paren === 0 &&
      bracket === 0 &&
      brace === 0 &&
      angle === 0
    ) {
      return index;
    }
  }
  return -1;
}

/** Parsea los miembros de una clase/interface/objeto literal TypeScript. */
function parseMembers(body: string): RawField[] {
  const fields: RawField[] = [];
  let index = 0;
  while (index < body.length) {
    while (index < body.length && /[\s;,]/.test(body[index] ?? '')) index += 1;
    if (index >= body.length) break;

    const decorated = parseDecorators(body, index);
    const decorators = decorated.decorators;
    index = decorated.end;

    let isStatic = false;
    for (;;) {
      while (index < body.length && /\s/.test(body[index] ?? '')) index += 1;
      const modifier = /^(public|private|protected|readonly|static|declare|abstract|override|async|accessor)\b/.exec(
        body.slice(index),
      );
      if (!modifier) break;
      if (modifier[1] === 'static') isStatic = true;
      index += modifier[0].length;
    }

    while (index < body.length && /\s/.test(body[index] ?? '')) index += 1;
    if (index >= body.length) break;

    if (body[index] === '[') {
      const closing = matchingDelimiter(body, index, '[', ']');
      index = closing === -1 ? body.length : closing + 1;
      continue;
    }

    let name = '';
    const ch = body[index] ?? '';
    if (ch === '"' || ch === "'" || ch === '`') {
      const parsed = parseLiteralAt(body, index);
      if (!parsed || typeof parsed.value !== 'string') {
        index += 1;
        continue;
      }
      name = parsed.value;
      index = parsed.end;
    } else {
      const nameMatch = IDENTIFIER.exec(body.slice(index));
      if (!nameMatch) {
        index += 1;
        continue;
      }
      name = nameMatch[0];
      index += name.length;
    }

    while (index < body.length && /\s/.test(body[index] ?? '')) index += 1;

    if (name === 'constructor' && body[index] === '(') {
      const closing = matchingDelimiter(body, index, '(', ')');
      if (closing === -1) break;
      const params = body.slice(index + 1, closing);
      index = closing + 1;
      index = skipBlock(body, index);
      if (decorators.length === 0) fields.push(...parseConstructorParams(params));
      continue;
    }

    // Método o firma de método: se omite.
    if (body[index] === '(') {
      const closing = matchingDelimiter(body, index, '(', ')');
      index = closing === -1 ? body.length : closing + 1;
      while (index < body.length && /\s/.test(body[index] ?? '')) index += 1;
      if (body[index] === ':') {
        index = skipValue(body, index + 1, true);
      }
      index = skipBlock(body, index);
      continue;
    }

    let optional = false;
    if (body[index] === '?' || body[index] === '!') {
      optional = body[index] === '?';
      index += 1;
      while (index < body.length && /\s/.test(body[index] ?? '')) index += 1;
    }

    let typeText = '';
    let initializer = '';
    if (body[index] === ':') {
      const start = index + 1;
      const end = skipValue(body, start, true);
      const rawType = body.slice(start, end);
      const eq = topLevelIndex(rawType, '=');
      if (eq === -1) {
        typeText = rawType.trim();
      } else {
        typeText = rawType.slice(0, eq).trim();
        initializer = rawType.slice(eq + 1).trim();
      }
      index = end;
    } else if (body[index] === '=') {
      const initStart = index + 1;
      const initEnd = skipValue(body, initStart, true);
      initializer = body.slice(initStart, initEnd).trim();
      index = initEnd;
    } else {
      index = skipValue(body, index, true);
    }

    if (body[index] === ';' || body[index] === ',') index += 1;
    if (name !== '' && typeText !== '' || initializer !== '' || decorators.length > 0) {
      fields.push({ name, typeText, optional, initializer, decorators, isStatic });
    }
  }
  return fields;
}

function parseTypeParams(text: string): string[] {
  return splitTopLevel(text)
    .map((part) => part.trim().replace(/^const\s+/, ''))
    .map((part) => part.replace(/^in\s+.*$/, '').trim())
    .map((part) => IDENTIFIER.exec(part)?.[0] ?? '')
    .filter((part) => part !== '');
}

function parseEnumBody(body: string): JsonValue[] {
  const values: JsonValue[] = [];
  let nextNumber = 0;
  for (const rawPart of splitTopLevel(body)) {
    const part = rawPart.trim();
    if (part === '') continue;
    const match = /^([A-Za-z_$][\w$]*|"[^"]*"|'[^']*')\s*(?:=\s*([\s\S]+))?$/.exec(part);
    if (!match) continue;
    if (match[2] === undefined) {
      values.push(nextNumber);
      nextNumber += 1;
      continue;
    }
    const value = parseLiteralValue(match[2].trim());
    if (value !== undefined) {
      values.push(value);
      if (typeof value === 'number') nextNumber = value + 1;
    }
  }
  return values;
}

function extractDecls(file: string, rawSource: string): JsDecl[] {
  const source = stripJsComments(rawSource);
  const masked = maskJsStrings(source);
  const decls: JsDecl[] = [];

  const classRegex =
    /\b(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(class|interface)\s+([A-Za-z_$][\w$]*)\s*(<[^>{]*>)?([^{]*)\{/g;
  for (let match = classRegex.exec(masked); match !== null; match = classRegex.exec(masked)) {
    const open = match.index + match[0].length - 1;
    const parsed = objectBodyAt(masked, open);
    if (!parsed) continue;
    const originalBody = objectBodyAt(source, open);
    const kind = (match[1] as 'class' | 'interface') ?? 'class';
    const maskedHeader = match[4] ?? '';
    const header = source.slice(open - maskedHeader.length, open);
    const extendsText = /\bextends\s+([\s\S]+?)(?:\bimplements\b|$)/.exec(header)?.[1]?.trim() ?? '';
    decls.push({
      name: match[2] ?? '',
      kind,
      file,
      typeParams: parseTypeParams(match[3]?.replace(/^<|>$/g, '') ?? ''),
      extendsText,
      fields: originalBody ? parseMembers(originalBody.body) : [],
      typeText: '',
      enumValues: [],
    });
  }

  const enumRegex = /\b(?:export\s+)?(?:declare\s+)?(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)\s*\{/g;
  for (let match = enumRegex.exec(masked); match !== null; match = enumRegex.exec(masked)) {
    const open = match.index + match[0].length - 1;
    const parsed = objectBodyAt(masked, open);
    if (!parsed) continue;
    const originalBody = objectBodyAt(source, open);
    decls.push({
      name: match[1] ?? '',
      kind: 'enum',
      file,
      typeParams: [],
      extendsText: '',
      fields: [],
      typeText: '',
      enumValues: originalBody ? parseEnumBody(originalBody.body) : [],
    });
  }

  const typeRegex = /\b(?:export\s+)?(?:declare\s+)?type\s+([A-Za-z_$][\w$]*)\s*(<[^>]*>)?\s*=/g;
  for (let match = typeRegex.exec(masked); match !== null; match = typeRegex.exec(masked)) {
    const start = match.index + match[0].length;
    const end = skipValue(masked, start, true);
    decls.push({
      name: match[1] ?? '',
      kind: 'type',
      file,
      typeParams: parseTypeParams(match[2]?.replace(/^<|>$/g, '') ?? ''),
      extendsText: '',
      fields: [],
      typeText: source.slice(start, end).trim().replace(/;\s*$/, ''),
      enumValues: [],
    });
  }

  return decls;
}

interface ImportRef {
  imported: string;
  specifier: string;
}

function extractImports(source: string): Map<string, ImportRef> {
  const imports = new Map<string, ImportRef>();
  const importRegex =
    /\bimport\s+(?:type\s+)?(?:([A-Za-z_$][\w$]*)\s*,?\s*)?(?:\{([^}]*)\}|\*\s+as\s+([A-Za-z_$][\w$]*))?\s*from\s*['"]([^'"]+)['"]/g;
  for (let match = importRegex.exec(source); match !== null; match = importRegex.exec(source)) {
    const specifier = match[4] ?? '';
    if (match[1]) {
      imports.set(match[1], { imported: 'default', specifier });
    }
    if (match[3]) {
      imports.set(match[3], { imported: '*', specifier });
    }
    for (const rawPart of (match[2] ?? '').split(',')) {
      const part = rawPart.trim().replace(/^type\s+/, '');
      if (part === '') continue;
      const alias = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(part);
      if (alias) imports.set(alias[2] ?? '', { imported: alias[1] ?? '', specifier });
      else {
        const name = IDENTIFIER.exec(part)?.[0];
        if (name) imports.set(name, { imported: name, specifier });
      }
    }
  }
  return imports;
}

function extractReexports(source: string): Map<string, ImportRef> {
  const map = new Map<string, ImportRef>();
  const regex =
    /\bexport\s+\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
  for (let match = regex.exec(source); match !== null; match = regex.exec(source)) {
    for (const rawPart of (match[1] ?? '').split(',')) {
      const part = rawPart.trim().replace(/^type\s+/, '');
      if (part === '') continue;
      const alias = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(part);
      if (alias) map.set(alias[2] ?? '', { imported: alias[1] ?? '', specifier: match[2] ?? '' });
      else {
        const name = IDENTIFIER.exec(part)?.[0];
        if (name) map.set(name, { imported: name, specifier: match[2] ?? '' });
      }
    }
  }
  return map;
}

function dirnameOf(file: string): string {
  const index = file.lastIndexOf('/');
  return index === -1 ? '' : file.slice(0, index);
}

function normalizePosix(value: string): string {
  const parts: string[] = [];
  for (const part of value.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

function joinPosix(...parts: string[]): string {
  return normalizePosix(parts.filter((part) => part !== '').join('/'));
}

function decoratorArgs(field: RawField, shortName: string): string | undefined {
  return field.decorators.find((decorator) => decorator.shortName === shortName)?.args;
}

function decoratorObject(args: string | undefined): Record<string, unknown> | null {
  if (!args) return null;
  const parsed = parseJsValue(args);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    return parsed as Record<string, unknown>;
  }
  return null;
}

function literalFromObjectKey(args: string | undefined, keys: string[]): JsonValue | undefined {
  if (!args) return undefined;
  const object = decoratorObject(args);
  if (object) {
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(object, key)) {
        const value = object[key];
        if (isJsonValue(value)) return value;
      }
    }
  }
  for (const key of keys) {
    const regex = new RegExp(`\\b${key}\\s*:\\s*`);
    const match = regex.exec(args);
    if (!match) continue;
    const parsed = parseLiteralAt(args, match.index + match[0].length);
    if (parsed && isJsonValue(parsed.value)) return parsed.value;
  }
  return undefined;
}

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null) return true;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return true;
  }
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).every(isJsonValue);
  }
  return false;
}

const PRIMITIVE_WORDS = new Set([
  'string',
  'number',
  'boolean',
  'bigint',
  'any',
  'unknown',
  'object',
  'Object',
  'void',
  'never',
  'undefined',
  'null',
  'Date',
  'string | null',
]);

export class JsProject {
  private readonly sources: JsSourceFile[];
  private readonly declsByName = new Map<string, JsDecl[]>();
  private readonly declsByFile = new Map<string, JsDecl[]>();
  private readonly importsByFile = new Map<string, Map<string, ImportRef>>();
  private readonly reexportsByFile = new Map<string, Map<string, ImportRef>>();
  private readonly schemasByFile = new Map<string, Map<string, string>>();
  private readonly filesByPath = new Map<string, string>();

  constructor(sources: JsSourceFile[]) {
    this.sources = [...sources].sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
    for (const source of this.sources) {
      this.filesByPath.set(source.relativePath, source.content);
      const stripped = stripJsComments(source.content);
      const decls = extractDecls(source.relativePath, source.content);
      this.declsByFile.set(source.relativePath, decls);
      for (const decl of decls) {
        const list = this.declsByName.get(decl.name) ?? [];
        list.push(decl);
        this.declsByName.set(decl.name, list);
      }
      this.importsByFile.set(source.relativePath, extractImports(stripped));
      this.reexportsByFile.set(source.relativePath, extractReexports(stripped));
    }
  }

  get files(): JsSourceFile[] {
    return this.sources;
  }

  source(file: string): string {
    return stripJsComments(this.filesByPath.get(file) ?? '');
  }

  schemaDefinitions(file: string): Map<string, string> {
    const cached = this.schemasByFile.get(file);
    if (cached) return cached;
    const map = new Map<string, string>();
    const source = this.source(file);
    const regex = /\b(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*/g;
    for (let match = regex.exec(source); match !== null; match = regex.exec(source)) {
      const start = match.index + match[0].length;
      const end = skipValue(source, start, true);
      const text = source.slice(start, end).trim().replace(/;\s*$/, '');
      if (/(?:z|Joi|yup|Yup)\.|\.object\s*\(|\.shape\s*\(/.test(text)) {
        map.set(match[1] ?? '', text);
      }
    }
    this.schemasByFile.set(file, map);
    return map;
  }

  private resolveModule(fromFile: string, specifier: string): string | null {
    if (!specifier.startsWith('.')) return null;
    const base = joinPosix(dirnameOf(fromFile), specifier);
    const candidates = [base];
    const withoutJs = base.replace(/\.(?:js|jsx|mjs|cjs)$/i, '');
    for (const extension of ['.ts', '.tsx', '.d.ts', '.js', '.jsx', '.mjs', '.cjs']) {
      candidates.push(`${base}${extension}`);
      if (withoutJs !== base) candidates.push(`${withoutJs}${extension}`);
    }
    for (const extension of ['.ts', '.tsx', '.js', '.jsx']) {
      candidates.push(`${base}/index${extension}`);
      if (withoutJs !== base) candidates.push(`${withoutJs}/index${extension}`);
    }
    for (const candidate of candidates) {
      if (this.filesByPath.has(candidate)) return candidate;
    }
    return null;
  }

  private resolveExport(file: string, name: string, seen = new Set<string>()): JsDecl | null {
    const marker = `${file}#${name}`;
    if (seen.has(marker)) return null;
    seen.add(marker);
    const local = (this.declsByFile.get(file) ?? []).find((decl) => decl.name === name);
    if (local) return local;
    const reexport = this.reexportsByFile.get(file)?.get(name);
    if (reexport) {
      const target = this.resolveModule(file, reexport.specifier);
      if (target) return this.resolveExport(target, reexport.imported, seen);
    }
    return null;
  }

  private findDecl(name: string, file: string): JsDecl | null {
    const sameFile = (this.declsByFile.get(file) ?? []).find((decl) => decl.name === name);
    if (sameFile) return sameFile;

    const imported = this.importsByFile.get(file)?.get(name);
    if (imported) {
      const target = this.resolveModule(file, imported.specifier);
      if (target) {
        const found = this.resolveExport(target, imported.imported === 'default' ? name : imported.imported);
        if (found) return found;
      }
    }

    const directory = dirnameOf(file);
    const sameFolder = this.sources.filter((source) => dirnameOf(source.relativePath) === directory);
    for (const source of sameFolder) {
      const found = this.resolveExport(source.relativePath, name);
      if (found) return found;
    }

    for (const source of this.sources) {
      const found = this.resolveExport(source.relativePath, name);
      if (found) return found;
    }
    return null;
  }

  buildBodyForType(typeText: string, file: string): RequestBody {
    const definitions = new Map<string, BodyDefinition>();
    const root = this.resolveType(typeText, file, new Map(), definitions, new Set());
    return bodyFromCatalog({ root, definitions } satisfies BodyCatalog);
  }

  buildBodyForSchema(expr: string, file: string): RequestBody {
    const definitions = new Map<string, BodyDefinition>();
    try {
      const parsed = this.parseSchemaExpr(expr, file, definitions, new Set());
      return bodyFromCatalog({ root: parsed?.type ?? UNKNOWN_TYPE, definitions });
    } catch {
      return { mode: 'json', raw: '{}' };
    }
  }

  buildBodyForJsonSchema(value: unknown): RequestBody {
    const definitions = new Map<string, BodyDefinition>();
    try {
      const type = this.jsonSchemaToBody(value, definitions);
      return bodyFromCatalog({ root: type ?? UNKNOWN_TYPE, definitions });
    } catch {
      return { mode: 'json', raw: '{}' };
    }
  }

  resolveType(
    rawText: string,
    file: string,
    typeParams: Map<string, BodyType>,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): BodyType {
    let text = rawText.trim();
    if (text === '') return UNKNOWN_TYPE;
    while (text.startsWith('(') && matchingDelimiter(text, 0, '(', ')') === text.length - 1) {
      text = text.slice(1, -1).trim();
    }
    text = text.replace(/^readonly\s+/, '').trim();
    if (text === '') return UNKNOWN_TYPE;

    if (typeParams.has(text)) return typeParams.get(text) ?? UNKNOWN_TYPE;

    // Uniones.
    const unionParts = splitTopLevel(text, '|').map((part) => part.trim());
    if (unionParts.length > 1) {
      if (unionParts.some((part) => part === 'null' || part === 'None' || part === 'nil')) {
        return NULL_TYPE;
      }
      const filtered = unionParts.filter((part) => part !== 'undefined' && part !== 'void');
      if (filtered.length === 0) return UNKNOWN_TYPE;
      if (filtered.length === 1) {
        return this.resolveType(filtered[0] ?? '', file, typeParams, definitions, building);
      }
      const literalValues = filtered
        .map((part) => parseLiteralValue(part))
        .filter((value): value is JsonValue => value !== undefined);
      if (literalValues.length === filtered.length) {
        return { kind: 'enum', values: literalValues };
      }
      const first = this.resolveType(filtered[0] ?? '', file, typeParams, definitions, building);
      if (first.kind === 'unknown') {
        for (const part of filtered.slice(1)) {
          const candidate = this.resolveType(part, file, typeParams, definitions, building);
          if (candidate.kind !== 'unknown') return candidate;
        }
      }
      return first;
    }

    // Intersecciones.
    const intersectionParts = splitTopLevel(text, '&').map((part) => part.trim());
    if (intersectionParts.length > 1) {
      const fields: BodyField[] = [];
      for (const part of intersectionParts) {
        const resolved = this.resolveType(part, file, typeParams, definitions, building);
        const partFields = this.fieldsOf(resolved, definitions);
        if (partFields) fields.push(...partFields);
      }
      return fields.length > 0 ? { kind: 'object', fields } : UNKNOWN_TYPE;
    }

    // Arreglos.
    if (/^Array\s*</.test(text) || /^ReadonlyArray\s*</.test(text)) {
      const open = text.indexOf('<');
      const close = matchingDelimiter(text, open, '<', '>');
      const inner = close === -1 ? '' : text.slice(open + 1, close);
      const item = this.resolveType(inner, file, typeParams, definitions, building);
      return { kind: 'array', item };
    }
    if (/^Set\s*</.test(text)) {
      const open = text.indexOf('<');
      const close = matchingDelimiter(text, open, '<', '>');
      const inner = close === -1 ? '' : text.slice(open + 1, close);
      return { kind: 'array', item: this.resolveType(inner, file, typeParams, definitions, building) };
    }
    if (text.endsWith('[]')) {
      const inner = text.slice(0, -2);
      return { kind: 'array', item: this.resolveType(inner, file, typeParams, definitions, building) };
    }
    if (/^(?:Record|Map|ReadonlyMap)\s*</.test(text) || /^(?:Partial<Record|Readonly<Record)/.test(text)) {
      return MAP_TYPE;
    }
    if (/^Promise\s*</.test(text)) {
      const open = text.indexOf('<');
      const close = matchingDelimiter(text, open, '<', '>');
      const inner = close === -1 ? '' : text.slice(open + 1, close);
      return this.resolveType(inner, file, typeParams, definitions, building);
    }

    // Utilidades TypeScript.
    const utility = /^(Partial|Required|Readonly)\s*</.exec(text);
    if (utility && matchingDelimiter(text, utility[0].length - 1, '<', '>') === text.length - 1) {
      const inner = text.slice(utility[0].length, -1);
      return this.resolveType(inner, file, typeParams, definitions, building);
    }
    const pick = /^(Pick|Omit)\s*</.exec(text);
    if (pick && matchingDelimiter(text, pick[0].length - 1, '<', '>') === text.length - 1) {
      const inner = text.slice(pick[0].length, -1);
      const args = splitTopLevel(inner);
      const baseType = this.resolveType(args[0] ?? '', file, typeParams, definitions, building);
      const keys = extractKeyNames(args.slice(1).join(','));
      const baseFields = this.fieldsOf(baseType, definitions) ?? [];
      const filtered =
        pick[1] === 'Pick'
          ? baseFields.filter((field) => keys.includes(field.name))
          : baseFields.filter((field) => !keys.includes(field.name));
      return { kind: 'object', fields: filtered };
    }

    // Mapped types de NestJS.
    const mapped = /^(PartialType|PickType|OmitType|IntersectionType|RequiredType)\s*([<(])/.exec(text);
    if (mapped) {
      const openIndex = mapped[0].length - 1;
      const openChar = mapped[2] ?? '(';
      const closeChar = openChar === '<' ? '>' : ')';
      const close = matchingDelimiter(text, openIndex, openChar, closeChar);
      if (close !== -1) {
        const args = splitTopLevel(text.slice(openIndex + 1, close));
        const baseTypes = args.map((arg) =>
          this.resolveType(arg, file, typeParams, definitions, building),
        );
        if (mapped[1] === 'PartialType' || mapped[1] === 'RequiredType') {
          const fields = this.fieldsOf(baseTypes[0] ?? UNKNOWN_TYPE, definitions);
          return fields ? { kind: 'object', fields } : UNKNOWN_TYPE;
        }
        if (mapped[1] === 'IntersectionType') {
          const fields: BodyField[] = [];
          for (const base of baseTypes) {
            const part = this.fieldsOf(base, definitions);
            if (part) fields.push(...part);
          }
          return { kind: 'object', fields };
        }
        const keys = extractKeyNames(args.slice(1).join(','));
        const baseFields = this.fieldsOf(baseTypes[0] ?? UNKNOWN_TYPE, definitions) ?? [];
        const filtered =
          mapped[1] === 'PickType'
            ? baseFields.filter((field) => keys.includes(field.name))
            : baseFields.filter((field) => !keys.includes(field.name));
        return { kind: 'object', fields: filtered };
      }
    }

    // Primitivos y marcadores.
    switch (text) {
      case 'string':
      case 'String':
      case 'Date':
      case 'LocalDate':
      case 'LocalDateTime':
      case 'DateTime':
      case 'UUID':
      case 'URL':
      case 'Email':
        return STRING_TYPE;
      case 'number':
      case 'Number':
      case 'bigint':
      case 'BigInt':
        return NUMBER_TYPE;
      case 'boolean':
      case 'Boolean':
        return BOOLEAN_TYPE;
      case 'null':
      case 'None':
      case 'nil':
        return NULL_TYPE;
      case 'any':
      case 'unknown':
      case 'object':
      case 'Object':
      case 'void':
      case 'never':
      case 'undefined':
      case 'Function':
        return UNKNOWN_TYPE;
      case 'true':
      case 'false':
        return BOOLEAN_TYPE;
      default:
        break;
    }

    const stringLiteral = parseLiteralAt(text, 0);
    if (stringLiteral && text.slice(stringLiteral.end).trim() === '') {
      const value = stringLiteral.value;
      if (isJsonValue(value)) return { kind: 'enum', values: [value] };
    }
    if (/^-?\d+(?:\.\d+)?$/.test(text)) return NUMBER_TYPE;

    // Objeto literal.
    if (text.startsWith('{')) {
      const parsed = objectBodyAt(text, 0);
      if (parsed) {
        const fields = this.fieldsFromRaw(parseMembers(parsed.body), file, typeParams, definitions, building);
        return { kind: 'object', fields };
      }
    }

    // Referencia genérica o simple.
    const genericMatch = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*</.exec(text);
    if (genericMatch) {
      const open = text.indexOf('<');
      const close = matchingDelimiter(text, open, '<', '>');
      if (close === text.length - 1) {
        const args = splitTopLevel(text.slice(open + 1, close)).map((arg) =>
          this.resolveType(arg, file, typeParams, definitions, building),
        );
        const name = (genericMatch[1] ?? '').split('.').pop() ?? '';
        return this.resolveNamed(name, file, args, definitions, building, normalizeTypeText(text));
      }
    }

    const simpleName = /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.exec(text)?.[0];
    if (simpleName) {
      const name = simpleName.split('.').pop() ?? simpleName;
      return this.resolveNamed(name, file, [], definitions, building, name);
    }

    return UNKNOWN_TYPE;
  }

  private fieldsOf(type: BodyType, definitions: Map<string, BodyDefinition>): BodyField[] | null {
    if (type.kind === 'object') return type.fields;
    if (type.kind === 'ref') {
      const definition = definitions.get(type.key);
      if (definition?.kind === 'object') return definition.fields ?? [];
    }
    return null;
  }

  private resolveNamed(
    name: string,
    file: string,
    typeArgs: BodyType[],
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
    keySuffix: string,
  ): BodyType {
    const decl = this.findDecl(name, file);
    if (!decl) return UNKNOWN_TYPE;

    if (decl.kind === 'enum') {
      const key = `${decl.file}#${decl.name}`;
      if (!definitions.has(key)) {
        definitions.set(key, { key, kind: 'enum', enumValues: decl.enumValues });
      }
      return { kind: 'ref', key };
    }

    if (decl.kind === 'type') {
      const key = `${decl.file}#${decl.name}<${keySuffix}>`;
      if (building.has(key)) return { kind: 'ref', key };
      building.add(key);
      const params = new Map<string, BodyType>();
      decl.typeParams.forEach((param, index) => {
        params.set(param, typeArgs[index] ?? UNKNOWN_TYPE);
      });
      const text = decl.typeText.trim();
      if (text.startsWith('{')) {
        const parsed = objectBodyAt(text, 0);
        if (parsed) {
          const fields = this.fieldsFromRaw(parseMembers(parsed.body), decl.file, params, definitions, building);
          if (!definitions.has(key)) definitions.set(key, { key, kind: 'object', fields });
          building.delete(key);
          return { kind: 'ref', key };
        }
      }
      const resolved = this.resolveType(text, decl.file, params, definitions, building);
      building.delete(key);
      return resolved;
    }

    const key = `${decl.file}#${decl.name}<${keySuffix}>`;
    if (definitions.has(key)) return { kind: 'ref', key };
    if (building.has(key)) return { kind: 'ref', key };
    building.add(key);
    definitions.set(key, { key, kind: 'object', fields: [] });

    const params = new Map<string, BodyType>();
    decl.typeParams.forEach((param, index) => {
      params.set(param, typeArgs[index] ?? UNKNOWN_TYPE);
    });

    const fields: BodyField[] = [];
    const baseFields = this.resolveBaseFields(decl, params, definitions, building);
    if (baseFields) fields.push(...baseFields);
    fields.push(...this.fieldsFromRaw(decl.fields, decl.file, params, definitions, building));

    definitions.set(key, { key, kind: 'object', fields });
    building.delete(key);
    return { kind: 'ref', key };
  }

  private resolveBaseFields(
    decl: JsDecl,
    params: Map<string, BodyType>,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): BodyField[] {
    if (decl.extendsText === '') return [];
    const bases = decl.kind === 'interface' ? splitTopLevel(decl.extendsText) : [decl.extendsText];
    const fields: BodyField[] = [];
    for (const rawBase of bases) {
      const base = rawBase.trim();
      if (base === '') continue;
      if (/^(?:PartialType|PickType|OmitType|IntersectionType|RequiredType)\s*[<(]/.test(base)) {
        const mapped = this.resolveType(base, decl.file, params, definitions, building);
        const mappedFields = this.fieldsOf(mapped, definitions);
        if (mappedFields) fields.push(...mappedFields);
        continue;
      }
      if (/^(?:Partial|Required|Readonly|Pick|Omit)\s*</.test(base)) {
        const utility = this.resolveType(base, decl.file, params, definitions, building);
        const utilityFields = this.fieldsOf(utility, definitions);
        if (utilityFields) fields.push(...utilityFields);
        continue;
      }
      const resolved = this.resolveType(base, decl.file, params, definitions, building);
      const baseFields = this.fieldsOf(resolved, definitions);
      if (baseFields) fields.push(...baseFields);
    }
    return fields;
  }

  private fieldsFromRaw(
    rawFields: RawField[],
    file: string,
    typeParams: Map<string, BodyType>,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): BodyField[] {
    const fields: BodyField[] = [];
    for (const raw of rawFields) {
      if (raw.isStatic || raw.name === '') continue;
      if (decoratorArgs(raw, 'Exclude') !== undefined || decoratorArgs(raw, 'ApiHideProperty') !== undefined) {
        continue;
      }
      const expose = decoratorArgs(raw, 'Expose');
      const api = decoratorArgs(raw, 'ApiProperty') ?? decoratorArgs(raw, 'ApiPropertyOptional');
      const exposeObject = decoratorObject(expose);
      const apiObject = decoratorObject(api);
      const rename =
        (typeof exposeObject?.name === 'string' && exposeObject.name) ||
        (typeof apiObject?.name === 'string' && apiObject.name) ||
        undefined;
      const name = rename || raw.name;

      let type: BodyType;
      const typeText = raw.typeText.trim();
      if (typeText !== '') {
        type = this.resolveType(typeText, file, typeParams, definitions, building);
      } else {
        type = this.inferDecoratedType(raw, file, typeParams, definitions, building);
      }

      let example: JsonValue | undefined;
      const apiExample = literalFromObjectKey(api, ['example']);
      if (apiExample !== undefined) example = apiExample;
      if (example === undefined) {
        const apiDefault = literalFromObjectKey(api, ['default']);
        if (apiDefault !== undefined) example = apiDefault;
      }
      if (example === undefined && raw.initializer !== '') {
        const parsed = parseLiteralValue(raw.initializer.replace(/\s+as\s+const$/, ''));
        if (parsed !== undefined) example = parsed;
      }
      if (example === undefined && raw.optional && type.kind !== 'null' && type.kind !== 'unknown') {
        // Las propiedades opcionales conservan el marcador de su tipo.
        example = undefined;
      }

      fields.push({ name, type, ...(example !== undefined ? { example } : {}) });
    }
    return fields;
  }

  private inferDecoratedType(
    raw: RawField,
    file: string,
    typeParams: Map<string, BodyType>,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): BodyType {
    const has = (name: string): boolean => raw.decorators.some((decorator) => decorator.shortName === name);
    const typeDecorator = decoratorArgs(raw, 'Type');
    let nested: BodyType | undefined;
    if (typeDecorator) {
      const target = /=>\s*([A-Za-z_$][\w$]*)/.exec(typeDecorator)?.[1];
      if (target) {
        nested = this.resolveType(target, file, typeParams, definitions, building);
      }
    }
    if (has('IsArray') || raw.decorators.some((decorator) => /each\s*:\s*true/.test(decorator.args))) {
      const eachType = this.inferScalarDecorator(raw) ?? nested ?? STRING_TYPE;
      return { kind: 'array', item: eachType };
    }
    if (has('ValidateNested') || typeDecorator) {
      return nested ?? UNKNOWN_TYPE;
    }
    const enumArgs = decoratorArgs(raw, 'IsEnum');
    if (enumArgs) {
      const enumName = IDENTIFIER.exec(enumArgs.trim())?.[0];
      if (enumName) return this.resolveType(enumName, file, typeParams, definitions, building);
    }
    const scalar = this.inferScalarDecorator(raw);
    if (scalar) return scalar;
    if (has('IsObject')) return MAP_TYPE;
    if (has('IsEnum')) return STRING_TYPE;
    return UNKNOWN_TYPE;
  }

  private inferScalarDecorator(raw: RawField): BodyType | undefined {
    for (const decorator of raw.decorators) {
      switch (decorator.shortName) {
        case 'IsString':
        case 'IsEmail':
        case 'IsUrl':
        case 'IsUUID':
        case 'IsDateString':
        case 'IsISO8601':
        case 'IsNotEmpty':
        case 'Length':
        case 'MaxLength':
        case 'MinLength':
        case 'Matches':
          return STRING_TYPE;
        case 'IsInt':
        case 'IsNumber':
        case 'Min':
        case 'Max':
          return NUMBER_TYPE;
        case 'IsBoolean':
          return BOOLEAN_TYPE;
        default:
          break;
      }
    }
    return undefined;
  }

  private jsonSchemaToBody(
    value: unknown,
    definitions: Map<string, BodyDefinition>,
  ): BodyType | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const schema = value as Record<string, unknown>;
    if (schema.type === 'array') {
      const items = this.jsonSchemaToBody(schema.items, definitions);
      return { kind: 'array', ...(items ? { item: items } : {}) };
    }
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (types.includes('null')) return NULL_TYPE;
    if (Array.isArray(schema.enum)) {
      const values = schema.enum.filter(isJsonValue);
      return { kind: 'enum', values };
    }
    const type = typeof schema.type === 'string' ? schema.type : schema.properties ? 'object' : undefined;
    switch (type) {
      case 'string':
        return STRING_TYPE;
      case 'integer':
      case 'number':
        return NUMBER_TYPE;
      case 'boolean':
        return BOOLEAN_TYPE;
      case 'null':
        return NULL_TYPE;
      case 'object': {
        const properties = schema.properties;
        if (properties && typeof properties === 'object' && !Array.isArray(properties)) {
          const fields: BodyField[] = [];
          for (const [name, rawField] of Object.entries(properties as Record<string, unknown>)) {
            const fieldSchema =
              rawField && typeof rawField === 'object' && !Array.isArray(rawField)
                ? (rawField as Record<string, unknown>)
                : {};
            let fieldType = this.jsonSchemaToBody(fieldSchema, definitions) ?? UNKNOWN_TYPE;
            if (fieldSchema.nullable === true) fieldType = NULL_TYPE;
            const example = isJsonValue(fieldSchema.example)
              ? fieldSchema.example
              : isJsonValue(fieldSchema.default)
                ? fieldSchema.default
                : undefined;
            fields.push({ name, type: fieldType, ...(example !== undefined ? { example } : {}) });
          }
          return { kind: 'object', fields };
        }
        return MAP_TYPE;
      }
      case 'array':
        return { kind: 'array' };
      default:
        if (schema.properties) {
          return this.jsonSchemaToBody({ ...schema, type: 'object' }, definitions);
        }
        if (schema.additionalProperties !== undefined) return MAP_TYPE;
        return UNKNOWN_TYPE;
    }
  }

  parseSchemaExpr(
    rawExpr: string,
    file: string,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): { type: BodyType; example?: JsonValue } | null {
    let expr = rawExpr.trim();
    if (expr === '') return null;
    while (expr.startsWith('(') && matchingDelimiter(expr, 0, '(', ')') === expr.length - 1) {
      expr = expr.slice(1, -1).trim();
    }

    const schemas = this.schemaDefinitions(file);
    if (/^[A-Za-z_$][\w$]*$/.test(expr) && schemas.has(expr)) {
      return this.parseSchemaExpr(schemas.get(expr) ?? '', file, definitions, building);
    }

    // Expresión `{ ... }` como esquema JSON literal.
    if (expr.startsWith('{')) {
      const parsed = parseJsValue(expr);
      if (parsed !== undefined) {
        const type = this.jsonSchemaToBody(parsed, definitions);
        if (type) return { type };
      }
    }

    const prefix = /^(?:z|Joi|yup|Yup|y)\s*\.\s*/.exec(expr);
    if (!prefix) return null;
    let cursor = prefix[0].length;
    const nameMatch = IDENTIFIER.exec(expr.slice(cursor));
    if (!nameMatch) return null;
    const name = nameMatch[0];
    cursor += name.length;
    while (cursor < expr.length && /\s/.test(expr[cursor] ?? '')) cursor += 1;
    let args = '';
    if (expr[cursor] === '(') {
      const close = matchingDelimiter(expr, cursor, '(', ')');
      if (close === -1) return null;
      args = expr.slice(cursor + 1, close);
      cursor = close + 1;
    }
    const rest = expr.slice(cursor);
    const result = this.schemaCallToType(name, args, rest, file, definitions, building);
    if (!result) return null;

    // Modificadores encadenados.
    let type = result.type;
    let example = result.example;
    const defaultMatch = /\.default\s*\(/.exec(rest);
    if (defaultMatch) {
      const open = defaultMatch.index + defaultMatch[0].length - 1;
      const close = matchingDelimiter(rest, open, '(', ')');
      if (close !== -1) {
        const parsed = parseLiteralAt(rest.slice(open + 1, close), 0);
        if (parsed && isJsonValue(parsed.value)) example = parsed.value;
      }
    }
    const exampleMatch = /\.example\s*\(/.exec(rest);
    if (exampleMatch) {
      const open = exampleMatch.index + exampleMatch[0].length - 1;
      const close = matchingDelimiter(rest, open, '(', ')');
      if (close !== -1) {
        const parsed = parseLiteralAt(rest.slice(open + 1, close), 0);
        if (parsed && isJsonValue(parsed.value)) example = parsed.value;
      }
    }
    const metaMatch = /\.meta\s*\(/.exec(rest);
    if (metaMatch) {
      const open = metaMatch.index + metaMatch[0].length - 1;
      const close = matchingDelimiter(rest, open, '(', ')');
      if (close !== -1) {
        const parsed = parseJsValue(rest.slice(open + 1, close));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const meta = parsed as Record<string, unknown>;
          if (isJsonValue(meta.example)) example = meta.example;
        }
      }
    }
    if (/\.nullable\s*\(/.test(rest)) type = NULL_TYPE;
    if (/\.allow\s*\(\s*null\s*\)/.test(rest)) type = NULL_TYPE;
    const validMatch = /\.(?:valid|allow|oneOf)\s*\(/.exec(rest);
    if (validMatch) {
      const open = validMatch.index + validMatch[0].length - 1;
      const close = matchingDelimiter(rest, open, '(', ')');
      if (close !== -1) {
        const inner = rest.slice(open + 1, close).trim();
        const values: JsonValue[] = [];
        if (inner.startsWith('[')) {
          const parsed = parseJsValue(inner);
          if (Array.isArray(parsed)) {
            for (const item of parsed) if (isJsonValue(item)) values.push(item);
          }
        } else {
          for (const part of splitCallArguments(inner)) {
            const parsed = parseLiteralAt(part, 0);
            if (parsed && isJsonValue(parsed.value)) values.push(parsed.value);
          }
        }
        if (values.some((value) => value === null)) type = NULL_TYPE;
        else if (values.length > 0) type = { kind: 'enum', values };
      }
    }
    return { type, ...(example !== undefined ? { example } : {}) };
  }

  private schemaCallToType(
    name: string,
    args: string,
    rest: string,
    file: string,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): { type: BodyType; example?: JsonValue } | null {
    switch (name) {
      case 'string':
      case 'email':
      case 'url':
      case 'uuid':
      case 'date':
        return { type: STRING_TYPE };
      case 'number':
      case 'integer':
      case 'float':
        return { type: NUMBER_TYPE };
      case 'boolean':
        return { type: BOOLEAN_TYPE };
      case 'null':
        return { type: NULL_TYPE };
      case 'any':
      case 'unknown':
      case 'mixed':
        return { type: UNKNOWN_TYPE };
      case 'literal': {
        const parsed = parseLiteralAt(args, 0);
        if (parsed && isJsonValue(parsed.value)) {
          return { type: { kind: 'enum', values: [parsed.value] } };
        }
        return { type: UNKNOWN_TYPE };
      }
      case 'enum': {
        const parsed = parseJsValue(args.trim());
        if (Array.isArray(parsed)) {
          const values = parsed.filter(isJsonValue);
          if (values.length > 0) return { type: { kind: 'enum', values } };
        }
        return { type: STRING_TYPE };
      }
      case 'union': {
        const options = splitCallArguments(args);
        let hasNull = false;
        for (const option of options) {
          const parsed = this.parseSchemaExpr(option, file, definitions, building);
          if (parsed?.type.kind === 'null') hasNull = true;
        }
        if (hasNull) return { type: NULL_TYPE };
        const first = options[0]
          ? this.parseSchemaExpr(options[0], file, definitions, building)
          : null;
        return { type: first?.type ?? UNKNOWN_TYPE };
      }
      case 'array': {
        let item: BodyType | undefined;
        if (args.trim() !== '') {
          const inner = this.parseSchemaExpr(args, file, definitions, building);
          if (inner) item = inner.type;
        }
        if (!item) {
          const itemsMatch = /\.(?:of|items)\s*\(/.exec(rest);
          if (itemsMatch) {
            const open = itemsMatch.index + itemsMatch[0].length - 1;
            const close = matchingDelimiter(rest, open, '(', ')');
            if (close !== -1) {
              const inner = this.parseSchemaExpr(rest.slice(open + 1, close), file, definitions, building);
              if (inner) item = inner.type;
            }
          }
        }
        return { type: { kind: 'array', ...(item ? { item } : {}) } };
      }
      case 'record':
      case 'map':
        return { type: MAP_TYPE };
      case 'object': {
        let body: string | null = null;
        const trimmed = args.trim();
        if (trimmed.startsWith('{')) {
          const parsed = objectBodyAt(trimmed, 0);
          if (parsed) body = parsed.body;
        }
        if (body === null) {
          const shapeMatch = /\.(?:shape|keys)\s*\(/.exec(rest);
          if (shapeMatch) {
            const open = shapeMatch.index + shapeMatch[0].length - 1;
            const close = matchingDelimiter(rest, open, '(', ')');
            if (close !== -1) {
              const shapeArg = rest.slice(open + 1, close).trim();
              if (shapeArg.startsWith('{')) {
                const parsed = objectBodyAt(shapeArg, 0);
                if (parsed) body = parsed.body;
              }
            }
          }
        }
        if (body === null) return { type: UNKNOWN_TYPE };
        const fields: BodyField[] = [];
        for (const property of parseObjectPropertyTexts(body)) {
          const parsed = this.parseSchemaExpr(property.valueText, file, definitions, building);
          if (!parsed) {
            fields.push({ name: property.key, type: UNKNOWN_TYPE });
            continue;
          }
          fields.push({
            name: property.key,
            type: parsed.type,
            ...(parsed.example !== undefined ? { example: parsed.example } : {}),
          });
        }
        return { type: { kind: 'object', fields } };
      }
      default:
        return null;
    }
  }
}

function extractKeyNames(text: string): string[] {
  const cleaned = text.replace(/\s+as\s+const\s*$/i, '').trim();
  const values: string[] = [];
  if (cleaned.startsWith('[')) {
    const parsed = parseJsValue(cleaned);
    if (Array.isArray(parsed)) {
      for (const item of parsed) if (typeof item === 'string') values.push(item);
      return values;
    }
  }
  const regex = /['"]([^'"]+)['"]/g;
  for (let match = regex.exec(cleaned); match !== null; match = regex.exec(cleaned)) {
    values.push(match[1] ?? '');
  }
  return values;
}

export function isJsPrimitiveType(typeText: string): boolean {
  const normalized = normalizeTypeText(typeText);
  return PRIMITIVE_WORDS.has(normalized) || /^(?:string|number|boolean)(?:\s*\|\s*(?:null|undefined))*$/.test(normalized);
}
