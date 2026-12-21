/**
 * Generador puro de cuerpos JSON para endpoints C# con parámetros `[FromBody]`.
 *
 * No usa red, disco ni dependencias externas: recibe las fuentes `.cs` ya leídas por el
 * escáner y devuelve un JSON de ejemplo determinista para el DTO del parámetro, o el
 * respaldo `{}` cuando el tipo no se puede resolver con seguridad.
 */

export interface CSharpSourceFile {
  relativePath: string;
  content: string;
}

export type CSharpDtoKind =
  | 'class'
  | 'struct'
  | 'record'
  | 'record class'
  | 'record struct'
  | 'interface';

export interface CSharpDtoProperty {
  declaredName: string;
  typeText: string;
  visibility: 'public' | 'other';
  isStatic: boolean;
  hasGetter: boolean;
  hasSetter: boolean;
  isFieldOrEventOrIndexer: boolean;
  explicitName: string | null;
  jsonName: string;
  ignored: boolean;
  isSerializable: boolean;
  order: number;
}

export interface CSharpDtoDecl {
  name: string;
  fullName: string;
  kind: CSharpDtoKind;
  namespace: string;
  file: string;
  partial: boolean;
  abstract: boolean;
  openGeneric: boolean;
  baseType: string | null;
  positionalParameters: CSharpDtoProperty[];
  properties: CSharpDtoProperty[];
}

export interface CSharpEnumDecl {
  name: string;
  fullName: string;
}

export interface CSharpCatalog {
  declarations: CSharpDtoDecl[];
  enums: CSharpEnumDecl[];
}

export interface CSharpBodyResult {
  mode: 'json';
  raw: string;
}

export const CSharpBodyLimits = {
  maxDepth: 4,
  maxChars: 20_000,
  fallbackRaw: '{}',
  indent: 2,
} as const;

interface Token {
  text: string;
  index: number;
  end: number;
  kind: 'id' | 'number' | 'symbol';
}

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

interface ResolveContext {
  namespace: string;
  file: string;
}

interface InternalProperty {
  property: CSharpDtoProperty;
  namespace: string;
  file: string;
}

interface ParsedParameter {
  hasFromBody: boolean;
  typeText: string;
  declaredName: string;
  attributes: string[];
}

interface StringStart {
  quoteIndex: number;
  quoteCount: number;
  verbatim: boolean;
  interpolated: boolean;
  raw: boolean;
}

const TYPE_KEYWORDS = new Set(['class', 'struct', 'interface', 'enum', 'record']);
const MODIFIER_WORDS = new Set([
  'public',
  'private',
  'protected',
  'internal',
  'static',
  'readonly',
  'sealed',
  'abstract',
  'virtual',
  'override',
  'partial',
  'new',
  'extern',
  'unsafe',
  'async',
  'required',
  'volatile',
  'const',
  'fixed',
  'ref',
  'scoped',
  'file',
]);
const PARAMETER_MODIFIERS = new Set([
  'this',
  'ref',
  'out',
  'in',
  'params',
  'scoped',
  'readonly',
]);
const COLLECTION_NAMES = new Set([
  'List',
  'IList',
  'ICollection',
  'IEnumerable',
  'IReadOnlyList',
  'IReadOnlyCollection',
  'HashSet',
  'ISet',
  'Collection',
]);
const DICTIONARY_NAMES = new Set([
  'Dictionary',
  'IDictionary',
  'IReadOnlyDictionary',
  'SortedDictionary',
]);
const TEXT_TYPES = new Set([
  'string',
  'char',
  'guid',
  'datetime',
  'datetimeoffset',
  'dateonly',
  'timeonly',
  'timespan',
  'uri',
]);
const NUMBER_TYPES = new Set([
  'int',
  'int32',
  'long',
  'int64',
  'short',
  'int16',
  'byte',
  'uint',
  'uint32',
  'ulong',
  'uint64',
  'ushort',
  'uint16',
  'sbyte',
  'float',
  'single',
  'double',
  'decimal',
  'nint',
  'nuint',
]);

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function stringStartAt(source: string, index: number): StringStart | null {
  let cursor = index;
  let dollars = 0;
  let ats = 0;
  while (cursor < source.length && (source[cursor] === '$' || source[cursor] === '@')) {
    if (source[cursor] === '$') dollars += 1;
    else ats += 1;
    cursor += 1;
  }
  if (source[cursor] !== '"') return null;
  let quoteCount = 0;
  while (source[cursor + quoteCount] === '"') quoteCount += 1;
  return {
    quoteIndex: cursor,
    quoteCount,
    verbatim: ats > 0,
    interpolated: dollars > 0,
    raw: quoteCount >= 3,
  };
}

function findStringEnd(source: string, start: StringStart): number {
  const quoteEnd = start.quoteIndex + start.quoteCount;
  if (start.raw) {
    let cursor = quoteEnd;
    while (cursor < source.length) {
      if (source[cursor] === '"') {
        let run = 0;
        while (source[cursor + run] === '"') run += 1;
        if (run >= start.quoteCount) return cursor + run;
        cursor += run;
        continue;
      }
      cursor += 1;
    }
    return source.length;
  }
  if (start.verbatim) {
    let cursor = quoteEnd;
    while (cursor < source.length) {
      if (source[cursor] === '"') {
        if (source[cursor + 1] === '"') {
          cursor += 2;
          continue;
        }
        return cursor + 1;
      }
      cursor += 1;
    }
    return source.length;
  }
  let cursor = quoteEnd;
  while (cursor < source.length) {
    const ch = source[cursor];
    if (ch === '\\') {
      cursor += 2;
      continue;
    }
    if (ch === '"') return cursor + 1;
    if (ch === '\n' || ch === '\r') return cursor;
    cursor += 1;
  }
  return source.length;
}

function findCharEnd(source: string, start: number): number {
  let cursor = start + 1;
  while (cursor < source.length) {
    const ch = source[cursor];
    if (ch === '\\') {
      cursor += 2;
      continue;
    }
    if (ch === "'") return cursor + 1;
    if (ch === '\n' || ch === '\r') return cursor;
    cursor += 1;
  }
  return source.length;
}

