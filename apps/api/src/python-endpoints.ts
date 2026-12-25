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
  topLevelFind,
  type LanguageSourceFile,
} from './language-syntax.js';

type PyModelKind = 'pydantic' | 'serializer' | 'enum';

interface PyRawField {
  name: string;
  typeText: string;
  example?: JsonValue;
  excluded?: boolean;
}

interface PyModel {
  name: string;
  file: string;
  kind: PyModelKind;
  fields: PyRawField[];
  enumValues: JsonValue[];
}

interface PyImport {
  imported: string;
  module: string;
  level: number;
}

function parsePyImports(clean: string): Map<string, PyImport> {
  const imports = new Map<string, PyImport>();
  const fromRegex = /^\s*from\s+(\.*)([A-Za-z_][\w.]*)?\s+import\s+\(?([^)\n]+)\)?/gm;
  for (let match = fromRegex.exec(clean); match !== null; match = fromRegex.exec(clean)) {
    const level = (match[1] ?? '').length;
    const module = match[2] ?? '';
    for (const rawPart of (match[3] ?? '').split(',')) {
      const part = rawPart.trim().split(/\s+as\s+/);
      const imported = part[0]?.trim() ?? '';
      const local = (part[1] ?? part[0] ?? '').trim();
      if (imported && imported !== '*' && local) {
        imports.set(local, { imported, module, level });
      }
    }
  }
  const simpleRegex = /^\s*import\s+([A-Za-z_][\w.]*)(?:\s+as\s+(\w+))?/gm;
  for (let match = simpleRegex.exec(clean); match !== null; match = simpleRegex.exec(clean)) {
    const module = match[1] ?? '';
    const local = match[2] ?? module.split('.').pop() ?? module;
    imports.set(local, { imported: local, module, level: 0 });
  }
  return imports;
}

function parseFieldArgs(expr: string): {
  default?: JsonValue;
  example?: JsonValue;
  alias?: string;
  excluded?: boolean;
} {
  const open = expr.indexOf('(');
  if (open === -1) return {};
  const close = matchingDelimiter(expr, open, '(', ')');
  if (close === -1) return {};
  const args = expr.slice(open + 1, close);
  const result: { default?: JsonValue; example?: JsonValue; alias?: string; excluded?: boolean } = {};
  let positionalIndex = 0;
  for (const part of splitTopLevelText(args)) {
    const trimmed = part.trim();
    if (trimmed === '') continue;
    const eq = topLevelFind(trimmed, '=');
    if (eq === -1) {
      if (positionalIndex === 0 && trimmed !== '...') {
        const value = parseLanguageLiteral(trimmed);
        if (value !== undefined) result.default = value;
      }
      positionalIndex += 1;
      continue;
    }
    const key = trimmed.slice(0, eq).trim();
    const valueText = trimmed.slice(eq + 1).trim();
    if (key === 'default') {
      const value = parseLanguageLiteral(valueText);
      if (value !== undefined) result.default = value;
    } else if (key === 'example') {
      const value = parseLanguageLiteral(valueText);
      if (value !== undefined) result.example = value;
    } else if (key === 'alias' || key === 'validation_alias' || key === 'serialization_alias') {
      const value = parseLanguageLiteral(valueText);
      if (typeof value === 'string' && result.alias === undefined) result.alias = value;
    } else if (key === 'exclude' && valueText === 'True') {
      result.excluded = true;
    }
  }
  return result;
}

function serializerTypeFromName(name: string): string {
  switch (name) {
    case 'CharField':
    case 'EmailField':
    case 'URLField':
    case 'UUIDField':
    case 'SlugField':
    case 'TextField':
    case 'DateField':
    case 'DateTimeField':
    case 'TimeField':
    case 'DurationField':
    case 'IPAddressField':
      return 'str';
    case 'IntegerField':
    case 'FloatField':
    case 'DecimalField':
      return 'int';
    case 'BooleanField':
      return 'bool';
    case 'ListField':
      return 'list';
    case 'DictField':
    case 'JSONField':
    case 'HStoreField':
      return 'dict';
    default:
      return 'unknown';
  }
}

