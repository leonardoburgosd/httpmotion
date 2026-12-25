import type { RequestBody } from '@httpmotion/shared';

/**
 * Modelo común para generar el body JSON de ejemplo de cualquier lenguaje.
 * Los adaptadores traducen sus DTO/esquemas a este árbol y el renderizador aplica
 * las reglas deterministas de la spec 013 (marcadores, profundidad, ciclos y límite).
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

export type BodyType =
  | { kind: 'string' }
  | { kind: 'number' }
  | { kind: 'boolean' }
  | { kind: 'null' }
  | { kind: 'unknown' }
  | { kind: 'map' }
  | { kind: 'array'; item?: BodyType }
  | { kind: 'object'; fields: BodyField[] }
  | { kind: 'ref'; key: string }
  | { kind: 'enum'; values: JsonValue[] };

export interface BodyField {
  name: string;
  type: BodyType;
  /** Ejemplo o valor por defecto literal tomado del código fuente. */
  example?: JsonValue;
  excluded?: boolean;
}

export interface BodyDefinition {
  key: string;
  kind: 'object' | 'enum';
  fields?: BodyField[];
  enumValues?: JsonValue[];
  base?: string;
}

export interface BodyCatalog {
  root: BodyType;
  definitions: Map<string, BodyDefinition>;
}

export const BODY_LIMITS = {
  maxDepth: 4,
  maxChars: 20_000,
  indent: 2,
  fallbackRaw: '{}',
} as const;

export const STRING_TYPE: BodyType = { kind: 'string' };
export const NUMBER_TYPE: BodyType = { kind: 'number' };
export const BOOLEAN_TYPE: BodyType = { kind: 'boolean' };
export const NULL_TYPE: BodyType = { kind: 'null' };
export const UNKNOWN_TYPE: BodyType = { kind: 'unknown' };
export const MAP_TYPE: BodyType = { kind: 'map' };

export function emptyBody(): RequestBody {
  return { mode: 'json', raw: BODY_LIMITS.fallbackRaw };
}

export function bodyFromCatalog(catalog: BodyCatalog): RequestBody {
  try {
    const rendered = renderType(catalog.root, catalog.definitions, 1, new Set(), true);
    if (rendered === undefined) return emptyBody();
    const raw = JSON.stringify(rendered, null, BODY_LIMITS.indent);
    if (typeof raw !== 'string' || raw.length > BODY_LIMITS.maxChars) return emptyBody();
    return { mode: 'json', raw };
  } catch {
    return emptyBody();
  }
}

export function bodyFromType(root: BodyType, definitions = new Map<string, BodyDefinition>()): RequestBody {
  return bodyFromCatalog({ root, definitions });
}

function renderEnum(values: JsonValue[] | undefined): JsonValue {
  if (!values || values.length === 0) return null;
  const first = values[0];
  return first === undefined ? null : first;
}

function renderType(
  type: BodyType,
  definitions: Map<string, BodyDefinition>,
  level: number,
  path: Set<string>,
  isRoot: boolean,
): JsonValue | undefined {
  if (level > BODY_LIMITS.maxDepth) return null;

  switch (type.kind) {
    case 'string':
      return '';
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'null':
      return null;
    case 'unknown':
      return undefined;
    case 'map':
      return {};
    case 'array':
      return [];
    case 'enum':
      return renderEnum(type.values);
    case 'object': {
      const value: Record<string, JsonValue> = {};
      for (const field of type.fields) {
        if (field.excluded === true) continue;
        if (Object.hasOwn(value, field.name)) continue;
        if (field.example !== undefined) {
          value[field.name] = field.example;
          continue;
        }
        const rendered = renderType(field.type, definitions, level + 1, path, false);
        value[field.name] = rendered === undefined ? null : rendered;
      }
      return value;
    }
    case 'ref': {
      const definition = definitions.get(type.key);
      if (!definition) return undefined;
      if (definition.kind === 'enum') return renderEnum(definition.enumValues);
      if (path.has(definition.key)) return null;
      if (level > BODY_LIMITS.maxDepth) return null;
      if (definition.fields && definition.fields.length === 0) {
        return isRoot ? {} : null;
      }
      const nextPath = new Set(path);
      nextPath.add(definition.key);
      const fields: BodyField[] = [];
      if (definition.base) {
        const base = definitions.get(definition.base);
        if (base?.kind === 'object' && base.fields) fields.push(...base.fields);
      }
      if (definition.fields) fields.push(...definition.fields);
      return renderType({ kind: 'object', fields }, definitions, level, nextPath, isRoot);
    }
  }
}

