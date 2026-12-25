import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DesktopBridge, DesktopWindowState } from '@httpmotion/shared';

import styles from '../src/styles.css?raw';
import indexHtml from '../index.html?raw';
import { App } from '../src/App';

const mocks = vi.hoisted(() => ({
  state: vi.fn(),
  projects: vi.fn(),
}));

vi.mock('../src/lib/client', () => ({ api: mocks }));

function rootTokens(css: string): Record<string, string> {
  const block = /:root\s*\{([\s\S]*?)\r?\n\}/.exec(css)?.[1] ?? '';
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const name = match[1];
    const value = match[2];
    if (name && value) tokens[name] = value.trim();
  }
  return tokens;
}

const tokens = rootTokens(styles);

function rule(css: string, selector: string): string {
  const escaped = selector
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\r?\n/g, '\\r?\\n');
  return new RegExp(`(?:^|\\r?\\n\\r?\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function luminance(hex: string): number {
  const channels = hexToRgb(hex).map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return (
    0.2126 * (channels[0] ?? 0) +
    0.7152 * (channels[1] ?? 0) +
    0.0722 * (channels[2] ?? 0)
  );
}

function contrast(foreground: string, background: string): number {
  const first = luminance(foreground);
  const second = luminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

function createBridge() {
  let listener: ((state: DesktopWindowState) => void) | null = null;
  const bridge: DesktopBridge = {
    minimize: vi.fn(),
    toggleMaximize: vi.fn(),
    close: vi.fn(),
    isMaximized: vi.fn().mockResolvedValue(false),
    onWindowStateChange: vi.fn((callback) => {
      listener = callback;
      return () => {
        listener = null;
      };
    }),
  };
  return {
    bridge,
    emit: (state: DesktopWindowState) => {
      listener?.(state);
    },
  };
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

async function renderApp() {
  const view = render(<App />);
  await flush();
  return view;
}

beforeEach(() => {
  mocks.state.mockReset().mockResolvedValue({ collections: [], history: [], projects: [] });
  mocks.projects.mockReset().mockResolvedValue([]);
});

afterEach(() => {
  delete window.httpmotionDesktop;
});

describe('Paleta oscura, tipografía Montserrat y ventana redondeada', () => {
  it('[AC-001] fondo 222222 en todas las vistas', async () => {
    expect(tokens.bg).toBe('#222222');
    for (const old of ['#101317', '#171b21', '#1d222a', '#11151a']) {
      expect(styles.toLowerCase()).not.toContain(old);
    }
    expect(rule(styles, 'body')).toMatch(/background:\s*var\(--bg\)/);
    expect(rule(styles, '.app')).toMatch(/background:\s*var\(--bg\)/);

    const { container } = await renderApp();
    expect(container.querySelector('.app')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Proyectos' })).toBeInTheDocument();
  });

  it('[AC-002] grises derivados de 222222', () => {
    expect(tokens).toMatchObject({
      input: '#1c1c1c',
      panel: '#282828',
      'panel-strong': '#303030',
      border: '#383838',
      'border-strong': '#484848',
      text: '#f2f2f2',
      'text-soft': '#c8c8c8',
      muted: '#9a9a9a',
      placeholder: '#6e6e6e',
    });

    for (const name of [
      'bg',
      'input',
      'panel',
      'panel-strong',
      'border',
      'border-strong',
      'text',
      'text-soft',
      'muted',
      'placeholder',
    ]) {
      const [red, green, blue] = hexToRgb(tokens[name] ?? '#000000');
      expect(red, name).toBe(green);
      expect(green, name).toBe(blue);
    }
  });

  it('[AC-003] naranja como contraste', () => {
    expect(tokens.accent).toBe('#ff6c37');
    expect(tokens['accent-hover']).toBe('#ff8357');
    expect(tokens['on-accent']).toBe('#1b0d05');

    expect(rule(styles, '.button.primary')).toMatch(/background:\s*var\(--accent\)/);
    expect(rule(styles, '.button.primary')).toMatch(/color:\s*var\(--on-accent\)/);
    expect(rule(styles, '.button.primary:hover:not(:disabled)')).toMatch(
      /background:\s*var\(--accent-hover\)/,
    );
    expect(rule(styles, '.tab.active')).toMatch(/border-bottom-color:\s*var\(--accent\)/);
    expect(rule(styles, '.request-item.selected')).toMatch(/background:\s*var\(--accent-soft\)/);
    expect(rule(styles, '.request-item.selected')).toMatch(/box-shadow:[^;]*var\(--accent\)/);
    expect(rule(styles, 'input:focus,\nselect:focus,\ntextarea:focus')).toMatch(
      /border-color:\s*var\(--accent\)/,
    );
    expect(rule(styles, ':focus-visible')).toMatch(/outline:\s*2px solid var\(--accent\)/);
    expect(rule(styles, '.kv-add')).toMatch(/color:\s*var\(--accent\)/);
    expect(rule(styles, '.headers-table .header-key')).toMatch(/color:\s*var\(--accent\)/);
    expect(rule(styles, '.brand-icon-fallback')).toMatch(/color:\s*var\(--on-accent\)/);

    expect(rule(styles, '.kv-add')).not.toContain('--blue');
    expect(rule(styles, '.headers-table .header-key')).not.toContain('--blue');
    expect(rule(styles, 'input:focus,\nselect:focus,\ntextarea:focus')).not.toContain('--blue');
    expect(rule(styles, '.topbar button:focus-visible')).not.toContain('--blue');
  });

  it('[AC-004] colores solo como tokens', () => {
    const withoutRoot = styles.replace(/:root\s*\{[\s\S]*?\n\}/, '');
    expect(withoutRoot).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(withoutRoot).not.toMatch(/rgba?\(/);
    expect(withoutRoot).toMatch(/var\(--/);
    expect(Object.keys(tokens).length).toBeGreaterThan(20);
  });

  it('[AC-005] contraste minimo', () => {
    for (const surface of ['bg', 'panel', 'panel-strong']) {
      for (const text of ['text', 'text-soft', 'muted']) {
        expect(
          contrast(tokens[text] ?? '#000000', tokens[surface] ?? '#000000'),
          `${text} sobre ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(tokens['on-accent'] ?? '#000000', tokens.accent ?? '#000000')).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrast(tokens.accent ?? '#000000', tokens.bg ?? '#000000')).toBeGreaterThanOrEqual(3);

    expect(rule(styles, '::selection')).toMatch(/background:\s*var\(--accent-soft\)/);
    expect(rule(styles, '::selection')).toMatch(/color:\s*var\(--text\)/);
    expect(rule(styles, '::-webkit-scrollbar-thumb')).toMatch(/background:\s*var\(--border-strong\)/);
    expect(rule(styles, '::-webkit-scrollbar-track')).toMatch(/background:\s*var\(--input\)/);
    expect(rule(styles, '*')).toMatch(/scrollbar-color:\s*var\(--border-strong\) var\(--input\)/);
  });

  it('[AC-006] colores semanticos acotados', () => {
    expect(tokens.green).toBe('#3fb950');
    expect(tokens.yellow).toBe('#d8a12a');
    expect(tokens.red).toBe('#f85149');
    expect(tokens.blue).toBe('#5b8cff');

    const withoutRoot = styles.replace(/:root\s*\{[\s\S]*?\n\}/, '');
    for (const value of ['#3fb950', '#d8a12a', '#f85149', '#5b8cff']) {
      expect(withoutRoot.toLowerCase()).not.toContain(value);
    }
    for (const name of ['red-soft', 'green-soft', 'yellow-soft', 'blue-soft']) {
      const value = tokens[name] ?? '';
      const alpha = Number(/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*([\d.]+)\)/.exec(value)?.[1]);
      expect(alpha, name).toBeGreaterThanOrEqual(0.12);
      expect(alpha, name).toBeLessThanOrEqual(0.15);
    }
    expect(rule(styles, ".badge[data-method='GET']")).toMatch(/color:\s*var\(--green\)/);
    expect(rule(styles, ".badge[data-method='DELETE']")).toMatch(/color:\s*var\(--red\)/);
    expect(rule(styles, '.status-pill.ok')).toMatch(/background:\s*var\(--green-soft\)/);
    expect(rule(styles, '.error-banner')).toMatch(/background:\s*var\(--red-soft\)/);
    expect(rule(styles, '.ai-status.ok')).toMatch(/color:\s*var\(--green-tint\)/);
    expect(rule(styles, '.ai-status.error')).toMatch(/color:\s*var\(--red-tint\)/);
  });

  it('[AC-007] usa Montserrat en la interfaz', () => {
    const face = /@font-face\s*\{([^}]*)\}/.exec(styles)?.[1] ?? '';
    expect(face).toMatch(/font-family:\s*'Montserrat'/);
    expect(face).toMatch(/font-weight:\s*400 800/);
    expect(face).toMatch(/font-style:\s*normal/);
    expect(face).toMatch(/font-display:\s*swap/);
    expect(bodyFontFamily()).toBe(
      "'Montserrat', 'Segoe UI', system-ui, -apple-system, sans-serif",
    );
  });

  it('[AC-008] codigo en monoespaciada', () => {
    expect(tokens.mono).toBe(
      "ui-monospace, 'SF Mono', 'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
    );
    const monoRules = [
      'textarea',
      '.url-input',
      '.response-body',
      '.headers-table',
      ".kv-row input[type='text']",
      '.tech-chip',
      '.projects-path',
      '.endpoint-file',
      '.endpoint-path',
      '.folder-current',
      '.response-url',
    ];
    for (const selector of monoRules) {
      expect(rule(styles, selector), selector).toMatch(/font-family:\s*var\(--mono\)/);
    }
    expect(rule(styles, 'body')).not.toMatch(/var\(--mono\)/);
  });

  it('[AC-009] fuente local con licencia', () => {
    expect(rule(styles, '@font-face')).toContain("url('/fonts/Montserrat-Variable.woff2')");
    expect(indexHtml).toMatch(
      /<link\s+rel="preload"\s+href="\/fonts\/Montserrat-Variable\.woff2"\s+as="font"\s+type="font\/woff2"\s+crossorigin\s*\/>/,
    );
    expect(styles).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(indexHtml).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(indexHtml).not.toMatch(/https?:\/\//);
    expect(styles).not.toMatch(/https?:\/\//);
  });

  it('[AC-010] layout sin recortes', () => {
    const weights = new Set(
      Array.from(styles.matchAll(/font-weight:\s*(\d{3})/g), (match) => match[1]),
    );
    for (const weight of ['400', '500', '600', '700', '800']) {
      expect(weights.has(weight), weight).toBe(true);
    }
    expect(rule(styles, '.button')).toMatch(/white-space:\s*nowrap/);
    expect(rule(styles, '.tab')).toMatch(/white-space:\s*nowrap/);
    expect(rule(styles, '.view-nav button')).toMatch(/white-space:\s*nowrap/);
  });

  it('[AC-012] esquinas redondeadas restaurada', async () => {
    expect(tokens['radius-window']).toBe('12px');
    const block = rule(styles, ".app[data-window-state='restored']");
    expect(block).toMatch(/border-radius:\s*var\(--radius-window\)/);
    expect(block).toMatch(/border:\s*1px solid var\(--border-strong\)/);
    expect(block).toMatch(/overflow:\s*hidden/);
    expect(rule(styles, 'html.desktop-host,\nhtml.desktop-host body')).toMatch(
      /background:\s*transparent/,
    );

    const { bridge } = createBridge();
    window.httpmotionDesktop = bridge;
    const { container } = await renderApp();
    const app = container.querySelector('.app');
    expect(app).toHaveAttribute('data-window-state', 'restored');
    expect(screen.getByRole('banner')).toHaveClass('topbar', 'desktop');
  });

  it('[AC-013] sin redondeo maximizada', async () => {
    const block = rule(
      styles,
      ".app[data-window-state='maximized'],\n.app[data-window-state='fullscreen']",
    );
    expect(block).toMatch(/border-radius:\s*0/);
    expect(block).toMatch(/border:\s*none/);

    const { bridge, emit } = createBridge();
    window.httpmotionDesktop = bridge;
    const { container } = await renderApp();
    const app = container.querySelector('.app');

    act(() => emit({ maximized: true, fullscreen: false, focused: true }));
    expect(app).toHaveAttribute('data-window-state', 'maximized');
    expect(screen.getByRole('button', { name: 'Restaurar' })).toBeInTheDocument();

    act(() => emit({ maximized: false, fullscreen: true, focused: true }));
    expect(app).toHaveAttribute('data-window-state', 'fullscreen');

    act(() => emit({ maximized: false, fullscreen: false, focused: true }));
    expect(app).toHaveAttribute('data-window-state', 'restored');
  });

  it('[AC-015] sin radio de ventana en navegador', async () => {
    expect(tokens['radius-lg']).toBe('12px');
    expect(tokens['radius-md']).toBe('10px');
    expect(tokens['radius-sm']).toBe('6px');
    expect(rule(styles, '.dialog')).toMatch(/border-radius:\s*var\(--radius-lg\)/);
    expect(rule(styles, '.app')).not.toMatch(/border-radius/);
    expect(rule(styles, '.app')).not.toMatch(/border:/);

    const { container } = await renderApp();
    const app = container.querySelector('.app');
    expect(app).not.toHaveAttribute('data-window-state');
    expect(app).not.toHaveAttribute('data-focused');
    expect(screen.queryByRole('button', { name: 'Minimizar' })).not.toBeInTheDocument();
  });

  it('[AC-016] borde atenuado inactiva', async () => {
    const inactive = rule(styles, ".app[data-window-state='restored'][data-focused='false']");
    expect(inactive).toMatch(/border-color:\s*var\(--border\)/);
    expect(rule(styles, ".app[data-window-state='restored']")).toMatch(
      /border-radius:\s*var\(--radius-window\)/,
    );
    expect(rule(styles, 'html.desktop-host,\nhtml.desktop-host body')).not.toMatch(
      /background:\s*var\(--text\)|background:\s*#/,
    );

    const { bridge, emit } = createBridge();
    window.httpmotionDesktop = bridge;
    const { container } = await renderApp();
    const app = container.querySelector('.app');

    act(() => emit({ maximized: false, fullscreen: false, focused: false }));
    expect(app).toHaveAttribute('data-focused', 'false');
    expect(app).toHaveAttribute('data-window-state', 'restored');

    act(() => emit({ maximized: false, fullscreen: false, focused: true }));
    expect(app).toHaveAttribute('data-focused', 'true');
  });
});

function bodyFontFamily(): string {
  return /font-family:\s*([^;]+);/.exec(rule(styles, 'body'))?.[1]?.trim() ?? '';
}
