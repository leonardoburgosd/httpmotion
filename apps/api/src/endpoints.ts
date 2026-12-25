import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import {
  createId,
  isHttpMethod,
  isRequestFile,
  parseHttpFile,
  type SourceEndpoint,
} from '@httpmotion/shared';

import {
  buildCSharpBody,
  createCSharpCatalog,
  findFromBodyParameterType,
  maskCSharpCode,
  namespaceAt,
  stripCSharpComments,
  type CSharpCatalog,
  type CSharpSourceFile,
} from './csharp-body.js';
import { parseJsFileEndpoints } from './js-endpoints.js';
import { JsProject, type JsSourceFile } from './js-types.js';
import { GoProject, JvmProject } from './jvm-go-endpoints.js';
import type { LanguageSourceFile } from './language-syntax.js';
import { PhpProject, RubyProject } from './php-ruby-endpoints.js';
import { PythonProject } from './python-endpoints.js';
import { ElixirProject, RustProject } from './rust-elixir-endpoints.js';
import { splitTopLevel } from './body-schema.js';

/** Folders that never hold application sources and can be huge. */
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  '.idea',
  '.vscode',
  'dist',
  'build',
  'out',
  'target',
  'bin',
  'obj',
  'coverage',
  '.next',
  '.nuxt',
  '.output',
  '.turbo',
  '.cache',
  'vendor',
  'venv',
  '.venv',
  '__pycache__',
]);

const SOURCE_EXTENSIONS = new Set([
  '.cs',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.java',
  '.kt',
  '.kts',
  '.go',
  '.php',
  '.rb',
  '.rs',
  '.ex',
  '.exs',
  '.dart',
  '.swift',
  '.scala',
  '.groovy',
  '.lua',
  '.pl',
  '.pm',
  '.fs',
  '.vb',
]);
const MAX_FILES = 400;
const MAX_DEPTH = 8;
const MAX_FILE_BYTES = 300_000;
const MAX_ENDPOINTS = 1000;

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let position = 0; position < index; position += 1) {
    if (source[position] === '\n') line += 1;
  }
  return line;
}

function joinRoute(base: string, action: string): string {
  const parts = [base, action]
    .map((part) => part.trim().replace(/^\/+|\/+$/g, ''))
    .filter((part) => part !== '');

  return `/${parts.join('/')}`;
}

function expandRoute(route: string, controller: string, action: string): string {
  return route.replace(/\[controller\]/gi, controller).replace(/\[action\]/gi, action);
}

