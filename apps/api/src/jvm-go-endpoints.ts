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
  joinEndpointPath,
  lineNumberAtText,
  maskLanguageSource,
  parseLanguageLiteral,
  readStringAt,
  splitTopLevelText,
  topLevelFind,
  type LanguageId,
  type LanguageSourceFile,
} from './language-syntax.js';

interface RawModelField {
  name: string;
  typeText: string;
  example?: JsonValue;
  excluded?: boolean;
}

interface ModelDecl {
  name: string;
  file: string;
  kind: 'object' | 'enum';
  fields: RawModelField[];
  enumValues: JsonValue[];
}

interface Annotation {
  name: string;
  args: string;
  index: number;
  end: number;
}

function findAnnotation(code: string, clean: string, nameRegex: RegExp, fromIndex: number): Annotation | null {
  nameRegex.lastIndex = fromIndex;
  const match = nameRegex.exec(code);
  if (!match) return null;
  let cursor = match.index + match[0].length;
  while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
  let args = '';
  let end = match.index + match[0].length;
  if (code[cursor] === '(') {
    const close = matchingDelimiter(code, cursor, '(', ')');
    if (close !== -1) {
      args = clean.slice(cursor + 1, close);
      end = close + 1;
    }
  }
  return { name: match[0].replace(/^@/, ''), args, index: match.index, end };
}

function firstStringIn(args: string): string {
  for (let index = 0; index < args.length; index += 1) {
    const ch = args[index] ?? '';
    if (ch === '"' || ch === "'") {
      const parsed = readStringAt(args, index);
      if (parsed) return parsed.value;
    }
  }
  return '';
}

function annotationPath(args: string): string {
  if (args.trim() === '') return '';
  const named = /\b(?:value|path)\s*=\s*(?:\{\s*)?/.exec(args);
  if (named) {
    const index = named.index + named[0].length;
    const parsed = readStringAt(args, index);
    if (parsed) return parsed.value;
  }
  const direct = args.trim();
  if (direct.startsWith('"') || direct.startsWith("'")) {
    return readStringAt(direct, 0)?.value ?? '';
  }
  return firstStringIn(args);
}

function javaTypeToBody(
  rawType: string,
  file: string,
  resolveNamed: (name: string, file: string) => BodyType,
): BodyType {
  let type = rawType.trim().replace(/\bfinal\s+/g, '').replace(/^@\w+(?:\([^)]*\))?\s*/g, '');
  if (type === '') return UNKNOWN_TYPE;
  if (type.endsWith('?')) return NULL_TYPE;
  if (type.endsWith('[]')) {
    return { kind: 'array', item: javaTypeToBody(type.slice(0, -2), file, resolveNamed) };
  }
  const generic = /^([A-Za-z_][\w.]*)\s*<([\s\S]*)>$/.exec(type);
  if (generic) {
    const base = (generic[1] ?? '').split('.').pop() ?? '';
    const args = splitTopLevelText(generic[2] ?? '');
    switch (base) {
      case 'Optional':
        return NULL_TYPE;
      case 'List':
      case 'ArrayList':
      case 'LinkedList':
      case 'Set':
      case 'HashSet':
      case 'Collection':
      case 'Iterable':
      case 'Array':
        return {
          kind: 'array',
          item: javaTypeToBody(args[0] ?? 'Object', file, resolveNamed),
        };
      case 'Map':
      case 'HashMap':
      case 'LinkedHashMap':
      case 'TreeMap':
      case 'ConcurrentHashMap':
        return MAP_TYPE;
      case 'ResponseEntity':
      case 'Mono':
      case 'Flux':
        return javaTypeToBody(args[0] ?? 'Object', file, resolveNamed);
      default:
        return resolveNamed(base, file);
    }
  }
  const name = type.split('.').pop() ?? type;
  switch (name) {
    case 'String':
    case 'CharSequence':
    case 'Date':
    case 'LocalDate':
    case 'LocalDateTime':
    case 'LocalTime':
    case 'Instant':
    case 'OffsetDateTime':
    case 'ZonedDateTime':
    case 'UUID':
    case 'URL':
    case 'URI':
    case 'BigDecimal':
      return name === 'BigDecimal' ? NUMBER_TYPE : STRING_TYPE;
    case 'int':
    case 'long':
    case 'short':
    case 'byte':
    case 'float':
    case 'double':
    case 'Integer':
    case 'Long':
    case 'Short':
    case 'Byte':
    case 'Float':
    case 'Double':
    case 'BigInteger':
    case 'Number':
      return NUMBER_TYPE;
    case 'boolean':
    case 'Boolean':
      return BOOLEAN_TYPE;
    case 'List':
    case 'Set':
    case 'Collection':
    case 'ArrayList':
      return { kind: 'array' };
    case 'Map':
    case 'HashMap':
      return MAP_TYPE;
    case 'Object':
    case 'JsonNode':
    case 'void':
    case 'Void':
      return UNKNOWN_TYPE;
    default:
      break;
  }
  if (/^[A-Za-z_]\w*$/.test(name)) return resolveNamed(name, file);
  return UNKNOWN_TYPE;
}

