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

function findSequenceTopLevel(text: string, needle: string): number {
  let paren = 0;
  let bracket = 0;
  let brace = 0;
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
    else if (
      paren === 0 &&
      bracket === 0 &&
      brace === 0 &&
      text.startsWith(needle, index)
    ) {
      return index;
    }
  }
  return -1;
}

function callArgs(clean: string, code: string, open: number): string {
  const close = matchingDelimiter(code, open, '(', ')');
  if (close === -1) return '';
  return clean.slice(open + 1, close);
}

/* ------------------------------------------------------------------ PHP */

interface PhpMethod {
  className: string;
  name: string;
  params: string;
  body: string;
  file: string;
  line: number;
}

interface PhpRequestRules {
  className: string;
  file: string;
  fields: BodyField[];
}

interface PhpFieldNode {
  type?: BodyType;
  example?: JsonValue;
  children: Map<string, PhpFieldNode>;
}

function laravelTypeFromRules(rules: string[]): BodyType {
  let type: BodyType | undefined;
  for (const rawRule of rules) {
    const rule = rawRule.trim().toLowerCase();
    if (rule === '') continue;
    if (rule.startsWith('in:')) {
      const values = rule
        .slice(3)
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '');
      if (values.length > 0) type = { kind: 'enum', values };
      continue;
    }
    if (rule.startsWith('integer') || rule.startsWith('numeric') || rule.startsWith('decimal') || rule.startsWith('digits')) {
      type = NUMBER_TYPE;
    } else if (rule.startsWith('boolean')) {
      type = BOOLEAN_TYPE;
    } else if (rule.startsWith('array')) {
      type = { kind: 'array' };
    } else if (
      rule.startsWith('string') ||
      rule.startsWith('email') ||
      rule.startsWith('url') ||
      rule.startsWith('active_url') ||
      rule.startsWith('uuid') ||
      rule.startsWith('date') ||
      rule.startsWith('alpha') ||
      rule.startsWith('regex') ||
      rule.startsWith('ip') ||
      rule.startsWith('json')
    ) {
      type = STRING_TYPE;
    }
  }
  return type ?? STRING_TYPE;
}