function maskSource(source: string, maskStrings: boolean): string {
  const out: string[] = [];
  const pushMasked = (segment: string) => {
    for (let index = 0; index < segment.length; index += 1) {
      const ch = segment[index] ?? '';
      out.push(ch === '\n' || ch === '\r' ? ch : ' ');
    }
  };
  let i = 0;
  while (i < source.length) {
    const ch = source[i] ?? '';
    const next = source[i + 1] ?? '';
    if (ch === '/' && next === '/') {
      let j = i;
      while (j < source.length && source[j] !== '\n' && source[j] !== '\r') j += 1;
      pushMasked(source.slice(i, j));
      i = j;
      continue;
    }
    if (ch === '/' && next === '*') {
      let j = i + 2;
      while (j < source.length && !(source[j] === '*' && source[j + 1] === '/')) j += 1;
      if (j < source.length) j += 2;
      pushMasked(source.slice(i, j));
      i = j;
      continue;
    }
    const stringStart = stringStartAt(source, i);
    if (stringStart) {
      const end = findStringEnd(source, stringStart);
      const segment = source.slice(i, end);
      if (maskStrings) pushMasked(segment);
      else out.push(segment);
      i = end;
      continue;
    }
    if (ch === "'") {
      const end = findCharEnd(source, i);
      const segment = source.slice(i, end);
      if (maskStrings) pushMasked(segment);
      else out.push(segment);
      i = end;
      continue;
    }
    out.push(ch);
    i += 1;
  }
  return out.join('');
}

/** Sustituye comentarios por espacios conservando saltos de línea; los strings se respetan. */
export function stripCSharpComments(source: string): string {
  return maskSource(source, false);
}

/** Sustituye comentarios y literales de texto/carácter por espacios (misma longitud). */
export function maskCSharpCode(source: string): string {
  return maskSource(source, true);
}

function isIdentifierStart(ch: string): boolean {
  return ch === '_' || /[\p{L}]/u.test(ch);
}

function isIdentifierPart(ch: string): boolean {
  return ch === '_' || /[\p{L}\p{N}]/u.test(ch);
}

function tokenize(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < code.length) {
    const ch = code[i] ?? '';
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '@' && isIdentifierStart(code[i + 1] ?? '')) {
      const start = i;
      i += 2;
      while (i < code.length && isIdentifierPart(code[i] ?? '')) i += 1;
      tokens.push({ text: code.slice(start, i), index: start, end: i, kind: 'id' });
      continue;
    }
    if (isIdentifierStart(ch)) {
      const start = i;
      i += 1;
      while (i < code.length && isIdentifierPart(code[i] ?? '')) i += 1;
      tokens.push({ text: code.slice(start, i), index: start, end: i, kind: 'id' });
      continue;
    }
    if (/[0-9]/.test(ch)) {
      const start = i;
      i += 1;
      while (i < code.length && /[0-9A-Za-z_.]/.test(code[i] ?? '')) i += 1;
      tokens.push({ text: code.slice(start, i), index: start, end: i, kind: 'number' });
      continue;
    }
    if (ch === '=' && code[i + 1] === '>') {
      tokens.push({ text: '=>', index: i, end: i + 2, kind: 'symbol' });
      i += 2;
      continue;
    }
    if (ch === ':' && code[i + 1] === ':') {
      tokens.push({ text: '::', index: i, end: i + 2, kind: 'symbol' });
      i += 2;
      continue;
    }
    tokens.push({ text: ch, index: i, end: i + 1, kind: 'symbol' });
    i += 1;
  }
  return tokens;
}

function cleanIdentifier(text: string): string {
  return text.startsWith('@') ? text.slice(1) : text;
}