function kotlinTypeToBody(
  rawType: string,
  file: string,
  resolveNamed: (name: string, file: string) => BodyType,
): BodyType {
  const type = rawType.trim().replace(/^@\w+(?:\([^)]*\))?\s*/g, '');
  if (type === '') return UNKNOWN_TYPE;
  if (type.endsWith('?')) return NULL_TYPE;
  const generic = /^([A-Za-z_][\w.]*)\s*<([\s\S]*)>$/.exec(type);
  if (generic) {
    const base = (generic[1] ?? '').split('.').pop() ?? '';
    const args = splitTopLevelText(generic[2] ?? '');
    switch (base) {
      case 'List':
      case 'MutableList':
      case 'Set':
      case 'MutableSet':
      case 'Array':
      case 'Collection':
      case 'Iterable':
        return {
          kind: 'array',
          item: kotlinTypeToBody(args[0] ?? 'Any', file, resolveNamed),
        };
      case 'Map':
      case 'MutableMap':
        return MAP_TYPE;
      default:
        return resolveNamed(base, file);
    }
  }
  const name = type.split('.').pop() ?? type;
  switch (name) {
    case 'String':
    case 'CharSequence':
    case 'Char':
    case 'Date':
    case 'LocalDate':
    case 'LocalDateTime':
    case 'Instant':
    case 'UUID':
      return STRING_TYPE;
    case 'Int':
    case 'Long':
    case 'Short':
    case 'Byte':
    case 'Float':
    case 'Double':
    case 'BigDecimal':
    case 'Number':
      return NUMBER_TYPE;
    case 'Boolean':
      return BOOLEAN_TYPE;
    case 'List':
    case 'MutableList':
    case 'Set':
    case 'MutableSet':
    case 'Array':
      return { kind: 'array' };
    case 'Map':
    case 'MutableMap':
      return MAP_TYPE;
    case 'Any':
    case 'Unit':
      return UNKNOWN_TYPE;
    default:
      break;
  }
  if (/^[A-Za-z_]\w*$/.test(name)) return resolveNamed(name, file);
  return UNKNOWN_TYPE;
}

interface JavaClassInfo {
  name: string;
  index: number;
  bodyStart: number;
  bodyEnd: number;
  body: string;
  annotations: Annotation[];
}

function parseAnnotationsBefore(code: string, clean: string, classIndex: number): Annotation[] {
  const regionStart = Math.max(0, classIndex - 2000);
  const annotations: Annotation[] = [];
  const regex = /@([A-Za-z_][\w.]*)/g;
  regex.lastIndex = regionStart;
  for (let match = regex.exec(code); match !== null && match.index < classIndex; match = regex.exec(code)) {
    if (match.index < regionStart) continue;
    let cursor = match.index + match[0].length;
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
    let args = '';
    let end = match.index + match[0].length;
    if (code[cursor] === '(') {
      const close = matchingDelimiter(code, cursor, '(', ')');
      if (close !== -1) {
        args = clean.slice(cursor + 1, close);
        end = close + 1;
      }
    }
    annotations.push({ name: match[1] ?? '', args, index: match.index, end });
  }
  return annotations.filter((annotation) => {
    const between = code.slice(annotation.end, classIndex);
    return !/[;{}]/.test(between);
  });
}

function parseJavaFields(body: string): RawModelField[] {
  const fields: RawModelField[] = [];
  const lines = body.split(/\r?\n/);
  let pendingAnnotations: string[] = [];
  let pendingJsonIgnore = false;
  let pendingName: string | undefined;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line === '') continue;
    if (line.startsWith('@')) {
      if (/^@JsonIgnore\b/.test(line)) pendingJsonIgnore = true;
      const jsonProperty = /^@JsonProperty\s*\(\s*(?:value\s*=\s*)?["']([^"']+)["']/.exec(line);
      if (jsonProperty) pendingName = jsonProperty[1];
      const serializedName = /^@SerializedName\s*\(\s*["']([^"']+)["']/.exec(line);
      if (serializedName) pendingName = serializedName[1];
      pendingAnnotations.push(line);
      continue;
    }
    const match =
      /^(?:(?:private|public|protected)\s+)?(?:static\s+)?(?:final\s+)?(?:transient\s+)?([\w.$<>?,\s\[\]]+?)\s+([A-Za-z_]\w*)\s*(?:=\s*(.+?))?\s*;\s*$/.exec(
        line,
      );
    if (match && !line.includes('(')) {
      const typeText = (match[1] ?? '').trim();
      const name = match[2] ?? '';
      const initializer = (match[3] ?? '').trim();
      const isStatic = /\bstatic\b/.test(line);
      const isTransient = /\btransient\b/.test(line);
      if (!isStatic && !isTransient) {
        let example: JsonValue | undefined;
        if (initializer !== '') {
          example = parseLanguageLiteral(initializer);
        }
        fields.push({
          name: pendingName ?? name,
          typeText,
          ...(example !== undefined ? { example } : {}),
          ...(pendingJsonIgnore ? { excluded: true } : {}),
        });
      }
    }
    pendingAnnotations = [];
    pendingJsonIgnore = false;
    pendingName = undefined;
  }
  return fields;
}