const SIMPLE_ESCAPES: Record<string, string> = {
  n: '\n',
  r: '\r',
  t: '\t',
  b: '\b',
  f: '\f',
  '0': '\0',
  '\\': '\\',
  "'": "'",
  '"': '"',
  '`': '`',
};

/** Lee un literal simple (cadena, número, booleano, null, JSON) sin evaluar código. */
export function parseLiteralValue(input: string): JsonValue | undefined {
  const text = input.trim();
  if (text === '') return undefined;
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (text === 'null' || text === 'None' || text === 'nil') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(text)) {
    const value = Number(text);
    return Number.isFinite(value) ? value : undefined;
  }
  if (
    (text.startsWith("'") && text.endsWith("'")) ||
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith('`') && text.endsWith('`'))
  ) {
    const quote = text[0] ?? '"';
    const inner = text.slice(1, -1);
    if (inner.includes(quote) && quote !== '"') return undefined;
    const decoded = inner.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_match, code: string) => {
      if (code.startsWith('u')) return String.fromCharCode(Number.parseInt(code.slice(1), 16));
      return SIMPLE_ESCAPES[code] ?? code;
    });
    return decoded;
  }
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (isJsonValue(parsed)) return parsed;
    } catch {
      // Un literal no JSON no se usa como ejemplo.
    }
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

/** Normaliza espacios en una expresión de tipo sin romper genéricos ni uniones. */
export function normalizeTypeText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*<\s*/g, '<')
    .replace(/\s*>\s*/g, '>')
    .replace(/\s*\[\s*/g, '[')
    .replace(/\s*\]\s*/g, ']')
    .replace(/\s*,\s*/g, ',')
    .replace(/\s*\?\s*/g, '?')
    .replace(/\s*\|\s*/g, ' | ')
    .replace(/\s*&\s*/g, ' & ');
}

/** Divide una lista por comas de primer nivel respetando paréntesis, corchetes, llaves y ángulos. */
export function splitTopLevel(input: string, delimiter = ','): string[] {
  const parts: string[] = [];
  let start = 0;
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let angle = 0;
  let quote: string | null = null;
  for (let index = 0; index < input.length; index += 1) {
    const ch = input[index] ?? '';
    if (quote) {
      if (ch === '\\') {
        index += 1;
      } else if (ch === quote) {
        quote = null;
      }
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
    else if (ch === delimiter && paren === 0 && bracket === 0 && brace === 0 && angle === 0) {
      parts.push(input.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

/** Extrae el contenido de un paréntesis/corchete/llave equilibrado que empieza en `open`. */
export function matchingDelimiter(
  source: string,
  open: number,
  openChar: string,
  closeChar: string,
): number {
  let depth = 0;
  let quote: string | null = null;
  for (let index = open; index < source.length; index += 1) {
    const ch = source[index] ?? '';
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

export function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let position = 0; position < index; position += 1) {
    if (source[position] === '\n') line += 1;
  }
  return line;
}

export function joinRoutePath(...parts: Array<string | null | undefined>): string {
  const normalized = parts
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '' && part !== '/')
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter((part) => part !== '');
  return normalized.length === 0 ? '/' : `/${normalized.join('/')}`;
}