function findMatching(
  tokens: Token[],
  openIndex: number,
  openChar: string,
  closeChar: string,
  limit = tokens.length,
): number {
  let depth = 0;
  for (let i = openIndex; i < limit; i += 1) {
    const text = tokens[i]?.text;
    if (text === openChar) depth += 1;
    else if (text === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function skipAngles(tokens: Token[], openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const text = tokens[i]?.text;
    if (text === '<') depth += 1;
    else if (text === '>') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return tokens.length;
}

function skipToSemicolonToken(tokens: Token[], start: number, end: number): number {
  let braces = 0;
  let parens = 0;
  let brackets = 0;
  for (let i = start; i < end; i += 1) {
    const text = tokens[i]?.text;
    if (text === '{') braces += 1;
    else if (text === '}') {
      if (braces > 0) braces -= 1;
    } else if (text === '(') parens += 1;
    else if (text === ')') {
      if (parens > 0) parens -= 1;
    } else if (text === '[') brackets += 1;
    else if (text === ']') {
      if (brackets > 0) brackets -= 1;
    } else if (text === ';' && braces === 0 && parens === 0 && brackets === 0) {
      return i + 1;
    }
  }
  return end;
}

function skipMemberDeclaration(tokens: Token[], start: number, end: number): number {
  let braces = 0;
  let parens = 0;
  let brackets = 0;
  for (let i = start; i < end; i += 1) {
    const text = tokens[i]?.text;
    if (text === '{') {
      if (braces === 0 && parens === 0 && brackets === 0) {
        const close = findMatching(tokens, i, '{', '}', end);
        return close === -1 || close >= end ? end : close + 1;
      }
      braces += 1;
    } else if (text === '}') {
      if (braces > 0) braces -= 1;
    } else if (text === '(') parens += 1;
    else if (text === ')') {
      if (parens > 0) parens -= 1;
    } else if (text === '[') brackets += 1;
    else if (text === ']') {
      if (brackets > 0) brackets -= 1;
    } else if (text === ';' && braces === 0 && parens === 0 && brackets === 0) {
      return i + 1;
    }
  }
  return end;
}

function normalizeTypeText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*(::|\.)\s*/g, '$1')
    .replace(/\s*<\s*/g, '<')
    .replace(/\s*>\s*/g, '>')
    .replace(/\s*\[\s*/g, '[')
    .replace(/\s*\]\s*/g, ']')
    .replace(/\s*,\s*/g, ',')
    .replace(/\s*\?\s*/g, '?')
    .replace(/\s*\(\s*/g, '(')
    .replace(/\s*\)\s*/g, ')');
}

function splitTopLevelText(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let parens = 0;
  let brackets = 0;
  let braces = 0;
  let i = 0;
  while (i < input.length) {
    const ch = input[i] ?? '';
    if (ch === '"' || (ch === '@' && input[i + 1] === '"')) {
      const info = stringStartAt(input, i);
      if (info) {
        i = findStringEnd(input, info);
        continue;
      }
    }
    if (ch === "'") {
      i = findCharEnd(input, i);
      continue;
    }
    if (ch === '(') parens += 1;
    else if (ch === ')') {
      if (parens > 0) parens -= 1;
    } else if (ch === '[') brackets += 1;
    else if (ch === ']') {
      if (brackets > 0) brackets -= 1;
    } else if (ch === '{') braces += 1;
    else if (ch === '}') {
      if (braces > 0) braces -= 1;
    } else if (ch === delimiter && parens === 0 && brackets === 0 && braces === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
    i += 1;
  }
  parts.push(input.slice(start));
  return parts;
}

function decodeCSharpString(raw: string, verbatim: boolean): string {
  if (verbatim) return raw.replace(/""/g, '"');
  return raw.replace(/\\(u[0-9a-fA-F]{4}|['"\\0abfnrtv])/g, (_match, code: string) => {
    if (code.startsWith('u')) return String.fromCharCode(Number.parseInt(code.slice(1), 16));
    switch (code) {
      case '0':
        return '\0';
      case 'a':
        return '\x07';
      case 'b':
        return '\b';
      case 'f':
        return '\f';
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case 'v':
        return '\v';
      default:
        return code;
    }
  });
}

function firstStringLiteral(args: string): string | null {
  let i = 0;
  while (i < args.length) {
    const ch = args[i] ?? '';
    if (ch === '@' && args[i + 1] === '"') {
      let cursor = i + 2;
      let raw = '';
      while (cursor < args.length) {
        if (args[cursor] === '"') {
          if (args[cursor + 1] === '"') {
            raw += '""';
            cursor += 2;
            continue;
          }
          return decodeCSharpString(raw, true);
        }
        raw += args[cursor] ?? '';
        cursor += 1;
      }
      return decodeCSharpString(raw, true);
    }
    if (ch === '"') {
      let cursor = i + 1;
      let raw = '';
      while (cursor < args.length) {
        const c = args[cursor] ?? '';
        if (c === '\\') {
          raw += c + (args[cursor + 1] ?? '');
          cursor += 2;
          continue;
        }
        if (c === '"') return decodeCSharpString(raw, false);
        raw += c;
        cursor += 1;
      }
      return decodeCSharpString(raw, false);
    }
    if (ch === "'") {
      i = findCharEnd(args, i);
      continue;
    }
    i += 1;
  }
  return null;
}

interface ParsedAttribute {
  name: string;
  simpleName: string;
  args: string;
}

function parseAttributeGroup(content: string): ParsedAttribute[] {
  const parsed: ParsedAttribute[] = [];
  for (const rawItem of splitTopLevelText(content, ',')) {
    let item = rawItem.trim();
    if (item === '') continue;
    const target = /^([A-Za-z_]\w*)\s*:(?!:)\s*/.exec(item);
    if (target) item = item.slice(target[0].length).trim();
    const nameMatch = /^([A-Za-z_]\w*(?:\s*(?:\.|::)\s*[A-Za-z_]\w*)*)\s*/.exec(item);
    if (!nameMatch) continue;
    const name = (nameMatch[1] ?? '').replace(/\s+/g, '');
    const simpleName = name.split(/::|\./).pop() ?? name;
    const rest = item.slice(nameMatch[0].length).trim();
    let args = '';
    if (rest.startsWith('(')) {
      let depth = 0;
      for (let i = 0; i < rest.length; i += 1) {
        const ch = rest[i] ?? '';
        if (ch === '(') depth += 1;
        else if (ch === ')') {
          depth -= 1;
          if (depth === 0) {
            args = rest.slice(1, i);
            break;
          }
        }
      }
    }
    parsed.push({ name, simpleName, args });
  }
  return parsed;
}

function attributeMatches(attribute: ParsedAttribute, expected: string): boolean {
  return attribute.simpleName === expected || attribute.simpleName === `${expected}Attribute`;
}

function parseAttributeEffects(groups: string[]): { explicitName: string | null; ignored: boolean } {
  let explicitName: string | null = null;
  let ignored = false;
  for (const group of groups) {
    for (const attribute of parseAttributeGroup(group)) {
      if (attributeMatches(attribute, 'JsonIgnore')) ignored = true;
      if (explicitName !== null) continue;
      if (attributeMatches(attribute, 'JsonPropertyName') || attributeMatches(attribute, 'JsonProperty')) {
        const literal = firstStringLiteral(attribute.args);
        if (literal !== null) explicitName = literal;
      }
    }
  }
  return { explicitName, ignored };
}

function hasFromBodyAttribute(groups: string[]): boolean {
  for (const group of groups) {
    for (const attribute of parseAttributeGroup(group)) {
      if (attributeMatches(attribute, 'FromBody')) return true;
    }
  }
  return false;
}

function isUpperChar(ch: string): boolean {
  return /\p{Lu}/u.test(ch);
}

function camelCaseName(name: string): string {
  const chars = Array.from(name);
  if (chars.length === 0 || !isUpperChar(chars[0] ?? '')) return name;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i] ?? '';
    if (i === 1 && !isUpperChar(ch)) break;
    const hasNext = i + 1 < chars.length;
    if (i > 0 && hasNext && !isUpperChar(chars[i + 1] ?? '')) break;
    chars[i] = ch.toLowerCase();
  }
  return chars.join('');
}

function makeProperty(input: {
  declaredName: string;
  typeText: string;
  modifiers?: Set<string>;
  visibility?: 'public' | 'other';
  isStatic?: boolean;
  hasGetter: boolean;
  hasSetter: boolean;
  isIndexer: boolean;
  attributes: string[];
  order: number;
}): CSharpDtoProperty {
  const effect = parseAttributeEffects(input.attributes);
  const visibility =
    input.visibility ?? (input.modifiers?.has('public') === true ? 'public' : 'other');
  const isStatic = input.isStatic ?? input.modifiers?.has('static') === true;
  const explicitName = effect.explicitName;
  const jsonName = explicitName ?? camelCaseName(input.declaredName);
  return {
    declaredName: input.declaredName,
    typeText: input.typeText,
    visibility,
    isStatic,
    hasGetter: input.hasGetter,
    hasSetter: input.hasSetter,
    isFieldOrEventOrIndexer: input.isIndexer,
    explicitName,
    jsonName,
    ignored: effect.ignored,
    isSerializable:
      visibility === 'public' &&
      !isStatic &&
      input.hasGetter &&
      input.hasSetter &&
      !input.isIndexer &&
      !effect.ignored,
    order: input.order,
  };
}

function splitTokenRanges(
  tokens: Token[],
  start: number,
  end: number,
  delimiter: string,
): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  let rangeStart = start;
  let angle = 0;
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  for (let i = start; i < end; i += 1) {
    const text = tokens[i]?.text;
    if (text === '<') angle += 1;
    else if (text === '>') {
      if (angle > 0) angle -= 1;
    } else if (text === '(') paren += 1;
    else if (text === ')') {
      if (paren > 0) paren -= 1;
    } else if (text === '[') bracket += 1;
    else if (text === ']') {
      if (bracket > 0) bracket -= 1;
    } else if (text === '{') brace += 1;
    else if (text === '}') {
      if (brace > 0) brace -= 1;
    } else if (text === delimiter && angle === 0 && paren === 0 && bracket === 0 && brace === 0) {
      ranges.push([rangeStart, i]);
      rangeStart = i + 1;
    }
  }
  ranges.push([rangeStart, end]);
  return ranges;
}