function parseKotlinDataClassParams(params: string): RawModelField[] {
  const fields: RawModelField[] = [];
  for (const rawPart of splitTopLevelText(params)) {
    let part = rawPart.trim();
    if (part === '') continue;
    let rename: string | undefined;
    let excluded = false;
    for (;;) {
      const annotation = /^@([A-Za-z_][\w.]*)\s*(?:\(([^)]*)\))?\s*/.exec(part);
      if (!annotation) break;
      const annotationName = annotation[1] ?? '';
      const args = annotation[2] ?? '';
      if (annotationName.endsWith('JsonIgnore')) excluded = true;
      if (annotationName.endsWith('JsonProperty')) {
        const quoted = /["']([^"']+)["']/.exec(args);
        if (quoted) rename = quoted[1];
      }
      if (annotationName.endsWith('SerializedName')) {
        const quoted = /["']([^"']+)["']/.exec(args);
        if (quoted) rename = quoted[1];
      }
      part = part.slice(annotation[0].length).trim();
    }
    part = part.replace(/^(?:public|private|protected|internal|override|lateinit)\s+/g, '');
    const valMatch = /^(?:val|var)\s+([A-Za-z_]\w*)\s*:\s*([^=]+?)(?:\s*=\s*(.+))?$/.exec(part);
    if (!valMatch) continue;
    const name = valMatch[1] ?? '';
    const typeText = (valMatch[2] ?? '').trim();
    const defaultText = (valMatch[3] ?? '').trim();
    const example = defaultText !== '' ? parseLanguageLiteral(defaultText) : undefined;
    fields.push({
      name: rename ?? name,
      typeText,
      ...(example !== undefined ? { example } : {}),
      ...(excluded ? { excluded: true } : {}),
    });
  }
  return fields;
}

function parseJvmModels(
  file: string,
  clean: string,
  code: string,
  language: 'java' | 'kotlin',
): ModelDecl[] {
  const models: ModelDecl[] = [];
  const classRegex = /\b(?:class|record|interface)\s+([A-Za-z_]\w*)/g;
  for (let match = classRegex.exec(code); match !== null; match = classRegex.exec(code)) {
    const name = match[1] ?? '';
    const afterName = match.index + match[0].length;
    let cursor = afterName;
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
    if (code[cursor] === '<') {
      const close = matchingDelimiter(code, cursor, '<', '>');
      if (close !== -1) cursor = close + 1;
    }
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;

    if (code.slice(match.index, match.index + 6) === 'record' || /\brecord\b/.test(match[0])) {
      if (code[cursor] === '(') {
        const close = matchingDelimiter(code, cursor, '(', ')');
        if (close !== -1) {
          const params = clean.slice(cursor + 1, close);
          const fields: RawModelField[] = [];
          for (const rawPart of splitTopLevelText(params)) {
            let part = rawPart.trim();
            if (part === '') continue;
            let rename: string | undefined;
            for (;;) {
              const annotation = /^@([A-Za-z_][\w.]*)\s*(?:\(([^)]*)\))?\s*/.exec(part);
              if (!annotation) break;
              if ((annotation[1] ?? '').endsWith('JsonProperty')) {
                const quoted = /["']([^"']+)["']/.exec(annotation[2] ?? '');
                if (quoted) rename = quoted[1];
              }
              part = part.slice(annotation[0].length).trim();
            }
            const paramMatch = /^([\w.$<>?,\s\[\]]+?)\s+([A-Za-z_]\w*)$/.exec(part);
            if (paramMatch) {
              fields.push({ name: rename ?? (paramMatch[2] ?? ''), typeText: (paramMatch[1] ?? '').trim() });
            }
          }
          models.push({ name, file, kind: 'object', fields, enumValues: [] });
          continue;
        }
      }
    }

    if (code[cursor] === '(' && language === 'kotlin') {
      const close = matchingDelimiter(code, cursor, '(', ')');
      if (close !== -1) {
        const params = clean.slice(cursor + 1, close);
        const fields = parseKotlinDataClassParams(params);
        if (fields.length > 0) {
          models.push({ name, file, kind: 'object', fields, enumValues: [] });
          continue;
        }
      }
    }

    while (cursor < code.length && code[cursor] !== '{' && code[cursor] !== ';') cursor += 1;
    if (code[cursor] !== '{') continue;
    const bodyEnd = matchingDelimiter(code, cursor, '{', '}');
    if (bodyEnd === -1) continue;
    const body = clean.slice(cursor + 1, bodyEnd);
    if (language === 'java') {
      const fields = parseJavaFields(body);
      if (fields.length > 0) models.push({ name, file, kind: 'object', fields, enumValues: [] });
    } else {
      const fields: RawModelField[] = [];
      const propertyRegex = /(?:^|\n)\s*(?:(?:public|private|protected|internal)\s+)?(?:val|var)\s+([A-Za-z_]\w*)\s*:\s*([^=\n]+?)(?:\s*=\s*([^\n]+))?/g;
      for (let prop = propertyRegex.exec(body); prop !== null; prop = propertyRegex.exec(body)) {
        const example = prop[3] ? parseLanguageLiteral(prop[3].trim()) : undefined;
        fields.push({
          name: prop[1] ?? '',
          typeText: (prop[2] ?? '').trim(),
          ...(example !== undefined ? { example } : {}),
        });
      }
      if (fields.length > 0) models.push({ name, file, kind: 'object', fields, enumValues: [] });
    }
  }

  const enumRegex = /\benum\s+(?:class\s+)?([A-Za-z_]\w*)/g;
  for (let match = enumRegex.exec(code); match !== null; match = enumRegex.exec(code)) {
    let cursor = match.index + match[0].length;
    while (cursor < code.length && code[cursor] !== '{') cursor += 1;
    if (code[cursor] !== '{') continue;
    const close = matchingDelimiter(code, cursor, '{', '}');
    if (close === -1) continue;
    const body = clean.slice(cursor + 1, close);
    const values: JsonValue[] = [];
    for (const rawEntry of splitTopLevelText(body.split(';')[0] ?? '')) {
      const entry = rawEntry.trim();
      if (entry === '' || entry.startsWith('//')) continue;
      const entryMatch = /^([A-Za-z_]\w*)(?:\s*\(([^)]*)\))?/.exec(entry);
      if (!entryMatch) continue;
      const argText = entryMatch[2]?.trim() ?? '';
      const literal = argText !== '' ? parseLanguageLiteral(splitTopLevelText(argText)[0] ?? '') : undefined;
      values.push(literal ?? entryMatch[1] ?? '');
    }
    models.push({ name: match[1] ?? '', file, kind: 'enum', fields: [], enumValues: values });
  }
  return models;
}

