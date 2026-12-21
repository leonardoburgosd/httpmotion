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

const SOURCE_EXTENSIONS = new Set(['.cs', '.ts', '.js', '.mjs', '.cjs']);
const MAX_FILES = 400;
const MAX_DEPTH = 8;
const MAX_FILE_BYTES = 300_000;
const MAX_ENDPOINTS = 1000;

/** Blanks out comments while keeping line numbers intact. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, (_match, prefix: string) => prefix);
}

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

  const mapRegex = /\.\s*Map(Get|Post|Put|Patch|Delete|Head|Options)\s*\(\s*"([^"]*)"/g;
  for (
    let mapped = mapRegex.exec(text);
    mapped !== null && endpoints.length < MAX_ENDPOINTS;
    mapped = mapRegex.exec(text)
  ) {
    const verb = (mapped[1] ?? 'Get').toUpperCase();
    if (!isHttpMethod(verb)) continue;

    const routePath = mapped[2] ?? '/';
    endpoints.push({
      file,
      line: lineAt(text, mapped.index),
      method: verb,
      path: routePath.startsWith('/') ? routePath : `/${routePath}`,
      name: `Map${mapped[1]} ${routePath}`,
      framework: 'ASP.NET Core (minimal API)',
    });
  }

  return endpoints;
}

function detectJsFramework(source: string): string {
  if (/@nestjs\/common/.test(source)) return 'NestJS';
  if (/from\s+['"]fastify['"]/.test(source) || /require\(\s*['"]fastify['"]\s*\)/.test(source)) {
    return 'Fastify';
  }
  if (/from\s+['"]hono['"]/.test(source) || /require\(\s*['"]hono['"]\s*\)/.test(source)) {
    return 'Hono';
  }
  if (/['"]@koa\/router['"]/.test(source)) return 'Koa';
  return 'Express';
}

/** Express/Fastify/Hono style routes and NestJS decorators. */
function parseJavaScript(source: string, file: string): SourceEndpoint[] {
  const endpoints: SourceEndpoint[] = [];
  const text = stripComments(source);
  const framework = detectJsFramework(text);

  const routeRegex =
    /(?:^|[^\w$.])(?:app|router|server|api|fastify|hono|routes?)\s*\.\s*(get|post|put|patch|delete|head|options)\s*\(\s*['"`]([^'"`\n]+)['"`]/g;
  for (
    let route = routeRegex.exec(text);
    route !== null && endpoints.length < MAX_ENDPOINTS;
    route = routeRegex.exec(text)
  ) {
    const routePath = route[2] ?? '';
    if (!routePath.startsWith('/')) continue;

    const verb = (route[1] ?? 'get').toUpperCase();
    if (!isHttpMethod(verb)) continue;

    endpoints.push({
      file,
      line: lineAt(text, route.index),
      method: verb,
      path: routePath,
      name: `${verb} ${routePath}`,
      framework,
    });
  }

  interface ControllerInfo {
    index: number;
    name: string;
    route: string;
  }

  const controllers: ControllerInfo[] = [];
  const controllerRegex = /@Controller\s*\(\s*(?:['"`]([^'"`]*)['"`])?\s*\)/g;
  for (
    let controllerMatch = controllerRegex.exec(text);
    controllerMatch !== null;
    controllerMatch = controllerRegex.exec(text)
  ) {
    controllers.push({
      index: controllerMatch.index,
      name: /class\s+(\w+)/.exec(text.slice(controllerMatch.index, controllerMatch.index + 400))?.[1] ?? '',
      route: controllerMatch[1] ?? '',
    });
  }

  const controllerAt = (index: number): ControllerInfo | null => {
    let found: ControllerInfo | null = null;
    for (const info of controllers) {
      if (info.index <= index) found = info;
    }
    return found;
  };

  const nestRegex = /@(Get|Post|Put|Patch|Delete|Head|Options)\s*\(\s*(?:['"`]([^'"`]*)['"`])?\s*\)/g;
  for (
    let nest = nestRegex.exec(text);
    nest !== null && endpoints.length < MAX_ENDPOINTS;
    nest = nestRegex.exec(text)
  ) {
    const owner = controllerAt(nest.index);
    if (!owner) continue;

    const verb = (nest[1] ?? 'Get').toUpperCase();
    if (!isHttpMethod(verb)) continue;

    const tail = text.slice(nest.index + nest[0].length, nest.index + nest[0].length + 300);
    const methodName =
      /\n\s*(?:public\s+|private\s+|protected\s+|static\s+|async\s+)*([A-Za-z_$][\w$]*)\s*\(/.exec(tail)?.[1] ??
      '';

    endpoints.push({
      file,
      line: lineAt(text, nest.index),
      method: verb,
      path: joinRoute(owner.route, nest[2] ?? ''),
      name: [owner.name, methodName].filter((part) => part !== '').join('.') || `HTTP ${verb}`,
      framework: 'NestJS',
    });
  }

  return endpoints;
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

function isTestFile(fileName: string): boolean {
  return (
    /\.d\.ts$/i.test(fileName) ||
    /\.(spec|test)\.[cm]?[jt]sx?$/i.test(fileName) ||
    /\.(spec|test)\.cs$/i.test(fileName)
  );
}

/** Reads the project sources and returns every HTTP endpoint it can find. */
export async function scanEndpoints(rootPath: string): Promise<SourceEndpoint[]> {
  const root = path.resolve(rootPath);
  const endpoints: SourceEndpoint[] = [];
  const csSources: CSharpSourceFile[] = [];
  const batches: Array<
    | { kind: 'cs'; relativePath: string; content: string }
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
      } else if (extension === '.cs') {
        csSources.push({ relativePath: relative, content });
        batches.push({ kind: 'cs', relativePath: relative, content });
      } else {
        batches.push({ kind: 'endpoints', endpoints: parseJavaScript(content, relative) });
      }
    }
  }

  await walk(root, 0);

  const catalog = createCSharpCatalog(csSources);
  for (const batch of batches) {
    if (batch.kind === 'endpoints') {
      endpoints.push(...batch.endpoints);
      continue;
    }
    try {
      endpoints.push(...parseCSharp(batch.content, batch.relativePath, catalog));
    } catch {
      // Un archivo C# malformado no debe tumbar el resto del escaneo.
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