function parseParameterSlice(
  tokens: Token[],
  commentFree: string,
  start: number,
  end: number,
): ParsedParameter {
  const attributes: string[] = [];
  let i = start;
  while (i < end) {
    const token = tokens[i];
    if (!token) break;
    if (token.text === '[') {
      const close = findMatching(tokens, i, '[', ']', end);
      if (close === -1 || close >= end) break;
      const closing = tokens[close];
      if (closing) attributes.push(commentFree.slice(token.end, closing.index));
      i = close + 1;
      continue;
    }
    if (PARAMETER_MODIFIERS.has(token.text)) {
      i += 1;
      continue;
    }
    break;
  }

  let limit = end;
  let angle = 0;
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  for (let j = i; j < end; j += 1) {
    const text = tokens[j]?.text;
    if (text === '<') angle += 1;
    else if (text === '>') {
      if (angle > 0) angle -= 1;
    } else if (text === '(') paren += 1;
    else if (text === ')') {
      if (paren > 0) paren -= 1;
    } else if (text === '[') bracket += 1;
    else if (text === ']') {
      if (bracket > 0) bracket -= 1;
    } else if (text === '{') brace += 1;
    else if (text === '}') {
      if (brace > 0) brace -= 1;
    } else if (text === '=' && angle === 0 && paren === 0 && bracket === 0 && brace === 0) {
      limit = j;
      break;
    }
  }

  let nameIndex = -1;
  for (let j = i; j < limit; j += 1) {
    if (tokens[j]?.kind === 'id') nameIndex = j;
  }
  const first = tokens[i];
  if (!first || i >= limit) {
    return { hasFromBody: hasFromBodyAttribute(attributes), typeText: '', declaredName: '', attributes };
  }
  let typeText: string;
  let declaredName = '';
  if (nameIndex > i) {
    const nameToken = tokens[nameIndex];
    if (nameToken) {
      typeText = normalizeTypeText(commentFree.slice(first.index, nameToken.index));
      declaredName = cleanIdentifier(nameToken.text);
    } else {
      typeText = normalizeTypeText(commentFree.slice(first.index, tokens[limit - 1]?.end ?? first.end));
    }
  } else {
    const last = tokens[limit - 1];
    typeText = normalizeTypeText(commentFree.slice(first.index, last?.end ?? first.end));
  }
  return {
    hasFromBody: hasFromBodyAttribute(attributes),
    typeText,
    declaredName,
    attributes,
  };
}

function parameterProperties(
  tokens: Token[],
  commentFree: string,
  openIndex: number,
  closeIndex: number,
): CSharpDtoProperty[] {
  const result: CSharpDtoProperty[] = [];
  for (const [start, end] of splitTokenRanges(tokens, openIndex + 1, closeIndex, ',')) {
    if (start >= end) continue;
    const parsed = parseParameterSlice(tokens, commentFree, start, end);
    if (parsed.declaredName === '' || parsed.typeText === '') continue;
    result.push(
      makeProperty({
        declaredName: parsed.declaredName,
        typeText: parsed.typeText,
        visibility: 'public',
        isStatic: false,
        hasGetter: true,
        hasSetter: true,
        isIndexer: false,
        attributes: parsed.attributes,
        order: result.length,
      }),
    );
  }
  return result;
}

/**
 * Detecta el parámetro `[FromBody]` en una firma de acción y devuelve su tipo.
 * `null` significa que no hay atributo `FromBody`; `''` que existe pero no se pudo leer el tipo.
 */
export function findFromBodyParameterType(signature: string): string | null {
  const code = maskCSharpCode(signature);
  const commentFree = stripCSharpComments(signature);
  const tokens = tokenize(code);
  let i = 0;
  while (i < tokens.length && tokens[i]?.text === '[') {
    const close = findMatching(tokens, i, '[', ']');
    if (close === -1) break;
    i = close + 1;
  }
  while (i < tokens.length && tokens[i]?.text !== '(') i += 1;
  if (i >= tokens.length) return null;
  const close = findMatching(tokens, i, '(', ')');
  if (close === -1) return null;
  let found = false;
  let typeText = '';
  for (const [start, end] of splitTokenRanges(tokens, i + 1, close, ',')) {
    if (start >= end) continue;
    const parsed = parseParameterSlice(tokens, commentFree, start, end);
    if (parsed.hasFromBody && !found) {
      found = true;
      typeText = parsed.typeText;
    }
  }
  return found ? typeText : null;
}