function readJavaMethodSignature(
  clean: string,
  code: string,
  start: number,
): { name: string; params: string; end: number } | null {
  let cursor = start;
  for (;;) {
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
    if (code[cursor] !== '@') break;
    const match = /^@[A-Za-z_][\w.]*/.exec(code.slice(cursor));
    if (!match) break;
    cursor += match[0].length;
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
    if (code[cursor] === '(') {
      const close = matchingDelimiter(code, cursor, '(', ')');
      if (close === -1) return null;
      cursor = close + 1;
    }
  }
  const paren = code.indexOf('(', cursor);
  if (paren === -1) return null;
  const between = code.slice(cursor, paren);
  if (between.includes(';') || between.includes('{') || between.includes('}')) return null;
  const nameMatch = /([A-Za-z_]\w*)\s*(?:<[^>]*>)?\s*$/.exec(between);
  if (!nameMatch) return null;
  const close = matchingDelimiter(code, paren, '(', ')');
  if (close === -1) return null;
  return { name: nameMatch[1] ?? '', params: clean.slice(paren + 1, close), end: close + 1 };
}

function paramType(param: string): { typeText: string; hasBodyAnnotation: boolean; hasNonBodyAnnotation: boolean } {
  const hasBodyAnnotation = /@RequestBody\b/.test(param);
  const hasNonBodyAnnotation = /@(?:PathParam|QueryParam|HeaderParam|CookieParam|MatrixParam|FormParam|Context|BeanParam)\b/.test(param);
  let text = param;
  let previous = '';
  while (previous !== text) {
    previous = text;
    text = text.replace(/^@[A-Za-z_][\w.]*\s*(?:\([^)]*\))?\s*/, '').trim();
  }
  text = text.replace(/\b(?:final|val|var|readonly)\b/g, ' ').trim();
  if (text === '') return { typeText: '', hasBodyAnnotation, hasNonBodyAnnotation };
  const colon = topLevelFind(text, ':');
  if (colon !== -1) {
    let type = text.slice(colon + 1).trim();
    const eq = topLevelFind(type, '=');
    if (eq !== -1) type = type.slice(0, eq).trim();
    return { typeText: type, hasBodyAnnotation, hasNonBodyAnnotation };
  }
  const tokens = text.split(/\s+/).filter((token) => token !== '');
  if (tokens.length >= 2) {
    return { typeText: tokens.slice(0, -1).join(' '), hasBodyAnnotation, hasNonBodyAnnotation };
  }
  return { typeText: tokens[0] ?? '', hasBodyAnnotation, hasNonBodyAnnotation };
}

function bodyFromJavaParam(params: string): string | null {
  for (const rawPart of splitTopLevelText(params)) {
    const part = rawPart.trim();
    if (!part) continue;
    if (/@RequestBody\b/.test(part)) return paramType(part).typeText;
  }
  return null;
}

function bodyFromJaxrsParam(params: string): string | null {
  for (const rawPart of splitTopLevelText(params)) {
    const part = rawPart.trim();
    if (!part) continue;
    const parsed = paramType(part);
    if (parsed.hasNonBodyAnnotation) continue;
    if (parsed.typeText !== '') return parsed.typeText;
  }
  return null;
}