/** Text from an index up to the end of that declaration (`;` or `{`). */
function signatureAfter(source: string, code: string, index: number): string {
  const end = code.slice(index).search(/[;{]/);
  return end === -1 ? source.slice(index) : source.slice(index, index + end);
}

/**
 * Text since the previous statement/block boundary, which is where the attributes of a
 * class declaration live. Unlike a bracket regex it tolerates routes like
 * `[Route("api/[controller]")]`.
 */
function attributeRegionBefore(source: string, index: number): string {
  const region = source.slice(Math.max(0, index - 1500), index);
  const boundary = Math.max(
    region.lastIndexOf(';'),
    region.lastIndexOf('{'),
    region.lastIndexOf('}'),
  );

  return boundary === -1 ? region : region.slice(boundary + 1);
}

/** Collects the `[...]` attribute groups written immediately above an index. */
function attributeBlockBefore(source: string, index: number): string {
  let cursor = index;
  let start = index;

  for (;;) {
    let position = cursor;
    while (position > 0 && /\s/.test(source[position - 1] ?? '')) position -= 1;

    if (position === 0 || source[position - 1] !== ']') {
      start = position;
      break;
    }

    let depth = 0;
    let opener = -1;
    for (let scan = position - 1; scan >= 0; scan -= 1) {
      if (source[scan] === ']') depth += 1;
      else if (source[scan] === '[') {
        depth -= 1;
        if (depth === 0) {
          opener = scan;
          break;
        }
      }
    }

    if (opener === -1) {
      start = position;
      break;
    }

    start = opener;
    cursor = opener;
  }

  return source.slice(start, index);
}

/** ASP.NET Core controllers (`[HttpGet]`, `[Route]`) and minimal APIs (`MapGet`). */
function parseCSharp(source: string, file: string, catalog: CSharpCatalog | null): SourceEndpoint[] {
  const endpoints: SourceEndpoint[] = [];
  const text = stripCSharpComments(source);
  const code = maskCSharpCode(source);

  interface ClassInfo {
    index: number;
    name: string;
    route: string;
    authorize: boolean;
  }

  const classes: ClassInfo[] = [];
  const classRegex = /class\s+(\w+)/g;
  for (
    let classMatch = classRegex.exec(text);
    classMatch !== null;
    classMatch = classRegex.exec(text)
  ) {
    const attributes = attributeRegionBefore(text, classMatch.index);
    classes.push({
      index: classMatch.index,
      name: classMatch[1] ?? '',
      route: /\[Route\s*\(\s*"([^"]*)"\s*\)/.exec(attributes)?.[1] ?? '',
      authorize: /\[Authorize\b/.test(attributes),
    });
  }

  const classAt = (index: number): ClassInfo | null => {
    let found: ClassInfo | null = null;
    for (const info of classes) {
      if (info.index <= index) found = info;
    }
    return found;
  };

  const actionRegex = /\[Http(Get|Post|Put|Patch|Delete|Head|Options)\b\s*(?:\(([^)]*)\))?\s*\]/g;
  for (
    let action = actionRegex.exec(text);
    action !== null && endpoints.length < MAX_ENDPOINTS;
    action = actionRegex.exec(text)
  ) {
    const verb = (action[1] ?? 'Get').toUpperCase();
    if (!isHttpMethod(verb)) continue;

    const attributeRoute = /["']([^"']*)["']/.exec(action[2] ?? '')?.[1] ?? '';
    const block = `${attributeBlockBefore(text, action.index)}${action[0]}`;
    const blockRoute = /\[Route\s*\(\s*"([^"]*)"\s*\)/.exec(block)?.[1] ?? '';
    const tail = signatureAfter(text, code, action.index + action[0].length);
    const methodName =
      /\b(?:public|internal|protected|private)\s+(?:static\s+)?(?:async\s+)?[\w<>[\],?.]+\s+(\w+)\s*\(/.exec(
        tail,
      )?.[1] ?? '';

    const owner = classAt(action.index);
    const controller = (owner?.name ?? '').replace(/Controller$/, '');
    const route = expandRoute(attributeRoute || blockRoute, controller, methodName);
    const base = expandRoute(owner?.route ?? '', controller, methodName);
    const authorize = owner?.authorize === true || /\[Authorize\b/.test(block);
    const fromBodyType = findFromBodyParameterType(tail);
    let raw = '{}';
    if (fromBodyType !== null && catalog !== null && fromBodyType !== '') {
      try {
        raw = buildCSharpBody(catalog, {
          typeText: fromBodyType,
          controllerNamespace: namespaceAt(source, action.index),
          controllerFile: file,
        }).raw;
      } catch {
        raw = '{}';
      }
    }

    endpoints.push({
      file,
      line: lineAt(text, action.index),
      method: verb,
      path: joinRoute(base, route),
      name: [controller, methodName].filter((part) => part !== '').join('.') || `HTTP ${verb}`,
      framework: 'ASP.NET Core',
      ...(authorize
        ? { headers: [{ id: createId(), key: 'Authorization', value: 'Bearer ', enabled: true }] }
        : {}),
      ...(fromBodyType !== null ? { body: { mode: 'json' as const, raw } } : {}),
    });
  }

  const mapRegex = /\.\s*Map(Get|Post|Put|Patch|Delete|Head|Options)\s*\(\s*["']([^"']*)["']/g;
  for (
    let mapped = mapRegex.exec(text);
    mapped !== null && endpoints.length < MAX_ENDPOINTS;
    mapped = mapRegex.exec(text)
  ) {
    const verb = (mapped[1] ?? 'Get').toUpperCase();
    if (!isHttpMethod(verb)) continue;

    const routePath = mapped[2] ?? '/';
    const afterRoute = mapped.index + mapped[0].length;
    let fromBodyType: string | null = null;
    if (verb !== 'GET' && verb !== 'HEAD') {
      const bodyParams = minimalApiBodyParams(code, afterRoute);
      if (bodyParams !== null) {
        fromBodyType = findFromBodyParameterType(`(${bodyParams})`);
        if (fromBodyType === null) fromBodyType = minimalApiDtoType(bodyParams);
      }
    }
    let raw = '{}';
    if (fromBodyType !== null && fromBodyType !== '' && catalog !== null) {
      try {
        raw = buildCSharpBody(catalog, {
          typeText: fromBodyType,
          controllerNamespace: namespaceAt(source, mapped.index),
          controllerFile: file,
        }).raw;
      } catch {
        raw = '{}';
      }
    }
    endpoints.push({
      file,
      line: lineAt(text, mapped.index),
      method: verb,
      path: routePath.startsWith('/') ? routePath : `/${routePath}`,
      name: `Map${mapped[1]} ${routePath}`,
      framework: 'ASP.NET Core (minimal API)',
      ...(fromBodyType !== null ? { body: { mode: 'json' as const, raw } } : {}),
    });
  }

  return endpoints;
}

/** Extrae los parámetros de la lambda de un `MapPost`/`MapPut`... a partir del cierre de la ruta. */
function minimalApiBodyParams(code: string, afterRoute: number): string | null {
  let cursor = afterRoute;
  while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
  if (code[cursor] !== ',') return null;
  cursor += 1;
  while (cursor < code.length && /\s/.test(code[cursor] ?? '')) cursor += 1;
  if (code[cursor] !== '(') return null;
  let depth = 0;
  for (let index = cursor; index < code.length; index += 1) {
    const ch = code[index] ?? '';
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return code.slice(cursor + 1, index);
    }
  }
  return null;
}

const MINIMAL_API_NON_BODY_TYPES = new Set([
  'string',
  'int',
  'long',
  'short',
  'byte',
  'bool',
  'decimal',
  'double',
  'float',
  'char',
  'Guid',
  'DateTime',
  'DateTimeOffset',
  'DateOnly',
  'TimeOnly',
  'TimeSpan',
  'Uri',
  'CancellationToken',
  'HttpContext',
  'HttpRequest',
  'HttpResponse',
  'ClaimsPrincipal',
  'IFormFile',
  'IFormFileCollection',
  'IServiceProvider',
  'Stream',
  'object',
]);

function minimalApiDtoType(params: string): string | null {
  for (const rawPart of splitTopLevel(params)) {
    let part = rawPart.trim();
    if (part === '') continue;
    while (part.startsWith('[')) {
      const close = part.indexOf(']');
      if (close === -1) break;
      const attribute = part.slice(0, close + 1);
      if (/\[(?:FromRoute|FromQuery|FromHeader|FromServices|FromForm)\b/.test(attribute)) {
        part = '';
        break;
      }
      part = part.slice(close + 1).trim();
    }
    if (part === '') continue;
    part = part.replace(/^(?:ref|out|in|params)\s+/, '').trim();
    const match = /^([A-Za-z_][\w.]*(?:<[^>]*>)?(?:\[\])?)\s+([A-Za-z_]\w*)$/.exec(part);
    if (!match) continue;
    const typeName = (match[1] ?? '').replace(/\?$/, '');
    if (typeName === '' || MINIMAL_API_NON_BODY_TYPES.has(typeName)) continue;
    if (/^(?:ILogger|IEnumerable|IAsyncEnumerable|List|IList|ICollection|Dictionary|IDictionary|Task|ValueTask|ActionResult|IActionResult)/.test(typeName)) {
      continue;
    }
    return typeName;
  }
  return null;
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

function isTestFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return (
    /\.d\.ts$/i.test(fileName) ||
    /\.(spec|test)\.[cm]?[jt]sx?$/i.test(fileName) ||
    /\.(spec|test)\.cs$/i.test(fileName) ||
    /^(?:test_.*|.*_test)\.py$/i.test(fileName) ||
    /^(?:conftest|setup|settings)\.py$/i.test(fileName) ||
    /(?:test|tests|spec|it)\.(?:java|kt|kts|cs|php|rb|swift|scala)$/i.test(fileName) ||
    /_test\.go$/i.test(fileName) ||
    /\.(?:generated|designer|g|pb|freezed)\.[^.]+$/i.test(fileName) ||
    /\.min\.(?:js|css)$/i.test(fileName) ||
    /\.bundle\.js$/i.test(fileName) ||
    /\.(?:g|freezed)\.dart$/i.test(fileName) ||
    lower === 'package-lock.json'
  );
}

function maskGenericSource(source: string): { clean: string; code: string } {
  const cleanOut: string[] = [];
  const codeOut: string[] = [];
  let index = 0;
  while (index < source.length) {
    const ch = source[index] ?? '';
    const next = source[index + 1] ?? '';
    if ((ch === '/' && next === '/') || (ch === '-' && next === '-') || ch === '#') {
      let end = index;
      while (end < source.length && source[end] !== '\n' && source[end] !== '\r') end += 1;
      const blank = source.slice(index, end).replace(/[^\r\n]/g, ' ');
      cleanOut.push(blank);
      codeOut.push(blank);
      index = end;
      continue;
    }
    if (ch === '/' && next === '*') {
      let end = index + 2;
      while (end < source.length && !(source[end] === '*' && source[end + 1] === '/')) end += 1;
      if (end < source.length) end += 2;
      const blank = source.slice(index, end).replace(/[^\r\n]/g, ' ');
      cleanOut.push(blank);
      codeOut.push(blank);
      index = end;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      let end = index + 1;
      while (end < source.length) {
        const current = source[end] ?? '';
        if (current === '\\') {
          end += 2;
          continue;
        }
        if (current === quote) {
          end += 1;
          break;
        }
        if (quote !== '`' && (current === '\n' || current === '\r')) break;
        end += 1;
      }
      const segment = source.slice(index, end);
      cleanOut.push(segment);
      if (segment.length >= 2 && segment.endsWith(quote)) {
        codeOut.push(`${quote}${segment.slice(1, -1).replace(/[^\r\n]/g, ' ')}${quote}`);
      } else {
        codeOut.push(segment.replace(/[^\r\n]/g, ' '));
      }
      index = end;
      continue;
    }
    cleanOut.push(ch);
    codeOut.push(ch);
    index += 1;
  }
  return { clean: cleanOut.join(''), code: codeOut.join('') };
}

function readGenericString(clean: string, code: string, quoteIndex: number): string | null {
  const quote = code[quoteIndex] ?? '';
  if (quote !== '"' && quote !== "'" && quote !== '`') return null;
  let end = quoteIndex + 1;
  while (end < code.length) {
    const ch = code[end] ?? '';
    if (ch === '\\') {
      end += 2;
      continue;
    }
    if (ch === quote) {
      const raw = clean.slice(quoteIndex + 1, end);
      return raw.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_match, escaped: string) => {
        if (escaped.startsWith('u')) return String.fromCharCode(Number.parseInt(escaped.slice(1), 16));
        const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', '\\': '\\', "'": "'", '"': '"', '`': '`' };
        return map[escaped] ?? escaped;
      });
    }
    if (ch === '\n' || ch === '\r') return null;
    end += 1;
  }
  return null;
}

function genericBodySignal(text: string): boolean {
  return (
    /\b(?:req|request|ctx|context|c)\s*\.\s*(?:body|json|get_json|json\s*\()/.test(text) ||
    /\b(?:readAsString|jsonDecode|bodyParser|ShouldBind\w*|Bind\w*|BodyParser|fromJson|decodeJson)\b/.test(text) ||
    /@Body\b/.test(text) ||
    /\bjson\s*\.\s*(?:load|loads|parse)\b/.test(text) ||
    /\b(?:get_json|getJson|body_json|request_body)\b/.test(text)
  );
}

function matchingDelimiterGeneric(text: string, open: number, openChar: string, closeChar: string): number {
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

const GENERIC_CLIENT_RECEIVERS = new Set([
  'http',
  'https',
  'client',
  'axios',
  'dio',
  'fetch',
  'request',
  'requests',
  'session',
  'got',
  'superagent',
  'ky',
  'apiClient',
]);

/** Respaldo genérico para lenguajes/frameworks sin adaptador específico. */
function parseGenericEndpoints(file: string, source: string): SourceEndpoint[] {
  const { clean, code } = maskGenericSource(source);
  const endpoints: SourceEndpoint[] = [];
  const seen = new Set<string>();

  const addEndpoint = (
    rawVerb: string,
    routePath: string,
    index: number,
    segment: string,
  ): void => {
    const verb = rawVerb.toUpperCase();
    if (!isHttpMethod(verb)) return;
    if (!routePath.startsWith('/')) return;
    const key = `${verb} ${routePath} ${index}`;
    if (seen.has(key)) return;
    seen.add(key);
    const body =
      verb !== 'GET' && verb !== 'HEAD' && genericBodySignal(segment)
        ? { mode: 'json' as const, raw: '{}' }
        : undefined;
    endpoints.push({
      file,
      line: lineAt(code, index),
      method: verb,
      path: routePath,
      name: `${verb} ${routePath}`,
      framework: 'REST',
      ...(body ? { body } : {}),
    });
  };

  const decoratorRegex = /@(Get|Post|Put|Patch|Delete|Head|Options)\s*\(/g;
  for (let match = decoratorRegex.exec(code); match !== null && endpoints.length < MAX_ENDPOINTS; match = decoratorRegex.exec(code)) {
    let quoteIndex = match.index + match[0].length;
    while (quoteIndex < code.length && /\s/.test(code[quoteIndex] ?? '')) quoteIndex += 1;
    const routePath = readGenericString(clean, code, quoteIndex);
    if (!routePath) continue;
    const segment = clean.slice(match.index, Math.min(clean.length, match.index + 4000));
    addEndpoint(match[1] ?? 'GET', routePath, match.index, segment);
  }

  const routeCallRegex =
    /\b([A-Za-z_$][\w$]*)\s*\.\s*(get|post|put|patch|delete|head|options)\s*\(\s*(['"`])/g;
  for (let match = routeCallRegex.exec(code); match !== null && endpoints.length < MAX_ENDPOINTS; match = routeCallRegex.exec(code)) {
    const receiver = match[1] ?? '';
    if (GENERIC_CLIENT_RECEIVERS.has(receiver)) continue;
    const quoteIndex = match.index + match[0].length - 1;
    const routePath = readGenericString(clean, code, quoteIndex);
    if (!routePath) continue;
    const open = code.indexOf('(', match.index);
    const close = open === -1 ? -1 : matchingDelimiterGeneric(code, open, '(', ')');
    const segment =
      open === -1
        ? clean.slice(match.index, Math.min(clean.length, match.index + 3000))
        : clean.slice(open, close === -1 ? Math.min(clean.length, open + 4000) : close + 1);
    addEndpoint(match[2] ?? 'GET', routePath, match.index, segment);
  }

  const routeMethodRegex =
    /\b(?:route|routes|router|register|add|handle|endpoint|mount)\s*\(\s*(['"])(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\1\s*,\s*(['"])([^'"]*)\3/gi;
  for (let match = routeMethodRegex.exec(clean); match !== null && endpoints.length < MAX_ENDPOINTS; match = routeMethodRegex.exec(clean)) {
    const open = clean.indexOf('(', match.index);
    const close = open === -1 ? -1 : matchingDelimiterGeneric(clean, open, '(', ')');
    const segment = close === -1 ? clean.slice(match.index, match.index + 3000) : clean.slice(open, close + 1);
    addEndpoint(match[2] ?? 'GET', match[4] ?? '', match.index, segment);
  }

  const arrayRouteRegex =
    /\[\s*(['"])(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\1\s*,\s*(['"])(\/[^'"]*)\3/g;
  for (let match = arrayRouteRegex.exec(clean); match !== null && endpoints.length < MAX_ENDPOINTS; match = arrayRouteRegex.exec(clean)) {
    const open = clean.lastIndexOf('[', match.index + 1);
    const close = open === -1 ? -1 : matchingDelimiterGeneric(clean, open, '[', ']');
    const segment = close === -1 ? clean.slice(match.index, match.index + 3000) : clean.slice(open, close + 1);
    addEndpoint(match[2] ?? 'GET', match[4] ?? '', match.index, segment);
  }

  const bareRouteRegex = /\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\/[A-Za-z0-9_\-./{}:]+)/g;
  for (let match = bareRouteRegex.exec(code); match !== null && endpoints.length < MAX_ENDPOINTS; match = bareRouteRegex.exec(code)) {
    const segment = clean.slice(match.index, Math.min(clean.length, match.index + 3000));
    addEndpoint(match[1] ?? 'GET', match[2] ?? '', match.index, segment);
  }

  const methodStringRegex = /\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b\s*,?\s*(['"`])/g;
  for (let match = methodStringRegex.exec(code); match !== null && endpoints.length < MAX_ENDPOINTS; match = methodStringRegex.exec(code)) {
    const quoteIndex = match.index + match[0].length - 1;
    const routePath = readGenericString(clean, code, quoteIndex);
    if (!routePath) continue;
    const segment = clean.slice(match.index, Math.min(clean.length, match.index + 3000));
    addEndpoint(match[1] ?? 'GET', routePath, match.index, segment);
  }

  return endpoints;
}

/** Reads the project sources and returns every HTTP endpoint it can find. */
export async function scanEndpoints(rootPath: string): Promise<SourceEndpoint[]> {
  const root = path.resolve(rootPath);
  const endpoints: SourceEndpoint[] = [];
  const csSources: CSharpSourceFile[] = [];
  const jsSources: JsSourceFile[] = [];
  const pythonSources: LanguageSourceFile[] = [];
  const jvmSources: LanguageSourceFile[] = [];
  const goSources: LanguageSourceFile[] = [];
  const phpSources: LanguageSourceFile[] = [];
  const rubySources: LanguageSourceFile[] = [];
  const rustSources: LanguageSourceFile[] = [];
  const elixirSources: LanguageSourceFile[] = [];
  const batches: Array<
    | { kind: 'cs'; relativePath: string; content: string }
    | { kind: 'js'; relativePath: string; content: string }
    | { kind: 'py'; relativePath: string; content: string }
    | { kind: 'jvm'; relativePath: string; content: string }
    | { kind: 'go'; relativePath: string; content: string }
    | { kind: 'php'; relativePath: string; content: string }
    | { kind: 'ruby'; relativePath: string; content: string }
    | { kind: 'rust'; relativePath: string; content: string }
    | { kind: 'elixir'; relativePath: string; content: string }
    | { kind: 'generic'; relativePath: string; content: string }
    | { kind: 'endpoints'; endpoints: SourceEndpoint[] }
  > = [];
  let filesRead = 0;

  async function walk(directory: string, depth: number): Promise<void> {
    if (depth > MAX_DEPTH || filesRead >= MAX_FILES) return;

    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);

    for (const entry of entries) {
      if (filesRead >= MAX_FILES) return;
      if (entry.name.startsWith('.') && entry.isDirectory()) continue;

      const fullPath = path.join(directory, entry.name);

      if (entry.isDirectory()) {
        if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
        await walk(fullPath, depth + 1);
        continue;
      }

      if (!entry.isFile()) continue;

      const extension = path.extname(entry.name).toLowerCase();
      const requestFile = isRequestFile(entry.name);
      if (!requestFile && !SOURCE_EXTENSIONS.has(extension)) continue;
      if (isTestFile(entry.name)) continue;

      const info = await stat(fullPath).catch(() => null);
      if (!info || info.size > MAX_FILE_BYTES) continue;

      const content = await readFile(fullPath, 'utf8').catch(() => null);
      if (content === null) continue;

      filesRead += 1;
      const relative = toPosix(path.relative(root, fullPath));

      if (requestFile) {
        const parsed: SourceEndpoint[] = [];
        for (const request of parseHttpFile(content)) {
          parsed.push({
            file: relative,
            line: 0,
            method: request.method,
            path: request.url,
            name: request.name,
            framework: 'Archivo .http',
            headers: request.headers,
            body: request.body,
          });
        }
        batches.push({ kind: 'endpoints', endpoints: parsed });
        continue;
      }

      if (extension === '.cs') {
        csSources.push({ relativePath: relative, content });
        batches.push({ kind: 'cs', relativePath: relative, content });
      } else if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].includes(extension)) {
        jsSources.push({ relativePath: relative, content });
        batches.push({ kind: 'js', relativePath: relative, content });
      } else if (extension === '.py') {
        pythonSources.push({ relativePath: relative, content });
        batches.push({ kind: 'py', relativePath: relative, content });
      } else if (['.java', '.kt', '.kts'].includes(extension)) {
        jvmSources.push({ relativePath: relative, content });
        batches.push({ kind: 'jvm', relativePath: relative, content });
      } else if (extension === '.go') {
        goSources.push({ relativePath: relative, content });
        batches.push({ kind: 'go', relativePath: relative, content });
      } else if (extension === '.php') {
        phpSources.push({ relativePath: relative, content });
        batches.push({ kind: 'php', relativePath: relative, content });
      } else if (extension === '.rb') {
        rubySources.push({ relativePath: relative, content });
        batches.push({ kind: 'ruby', relativePath: relative, content });
      } else if (extension === '.rs') {
        rustSources.push({ relativePath: relative, content });
        batches.push({ kind: 'rust', relativePath: relative, content });
      } else if (extension === '.ex' || extension === '.exs') {
        elixirSources.push({ relativePath: relative, content });
        batches.push({ kind: 'elixir', relativePath: relative, content });
      } else {
        batches.push({ kind: 'generic', relativePath: relative, content });
      }
    }
  }

  await walk(root, 0);

  const catalog = createCSharpCatalog(csSources);
  const jsProject = new JsProject(jsSources);
  const pythonProject = new PythonProject(pythonSources);
  const jvmProject = new JvmProject(jvmSources);
  const goProject = new GoProject(goSources);
  const phpProject = new PhpProject(phpSources);
  const rubyProject = new RubyProject(rubySources);
  const rustProject = new RustProject(rustSources);
  const elixirProject = new ElixirProject(elixirSources);

  for (const batch of batches) {
    if (batch.kind === 'endpoints') {
      endpoints.push(...batch.endpoints);
      continue;
    }
    try {
      switch (batch.kind) {
        case 'cs':
          endpoints.push(...parseCSharp(batch.content, batch.relativePath, catalog));
          break;
        case 'js':
          endpoints.push(...parseJsFileEndpoints(jsProject, batch.relativePath));
          break;
        case 'py':
          endpoints.push(...pythonProject.parseFile(batch.relativePath));
          break;
        case 'jvm':
          endpoints.push(...jvmProject.parseFile(batch.relativePath));
          break;
        case 'go':
          endpoints.push(...goProject.parseFile(batch.relativePath));
          break;
        case 'php':
          endpoints.push(...phpProject.parseFile(batch.relativePath));
          break;
        case 'ruby':
          endpoints.push(...rubyProject.parseFile(batch.relativePath));
          break;
        case 'rust':
          endpoints.push(...rustProject.parseFile(batch.relativePath));
          break;
        case 'elixir':
          endpoints.push(...elixirProject.parseFile(batch.relativePath));
          break;
        case 'generic':
          endpoints.push(...parseGenericEndpoints(batch.relativePath, batch.content));
          break;
      }
    } catch {
      // Un archivo malformado no debe tumbar el resto del escaneo.
    }
  }

  return endpoints
    .slice(0, MAX_ENDPOINTS)
    .sort(
      (left, right) =>
        left.file.localeCompare(right.file, 'es') ||
        left.line - right.line ||
        left.path.localeCompare(right.path, 'es'),
    );
}

/** Best guess of the origin the project listens on, editable later in the UI. */
export async function guessBaseUrl(rootPath: string): Promise<string> {
  const root = path.resolve(rootPath);

  const launch = await readFile(path.join(root, 'Properties', 'launchSettings.json'), 'utf8').catch(
    () => '',
  );
  if (launch !== '') {
    try {
      const parsed = JSON.parse(launch) as {
        profiles?: Record<string, { applicationUrl?: string }>;
      };
      for (const profile of Object.values(parsed.profiles ?? {})) {
        const candidate = profile.applicationUrl
          ?.split(';')
          .map((url) => url.trim())
          .find((url) => /^https?:\/\//.test(url));
        if (candidate) return candidate.replace(/\/+$/, '');
      }
    } catch {
      // Ignore malformed files and keep looking.
    }
  }

  const env = await readFile(path.join(root, '.env'), 'utf8').catch(() => '');
  const port = /^\s*PORT\s*=\s*["']?(\d+)/m.exec(env)?.[1];
  if (port) return `http://localhost:${port}`;

  return 'http://localhost:3000';
}