/** Devuelve el namespace C# que contiene la posición indicada (archivo con llaves o file-scoped). */
export function namespaceAt(source: string, index: number): string {
  const code = maskCSharpCode(source);
  const tokens = tokenize(code);
  let result = '';
  const scanRange = (start: number, end: number, namespaceParts: string[]): string | null => {
    let i = start;
    while (i < end) {
      const token = tokens[i];
      if (!token) break;
      if (token.text === '[') {
        const close = findMatching(tokens, i, '[', ']', end);
        if (close === -1 || close >= end) return null;
        i = close + 1;
        continue;
      }
      if (token.text !== 'namespace') {
        i += 1;
        continue;
      }
      const parts: string[] = [];
      let j = i + 1;
      while (j < end) {
        const current = tokens[j];
        if (!current || current.text === ';' || current.text === '{') break;
        if (current.kind === 'id') parts.push(cleanIdentifier(current.text));
        j += 1;
      }
      const inner = [...namespaceParts, ...parts];
      const delimiter = tokens[j];
      if (delimiter?.text === ';') {
        if (index >= token.index) {
          const nested = scanRange(j + 1, end, inner);
          return nested ?? inner.join('.');
        }
        return null;
      }
      if (delimiter?.text === '{') {
        const close = findMatching(tokens, j, '{', '}', end);
        const closeIndex = close === -1 || close >= end ? end : close;
        const closePos = tokens[closeIndex]?.index ?? source.length;
        if (index > delimiter.index && index < closePos) {
          result = inner.join('.');
          const nested = scanRange(j + 1, closeIndex, inner);
          return nested ?? result;
        }
        i = closeIndex + 1;
        continue;
      }
      i = j + 1;
    }
    return null;
  };
  result = scanRange(0, tokens.length, []) ?? result;
  return result;
}

function parseHeader(
  tokens: Token[],
  sourceText: string,
  start: number,
  end: number,
): { declaredName: string; typeText: string; isIndexer: boolean } | null {
  let angle = 0;
  let bracket = 0;
  let nameIndex = -1;
  let hasThis = false;
  for (let i = start; i < end; i += 1) {
    const token = tokens[i];
    if (!token) continue;
    if (token.text === '<') angle += 1;
    else if (token.text === '>') {
      if (angle > 0) angle -= 1;
    } else if (token.text === '[') bracket += 1;
    else if (token.text === ']') {
      if (bracket > 0) bracket -= 1;
    } else if (angle === 0 && bracket === 0 && token.kind === 'id') {
      nameIndex = i;
      if (token.text === 'this') hasThis = true;
    }
  }
  if (nameIndex <= start) return null;
  const first = tokens[start];
  const nameToken = tokens[nameIndex];
  if (!first || !nameToken) return null;
  const typeText = normalizeTypeText(sourceText.slice(first.index, nameToken.index));
  if (typeText === '') return null;
  const declaredName = cleanIdentifier(nameToken.text);
  return { declaredName, typeText, isIndexer: hasThis || declaredName === 'this' };
}

function readAccessorFlags(
  tokens: Token[],
  start: number,
  end: number,
): { hasGetter: boolean; hasSetter: boolean } {
  let hasGetter = false;
  let hasSetter = false;
  let depth = 0;
  for (let i = start; i < end; i += 1) {
    const text = tokens[i]?.text;
    if (text === '{') depth += 1;
    else if (text === '}') {
      if (depth > 0) depth -= 1;
    } else if (depth === 0) {
      if (text === 'get') hasGetter = true;
      else if (text === 'set' || text === 'init') hasSetter = true;
    }
  }
  return { hasGetter, hasSetter };
}