export class JvmProject {
  private readonly sources: LanguageSourceFile[];
  private readonly cleanByFile = new Map<string, string>();
  private readonly codeByFile = new Map<string, string>();
  private readonly languageByFile = new Map<string, 'java' | 'kotlin'>();
  private readonly modelsByName = new Map<string, ModelDecl[]>();

  constructor(sources: LanguageSourceFile[]) {
    this.sources = [...sources].sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
    for (const source of this.sources) {
      const language = source.relativePath.endsWith('.kt') || source.relativePath.endsWith('.kts') ? 'kotlin' : 'java';
      this.languageByFile.set(source.relativePath, language);
      const masked = maskLanguageSource(source.content, language);
      this.cleanByFile.set(source.relativePath, masked.clean);
      this.codeByFile.set(source.relativePath, masked.code);
      for (const model of parseJvmModels(source.relativePath, masked.clean, masked.code, language)) {
        const list = this.modelsByName.get(model.name) ?? [];
        list.push(model);
        this.modelsByName.set(model.name, list);
      }
    }
  }

  private findModel(name: string, file: string): ModelDecl | null {
    const sameFile = (this.modelsByName.get(name) ?? []).find((model) => model.file === file);
    if (sameFile) return sameFile;
    const directory = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
    const sameFolder = (this.modelsByName.get(name) ?? []).find(
      (model) => (model.file.includes('/') ? model.file.slice(0, model.file.lastIndexOf('/')) : '') === directory,
    );
    if (sameFolder) return sameFolder;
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
    const language = this.languageByFile.get(model.file) ?? 'java';
    const fields: BodyField[] = [];
    for (const raw of model.fields) {
      const type =
        language === 'kotlin'
          ? kotlinTypeToBody(raw.typeText, model.file, (n, f) => this.resolveNamed(n, f, definitions, building))
          : javaTypeToBody(raw.typeText, model.file, (n, f) => this.resolveNamed(n, f, definitions, building));
      fields.push({
        name: raw.name,
        type,
        ...(raw.example !== undefined ? { example: raw.example } : {}),
        ...(raw.excluded ? { excluded: true } : {}),
      });
    }
    definitions.set(key, { key, kind: 'object', fields });
    building.delete(key);
    return { kind: 'ref', key };
  }

  buildBody(typeText: string, file: string): RequestBody {
    const definitions = new Map<string, BodyDefinition>();
    const language = this.languageByFile.get(file) ?? 'java';
    const root =
      language === 'kotlin'
        ? kotlinTypeToBody(typeText, file, (n, f) => this.resolveNamed(n, f, definitions, new Set()))
        : javaTypeToBody(typeText, file, (n, f) => this.resolveNamed(n, f, definitions, new Set()));
    return bodyFromCatalog({ root, definitions });
  }