function parseSerializerField(line: string): PyRawField | null {
  const match = /^\s*([A-Za-z_]\w*)\s*=\s*(?:serializers\.)?([A-Za-z_]\w*)\s*\(/.exec(line);
  if (!match) return null;
  const name = match[1] ?? '';
  const typeName = match[2] ?? '';
  if (typeName === 'SerializerMethodField') return null;
  const argsOpen = line.indexOf('(', match[0].length - 1);
  const argsClose = argsOpen === -1 ? -1 : matchingDelimiter(line, argsOpen, '(', ')');
  const args = argsOpen !== -1 && argsClose !== -1 ? line.slice(argsOpen + 1, argsClose) : '';
  if (/\bread_only\s*=\s*True\b/.test(args)) return null;
  let typeText = serializerTypeFromName(typeName);
  if (typeName === 'ListField') {
    const child = /\bchild\s*=\s*(?:serializers\.)?([A-Za-z_]\w*)\s*\(/.exec(args)?.[1];
    if (child) typeText = `list[${serializerTypeFromName(child)}]`;
  }
  const field: PyRawField = { name, typeText };
  const defaultMatch = /\b(?:default|initial)\s*=\s*([^,)]+)/.exec(args);
  if (defaultMatch) {
    const value = parseLanguageLiteral(defaultMatch[1] ?? '');
    if (value !== undefined) field.example = value;
  }
  if (/\bwrite_only\s*=\s*False\b/.test(args)) {
    // write_only False no cambia el marcador.
  }
  return field;
}

function parsePythonModels(file: string, clean: string): PyModel[] {
  const models: PyModel[] = [];
  const lines = clean.split(/\r?\n/);
  const classRegex = /^(\s*)class\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:/;
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex] ?? '';
    const match = classRegex.exec(line);
    if (!match) continue;
    const indent = (match[1] ?? '').length;
    const name = match[2] ?? '';
    const bases = match[3] ?? '';
    const isPydantic = /\bBaseModel\b|\bSQLModel\b/.test(bases);
    const isSerializer = /Serializer\b/.test(bases);
    const isEnum = /\bEnum\b/.test(bases);
    if (!isPydantic && !isSerializer && !isEnum) continue;
    const block = indentedBlock(lines, lineIndex, indent);
    const bodyLines = lines.slice(block.start, block.end);
    const memberIndent = bodyLines
      .filter((item) => item.trim() !== '')
      .map((item) => /^\s*/.exec(item)?.[0].length ?? 0)
      .sort((left, right) => left - right)[0];

    if (isEnum) {
      const values: JsonValue[] = [];
      for (const bodyLine of bodyLines) {
        const entry = /^\s*([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(bodyLine);
        if (!entry) continue;
        const value = parseLanguageLiteral((entry[2] ?? '').replace(/\s+#.*$/, '').trim());
        if (value !== undefined) values.push(value);
      }
      models.push({ name, file, kind: 'enum', fields: [], enumValues: values });
      continue;
    }

    const fields: PyRawField[] = [];
    for (const bodyLine of bodyLines) {
      if (bodyLine.trim() === '') continue;
      const lineIndent = /^\s*/.exec(bodyLine)?.[0].length ?? 0;
      if (memberIndent !== undefined && lineIndent !== memberIndent) continue;
      if (/^\s*(?:def|class|async\s+def)\b/.test(bodyLine)) continue;

      if (isSerializer) {
        const field = parseSerializerField(bodyLine);
        if (field) fields.push(field);
        continue;
      }

      const fieldMatch = /^\s*([A-Za-z_]\w*)\s*:\s*(.+)$/.exec(bodyLine);
      if (!fieldMatch) continue;
      const fieldName = fieldMatch[1] ?? '';
      if (fieldName === 'model_config' || fieldName === 'Config') continue;
      const rest = (fieldMatch[2] ?? '').trim();
      const eq = topLevelFind(rest, '=');
      const annotation = (eq === -1 ? rest : rest.slice(0, eq)).trim();
      const defaultExpr = eq === -1 ? '' : rest.slice(eq + 1).trim();
      const field: PyRawField = { name: fieldName, typeText: annotation };
      if (defaultExpr.startsWith('Field(') || defaultExpr.startsWith('pydantic.Field(')) {
        const args = parseFieldArgs(defaultExpr);
        if (args.default !== undefined) field.example = args.default;
        if (args.example !== undefined) field.example = args.example;
        if (args.alias !== undefined) field.name = args.alias;
        if (args.excluded) field.excluded = true;
      } else if (defaultExpr !== '') {
        const value = parseLanguageLiteral(defaultExpr);
        if (value !== undefined) field.example = value;
      }
      fields.push(field);
    }
    models.push({ name, file, kind: isPydantic ? 'pydantic' : 'serializer', fields, enumValues: [] });
  }
  return models;
}

interface PyUrlPattern {
  path: string;
  view: string;
}

function parseDjangoUrls(file: string, clean: string, code: string): PyUrlPattern[] {
  const patterns: PyUrlPattern[] = [];
  const regex =
    /\b(?:path|re_path|url)\s*\(\s*[rRbBuUfF]?(['"])([^'"\n]*)\1\s*,\s*([A-Za-z_][\w.]*)/g;
  for (let match = regex.exec(code); match !== null; match = regex.exec(code)) {
    const quoteIndex = match.index + match[0].indexOf(match[1] ?? "'");
    const value = readStringAt(clean, quoteIndex)?.value;
    if (!value) continue;
    const normalized = value.replace(/^\^/, '').replace(/\$$/, '').replace(/\/+$/, '');
    let viewName = match[3] ?? '';
    if (viewName.endsWith('.as_view')) viewName = viewName.slice(0, -'.as_view'.length);
    patterns.push({
      path: normalized === '' ? '/' : `/${normalized.replace(/^\/+/, '')}`,
      view: viewName.split('.').pop() ?? '',
    });
  }
  const registerRegex =
    /\b(?:router|register)\s*\.\s*register\s*\(\s*[rRbBuUfF]?(['"])([^'"\n]*)\1\s*,\s*([A-Za-z_]\w*)/g;
  for (let match = registerRegex.exec(code); match !== null; match = registerRegex.exec(code)) {
    const quoteIndex = match.index + match[0].indexOf(match[1] ?? "'");
    const value = readStringAt(clean, quoteIndex)?.value;
    if (!value) continue;
    patterns.push({
      path: `/${value.replace(/^\/+|\/+$/g, '')}`,
      view: match[3] ?? '',
    });
  }
  return patterns;
}

export class PythonProject {
  private readonly sources: LanguageSourceFile[];
  private readonly cleanByFile = new Map<string, string>();
  private readonly codeByFile = new Map<string, string>();
  private readonly modelsByName = new Map<string, PyModel[]>();
  private readonly importsByFile = new Map<string, Map<string, PyImport>>();
  private readonly urlPatterns = new Map<string, string>();

  constructor(sources: LanguageSourceFile[]) {
    this.sources = [...sources].sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
    for (const source of this.sources) {
      const masked = maskLanguageSource(source.content, 'python');
      this.cleanByFile.set(source.relativePath, masked.clean);
      this.codeByFile.set(source.relativePath, masked.code);
      this.importsByFile.set(source.relativePath, parsePyImports(masked.clean));
      const models = parsePythonModels(source.relativePath, masked.clean);
      for (const model of models) {
        const list = this.modelsByName.get(model.name) ?? [];
        list.push(model);
        this.modelsByName.set(model.name, list);
      }
      for (const pattern of parseDjangoUrls(source.relativePath, masked.clean, masked.code)) {
        if (pattern.view !== '' && !this.urlPatterns.has(pattern.view)) {
          this.urlPatterns.set(pattern.view, pattern.path);
        }
      }
    }
  }

  private resolveModule(fromFile: string, module: string, level: number): string | null {
    if (level > 0) {
      const directory = fromFile.split('/').slice(0, -1);
      const up = Math.max(0, level - 1);
      const baseParts = directory.slice(0, Math.max(0, directory.length - up));
      const moduleParts = module === '' ? [] : module.split('.');
      const base = [...baseParts, ...moduleParts].join('/');
      const candidates = [`${base}.py`, `${base}/__init__.py`];
      for (const candidate of candidates) if (this.cleanByFile.has(candidate)) return candidate;
      return null;
    }
    const normalized = module.replace(/\./g, '/');
    for (const source of this.sources) {
      const withoutExt = source.relativePath.replace(/\.py$/, '');
      if (withoutExt === normalized || withoutExt.endsWith(`/${normalized}`) || withoutExt.endsWith(`/${normalized}/__init__`)) {
        return source.relativePath;
      }
    }
    return null;
  }

  private findModel(name: string, file: string): PyModel | null {
    const sameFile = (this.modelsByName.get(name) ?? []).find((model) => model.file === file);
    if (sameFile) return sameFile;
    const imported = this.importsByFile.get(file)?.get(name);
    if (imported) {
      const target = this.resolveModule(file, imported.module, imported.level);
      if (target) {
        const found = (this.modelsByName.get(imported.imported) ?? []).find((model) => model.file === target);
        if (found) return found;
      }
    }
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
    const fields: BodyField[] = [];
    for (const raw of model.fields) {
      let type = this.resolveType(raw.typeText, model.file, definitions, building);
      if (raw.typeText === '' && model.kind === 'serializer') type = UNKNOWN_TYPE;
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

  resolveType(
    rawText: string,
    file: string,
    definitions: Map<string, BodyDefinition>,
    building: Set<string>,
  ): BodyType {
    let text = rawText.trim();
    if (text === '') return UNKNOWN_TYPE;
    const union = splitTopLevelText(text, '|').map((part) => part.trim());
    if (union.length > 1) {
      if (union.some((part) => part === 'None' || part === 'null')) return NULL_TYPE;
      return this.resolveType(union[0] ?? '', file, definitions, building);
    }

    const generic = /^([A-Za-z_][\w.]*)\s*\[([\s\S]*)\]$/.exec(text);
    if (generic) {
      const base = (generic[1] ?? '').split('.').pop() ?? '';
      const inner = generic[2] ?? '';
      const args = splitTopLevelText(inner).map((part) => part.trim());
      switch (base) {
        case 'Optional':
          return NULL_TYPE;
        case 'Union':
          if (args.some((arg) => arg === 'None' || arg === 'null')) return NULL_TYPE;
          return this.resolveType(args[0] ?? '', file, definitions, building);
        case 'List':
        case 'list':
        case 'Sequence':
        case 'sequence':
        case 'Iterable':
        case 'Set':
        case 'set':
        case 'Tuple':
        case 'tuple':
          return {
            kind: 'array',
            item: this.resolveType(args[0] ?? 'unknown', file, definitions, building),
          };
        case 'Dict':
        case 'dict':
        case 'Mapping':
        case 'mapping':
        case 'DefaultDict':
          return MAP_TYPE;
        case 'Literal': {
          const values = args
            .map((arg) => parseLanguageLiteral(arg))
            .filter((value): value is JsonValue => value !== undefined);
          if (values.length > 0) return { kind: 'enum', values };
          return STRING_TYPE;
        }
        case 'Annotated':
          return this.resolveType(args[0] ?? '', file, definitions, building);
        case 'ConstrainedStr':
        case 'EmailStr':
        case 'AnyUrl':
        case 'HttpUrl':
        case 'UUID':
          return STRING_TYPE;
        case 'ConstrainedInt':
        case 'conint':
          return NUMBER_TYPE;
        default:
          return this.resolveNamed(base, file, definitions, building);
      }
    }

    switch (text) {
      case 'str':
      case 'EmailStr':
      case 'AnyUrl':
      case 'HttpUrl':
      case 'UUID':
      case 'datetime':
      case 'date':
      case 'time':
      case 'timedelta':
      case 'Decimal':
        return STRING_TYPE;
      case 'int':
      case 'float':
      case 'complex':
      case 'conint':
      case 'confloat':
        return NUMBER_TYPE;
      case 'bool':
        return BOOLEAN_TYPE;
      case 'dict':
      case 'Dict':
        return MAP_TYPE;
      case 'list':
      case 'List':
      case 'set':
      case 'tuple':
        return { kind: 'array' };
      case 'Any':
      case 'object':
      case 'None':
        return text === 'None' ? NULL_TYPE : UNKNOWN_TYPE;
      default:
        break;
    }

    const literal = parseLanguageLiteral(text);
    if (literal !== undefined) return { kind: 'enum', values: [literal] };
    const name = text.split('.').pop() ?? text;
    if (/^[A-Za-z_]\w*$/.test(name)) return this.resolveNamed(name, file, definitions, building);
    return UNKNOWN_TYPE;
  }

  buildBody(typeText: string, file: string): RequestBody {
    const definitions = new Map<string, BodyDefinition>();
    const root = this.resolveType(typeText, file, definitions, new Set());
    return bodyFromCatalog({ root, definitions });
  }

  private isModelType(typeText: string): boolean {
    let text = typeText.trim();
    const wrapper = /^(?:List|list|Optional|Sequence|set|Set)\s*\[([\s\S]*)\]$/.exec(text);
    if (wrapper) text = (wrapper[1] ?? '').trim();
    if (text.includes('|')) {
      text = (text.split('|').map((part) => part.trim()).find((part) => part !== 'None') ?? '').trim();
    }
    if (!/^[A-Za-z_][\w.]*$/.test(text)) return false;
    return this.modelsByName.has(text.split('.').pop() ?? text);
  }

  private findSchemaInBody(body: string, file: string): string | null {
    for (const name of this.modelsByName.keys()) {
      const model = this.findModel(name, file);
      if (!model || model.kind !== 'pydantic') continue;
      if (new RegExp(`\\b${name}\\s*(?:\\(|\\.model_validate|\\.parse_obj)`).test(body)) return name;
    }
    return null;
  }

  private parseFastApiParams(params: string, file: string): { found: boolean; typeText: string } {
    for (const rawParam of splitTopLevelText(params)) {
      let param = rawParam.trim();
      if (param === '' || param === '*' || param === '/') continue;
      param = param.replace(/^\*+\s*/, '');
      const eq = topLevelFind(param, '=');
      const left = (eq === -1 ? param : param.slice(0, eq)).trim();
      const defaultValue = eq === -1 ? '' : param.slice(eq + 1).trim();
      const colon = topLevelFind(left, ':');
      const name = (colon === -1 ? left : left.slice(0, colon)).trim();
      const annotation = colon === -1 ? '' : left.slice(colon + 1).trim();
      if (name === 'self' || name === 'cls') continue;
      if (/\b(?:Path|Query|Header|Cookie|Depends|File|Form|Security)\s*\(/.test(defaultValue)) continue;
      if (/^(?:Request|Response|BackgroundTasks|WebSocket|UploadFile)$/.test(annotation)) continue;
      if (/\bBody\s*\(/.test(defaultValue)) {
        return { found: true, typeText: annotation };
      }
      if (annotation !== '' && this.isModelType(annotation)) {
        return { found: true, typeText: annotation };
      }
    }
    return { found: false, typeText: '' };
  }

  private routeArgsAt(clean: string, code: string, openParen: number): string {
    const close = matchingDelimiter(code, openParen, '(', ')');
    if (close === -1) return '';
    return clean.slice(openParen + 1, close);
  }

  private nextDef(
    clean: string,
    code: string,
    afterIndex: number,
  ): { name: string; params: string; body: string; line: number } | null {
    const regex = /\b(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/g;
    regex.lastIndex = afterIndex;
    const match = regex.exec(code);
    if (!match) return null;
    const open = match.index + match[0].length - 1;
    const close = matchingDelimiter(code, open, '(', ')');
    if (close === -1) return null;
    const params = clean.slice(open + 1, close);
    const lineIndex = lineNumberAtText(code, match.index) - 1;
    const lines = clean.split(/\r?\n/);
    const defLine = lines[lineIndex] ?? '';
    const indent = /^\s*/.exec(defLine)?.[0].length ?? 0;
    const block = indentedBlock(lines, lineIndex, indent);
    const body = lines.slice(block.start, block.end).join('\n');
    return { name: match[1] ?? '', params, body, line: lineIndex + 1 };
  }

  parseFile(file: string): SourceEndpoint[] {
    const clean = this.cleanByFile.get(file) ?? '';
    const code = this.codeByFile.get(file) ?? '';
    const endpoints: SourceEndpoint[] = [];
    const isFastApi = /\b(?:from\s+fastapi|import\s+fastapi|FastAPI\s*\()/.test(clean);
    const isDjango = /\b(?:rest_framework|serializers|APIView|ViewSet|@api_view)\b/.test(clean);
    const isFlask = /\b(?:from\s+flask|import\s+flask|Flask\s*\(|Blueprint\s*\()/.test(clean);

    const decoratorRegex = /@([A-Za-z_]\w*)\.(get|post|put|patch|delete|head|options|route)\s*\(/g;
    for (
      let match = decoratorRegex.exec(code);
      match !== null && endpoints.length < 1000;
      match = decoratorRegex.exec(code)
    ) {
      const methodName = (match[2] ?? '').toLowerCase();
      const open = match.index + match[0].length - 1;
      const args = this.routeArgsAt(clean, code, open);
      const quote = args.search(/['"]/);
      if (quote === -1) continue;
      const routePath = readStringAt(args, quote)?.value;
      if (!routePath || !routePath.startsWith('/')) continue;
      const fn = this.nextDef(clean, code, open);
      if (!fn) continue;

      const verbs: string[] = [];
      if (methodName === 'route') {
        const methodsMatch = /methods\s*=\s*\[([^\]]*)\]/.exec(args);
        if (methodsMatch) {
          const methodRegex = /['"]([A-Za-z]+)['"]/g;
          for (let item = methodRegex.exec(methodsMatch[1] ?? ''); item !== null; item = methodRegex.exec(methodsMatch[1] ?? '')) {
            verbs.push((item[1] ?? 'GET').toUpperCase());
          }
        } else {
          verbs.push('GET');
        }
      } else {
        verbs.push(methodName.toUpperCase());
      }

      for (const verb of verbs) {
        if (!isHttpMethod(verb)) continue;
        let body: SourceEndpoint['body'];
        if (verb !== 'GET' && verb !== 'HEAD') {
          if (isFastApi) {
            const param = this.parseFastApiParams(fn.params, file);
            if (param.found) {
              body = param.typeText !== '' ? this.buildBody(param.typeText, file) : { mode: 'json', raw: '{}' };
            }
          }
          if (!body && (isFlask || !isFastApi)) {
            const signal = /request\.(?:get_json|json|data)\b/.test(fn.body);
            if (signal || isFlask) {
              const schemaName = this.findSchemaInBody(fn.body, file);
              if (schemaName) body = this.buildBody(schemaName, file);
              else if (signal) body = { mode: 'json', raw: '{}' };
            }
          }
        }
        endpoints.push({
          file,
          line: lineNumberAtText(code, match.index),
          method: verb,
          path: routePath,
          name: `${fn.name}`,
          framework: isFastApi ? 'FastAPI' : 'Flask',
          ...(body ? { body } : {}),
        });
      }
    }

    if (isDjango) {
      endpoints.push(...this.parseDjango(file, clean, code));
    }

    return endpoints;
  }

  private parseDjango(file: string, clean: string, code: string): SourceEndpoint[] {
    const endpoints: SourceEndpoint[] = [];
    const lines = clean.split(/\r?\n/);
    const classRegex = /^(\s*)class\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:/;
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex] ?? '';
      const match = classRegex.exec(line);
      if (!match) continue;
      const bases = match[3] ?? '';
      if (!/(?:APIView|GenericAPIView|ModelViewSet|ReadOnlyModelViewSet|ViewSet|\bView\b)/.test(bases)) continue;
      const className = match[2] ?? '';
      const indent = (match[1] ?? '').length;
      const block = indentedBlock(lines, lineIndex, indent);
      const classBody = lines.slice(block.start, block.end).join('\n');
      const serializerClass = /\bserializer_class\s*=\s*([A-Za-z_]\w*)/.exec(classBody)?.[1] ?? '';
      const isViewSet = /ViewSet\b/.test(bases);
      const basePath =
        this.urlPatterns.get(className) ??
        `/${className.replace(/View(?:Set)?$/, '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`;
      const methodRegex = /^(\s*)def\s+(get|post|put|patch|delete|create|update|partial_update|destroy|list|retrieve)\s*\(([^)]*)\)/gm;
      for (let methodMatch = methodRegex.exec(classBody); methodMatch !== null; methodMatch = methodRegex.exec(classBody)) {
        const methodIndent = (methodMatch[1] ?? '').length;
        const action = methodMatch[2] ?? '';
        const methodLineOffset = classBody.slice(0, methodMatch.index).split(/\r?\n/).length - 1;
        const methodBlock = indentedBlock(lines, block.start + methodLineOffset, indent + methodIndent);
        const methodBody = lines.slice(methodBlock.start, methodBlock.end).join('\n');
        const explicitSerializer = /\b([A-Z][A-Za-z0-9_]*)\s*\(/.exec(methodBody)?.[1] ?? '';
        const serializerName =
          explicitSerializer !== '' && this.modelsByName.has(explicitSerializer)
            ? explicitSerializer
            : serializerClass;
        let verb = action.toUpperCase();
        let path = basePath;
        let actionName = action;
        if (isViewSet) {
          if (action === 'list') {
            verb = 'GET';
          } else if (action === 'retrieve') {
            verb = 'GET';
            path = `${basePath.replace(/\/$/, '')}/{id}`;
          } else if (action === 'create') {
            verb = 'POST';
          } else if (action === 'update') {
            verb = 'PUT';
            path = `${basePath.replace(/\/$/, '')}/{id}`;
          } else if (action === 'partial_update') {
            verb = 'PATCH';
            path = `${basePath.replace(/\/$/, '')}/{id}`;
          } else if (action === 'destroy') {
            verb = 'DELETE';
            path = `${basePath.replace(/\/$/, '')}/{id}`;
          } else {
            continue;
          }
        } else if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(verb)) {
          continue;
        }
        if (!isHttpMethod(verb)) continue;
        let body: SourceEndpoint['body'];
        if (verb !== 'GET' && verb !== 'HEAD') {
          const signal = /\brequest\.(?:data|body)\b/.test(methodBody);
          if (signal || serializerName) {
            const model = serializerName ? this.findModel(serializerName, file) : null;
            body = model ? this.buildBody(model.name, model.file) : signal ? { mode: 'json', raw: '{}' } : undefined;
            if (!body && serializerName && /Serializer$/.test(serializerName)) {
              body = { mode: 'json', raw: '{}' };
            }
          }
        }
        endpoints.push({
          file,
          line: lineIndex + 1 + methodLineOffset,
          method: verb,
          path,
          name: `${className}.${actionName}`,
          framework: 'Django REST',
          ...(body ? { body } : {}),
        });
      }
    }

    // Vistas basadas en función con @api_view.
    const apiViewRegex = /@api_view\s*\(/g;
    for (let match = apiViewRegex.exec(code); match !== null; match = apiViewRegex.exec(code)) {
      const open = match.index + match[0].length - 1;
      const args = this.routeArgsAt(clean, code, open);
      const verbs: string[] = [];
      const methodRegex = /['"]([A-Za-z]+)['"]/g;
      for (let item = methodRegex.exec(args); item !== null; item = methodRegex.exec(args)) {
        verbs.push((item[1] ?? '').toUpperCase());
      }
      if (verbs.length === 0) verbs.push('GET');
      const fn = this.nextDef(clean, code, open);
      if (!fn) continue;
      const path = this.urlPatterns.get(fn.name) ?? `/${fn.name.replace(/_/g, '-')}`;
      for (const verb of verbs) {
        if (!isHttpMethod(verb)) continue;
        let body: SourceEndpoint['body'];
        if (verb !== 'GET' && verb !== 'HEAD') {
          const signal = /\brequest\.(?:data|body)\b/.test(fn.body);
          const serializerName = /([A-Za-z_]\w*Serializer)\s*\(/.exec(fn.body)?.[1];
          if (signal || serializerName) {
            const model = serializerName ? this.findModel(serializerName, file) : null;
            body = model ? this.buildBody(model.name, model.file) : { mode: 'json', raw: '{}' };
          }
        }
        endpoints.push({
          file,
          line: fn.line,
          method: verb,
          path,
          name: fn.name,
          framework: 'Django REST',
          ...(body ? { body } : {}),
        });
      }
    }

    return endpoints;
  }
}