function parseFile(
  file: CSharpSourceFile,
  declarations: CSharpDtoDecl[],
  enums: CSharpEnumDecl[],
): void {
  const commentFree = stripCSharpComments(file.content);
  const code = maskCSharpCode(file.content);
  const tokens = tokenize(code);

  const parseTypeDeclaration = (
    keywordIndex: number,
    modifiers: Set<string>,
    namespaceParts: string[],
    containerTypes: string[],
  ): number => {
    const skipFromBrace = (braceIndex: number): number => {
      const close = findMatching(tokens, braceIndex, '{', '}');
      return close === -1 ? tokens.length : close + 1;
    };

    const keyword = tokens[keywordIndex]?.text ?? '';
    let j = keywordIndex;
    let kind: CSharpDtoKind;
    if (keyword === 'record') {
      const next = tokens[j + 1]?.text;
      if (next === 'class') {
        kind = 'record class';
        j += 2;
      } else if (next === 'struct') {
        kind = 'record struct';
        j += 2;
      } else {
        kind = 'record';
        j += 1;
      }
    } else if (keyword === 'class' || keyword === 'struct' || keyword === 'interface') {
      kind = keyword;
      j += 1;
    } else {
      // `enum`
      kind = 'class';
      j += 1;
    }

    const nameToken = tokens[j];
    if (nameToken?.kind !== 'id') {
      const nextBrace = tokens.findIndex((token, index) => index > keywordIndex && token.text === '{');
      const nextSemicolon = tokens.findIndex(
        (token, index) => index > keywordIndex && token.text === ';',
      );
      return nextBrace !== -1 && (nextSemicolon === -1 || nextBrace < nextSemicolon)
        ? skipFromBrace(nextBrace)
        : nextSemicolon !== -1
          ? nextSemicolon + 1
          : tokens.length;
    }
    const name = cleanIdentifier(nameToken.text);
    j += 1;

    let openGeneric = false;
    if (tokens[j]?.text === '<') {
      openGeneric = true;
      j = skipAngles(tokens, j);
    }

    let positionalParameters: CSharpDtoProperty[] = [];
    if (tokens[j]?.text === '(') {
      const close = findMatching(tokens, j, '(', ')');
      if (close !== -1) {
        if (kind === 'record' || kind === 'record class' || kind === 'record struct') {
          positionalParameters = parameterProperties(tokens, commentFree, j, close);
        }
        j = close + 1;
      } else {
        j = tokens.length;
      }
    }

    let baseType: string | null = null;
    let bodyOpen = -1;
    let semicolonIndex = -1;
    let inWhere = false;
    while (j < tokens.length) {
      const token = tokens[j];
      if (!token) break;
      const text = token.text;
      if (text === '{') {
        bodyOpen = j;
        break;
      }
      if (text === ';') {
        semicolonIndex = j;
        break;
      }
      if (text === 'where') {
        inWhere = true;
        j += 1;
        continue;
      }
      if (text === ':' && !inWhere && baseType === null) {
        let k = j + 1;
        let angleDepth = 0;
        while (k < tokens.length) {
          const current = tokens[k];
          if (!current) break;
          const currentText = current.text;
          if (
            angleDepth === 0 &&
            (currentText === '{' ||
              currentText === ';' ||
              currentText === 'where' ||
              currentText === '(')
          ) {
            break;
          }
          if (angleDepth === 0 && currentText === ',') break;
          if (currentText === '<') angleDepth += 1;
          else if (currentText === '>') {
            if (angleDepth > 0) angleDepth -= 1;
          }
          k += 1;
        }
        const firstBase = tokens[j + 1];
        const lastBase = tokens[k - 1];
        if (firstBase && lastBase && j + 1 <= k - 1) {
          baseType = normalizeTypeText(commentFree.slice(firstBase.index, lastBase.end));
        }
        let m = k;
        let depth = 0;
        while (m < tokens.length) {
          const current = tokens[m];
          if (!current) break;
          const currentText = current.text;
          if (depth === 0 && (currentText === '{' || currentText === ';' || currentText === 'where')) {
            break;
          }
          if (currentText === '<') depth += 1;
          else if (currentText === '>') {
            if (depth > 0) depth -= 1;
          }
          m += 1;
        }
        j = m;
        continue;
      }
      j += 1;
    }

    const ns = namespaceParts.join('.');
    const fullName = [...namespaceParts, ...containerTypes, name].filter((part) => part !== '').join('.');
    if (kind === 'class' && keyword === 'enum') {
      enums.push({ name, fullName });
      if (bodyOpen !== -1) return skipFromBrace(bodyOpen);
      return semicolonIndex !== -1 ? semicolonIndex + 1 : j;
    }

    const decl: CSharpDtoDecl = {
      name,
      fullName,
      kind,
      namespace: ns,
      file: file.relativePath,
      partial: modifiers.has('partial'),
      abstract: modifiers.has('abstract'),
      openGeneric,
      baseType,
      positionalParameters,
      properties: [],
    };
    declarations.push(decl);

    if (bodyOpen !== -1) {
      const close = findMatching(tokens, bodyOpen, '{', '}');
      const closeIndex = close === -1 ? tokens.length : close;
      if (kind !== 'interface') {
        parseTypeMembers(bodyOpen + 1, closeIndex, decl, namespaceParts, [...containerTypes, name]);
      }
      return close === -1 ? tokens.length : close + 1;
    }
    return semicolonIndex !== -1 ? semicolonIndex + 1 : j;
  };

  const parseTypeMembers = (
    memberStart: number,
    memberEnd: number,
    decl: CSharpDtoDecl,
    namespaceParts: string[],
    containerTypes: string[],
  ): void => {
    let i = memberStart;
    let pendingAttrs: string[] = [];
    let pendingModifiers = new Set<string>();
    let nextOrder = decl.positionalParameters.length;
    while (i < memberEnd) {
      const token = tokens[i];
      if (!token) break;
      const text = token.text;
      if (text === ';') {
        i += 1;
        pendingAttrs = [];
        pendingModifiers = new Set();
        continue;
      }
      if (text === '[') {
        const close = findMatching(tokens, i, '[', ']', memberEnd);
        if (close === -1 || close >= memberEnd) {
          i += 1;
          continue;
        }
        const closing = tokens[close];
        if (closing) pendingAttrs.push(commentFree.slice(token.end, closing.index));
        i = close + 1;
        continue;
      }
      if (MODIFIER_WORDS.has(text)) {
        pendingModifiers.add(text);
        i += 1;
        continue;
      }
      if (text === 'record' || TYPE_KEYWORDS.has(text)) {
        i = parseTypeDeclaration(i, pendingModifiers, namespaceParts, containerTypes);
        pendingAttrs = [];
        pendingModifiers = new Set();
        continue;
      }
      if (text === 'event' || text === 'delegate') {
        i = skipMemberDeclaration(tokens, i, memberEnd);
        pendingAttrs = [];
        pendingModifiers = new Set();
        continue;
      }

      const result = parseMember(
        i,
        memberEnd,
        pendingAttrs,
        pendingModifiers,
        nextOrder,
      );
      if (result.property) {
        decl.properties.push(result.property);
        nextOrder += 1;
      }
      i = result.next > i ? result.next : i + 1;
      pendingAttrs = [];
      pendingModifiers = new Set();
    }
  };

  const parseMember = (
    start: number,
    end: number,
    attributes: string[],
    modifiers: Set<string>,
    order: number,
  ): { next: number; property: CSharpDtoProperty | null } => {
    let angleDepth = 0;
    let bracketDepth = 0;
    for (let j = start; j < end; j += 1) {
      const token = tokens[j];
      if (!token) break;
      const text = token.text;
      if (text === '<') {
        angleDepth += 1;
        continue;
      }
      if (text === '>') {
        if (angleDepth > 0) angleDepth -= 1;
        continue;
      }
      if (text === '[') {
        bracketDepth += 1;
        continue;
      }
      if (text === ']') {
        if (bracketDepth > 0) bracketDepth -= 1;
        continue;
      }
      if (angleDepth > 0 || bracketDepth > 0) continue;

      if (text === '(') {
        const close = findMatching(tokens, j, '(', ')', end);
        let k = close === -1 || close >= end ? end : close + 1;
        while (k < end) {
          const next = tokens[k]?.text;
          if (next === '{') {
            const closeBrace = findMatching(tokens, k, '{', '}', end);
            return {
              next: closeBrace === -1 || closeBrace >= end ? end : closeBrace + 1,
              property: null,
            };
          }
          if (next === '=>') {
            return { next: skipToSemicolonToken(tokens, k + 1, end), property: null };
          }
          if (next === ';') return { next: k + 1, property: null };
          k += 1;
        }
        return { next: end, property: null };
      }

      if (text === '{') {
        const close = findMatching(tokens, j, '{', '}', end);
        const closeIndex = close === -1 || close >= end ? end : close;
        const header = parseHeader(tokens, commentFree, start, j);
        const accessors = readAccessorFlags(tokens, j + 1, closeIndex);
        let property: CSharpDtoProperty | null = null;
        if (header) {
          property = makeProperty({
            declaredName: header.declaredName,
            typeText: header.typeText,
            modifiers,
            hasGetter: accessors.hasGetter,
            hasSetter: accessors.hasSetter,
            isIndexer: header.isIndexer,
            attributes,
            order,
          });
        }
        let k = closeIndex + 1;
        if (k < end) {
          if (tokens[k]?.text === '=') {
            k = skipToSemicolonToken(tokens, k + 1, end);
          } else if (tokens[k]?.text === ';') {
            k += 1;
          }
        }
        return { next: k, property };
      }

      if (text === '=>') {
        const header = parseHeader(tokens, commentFree, start, j);
        const property = header
          ? makeProperty({
              declaredName: header.declaredName,
              typeText: header.typeText,
              modifiers,
              hasGetter: true,
              hasSetter: false,
              isIndexer: header.isIndexer,
              attributes,
              order,
            })
          : null;
        return { next: skipToSemicolonToken(tokens, j + 1, end), property };
      }

      if (text === '=') {
        return { next: skipToSemicolonToken(tokens, j + 1, end), property: null };
      }

      if (text === ';') {
        return { next: j + 1, property: null };
      }
    }
    return { next: end, property: null };
  };

  const parseNamespaceLevel = (
    start: number,
    end: number,
    namespaceParts: string[],
    containerTypes: string[],
  ): void => {
    let i = start;
    let pendingModifiers = new Set<string>();
    while (i < end) {
      const token = tokens[i];
      if (!token) break;
      const text = token.text;
      if (text === ';') {
        i += 1;
        pendingModifiers = new Set();
        continue;
      }
      if (text === '[') {
        const close = findMatching(tokens, i, '[', ']', end);
        if (close === -1 || close >= end) {
          i += 1;
          continue;
        }
        i = close + 1;
        continue;
      }
      if (text === 'namespace') {
        const parts: string[] = [];
        let j = i + 1;
        while (j < end) {
          const current = tokens[j];
          if (!current || current.text === ';' || current.text === '{') break;
          if (current.kind === 'id') parts.push(cleanIdentifier(current.text));
          j += 1;
        }
        const nextNamespace = [...namespaceParts, ...parts];
        const delimiter = tokens[j];
        if (delimiter?.text === ';') {
          parseNamespaceLevel(j + 1, end, nextNamespace, []);
          return;
        }
        if (delimiter?.text === '{') {
          const close = findMatching(tokens, j, '{', '}', end);
          const closeIndex = close === -1 || close >= end ? end : close;
          parseNamespaceLevel(j + 1, closeIndex, nextNamespace, []);
          i = closeIndex + 1;
          pendingModifiers = new Set();
          continue;
        }
        i = j + 1;
        pendingModifiers = new Set();
        continue;
      }
      if (text === 'using') {
        let j = i;
        while (j < end && tokens[j]?.text !== ';') j += 1;
        i = j + 1;
        pendingModifiers = new Set();
        continue;
      }
      if (MODIFIER_WORDS.has(text)) {
        pendingModifiers.add(text);
        i += 1;
        continue;
      }
      if (text === 'record' || TYPE_KEYWORDS.has(text)) {
        i = parseTypeDeclaration(i, pendingModifiers, namespaceParts, containerTypes);
        pendingModifiers = new Set();
        continue;
      }
      if (text === '{') {
        const close = findMatching(tokens, i, '{', '}', end);
        i = close === -1 || close >= end ? end : close + 1;
        pendingModifiers = new Set();
        continue;
      }
      pendingModifiers = new Set();
      i += 1;
    }
  };

  parseNamespaceLevel(0, tokens.length, [], []);
}