  parseFile(file: string): SourceEndpoint[] {
    const clean = this.cleanByFile.get(file) ?? '';
    const code = this.codeByFile.get(file) ?? '';
    const endpoints: SourceEndpoint[] = [];
    const isSpring = /\b(?:RestController|Controller|RequestMapping|GetMapping|PostMapping|PutMapping|PatchMapping|DeleteMapping)\b/.test(
      clean,
    );
    const isJaxrs = /\b(?:javax\.ws\.rs|jakarta\.ws\.rs|@Path)\b/.test(clean);

    const classRegex = /\bclass\s+([A-Za-z_]\w*)/g;
    const classes: JavaClassInfo[] = [];
    for (let match = classRegex.exec(code); match !== null; match = classRegex.exec(code)) {
      let cursor = match.index + match[0].length;
      while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
      if (code[cursor] === '(') {
        const close = matchingDelimiter(code, cursor, '(', ')');
        if (close !== -1) cursor = close + 1;
      }
      while (cursor < code.length && code[cursor] !== '{' && code[cursor] !== ';') cursor += 1;
      if (code[cursor] !== '{') continue;
      const bodyEnd = matchingDelimiter(code, cursor, '{', '}');
      if (bodyEnd === -1) continue;
      classes.push({
        name: match[1] ?? '',
        index: match.index,
        bodyStart: cursor,
        bodyEnd,
        body: clean.slice(cursor + 1, bodyEnd),
        annotations: parseAnnotationsBefore(code, clean, match.index),
      });
    }
    const classAt = (index: number): JavaClassInfo | null => {
      let found: JavaClassInfo | null = null;
      for (const info of classes) {
        if (info.index <= index && index <= info.bodyEnd) found = info;
      }
      return found;
    };

    if (isSpring) {
      const mappingRegex = /@(Get|Post|Put|Patch|Delete)Mapping\b/g;
      for (let match = mappingRegex.exec(code); match !== null; match = mappingRegex.exec(code)) {
        const owner = classAt(match.index);
        if (!owner) continue;
        if (!owner.annotations.some((annotation) => /(?:Rest)?Controller$/.test(annotation.name))) {
          // Un controlador puede anotarse solo con @RequestMapping; se acepta si tiene clase.
        }
        let cursor = match.index + match[0].length;
        while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
        let args = '';
        if (code[cursor] === '(') {
          const close = matchingDelimiter(code, cursor, '(', ')');
          if (close !== -1) {
            args = clean.slice(cursor + 1, close);
            cursor = close + 1;
          }
        }
        const verb = (match[1] ?? 'Get').toUpperCase();
        if (!isHttpMethod(verb)) continue;
        const signature = readJavaMethodSignature(clean, code, cursor);
        if (!signature) continue;
        const baseAnnotation = owner.annotations.find((annotation) => annotation.name.endsWith('RequestMapping'));
        const basePath = baseAnnotation ? annotationPath(baseAnnotation.args) : '';
        const routePath = annotationPath(args);
        let body: SourceEndpoint['body'];
        if (verb !== 'GET' && verb !== 'HEAD') {
          const typeText = bodyFromJavaParam(signature.params);
          if (typeText !== null) {
            body = { mode: 'json', raw: typeText !== '' ? this.buildBody(typeText, file).raw : '{}' };
          }
        }
        endpoints.push({
          file,
          line: lineNumberAtText(code, match.index),
          method: verb,
          path: joinEndpointPath(basePath, routePath),
          name: `${owner.name}.${signature.name}`,
          framework: 'Spring',
          ...(body ? { body } : {}),
        });
      }

      const requestMappingRegex = /@RequestMapping\b/g;
      for (let match = requestMappingRegex.exec(code); match !== null; match = requestMappingRegex.exec(code)) {
        const owner = classAt(match.index);
        if (!owner || match.index < owner.bodyStart) continue;
        let cursor = match.index + match[0].length;
        while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
        let args = '';
        if (code[cursor] === '(') {
          const close = matchingDelimiter(code, cursor, '(', ')');
          if (close !== -1) {
            args = clean.slice(cursor + 1, close);
            cursor = close + 1;
          }
        }
        const methodMatch = /RequestMethod\s*\.\s*(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)/.exec(args);
        if (!methodMatch) continue;
        const verb = methodMatch[1] ?? 'GET';
        if (!isHttpMethod(verb)) continue;
        const signature = readJavaMethodSignature(clean, code, cursor);
        if (!signature) continue;
        const baseAnnotation = owner.annotations.find((annotation) => annotation.name.endsWith('RequestMapping'));
        const basePath = baseAnnotation ? annotationPath(baseAnnotation.args) : '';
        const routePath = annotationPath(args.replace(/method\s*=\s*\{?[^)]*\}/, ''));
        let body: SourceEndpoint['body'];
        if (verb !== 'GET' && verb !== 'HEAD') {
          const typeText = bodyFromJavaParam(signature.params);
          if (typeText !== null) {
            body = { mode: 'json', raw: typeText !== '' ? this.buildBody(typeText, file).raw : '{}' };
          }
        }
        endpoints.push({
          file,
          line: lineNumberAtText(code, match.index),
          method: verb,
          path: joinEndpointPath(basePath, routePath),
          name: `${owner.name}.${signature.name}`,
          framework: 'Spring',
          ...(body ? { body } : {}),
        });
      }
    }

    if (isJaxrs) {
      const methodRegex = /@(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;
      for (let match = methodRegex.exec(code); match !== null; match = methodRegex.exec(code)) {
        const owner = classAt(match.index);
        if (!owner) continue;
        const verb = (match[1] ?? 'GET').toUpperCase();
        if (!isHttpMethod(verb)) continue;
        let cursor = match.index + match[0].length;
        const signature = readJavaMethodSignature(clean, code, cursor);
        if (!signature) continue;
        // @Path puede estar antes o después del verbo HTTP.
        const regionStart = Math.max(owner.bodyStart, match.index - 400);
        const region = clean.slice(regionStart, signature.end + 200);
        const methodPathMatch = /@Path\s*\(([^)]*)\)/.exec(region.slice(0, region.indexOf('(') === -1 ? region.length : region.length));
        const methodPath = methodPathMatch ? annotationPath(methodPathMatch[1] ?? '') : '';
        const classPathAnnotation = owner.annotations.find((annotation) => annotation.name.endsWith('Path'));
        const basePath = classPathAnnotation ? annotationPath(classPathAnnotation.args) : '';
        let body: SourceEndpoint['body'];
        if (verb !== 'GET' && verb !== 'HEAD') {
          const typeText = bodyFromJaxrsParam(signature.params);
          if (typeText !== null) {
            body = { mode: 'json', raw: typeText !== '' ? this.buildBody(typeText, file).raw : '{}' };
          }
        }
        endpoints.push({
          file,
          line: lineNumberAtText(code, match.index),
          method: verb,
          path: joinEndpointPath(basePath, methodPath),
          name: `${owner.name}.${signature.name}`,
          framework: 'JAX-RS',
          ...(body ? { body } : {}),
        });
      }
    }

    return endpoints;
  }
}

/* ------------------------------------------------------------------- Go */

interface GoStruct {
  name: string;
  file: string;
  fields: RawModelField[];
}

interface GoFunction {
  name: string;
  params: string;
  body: string;
  file: string;
}

