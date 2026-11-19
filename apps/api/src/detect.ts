import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import type { ProjectKind, ProjectStack } from '@httpmotion/shared';

/** Folders that never carry stack markers and can be huge. */
const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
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

const MAX_SCAN_DIRECTORIES = 60;
const MAX_SCAN_DEPTH = 2;
const MAX_TECHNOLOGIES = 10;

const FRONTEND_PACKAGES: Record<string, string> = {
  react: 'React',
  'react-dom': 'React',
  next: 'Next.js',
  vue: 'Vue',
  nuxt: 'Nuxt',
  '@angular/core': 'Angular',
  svelte: 'Svelte',
  '@sveltejs/kit': 'SvelteKit',
  astro: 'Astro',
  'solid-js': 'Solid',
  preact: 'Preact',
  gatsby: 'Gatsby',
  '@remix-run/react': 'Remix',
  'react-native': 'React Native',
  expo: 'Expo',
  vite: 'Vite',
  webpack: 'Webpack',
  tailwindcss: 'Tailwind CSS',
  jquery: 'jQuery',
};

const BACKEND_PACKAGES: Record<string, string> = {
  express: 'Express',
  fastify: 'Fastify',
  koa: 'Koa',
  '@nestjs/core': 'NestJS',
  hono: 'Hono',
  '@hapi/hapi': 'hapi',
  restify: 'Restify',
  '@apollo/server': 'Apollo Server',
  'apollo-server': 'Apollo Server',
  graphql: 'GraphQL',
  '@prisma/client': 'Prisma',
  prisma: 'Prisma',
  typeorm: 'TypeORM',
  sequelize: 'Sequelize',
  mongoose: 'Mongoose',
  'drizzle-orm': 'Drizzle',
  knex: 'Knex',
  'socket.io': 'Socket.IO',
};

/** Frameworks that render UI and serve requests at once. */
const FULLSTACK_PACKAGES = new Set([
  'next',
  'nuxt',
  '@sveltejs/kit',
  '@remix-run/react',
  'astro',
  'gatsby',
]);

interface Findings {
  languages: Set<string>;
  technologies: Set<string>;
  signals: Set<string>;
  frontend: boolean;
  backend: boolean;
  directoriesScanned: number;
}

function emptyFindings(): Findings {
  return {
    languages: new Set(),
    technologies: new Set(),
    signals: new Set(),
    frontend: false,
    backend: false,
    directoriesScanned: 0,
  };
}

async function readText(filePath: string, limit = 200_000): Promise<string> {
  const info = await stat(filePath).catch(() => null);
  if (!info?.isFile() || info.size > limit) return '';

  return readFile(filePath, 'utf8').catch(() => '');
}

/**
 * Inspects one folder for known project markers and records what it finds.
 * Never throws: a folder without permissions is simply skipped.
 */