/** Indexa las declaraciones C# de las fuentes dadas en orden determinista de ruta. */
export function createCSharpCatalog(sources: CSharpSourceFile[]): CSharpCatalog {
  const ordered = [...sources].sort((left, right) => compareStrings(left.relativePath, right.relativePath));
  const declarations: CSharpDtoDecl[] = [];
  const enums: CSharpEnumDecl[] = [];
  for (const source of ordered) {
    try {
      parseFile(source, declarations, enums);
    } catch {
      // Un archivo malformado no debe interrumpir el resto del catálogo.
    }
  }
  return { declarations, enums };
}

function sortDeclarations(declarations: CSharpDtoDecl[]): CSharpDtoDecl[] {
  return [...declarations].sort((left, right) => compareStrings(left.file, right.file));
}

function simpleTypeName(typeText: string): string {
  const normalized = typeText.trim().replace(/^global::/, '');
  const parts = normalized.split(/::|\./);
  return (parts[parts.length - 1] ?? '').trim();
}

function parseOuterGeneric(typeText: string): { base: string; args: string } | null {
  const lt = typeText.indexOf('<');
  if (lt === -1 || !typeText.endsWith('>')) return null;
  let depth = 0;
  for (let i = lt; i < typeText.length; i += 1) {
    const ch = typeText[i] ?? '';
    if (ch === '<') depth += 1;
    else if (ch === '>') {
      depth -= 1;
      if (depth === 0 && i !== typeText.length - 1) return null;
    }
  }
  if (depth !== 0) return null;
  return {
    base: typeText.slice(0, lt).trim(),
    args: typeText.slice(lt + 1, -1),
  };
}

function isArrayType(typeText: string): boolean {
  return /\[[\s,]*\](?:\s*\[[\s,]*\])*\s*$/.test(typeText.trim());
}

function isEnumType(catalog: CSharpCatalog, typeText: string): boolean {
  const clean = typeText.trim().replace(/^global::/, '').replace(/::/g, '.');
  if (clean.includes('<') || clean.includes('[')) return false;
  if (clean.includes('.')) {
    return catalog.enums.some(
      (item) => item.fullName === clean || item.fullName.endsWith(`.${clean}`),
    );
  }
  return catalog.enums.some((item) => item.name === clean);
}