function goTypeToBody(
  rawType: string,
  file: string,
  resolveNamed: (name: string, file: string) => BodyType,
): BodyType {
  let type = rawType.trim().replace(/^[*&]+/, '');
  if (type === '') return UNKNOWN_TYPE;
  if (type.startsWith('[]')) {
    return { kind: 'array', item: goTypeToBody(type.slice(2), file, resolveNamed) };
  }
  if (type.startsWith('map[')) return MAP_TYPE;
  if (type === 'time.Time') return STRING_TYPE;
  if (type === 'interface{}' || type === 'any' || type === 'json.RawMessage') return UNKNOWN_TYPE;
  const name = type.split('.').pop() ?? type;
  switch (name) {
    case 'string':
      return STRING_TYPE;
    case 'int':
    case 'int8':
    case 'int16':
    case 'int32':
    case 'int64':
    case 'uint':
    case 'uint8':
    case 'uint16':
    case 'uint32':
    case 'uint64':
    case 'float32':
    case 'float64':
    case 'byte':
    case 'rune':
      return NUMBER_TYPE;
    case 'bool':
      return BOOLEAN_TYPE;
    default:
      break;
  }
  if (/^[A-Za-z_]\w*$/.test(name)) return resolveNamed(name, file);
  return UNKNOWN_TYPE;
}

export class GoProject {
  private readonly sources: LanguageSourceFile[];
  private readonly cleanByFile = new Map<string, string>();
  private readonly codeByFile = new Map<string, string>();
  private readonly structsByName = new Map<string, GoStruct[]>();
  private readonly functionsByName = new Map<string, GoFunction[]>();