async function inspectFolder(
  directory: string,
  root: string,
  findings: Findings,
  isRoot: boolean,
): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  if (entries.length === 0) return;

  const files = new Map<string, string>();
  for (const entry of entries) {
    if (entry.isFile()) files.set(entry.name.toLowerCase(), entry.name);
  }

  const has = (name: string) => files.has(name.toLowerCase());
  const signal = (name: string) => {
    if (findings.signals.size >= 6) return;
    const relative = path.relative(root, path.join(directory, name));
    findings.signals.add(relative.split(path.sep).join('/'));
  };

  if (has('package.json')) {
    signal(files.get('package.json') ?? 'package.json');
    findings.languages.add('Node.js');

    const raw = await readText(path.join(directory, files.get('package.json') ?? 'package.json'));
    const parsed = parseJson(raw) as {
      dependencies?: Record<string, unknown>;
      devDependencies?: Record<string, unknown>;
    } | null;
    const dependencies = Object.keys({
      ...(parsed?.dependencies ?? {}),
      ...(parsed?.devDependencies ?? {}),
    });

    if (dependencies.includes('typescript') || has('tsconfig.json')) {
      findings.languages.add('TypeScript');
    }

    for (const dependency of dependencies) {
      const frontendTech = FRONTEND_PACKAGES[dependency];
      if (frontendTech !== undefined) {
        findings.technologies.add(frontendTech);
        findings.frontend = true;
      }

      const backendTech = BACKEND_PACKAGES[dependency];
      if (backendTech !== undefined) {
        findings.technologies.add(backendTech);
        findings.backend = true;
      }

      if (FULLSTACK_PACKAGES.has(dependency)) {
        findings.frontend = true;
        findings.backend = true;
      }
    }
  }

  if (has('requirements.txt') || has('pyproject.toml') || has('pipfile') || has('manage.py')) {
    const marker = has('requirements.txt')
      ? (files.get('requirements.txt') ?? 'requirements.txt')
      : has('pyproject.toml')
        ? (files.get('pyproject.toml') ?? 'pyproject.toml')
        : has('pipfile')
          ? (files.get('pipfile') ?? 'Pipfile')
          : (files.get('manage.py') ?? 'manage.py');

    signal(marker);
    findings.languages.add('Python');

    const body = (await readText(path.join(directory, marker))).toLowerCase();
    const pythonBackend: Array<[string, string]> = [
      ['fastapi', 'FastAPI'],
      ['django', 'Django'],
      ['flask', 'Flask'],
      ['litestar', 'Litestar'],
      ['sanic', 'Sanic'],
      ['tornado', 'Tornado'],
    ];
    for (const [needle, name] of pythonBackend) {
      if (body.includes(needle)) {
        findings.technologies.add(name);
        findings.backend = true;
      }
    }

    if (body.includes('streamlit')) {
      findings.technologies.add('Streamlit');
      findings.frontend = true;
    }
    if (body.includes('gradio')) {
      findings.technologies.add('Gradio');
      findings.frontend = true;
    }
    if (has('manage.py')) {
      findings.technologies.add('Django');
      findings.backend = true;
    }
  }

  if (has('go.mod')) {
    signal(files.get('go.mod') ?? 'go.mod');
    findings.languages.add('Go');
    findings.backend = true;

    const body = (await readText(path.join(directory, files.get('go.mod') ?? 'go.mod'))).toLowerCase();
    const goFrameworks: Array<[string, string]> = [
      ['gin-gonic/gin', 'Gin'],
      ['labstack/echo', 'Echo'],
      ['gofiber/fiber', 'Fiber'],
      ['go-chi/chi', 'chi'],
      ['gorilla/mux', 'Gorilla Mux'],
    ];
    for (const [needle, name] of goFrameworks) {
      if (body.includes(needle)) findings.technologies.add(name);
    }
  }

  const gradleFile = files.get('build.gradle') ?? files.get('build.gradle.kts');
  if (has('pom.xml') || gradleFile !== undefined) {
    const marker = gradleFile ?? (files.get('pom.xml') ?? 'pom.xml');
    signal(marker);
    if (gradleFile?.endsWith('.kts') === true) {
      findings.languages.add('Kotlin');
    } else {
      findings.languages.add('Java');
    }

    const body = (await readText(path.join(directory, marker))).toLowerCase();

    if (body.includes('android')) {
      findings.technologies.add('Android');
      findings.frontend = true;
    } else {
      findings.backend = true;
    }

    const javaFrameworks: Array<[string, string]> = [
      ['spring-boot', 'Spring Boot'],
      ['springframework', 'Spring'],
      ['quarkus', 'Quarkus'],
      ['micronaut', 'Micronaut'],
    ];
    for (const [needle, name] of javaFrameworks) {
      if (body.includes(needle)) {
        findings.technologies.add(name);
        findings.backend = true;
      }
    }
  }

  if (has('cargo.toml')) {
    signal(files.get('cargo.toml') ?? 'Cargo.toml');
    findings.languages.add('Rust');

    const body = (await readText(path.join(directory, files.get('cargo.toml') ?? 'Cargo.toml'))).toLowerCase();
    const rustFrameworks: Array<[string, string]> = [
      ['axum', 'Axum'],
      ['actix-web', 'Actix'],
      ['rocket', 'Rocket'],
      ['warp', 'Warp'],
      ['poem', 'Poem'],
    ];
    for (const [needle, name] of rustFrameworks) {
      if (body.includes(needle)) {
        findings.technologies.add(name);
        findings.backend = true;
      }
    }
    if (body.includes('tauri')) {
      findings.technologies.add('Tauri');
      findings.frontend = true;
    }
  }

  const dotnetFile = entries.find(
    (entry) => entry.isFile() && /\.(csproj|fsproj|sln)$/i.test(entry.name),
  );
  if (dotnetFile) {
    signal(dotnetFile.name);
    findings.languages.add('.NET');

    const body = (await readText(path.join(directory, dotnetFile.name))).toLowerCase();
    if (body.includes('microsoft.net.sdk.web') || body.includes('aspnetcore')) {
      findings.technologies.add('ASP.NET Core');
      findings.backend = true;
    }
    if (body.includes('blazor')) {
      findings.technologies.add('Blazor');
      findings.frontend = true;
    }
  }

  if (has('composer.json')) {
    signal(files.get('composer.json') ?? 'composer.json');
    findings.languages.add('PHP');

    const body = (await readText(path.join(directory, files.get('composer.json') ?? 'composer.json'))).toLowerCase();
    if (body.includes('laravel/framework')) {
      findings.technologies.add('Laravel');
      findings.backend = true;
    }
    if (body.includes('symfony/framework-bundle')) {
      findings.technologies.add('Symfony');
      findings.backend = true;
    }
  }

  if (has('gemfile')) {
    const gemfile = files.get('gemfile') ?? 'Gemfile';
    signal(gemfile);
    findings.languages.add('Ruby');

    const body = (await readText(path.join(directory, gemfile))).toLowerCase();
    if (body.includes('rails')) {
      findings.technologies.add('Ruby on Rails');
      findings.backend = true;
    }
    if (body.includes('sinatra')) {
      findings.technologies.add('Sinatra');
      findings.backend = true;
    }
  }

  if (has('mix.exs')) {
    signal(files.get('mix.exs') ?? 'mix.exs');
    findings.languages.add('Elixir');

    const body = (await readText(path.join(directory, files.get('mix.exs') ?? 'mix.exs'))).toLowerCase();
    if (body.includes('phoenix')) {
      findings.technologies.add('Phoenix');
      findings.backend = true;
    }
  }

  if (has('pubspec.yaml')) {
    signal(files.get('pubspec.yaml') ?? 'pubspec.yaml');
    findings.languages.add('Dart');

    const body = (await readText(path.join(directory, files.get('pubspec.yaml') ?? 'pubspec.yaml'))).toLowerCase();
    if (body.includes('flutter')) {
      findings.technologies.add('Flutter');
      findings.frontend = true;
    }
  }

  // A bare index.html at the root (no package.json) is a static site.
  if (isRoot && !has('package.json') && has('index.html')) {
    signal(files.get('index.html') ?? 'index.html');
    findings.technologies.add('HTML/CSS');
    findings.frontend = true;
  }

  if (has('dockerfile') || has('docker-compose.yml') || has('docker-compose.yaml')) {
    findings.technologies.add('Docker');
  }
}