function resolveDeclarations(
  catalog: CSharpCatalog,
  typeText: string,
  context: ResolveContext,
  allowAbstract = false,
): CSharpDtoDecl[] | null {
  let type = typeText.trim().replace(/^global::/, '');
  if (type.endsWith('?')) type = type.slice(0, -1).trim();
  if (type === '' || /[<>[\]()]/.test(type)) return null;
  type = type.replace(/::/g, '.');

  const declarations = catalog.declarations;
  let pool: CSharpDtoDecl[];
  let exactMatched = false;
  if (type.includes('.')) {
    const exact = declarations.filter((item) => item.fullName === type);
    if (exact.length > 0) {
      pool = exact;
      exactMatched = true;
    } else {
      const suffix = `.${type}`;
      pool = declarations.filter((item) => item.fullName.endsWith(suffix));
      if (pool.length === 0) return null;
    }
  } else {
    pool = declarations.filter((item) => item.name === type);
    if (pool.length === 0) return null;
  }

  if (!exactMatched) {
    const sameNamespace = pool.filter((item) => item.namespace === context.namespace);
    if (sameNamespace.length > 0) pool = sameNamespace;
    if (new Set(pool.map((item) => item.fullName)).size > 1) {
      const sameFile = pool.filter((item) => item.file === context.file);
      if (sameFile.length > 0) pool = sameFile;
    }
  }

  if (new Set(pool.map((item) => item.fullName)).size !== 1) return null;
  const first = pool[0];
  if (!first) return null;
  if (pool.length > 1 && pool.some((item) => !item.partial)) return null;
  if (
    pool.some(
      (item) =>
        item.kind === 'interface' || item.openGeneric || (!allowAbstract && item.abstract),
    )
  ) {
    return null;
  }
  return sortDeclarations(pool);
}

function collectProperties(catalog: CSharpCatalog, selected: CSharpDtoDecl[]): InternalProperty[] {
  const result: InternalProperty[] = [];
  const seenKeys = new Set<string>();
  const processedTypes = new Set<string>();

  const visit = (declarations: CSharpDtoDecl[], path: Set<string>): void => {
    const sorted = sortDeclarations(declarations);
    const fullName = sorted[0]?.fullName ?? '';
    if (fullName === '' || path.has(fullName) || processedTypes.has(fullName)) return;
    const nextPath = new Set(path);
    nextPath.add(fullName);
    processedTypes.add(fullName);

    for (const decl of sorted) {
      if (decl.baseType === null) continue;
      const baseDecls = resolveDeclarations(
        catalog,
        decl.baseType,
        { namespace: decl.namespace, file: decl.file },
        true,
      );
      if (baseDecls) visit(baseDecls, nextPath);
    }

    for (const decl of sorted) {
      if (decl.kind === 'interface') continue;
      for (const property of [...decl.positionalParameters, ...decl.properties]) {
        if (!property.isSerializable) continue;
        if (seenKeys.has(property.jsonName)) continue;
        seenKeys.add(property.jsonName);
        result.push({
          property: { ...property, order: result.length },
          namespace: decl.namespace,
          file: decl.file,
        });
      }
    }
  };

  visit(selected, new Set());
  return result;
}

function buildPropertyValue(
  catalog: CSharpCatalog,
  property: CSharpDtoProperty,
  level: number,
  path: Set<string>,
  context: ResolveContext,
): JsonValue {
  const type = property.typeText.trim();
  if (type === '') return null;
  if (type.endsWith('?')) return null;
  if (isArrayType(type)) return [];

  const generic = parseOuterGeneric(type);
  if (generic) {
    const base = simpleTypeName(generic.base);
    if (base === 'Nullable') return null;
    if (COLLECTION_NAMES.has(base)) return [];
    if (DICTIONARY_NAMES.has(base)) return {};
    return null;
  }

  const simple = simpleTypeName(type);
  const lower = simple.toLowerCase();
  if (TEXT_TYPES.has(lower)) return '';
  if (NUMBER_TYPES.has(lower)) return 0;
  if (lower === 'bool' || lower === 'boolean') return false;
  if (lower === 'object' || lower === 'dynamic') return null;
  if (isEnumType(catalog, type)) return 0;

  const resolved = resolveDeclarations(catalog, type, context);
  if (!resolved) return null;
  const fullName = resolved[0]?.fullName ?? '';
  if (fullName === '' || path.has(fullName)) return null;
  if (level + 1 > CSharpBodyLimits.maxDepth) return null;
  return buildObject(catalog, resolved, level + 1, new Set([...path, fullName]));
}

function buildObject(
  catalog: CSharpCatalog,
  selected: CSharpDtoDecl[],
  level: number,
  path: Set<string>,
): JsonValue {
  const object: Record<string, JsonValue> = {};
  for (const item of collectProperties(catalog, selected)) {
    object[item.property.jsonName] = buildPropertyValue(
      catalog,
      item.property,
      level,
      path,
      { namespace: item.namespace, file: item.file },
    );
  }
  return object;
}

function fallbackBody(): CSharpBodyResult {
  return { mode: 'json', raw: CSharpBodyLimits.fallbackRaw };
}

/** Genera el body JSON para el tipo de un parámetro `[FromBody]`. */
export function buildCSharpBody(
  catalog: CSharpCatalog,
  options: { typeText: string; controllerNamespace: string; controllerFile: string },
): CSharpBodyResult {
  try {
    const original = options.typeText.trim().replace(/^global::/, '');
    let rootType = original;
    if (rootType.endsWith('?')) rootType = rootType.slice(0, -1).trim();
    if (rootType === '') return fallbackBody();

    let value: JsonValue;
    if (isArrayType(rootType)) {
      value = [];
    } else {
      const generic = parseOuterGeneric(rootType);
      if (generic) {
        const base = simpleTypeName(generic.base);
        if (COLLECTION_NAMES.has(base)) value = [];
        else if (DICTIONARY_NAMES.has(base)) value = {};
        else return fallbackBody();
      } else {
        const selected = resolveDeclarations(catalog, rootType, {
          namespace: options.controllerNamespace,
          file: options.controllerFile,
        });
        if (!selected) return fallbackBody();
        const fullName = selected[0]?.fullName ?? '';
        value = buildObject(catalog, selected, 1, new Set(fullName === '' ? [] : [fullName]));
      }
    }

    const raw = JSON.stringify(value, null, CSharpBodyLimits.indent);
    if (typeof raw !== 'string' || raw.length > CSharpBodyLimits.maxChars) return fallbackBody();
    return { mode: 'json', raw };
  } catch {
    return fallbackBody();
  }
}



