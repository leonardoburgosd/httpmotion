import { isHttpMethod, type SourceEndpoint } from '@httpmotion/shared';

import { joinRoutePath, lineNumberAt, splitTopLevel } from './body-schema.js';
import {
  callArgumentsAt,
  maskJsStrings,
  objectBodyAt,
  parseJsValue,
  parseLiteralAt,
  splitCallArguments,
  stripJsComments,
} from './js-syntax.js';
import type { JsProject } from './js-types.js';

function detectFramework(source: string): string {
  if (/@nestjs\/common/.test(source) || /@Controller\s*\(/.test(source)) return 'NestJS';
  if (/from\s+['"]fastify['"]/.test(source) || /require\(\s*['"]fastify['"]\s*\)/.test(source)) {
    return 'Fastify';
  }
  if (/from\s+['"]hono['"]/.test(source) || /require\(\s*['"]hono['"]\s*\)/.test(source)) {
    return 'Hono';
  }
  if (/['"]@koa\/router['"]/.test(source) || /from\s+['"]koa['"]/.test(source)) return 'Koa';
  return 'Express';
}

function readStringAt(source: string, quoteIndex: number): { value: string; end: number } | null {
  const parsed = parseLiteralAt(source, quoteIndex);
  if (!parsed || typeof parsed.value !== 'string') return null;
  return { value: parsed.value, end: parsed.end };
}

function pathFromArgs(args: string): string {
  const trimmed = args.trim();
  if (trimmed === '') return '';
  if (trimmed.startsWith('"') || trimmed.startsWith("'") || trimmed.startsWith('`')) {
    const parsed = parseLiteralAt(trimmed, 0);
    if (parsed && typeof parsed.value === 'string') return parsed.value;
  }
  const pathMatch = /\bpath\s*:\s*/.exec(trimmed);
  if (pathMatch) {
    const parsed = parseLiteralAt(trimmed, pathMatch.index + pathMatch[0].length);
    if (parsed && typeof parsed.value === 'string') return parsed.value;
  }
  const quoted = /['"`]([^'"`]*)['"`]/.exec(trimmed);
  return quoted?.[1] ?? '';
}

interface MethodSignature {
  methodName: string;
  params: string;
  end: number;
}

/** Avanza sobre decoradores y devuelve la firma del método que sigue. */
function readMethodSignature(source: string, code: string, start: number): MethodSignature | null {
  let cursor = start;
  for (;;) {
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
    if (code[cursor] !== '@') break;
    const nameMatch = /^@[A-Za-z_$][\w$.]*/.exec(code.slice(cursor));
    if (!nameMatch) break;
    cursor += nameMatch[0].length;
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
    if (code[cursor] === '(') {
      // Encontrar el paréntesis de cierre correspondiente en el código enmascarado.
      let depth = 0;
      let end = cursor;
      for (; end < code.length; end += 1) {
        const ch = code[end] ?? '';
        if (ch === '(') depth += 1;
        else if (ch === ')') {
          depth -= 1;
          if (depth === 0) {
            end += 1;
            break;
          }
        }
      }
      cursor = end;
    }
  }

  const paren = code.indexOf('(', cursor);
  if (paren === -1) return null;
  const before = code.slice(cursor, paren);
  if (before.includes(';') || before.includes('{') || before.includes('}')) return null;
  const nameMatch = /([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*$/.exec(before);
  if (!nameMatch) return null;
  const closing = matchingParen(code, paren);
  if (closing === -1) return null;
  return {
    methodName: nameMatch[1] ?? '',
    params: source.slice(paren + 1, closing),
    end: closing + 1,
  };
}

function matchingParen(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    const ch = text[index] ?? '';
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function extractBodyParam(params: string): { found: boolean; typeText: string } {
  for (const rawPart of splitCallArguments(params)) {
    const bodyMatch = /@Body\b/.exec(rawPart);
    if (!bodyMatch) continue;
    let cursor = bodyMatch.index + bodyMatch[0].length;
    while (cursor < rawPart.length && /\s/.test(rawPart[cursor] ?? '')) cursor += 1;
    if (rawPart[cursor] === '(') {
      const close = matchingParen(rawPart, cursor);
      cursor = close === -1 ? rawPart.length : close + 1;
    }
    let rest = rawPart.slice(cursor).trim();
    while (rest.startsWith('@')) {
      const decorator = /^@[A-Za-z_$][\w$.]*/.exec(rest);
      if (!decorator) break;
      cursor = decorator[0].length;
      while (cursor < rest.length && /\s/.test(rest[cursor] ?? '')) cursor += 1;
      if (rest[cursor] === '(') {
        const close = matchingParen(rest, cursor);
        cursor = close === -1 ? rest.length : close + 1;
      }
      rest = rest.slice(cursor).trim();
      cursor = 0;
    }
    rest = rest.replace(/^(?:readonly\s+)+/, '');
    const colon = topLevelColon(rest);
    if (colon === -1) return { found: true, typeText: '' };
    let typeText = rest.slice(colon + 1).trim();
    const equals = topLevelChar(typeText, '=');
    if (equals !== -1) typeText = typeText.slice(0, equals).trim();
    return { found: true, typeText };
  }
  return { found: false, typeText: '' };
}

function topLevelColon(text: string): number {
  return topLevelChar(text, ':');
}

function topLevelChar(text: string, needle: string): number {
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
    else if (ch === needle && paren === 0 && bracket === 0 && brace === 0 && angle === 0) {
      return index;
    }
  }
  return -1;
}

function parseNestJs(project: JsProject, file: string, source: string): SourceEndpoint[] {
  const code = maskJsStrings(source);
  const endpoints: SourceEndpoint[] = [];

  interface ControllerInfo {
    index: number;
    name: string;
    route: string;
  }
  const controllers: ControllerInfo[] = [];
  const controllerRegex = /@Controller\b/g;
  for (let match = controllerRegex.exec(code); match !== null; match = controllerRegex.exec(code)) {
    let cursor = match.index + match[0].length;
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
    let args = '';
    if (code[cursor] === '(') {
      const parsedArgs = callArgumentsAt(source, cursor);
      if (parsedArgs === null) continue;
      args = parsedArgs;
      let depth = 0;
      for (let end = cursor; end < code.length; end += 1) {
        if (code[end] === '(') depth += 1;
        else if (code[end] === ')') {
          depth -= 1;
          if (depth === 0) {
            cursor = end + 1;
            break;
          }
        }
      }
    }
    const name = /\bclass\s+([A-Za-z_$][\w$]*)/.exec(code.slice(cursor))?.[1] ?? '';
    controllers.push({ index: match.index, name, route: pathFromArgs(args) });
  }
  const controllerAt = (index: number): ControllerInfo | null => {
    let found: ControllerInfo | null = null;
    for (const info of controllers) if (info.index <= index) found = info;
    return found;
  };

  const routeRegex = /@(Get|Post|Put|Patch|Delete|Head|Options)\b/g;
  for (
    let match = routeRegex.exec(code);
    match !== null && endpoints.length < 1000;
    match = routeRegex.exec(code)
  ) {
    const owner = controllerAt(match.index);
    if (!owner) continue;
    const verb = (match[1] ?? 'Get').toUpperCase();
    if (!isHttpMethod(verb)) continue;

    let cursor = match.index + match[0].length;
    while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
    let routePath = '';
    if (code[cursor] === '(') {
      const args = callArgumentsAt(source, cursor);
      if (args !== null) routePath = pathFromArgs(args);
      let depth = 0;
      for (let end = cursor; end < code.length; end += 1) {
        if (code[end] === '(') depth += 1;
        else if (code[end] === ')') {
          depth -= 1;
          if (depth === 0) {
            cursor = end + 1;
            break;
          }
        }
      }
    }
    const signature = readMethodSignature(source, code, cursor);
    if (!signature) continue;

    const bodyParam = extractBodyParam(signature.params);
    let body: SourceEndpoint['body'];
    if (bodyParam.found && verb !== 'GET' && verb !== 'HEAD') {
      const raw = bodyParam.typeText !== '' ? project.buildBodyForType(bodyParam.typeText, file).raw : '{}';
      body = { mode: 'json', raw };
    }

    endpoints.push({
      file,
      line: lineNumberAt(source, match.index),
      method: verb,
      path: joinRoutePath(owner.route, routePath),
      name: [owner.name, signature.methodName].filter((part) => part !== '').join('.') || `HTTP ${verb}`,
      framework: 'NestJS',
      ...(body ? { body } : {}),
    });
  }

  return endpoints;
}

/** Consume una expresión encadenada `z.object({...}).strict()` desde `start`. */
function consumeSchemaExpression(text: string, start: number): string {
  let cursor = start;
  const identifier = /^[A-Za-z_$][\w$]*/;
  const first = identifier.exec(text.slice(cursor));
  if (!first) return text.slice(start);
  cursor += first[0].length;
  for (;;) {
    let probe = cursor;
    while (probe < text.length && /\s/.test(text[probe] ?? '')) probe += 1;
    const ch = text[probe] ?? '';
    if (ch === '(' || ch === '[') {
      const close = matchingDelimiterAny(text, probe, ch, ch === '(' ? ')' : ']');
      if (close === -1) break;
      cursor = close + 1;
      continue;
    }
    if (ch === '.') {
      probe += 1;
      while (probe < text.length && /\s/.test(text[probe] ?? '')) probe += 1;
      const next = identifier.exec(text.slice(probe));
      if (!next) break;
      const property = next[0];
      if (property === 'parse' || property === 'safeParse' || property === 'validate' || property === 'parseAsync') {
        break;
      }
      cursor = probe + property.length;
      continue;
    }
    break;
  }
  return text.slice(start, cursor).trim();
}

function matchingDelimiterAny(text: string, open: number, openChar: string, closeChar: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (let index = open; index < text.length; index += 1) {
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
    if (ch === openChar) depth += 1;
    else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function extractSchemaExpression(project: JsProject, file: string, segment: string): string | null {
  const inlineMatch = /\b(?:z|Joi|yup|Yup)\s*\.\s*(?:object|array|union|record)\s*\(/.exec(segment);
  if (inlineMatch) return consumeSchemaExpression(segment, inlineMatch.index);
  const definitions = project.schemaDefinitions(file);
  let best: { index: number; expr: string } | null = null;
  for (const [name, expr] of definitions) {
    const regex = new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`);
    const match = regex.exec(segment);
    if (match && (best === null || match.index < best.index)) {
      best = { index: match.index, expr };
    }
  }
  return best?.expr ?? null;
}

function extractTypeScriptBodyType(segment: string): string | null {
  const requestMatch = /\bRequest\s*</.exec(segment);
  if (requestMatch) {
    const open = requestMatch.index + requestMatch[0].length - 1;
    const close = matchingDelimiterAny(segment, open, '<', '>');
    if (close !== -1) {
      const args = splitTopLevel(segment.slice(open + 1, close));
      if (args.length >= 3 && (args[2] ?? '').trim() !== '') return (args[2] ?? '').trim();
    }
  }
  const asMatch =
    /(?:req|request|c\.req|ctx\.req|ctx\.request)\.body\s+as\s+([A-Za-z_$][\w$]*(?:<[^>]*>)?(?:\[\])?)/.exec(
      segment,
    );
  if (asMatch) return asMatch[1] ?? null;
  const jsonMatch = /\.json\s*<\s*([^>]+)\s*>/.exec(segment);
  if (jsonMatch) return jsonMatch[1]?.trim() ?? null;
  const typedBodyMatch =
    /\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*:\s*([A-Za-z_$][\w$]*(?:<[^>]*>)?(?:\[\])?)\s*=\s*(?:req|request|c\.req|ctx\.request)\.body\b/.exec(
      segment,
    );
  if (typedBodyMatch) return typedBodyMatch[1] ?? null;
  return null;
}

function extractFastifyJsonSchema(segment: string): unknown {
  const schemaMatch = /\bschema\s*:\s*\{/.exec(segment);
  if (!schemaMatch) return undefined;
  const open = schemaMatch.index + schemaMatch[0].length - 1;
  const parsed = objectBodyAt(segment, open);
  if (!parsed) return undefined;
  const value = parseJsValue(`{${parsed.body}}`);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const schema = value as Record<string, unknown>;
    if (schema.body !== undefined) return schema.body;
  }
  return undefined;
}

function hasBodySignal(segment: string): boolean {
  return (
    /\b(?:req|request|c\.req|ctx\.req|ctx\.request)\.body\b/.test(segment) ||
    /\bc\.req\.json\s*\(/.test(segment) ||
    /\brequest\.json\s*\(/.test(segment) ||
    /\.json\s*<\s*[^>]+\s*>/.test(segment)
  );
}

function parseRoutes(project: JsProject, file: string, source: string, framework: string): SourceEndpoint[] {
  const code = maskJsStrings(source);
  const endpoints: SourceEndpoint[] = [];
  const routeRegex =
    /(?:^|[^\w$.])(?:app|router|server|api|fastify|hono|routes?)\s*\.\s*(get|post|put|patch|delete|head|options)\s*\(\s*(['"`])/g;
  for (
    let match = routeRegex.exec(code);
    match !== null && endpoints.length < 1000;
    match = routeRegex.exec(code)
  ) {
    const quoteIndex = match.index + match[0].length - 1;
    const routePathValue = readStringAt(source, quoteIndex);
    if (!routePathValue) continue;
    const routePath = routePathValue.value;
    if (!routePath.startsWith('/')) continue;
    const verb = (match[1] ?? 'get').toUpperCase();
    if (!isHttpMethod(verb)) continue;

    const openParen = code.indexOf('(', match.index);
    if (openParen === -1) continue;
    const args = callArgumentsAt(source, openParen);
    const segment = args ?? source.slice(openParen + 1, openParen + 4000);

    let body: SourceEndpoint['body'];
    if (verb !== 'GET' && verb !== 'HEAD') {
      if (framework === 'Fastify') {
        const jsonSchemaBody = extractFastifyJsonSchema(segment);
        if (jsonSchemaBody !== undefined) {
          body = project.buildBodyForJsonSchema(jsonSchemaBody);
        }
      }
      if (!body) {
        const schemaExpr = extractSchemaExpression(project, file, segment);
        if (schemaExpr) {
          const parsed = project.buildBodyForSchema(schemaExpr, file);
          body = parsed;
        }
      }
      if (!body) {
        const typeText = extractTypeScriptBodyType(segment);
        if (typeText) body = project.buildBodyForType(typeText, file);
      }
      if (!body && hasBodySignal(segment)) {
        body = { mode: 'json', raw: '{}' };
      }
    }

    endpoints.push({
      file,
      line: lineNumberAt(source, match.index),
      method: verb,
      path: routePath,
      name: `${verb} ${routePath}`,
      framework,
      ...(body ? { body } : {}),
    });
  }
  return endpoints;
}

/** Express/Fastify/Hono/Koa style routes and NestJS decorators. */
export function parseJsFileEndpoints(project: JsProject, file: string): SourceEndpoint[] {
  const source = stripJsComments(project.files.find((item) => item.relativePath === file)?.content ?? '');
  const framework = detectFramework(source);
  const endpoints: SourceEndpoint[] = [];
  if (framework === 'NestJS') {
    endpoints.push(...parseNestJs(project, file, source));
  }
  endpoints.push(...parseRoutes(project, file, source, framework === 'NestJS' ? 'Express' : framework));
  return endpoints;
}