/** Walks the root and its two first levels so monorepos are understood. */
async function walk(directory: string, root: string, depth: number, findings: Findings): Promise<void> {
  if (findings.directoriesScanned >= MAX_SCAN_DIRECTORIES) return;
  findings.directoriesScanned += 1;

  await inspectFolder(directory, root, findings, depth === 0);

  if (depth >= MAX_SCAN_DEPTH) return;

  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (findings.directoriesScanned >= MAX_SCAN_DIRECTORIES) return;
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') || SKIPPED_DIRECTORIES.has(entry.name)) continue;

    await walk(path.join(directory, entry.name), root, depth + 1, findings);
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function kindOf(findings: Findings): ProjectKind {
  if (findings.frontend && findings.backend) return 'fullstack';
  if (findings.backend) return 'backend';
  if (findings.frontend) return 'frontend';
  return 'unknown';
}

/** Detects languages, frameworks and whether the project is frontend, backend or both. */
export async function detectStack(rootPath: string): Promise<ProjectStack> {
  const root = path.resolve(rootPath);
  const findings = emptyFindings();

  await walk(root, root, 0, findings);

  return {
    kind: kindOf(findings),
    languages: [...findings.languages].sort((left, right) => left.localeCompare(right, 'es')),
    technologies: [...findings.technologies]
      .sort((left, right) => left.localeCompare(right, 'es'))
      .slice(0, MAX_TECHNOLOGIES),
    signals: [...findings.signals],
  };
}