function parseLaravelRulesArray(content: string): BodyField[] {
  const root = new Map<string, PhpFieldNode>();
  const insert = (path: string, rules: string[]): void => {
    const segments = path.split('.').filter((segment) => segment !== '');
    if (segments.length === 0) return;
    let map = root;
    let node: PhpFieldNode | undefined;
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index] ?? '';
      if (segment === '*') continue;
      node = map.get(segment);
      if (!node) {
        node = { children: new Map() };
        map.set(segment, node);
      }
      if (index < segments.length - 1) map = node.children;
    }
    if (node) {
      const type = laravelTypeFromRules(rules);
      if (node.children.size === 0) node.type = type;
    }
  };

  for (const rawEntry of splitTopLevelText(content)) {
    const entry = rawEntry.trim();
    if (entry === '') continue;
    const match = /^(['"])(.*?)\1\s*=>\s*([\s\S]+)$/.exec(entry);
    if (!match) continue;
    const key = match[2] ?? '';
    const valueText = (match[3] ?? '').trim().replace(/,\s*$/, '');
    let rules: string[] = [];
    if (valueText.startsWith('[')) {
      const close = matchingDelimiter(valueText, 0, '[', ']');
      const inner = close === -1 ? valueText.slice(1) : valueText.slice(1, close);
      for (const item of splitTopLevelText(inner)) {
        const quoted = /^\s*(['"])([\s\S]*?)\1\s*$/.exec(item.trim());
        if (quoted) rules.push(quoted[2] ?? '');
      }
    } else if (valueText.startsWith("'") || valueText.startsWith('"')) {
      const parsed = readStringAt(valueText, 0);
      if (parsed) rules = parsed.value.split('|');
    }
    insert(key, rules);
  }

  const toFields = (map: Map<string, PhpFieldNode>): BodyField[] => {
    const fields: BodyField[] = [];
    for (const [name, node] of map) {
      if (node.children.size > 0) {
        fields.push({ name, type: { kind: 'object', fields: toFields(node.children) } });
      } else {
        fields.push({
          name,
          type: node.type ?? STRING_TYPE,
          ...(node.example !== undefined ? { example: node.example } : {}),
        });
      }
    }
    return fields;
  };
  return toFields(root);
}

function extractLaravelRulesArray(text: string): string | null {
  const bracket = text.indexOf('[');
  if (bracket === -1) return null;
  const close = matchingDelimiter(text, bracket, '[', ']');
  if (close === -1) return null;
  return text.slice(bracket + 1, close);
}

function parseValidationFromText(text: string): BodyField[] | null {
  const validateMatch = /->\s*validate\s*\(/.exec(text);
  if (!validateMatch) return null;
  const open = validateMatch.index + validateMatch[0].length - 1;
  const close = matchingDelimiter(text, open, '(', ')');
  if (close === -1) return null;
  const args = text.slice(open + 1, close);
  const array = extractLaravelRulesArray(args);
  return array === null ? null : parseLaravelRulesArray(array);
}

export class PhpProject {
  private readonly sources: LanguageSourceFile[];
  private readonly cleanByFile = new Map<string, string>();
  private readonly codeByFile = new Map<string, string>();
  private readonly methods = new Map<string, PhpMethod>();
  private readonly requests = new Map<string, PhpRequestRules>();

  constructor(sources: LanguageSourceFile[]) {
    this.sources = [...sources].sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
    for (const source of this.sources) {
      const masked = maskLanguageSource(source.content, 'php');
      this.cleanByFile.set(source.relativePath, masked.clean);
      this.codeByFile.set(source.relativePath, masked.code);
      this.indexFile(source.relativePath, masked.clean, masked.code);
    }
  }

  private indexFile(file: string, clean: string, code: string): void {
    const classRegex = /\bclass\s+([A-Za-z_]\w*)(?:\s+extends\s+([A-Za-z_\\][\w\\]*))?/g;
    const classes: Array<{ name: string; extendsName: string; index: number; start: number; end: number }> = [];
    for (let match = classRegex.exec(code); match !== null; match = classRegex.exec(code)) {
      let cursor = match.index + match[0].length;
      while (cursor < code.length && code[cursor] !== '{') cursor += 1;
      if (code[cursor] !== '{') continue;
      const end = matchingDelimiter(code, cursor, '{', '}');
      if (end === -1) continue;
      classes.push({
        name: match[1] ?? '',
        extendsName: match[2] ?? '',
        index: match.index,
        start: cursor,
        end,
      });
    }
    const methodRegex = /\bfunction\s+([A-Za-z_]\w*)\s*\(/g;
    for (let match = methodRegex.exec(code); match !== null; match = methodRegex.exec(code)) {
      const owner = classes.find((info) => match.index > info.start && match.index < info.end);
      if (!owner) continue;
      const open = match.index + match[0].length - 1;
      const close = matchingDelimiter(code, open, '(', ')');
      if (close === -1) continue;
      let cursor = close + 1;
      while (cursor < code.length && code[cursor] !== '{' && code[cursor] !== ';') cursor += 1;
      if (code[cursor] !== '{') continue;
      const bodyEnd = matchingDelimiter(code, cursor, '{', '}');
      if (bodyEnd === -1) continue;
      const method: PhpMethod = {
        className: owner.name,
        name: match[1] ?? '',
        params: clean.slice(open + 1, close),
        body: clean.slice(cursor + 1, bodyEnd),
        file,
        line: lineNumberAtText(code, match.index),
      };
      this.methods.set(`${owner.name}#${method.name}`, method);
      if (method.name === 'rules' && /(?:FormRequest|Request)\b/.test(owner.extendsName)) {
        const returnMatch = /\breturn\s*\[/.exec(method.body);
        if (returnMatch) {
          const bracket = method.body.indexOf('[', returnMatch.index);
          const arrayClose = bracket === -1 ? -1 : matchingDelimiter(method.body, bracket, '[', ']');
          if (arrayClose !== -1) {
            const fields = parseLaravelRulesArray(method.body.slice(bracket + 1, arrayClose));
            this.requests.set(owner.name, { className: owner.name, file, fields });
          }
        }
      }
    }
  }

  private buildBodyFromFields(fields: BodyField[]): RequestBody {
    return bodyFromCatalog({
      root: { kind: 'object', fields },
      definitions: new Map<string, BodyDefinition>(),
    });
  }

  private bodyFromMethod(method: PhpMethod): RequestBody | undefined {
    const requestType = /([A-Za-z_\\][\w\\]*)\s+\$request\b/.exec(method.params)?.[1]?.split('\\').pop();
    if (requestType) {
      const request = this.requests.get(requestType);
      if (request) return this.buildBodyFromFields(request.fields);
    }
    const inline = parseValidationFromText(method.body);
    if (inline) return this.buildBodyFromFields(inline);
    if (/\$request\s*->\s*(?:all|input|json|post|only|except|get|validate)\s*\(/.test(method.body)) {
      return { mode: 'json', raw: '{}' };
    }
    return undefined;
  }

  parseFile(file: string): SourceEndpoint[] {
    const clean = this.cleanByFile.get(file) ?? '';
    const code = this.codeByFile.get(file) ?? '';
    const endpoints: SourceEndpoint[] = [];
    if (!/\bRoute\s*::/.test(clean)) return endpoints;

    const routeRegex = /\bRoute\s*::\s*(get|post|put|patch|delete|options|match|apiResource|resource)\s*\(/g;
    for (
      let match = routeRegex.exec(code);
      match !== null && endpoints.length < 1000;
      match = routeRegex.exec(code)
    ) {
      const kind = (match[1] ?? '').toLowerCase();
      const open = match.index + match[0].length - 1;
      const args = callArgs(clean, code, open);
      const parts = splitTopLevelText(args);

      if (kind === 'apiResource' || kind === 'resource') {
        const quote = args.search(/['"]/);
        if (quote === -1) continue;
        const resource = readStringAt(args, quote)?.value;
        if (!resource) continue;
        const controller = parts[1]?.replace(/::class$/, '').split('\\').pop() ?? '';
        const base = joinEndpointPath(resource);
        const definitions: Array<[string, string, string]> = [
          ['POST', base, 'store'],
          ['PUT', `${base.replace(/\/$/, '')}/{id}`, 'update'],
          ['PATCH', `${base.replace(/\/$/, '')}/{id}`, 'update'],
          ['DELETE', `${base.replace(/\/$/, '')}/{id}`, 'destroy'],
        ];
        for (const [verb, routePath, action] of definitions) {
          if (!isHttpMethod(verb)) continue;
          const method = this.methods.get(`${controller}#${action}`);
          if (!method) continue;
          const body = this.bodyFromMethod(method);
          endpoints.push({
            file,
            line: lineNumberAtText(code, match.index),
            method: verb,
            path: routePath,
            name: `${controller}.${action}`,
            framework: 'Laravel',
            ...(body ? { body } : {}),
          });
        }
        continue;
      }

      let verbs: string[] = [];
      let pathArg = '';
      let handlerArg = '';
      if (kind === 'match') {
        const methodsArg = parts[0] ?? '';
        const methodRegex = /['"]([A-Za-z]+)['"]/g;
        for (let item = methodRegex.exec(methodsArg); item !== null; item = methodRegex.exec(methodsArg)) {
          verbs.push((item[1] ?? '').toUpperCase());
        }
        pathArg = parts[1] ?? '';
        handlerArg = parts.slice(2).join(',');
      } else {
        verbs = [kind.toUpperCase()];
        pathArg = parts[0] ?? '';
        handlerArg = parts.slice(1).join(',');
      }
      const pathQuote = pathArg.search(/['"]/);
      if (pathQuote === -1) continue;
      const routePath = readStringAt(pathArg, pathQuote)?.value;
      if (!routePath) continue;
      const normalizedPath = routePath.startsWith('/') ? routePath : `/${routePath}`;

      let controller = '';
      let action = '';
      const arrayHandler = /\[\s*([A-Za-z_\\][\w\\]*)::class\s*,\s*['"]([A-Za-z_]\w*)['"]\s*\]/.exec(handlerArg);
      if (arrayHandler) {
        controller = (arrayHandler[1] ?? '').split('\\').pop() ?? '';
        action = arrayHandler[2] ?? '';
      } else {
        const stringHandler = /['"]([A-Za-z_\\][\w\\]*)[@:]([A-Za-z_]\w*)['"]/.exec(handlerArg);
        if (stringHandler) {
          controller = (stringHandler[1] ?? '').split('\\').pop() ?? '';
          action = stringHandler[2] ?? '';
        }
      }

      for (const verb of verbs) {
        if (!isHttpMethod(verb)) continue;
        let body: RequestBody | undefined;
        if (verb !== 'GET' && verb !== 'HEAD') {
          if (controller !== '' && action !== '') {
            const method = this.methods.get(`${controller}#${action}`);
            if (method) body = this.bodyFromMethod(method);
          } else {
            const inlineFields = parseValidationFromText(handlerArg);
            if (inlineFields) body = this.buildBodyFromFields(inlineFields);
            else if (/\$request\s*->\s*(?:all|input|json|post|only|except)\s*\(/.test(handlerArg)) {
              body = { mode: 'json', raw: '{}' };
            }
          }
        }
        endpoints.push({
          file,
          line: lineNumberAtText(code, match.index),
          method: verb,
          path: normalizedPath,
          name: controller !== '' && action !== '' ? `${controller}.${action}` : `${verb} ${normalizedPath}`,
          framework: 'Laravel',
          ...(body ? { body } : {}),
        });
      }
    }
    return endpoints;
  }
}

/* ----------------------------------------------------------------- Ruby */

interface RubyMethod {
  controller: string;
  name: string;
  body: string;
  file: string;
  line: number;
}

interface RubySchemaTable {
  table: string;
  fields: Map<string, BodyType>;
}

interface RubyRoute {
  verb: string;
  path: string;
  controller: string;
  action: string;
}

function rubyTypeToBody(type: string): BodyType {
  switch (type) {
    case 'integer':
    case 'bigint':
    case 'float':
    case 'decimal':
      return NUMBER_TYPE;
    case 'boolean':
      return BOOLEAN_TYPE;
    case 'json':
    case 'jsonb':
    case 'hstore':
      return MAP_TYPE;
    case 'string':
    case 'text':
    case 'citext':
    case 'datetime':
    case 'date':
    case 'time':
    case 'timestamp':
    case 'uuid':
    case 'binary':
    default:
      return STRING_TYPE;
  }
}

function extractRubyMethodBody(lines: string[], defIndex: number): { body: string; end: number } {
  const defLine = lines[defIndex] ?? '';
  const indent = /^\s*/.exec(defLine)?.[0].length ?? 0;
  let end = defIndex + 1;
  for (; end < lines.length; end += 1) {
    const line = lines[end] ?? '';
    const lineIndent = /^\s*/.exec(line)?.[0].length ?? 0;
    if (lineIndent <= indent && /^\s*end\b/.test(line)) break;
  }
  return { body: lines.slice(defIndex + 1, end).join('\n'), end };
}

export class RubyProject {
  private readonly sources: LanguageSourceFile[];
  private readonly cleanByFile = new Map<string, string>();
  private readonly codeByFile = new Map<string, string>();
  private readonly schemas = new Map<string, RubySchemaTable>();
  private readonly methods = new Map<string, RubyMethod>();
  private readonly helperBodies = new Map<string, Map<string, string>>();
  private readonly routes: RubyRoute[] = [];

  constructor(sources: LanguageSourceFile[]) {
    this.sources = [...sources].sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'es'));
    for (const source of this.sources) {
      const masked = maskLanguageSource(source.content, 'ruby');
      this.cleanByFile.set(source.relativePath, masked.clean);
      this.codeByFile.set(source.relativePath, masked.code);
      this.indexSchemas(masked.clean);
      this.indexControllers(source.relativePath, masked.clean, masked.code);
      this.indexRoutes(masked.clean);
    }
  }

  private indexSchemas(clean: string): void {
    const lines = clean.split(/\r?\n/);
    const tableRegex = /^\s*create_table\s+["']([^"']+)["']/;
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex] ?? '';
      const match = tableRegex.exec(line);
      if (!match) continue;
      const indent = /^\s*/.exec(line)?.[0].length ?? 0;
      const block = indentedBlock(lines, lineIndex, indent);
      const fields = new Map<string, BodyType>();
      for (const bodyLine of lines.slice(block.start, block.end)) {
        const fieldMatch = /^\s*t\.(\w+)\s+["']([^"']+)["'](.*)$/.exec(bodyLine);
        if (!fieldMatch) continue;
        const type = fieldMatch[1] ?? '';
        const name = fieldMatch[2] ?? '';
        const options = fieldMatch[3] ?? '';
        if (type === 'index' || type === 'timestamps' || type === 'references' || type === 'belongs_to') continue;
        const base = rubyTypeToBody(type);
        fields.set(name, /array:\s*true/.test(options) ? { kind: 'array' } : base);
      }
      this.schemas.set(match[1] ?? '', { table: match[1] ?? '', fields });
    }
  }

  private indexControllers(file: string, clean: string, code: string): void {
    if (!/class\s+[A-Za-z_]\w*Controller\b/.test(code)) return;
    const lines = clean.split(/\r?\n/);
    const classRegex = /^\s*class\s+([A-Za-z_]\w*)Controller\b/;
    let currentController = '';
    let classIndent = 0;
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const line = lines[lineIndex] ?? '';
      const classMatch = classRegex.exec(line);
      if (classMatch) {
        currentController = (classMatch[1] ?? '')
          .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
          .toLowerCase();
        classIndent = /^\s*/.exec(line)?.[0].length ?? 0;
        continue;
      }
      if (currentController === '') continue;
      const indent = /^\s*/.exec(line)?.[0].length ?? 0;
      if (indent <= classIndent && /^\s*end\b/.test(line)) {
        currentController = '';
        continue;
      }
      const defMatch = /^\s*def\s+([A-Za-z_]\w*[!?]?)\b/.exec(line);
      if (!defMatch) continue;
      const method = extractRubyMethodBody(lines, lineIndex);
      const name = defMatch[1] ?? '';
      const record: RubyMethod = {
        controller: currentController,
        name,
        body: method.body,
        file,
        line: lineIndex + 1,
      };
      if (name.endsWith('_params')) {
        const map = this.helperBodies.get(currentController) ?? new Map<string, string>();
        map.set(name, method.body);
        this.helperBodies.set(currentController, map);
      } else {
        this.methods.set(`${currentController}#${name}`, record);
      }
    }
  }

  private indexRoutes(clean: string): void {
    const lines = clean.split(/\r?\n/);
    for (const line of lines) {
      const resourcesMatch = /^\s*resources\s+:([a-z_]+)(.*)$/.exec(line);
      if (resourcesMatch) {
        const controller = resourcesMatch[1] ?? '';
        const options = resourcesMatch[2] ?? '';
        const onlyMatch = /only:\s*\[([^\]]*)\]/.exec(options);
        const only = onlyMatch
          ? Array.from(onlyMatch[1]?.matchAll(/:([a-z_]+)/g) ?? []).map((item) => item[1] ?? '')
          : null;
        const include = (action: string): boolean => only === null || only.includes(action);
        if (include('index')) this.routes.push({ verb: 'GET', path: `/${controller}`, controller, action: 'index' });
        if (include('show')) this.routes.push({ verb: 'GET', path: `/${controller}/:id`, controller, action: 'show' });
        if (include('create')) this.routes.push({ verb: 'POST', path: `/${controller}`, controller, action: 'create' });
        if (include('update')) {
          this.routes.push({ verb: 'PATCH', path: `/${controller}/:id`, controller, action: 'update' });
          this.routes.push({ verb: 'PUT', path: `/${controller}/:id`, controller, action: 'update' });
        }
        if (include('destroy')) this.routes.push({ verb: 'DELETE', path: `/${controller}/:id`, controller, action: 'destroy' });
        continue;
      }
      const routeMatch =
        /^\s*(get|post|put|patch|delete)\s+["']([^"']+)["']\s*(?:,\s*to:\s*|=>\s*)["']([^"']+)#([^"']+)["']/.exec(
          line,
        );
      if (routeMatch) {
        this.routes.push({
          verb: (routeMatch[1] ?? 'get').toUpperCase(),
          path: routeMatch[2] ?? '/',
          controller: routeMatch[3] ?? '',
          action: routeMatch[4] ?? '',
        });
      }
    }
  }

  private permitFields(controller: string, body: string): { found: boolean; fields: BodyField[] } {
    let text = body;
    if (!/params\s*\./.test(text)) {
      const helperCall = /\b([a-z_]+_params)\b/.exec(text);
      if (helperCall) {
        const helper = this.helperBodies.get(controller)?.get(helperCall[1] ?? '');
        if (helper) text = helper;
      }
    }
    const permitMatch = /params\s*\.(?:require\s*\([^)]*\)\s*\.\s*)?permit\s*\(([\s\S]*?)\)/.exec(text);
    const expectMatch = /params\s*\.expect\s*\(([\s\S]*?)\)/.exec(text);
    const source = permitMatch?.[1] ?? expectMatch?.[1];
    if (source === undefined) return { found: false, fields: [] };
    const schema = this.schemas.get(controller);
    const fields: BodyField[] = [];
    for (const rawToken of splitTopLevelText(source)) {
      const token = rawToken.trim();
      if (token === '') continue;
      const hash = /^:?([a-z_]\w*)\s*:\s*(\[\]|:\w+|['"][^'"]*['"])/.exec(token);
      if (hash) {
        const name = hash[1] ?? '';
        const type = hash[2] === '[]' ? { kind: 'array' as const } : STRING_TYPE;
        fields.push({ name, type });
        continue;
      }
      const symbol = /^:([a-z_]\w*)$/.exec(token) ?? /^["']([a-z_]\w*)["']$/.exec(token);
      if (!symbol) continue;
      const name = symbol[1] ?? '';
      const schemaType = schema?.fields.get(name) ?? STRING_TYPE;
      fields.push({ name, type: schemaType });
    }
    return { found: true, fields };
  }

  private buildBody(fields: BodyField[]): RequestBody {
    return bodyFromCatalog({
      root: { kind: 'object', fields },
      definitions: new Map<string, BodyDefinition>(),
    });
  }

  parseFile(file: string): SourceEndpoint[] {
    const endpoints: SourceEndpoint[] = [];
    const code = this.codeByFile.get(file) ?? '';
    for (const route of this.routes) {
      const method = this.methods.get(`${route.controller}#${route.action}`);
      if (!method) continue;
      if (method.file !== file) continue;
      if (!isHttpMethod(route.verb)) continue;
      let body: RequestBody | undefined;
      if (route.verb !== 'GET' && route.verb !== 'HEAD') {
        const permitted = this.permitFields(route.controller, method.body);
        if (permitted.found) body = this.buildBody(permitted.fields);
        else if (/\bparams\b/.test(method.body)) body = { mode: 'json', raw: '{}' };
      }
      endpoints.push({
        file,
        line: method.line,
        method: route.verb,
        path: route.path,
        name: `${route.controller}.${route.action}`,
        framework: 'Rails',
        ...(body ? { body } : {}),
      });
    }
    return endpoints;
  }
}