  constructor(sources: LanguageSourceFile[]) {
    this.sources = [...sources].sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
    for (const source of this.sources) {
      const masked = maskLanguageSource(source.content, 'go');
      this.cleanByFile.set(source.relativePath, masked.clean);
      this.codeByFile.set(source.relativePath, masked.code);
      const structRegex = /\btype\s+([A-Za-z_]\w*)\s+struct\s*\{/g;
      for (let match = structRegex.exec(masked.code); match !== null; match = structRegex.exec(masked.code)) {
        const open = match.index + match[0].length - 1;
        const close = matchingDelimiter(masked.code, open, '{', '}');
        if (close === -1) continue;
        const body = masked.clean.slice(open + 1, close);
        const fields: RawModelField[] = [];
        for (const rawLine of body.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (line === '' || line.startsWith('//')) continue;
          const fieldMatch = /^([A-Za-z_]\w*)\s+([^\s`]+)(?:\s+`([^`]*)`)?/.exec(line);
          if (!fieldMatch) continue;
          const tag = fieldMatch[3] ?? '';
          const jsonTag = /\bjson:"([^"]*)"/.exec(tag)?.[1];
          let name = fieldMatch[1] ?? '';
          let excluded = false;
          if (jsonTag !== undefined) {
            const jsonName = jsonTag.split(',')[0] ?? '';
            if (jsonName === '-') excluded = true;
            else if (jsonName !== '') name = jsonName;
          }
          fields.push({
            name,
            typeText: fieldMatch[2] ?? '',
            ...(excluded ? { excluded: true } : {}),
          });
        }
        const list = this.structsByName.get(match[1] ?? '') ?? [];
        list.push({ name: match[1] ?? '', file: source.relativePath, fields });
        this.structsByName.set(match[1] ?? '', list);
      }

      const funcRegex = /\bfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/g;
      for (let match = funcRegex.exec(masked.code); match !== null; match = funcRegex.exec(masked.code)) {
        const open = match.index + match[0].length - 1;
        const close = matchingDelimiter(masked.code, open, '(', ')');
        if (close === -1) continue;
        let cursor = close + 1;
        while (cursor < masked.code.length && masked.code[cursor] !== '{' && masked.code[cursor] !== ';') cursor += 1;
        if (masked.code[cursor] !== '{') continue;
        const bodyEnd = matchingDelimiter(masked.code, cursor, '{', '}');
        if (bodyEnd === -1) continue;
        const fn: GoFunction = {
          name: match[1] ?? '',
          params: masked.clean.slice(open + 1, close),
          body: masked.clean.slice(cursor + 1, bodyEnd),
          file: source.relativePath,
        };
        const list = this.functionsByName.get(fn.name) ?? [];
        list.push(fn);
        this.functionsByName.set(fn.name, list);
      }
    }
  }

  private findStruct(name: string, file: string): GoStruct | null {
    const sameFile = (this.structsByName.get(name) ?? []).find((item) => item.file === file);
    if (sameFile) return sameFile;
    return (this.structsByName.get(name) ?? [])[0] ?? null;
  }

  private resolveNamed(
    name: string,
    file: string,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): BodyType {
    const struct = this.findStruct(name, file);
    if (!struct) return UNKNOWN_TYPE;
    const key = `${struct.file}#${struct.name}`;
    if (definitions.has(key)) return { kind: 'ref', key };
    if (building.has(key)) return { kind: 'ref', key };
    building.add(key);
    definitions.set(key, { key, kind: 'object', fields: [] });
    const fields: BodyField[] = struct.fields.map((raw) => ({
      name: raw.name,
      type: goTypeToBody(raw.typeText, struct.file, (n, f) => this.resolveNamed(n, f, definitions, building)),
      ...(raw.example !== undefined ? { example: raw.example } : {}),
      ...(raw.excluded ? { excluded: true } : {}),
    }));
    definitions.set(key, { key, kind: 'object', fields });
    building.delete(key);
    return { kind: 'ref', key };
  }

  private buildBody(typeText: string, file: string): RequestBody {
    const definitions = new Map<string, BodyDefinition>();
    const root = goTypeToBody(typeText, file, (n, f) => this.resolveNamed(n, f, definitions, new Set()));
    return bodyFromCatalog({ root, definitions });
  }

  private findFunction(name: string, file: string): GoFunction | null {
    const list = this.functionsByName.get(name) ?? [];
    return list.find((item) => item.file === file) ?? list[0] ?? null;
  }

  private boundVariableType(handlerText: string, file: string): { found: boolean; typeText: string } {
    const binding = /\.(?:ShouldBindJSON|ShouldBind|BindJSON|Bind|BodyParser|Decode)\s*\(\s*&?\s*([A-Za-z_]\w*)?/.exec(
      handlerText,
    );
    if (!binding) return { found: false, typeText: '' };
    const variable = binding[1] ?? '';
    if (variable === '') return { found: true, typeText: '' };
    const patterns = [
      new RegExp(`\\bvar\\s+${variable}\\s+([A-Za-z_][\\w.*\\[\\]]*)`),
      new RegExp(`\\b${variable}\\s*:?=\\s*(?:new\\(|&)?\\s*([A-Za-z_][\\w.]*)`),
      new RegExp(`\\b${variable}\\s+([A-Za-z_][\\w.*\\[\\]]*)\\s*(?:=|,|\\n)`),
    ];
    for (const pattern of patterns) {
      const match = pattern.exec(handlerText);
      if (match) return { found: true, typeText: match[1] ?? '' };
    }
    return { found: true, typeText: '' };
  }

  parseFile(file: string): SourceEndpoint[] {
    const clean = this.cleanByFile.get(file) ?? '';
    const code = this.codeByFile.get(file) ?? '';
    const endpoints: SourceEndpoint[] = [];
    const framework = /gin-gonic\/gin/.test(clean)
      ? 'Gin'
      : /labstack\/echo/.test(clean)
        ? 'Echo'
        : /gofiber\/fiber/.test(clean)
          ? 'Fiber'
          : 'Gin';

    const groups = new Map<string, string>();
    const groupRegex = /\b([A-Za-z_]\w*)\s*:?=\s*[A-Za-z_]\w*\s*\.\s*Group\s*\(\s*(['"])\s*\2\s*\)/g;
    for (let match = groupRegex.exec(code); match !== null; match = groupRegex.exec(code)) {
      const quoteIndex = match.index + match[0].indexOf(match[2] ?? '"');
      const value = readStringAt(clean, quoteIndex)?.value;
      if (value) groups.set(match[1] ?? '', value);
    }

    const routeRegex =
      /\b([A-Za-z_]\w*)\s*\.\s*(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|Get|Post|Put|Patch|Delete|Head|Options)\s*\(\s*(['"`])/g;
    for (
      let match = routeRegex.exec(code);
      match !== null && endpoints.length < 1000;
      match = routeRegex.exec(code)
    ) {
      const quoteIndex = match.index + match[0].length - 1;
      const routePath = readStringAt(clean, quoteIndex)?.value;
      if (!routePath) continue;
      const verb = (match[2] ?? 'GET').toUpperCase();
      if (!isHttpMethod(verb)) continue;
      const open = code.indexOf('(', match.index);
      if (open === -1) continue;
      const close = matchingDelimiter(code, open, '(', ')');
      if (close === -1) continue;
      const args = clean.slice(open + 1, close);
      const parts = splitTopLevelText(args);
      const handlerText = parts.slice(1).join(',');
      const handlerName = /^\s*([A-Za-z_]\w*)\s*$/.exec(parts[1] ?? '')?.[1] ?? '';
      const fn = handlerName ? this.findFunction(handlerName, file) : null;
      const segment = fn ? fn.body : handlerText;

      let body: SourceEndpoint['body'];
      if (verb !== 'GET' && verb !== 'HEAD') {
        const binding = this.boundVariableType(segment, file);
        if (binding.found) {
          if (binding.typeText !== '') {
            body = this.buildBody(binding.typeText, file);
          } else {
            body = { mode: 'json', raw: '{}' };
          }
        }
      }

      const prefix = groups.get(match[1] ?? '') ?? '';
      endpoints.push({
        file,
        line: lineNumberAtText(code, match.index),
        method: verb,
        path: joinEndpointPath(prefix, routePath),
        name: handlerName !== '' ? handlerName : `${verb} ${routePath}`,
        framework,
        ...(body ? { body } : {}),
      });
    }

    return endpoints;
  }
}
