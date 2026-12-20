import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { createEmptyRequest, HTTP_METHODS, type HttpMethod } from '@httpmotion/shared';

import { MethodSelect } from '../src/components/MethodSelect';
import { RequestBuilder } from '../src/components/RequestBuilder';
import { MethodBadge } from '../src/components/Sidebar';
import styles from '../src/styles.css?raw';
import packageJson from '../package.json?raw';

const METHOD_COLORS: Record<HttpMethod, { color: string; soft: string }> = {
  GET: { color: 'green', soft: 'green-soft' },
  POST: { color: 'yellow', soft: 'yellow-soft' },
  PUT: { color: 'blue', soft: 'blue-soft' },
  PATCH: { color: 'accent', soft: 'accent-soft' },
  DELETE: { color: 'red', soft: 'red-soft' },
  HEAD: { color: 'text-soft', soft: 'neutral-soft' },
  OPTIONS: { color: 'muted', soft: 'neutral-soft' },
};

function rootTokens(css: string): Record<string, string> {
  const block = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
  const tokens: Record<string, string> = {};
  for (const match of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const name = match[1];
    const value = match[2];
    if (name && value) tokens[name] = value.trim();
  }
  return tokens;
}

const tokens = rootTokens(styles);

function cssBlock(selector: string): string {
  const start = styles.indexOf(selector);
  if (start === -1) return '';
  const open = styles.indexOf('{', start);
  const close = styles.indexOf('}', open);
  if (open === -1 || close === -1) return '';
  return styles.slice(open + 1, close);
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

function renderSelect(value: HttpMethod = 'GET') {
  const onChange = vi.fn<(method: HttpMethod) => void>();
  const view = render(<MethodSelect value={value} onChange={onChange} />);
  const trigger = screen.getByRole('combobox', { name: 'Método HTTP' });
  return { ...view, onChange, trigger };
}

function BuilderHarness({
  onSendRecorded,
  onSaveRecorded,
}: {
  onSendRecorded?: (method: HttpMethod) => void;
  onSaveRecorded?: (method: HttpMethod) => void;
}) {
  const [draft, setDraft] = useState(() =>
    createEmptyRequest({ method: 'GET', url: 'https://api.ejemplo.com/users' }),
  );

  return (
    <>
      <RequestBuilder
        draft={draft}
        activeTab="params"
        onTabChange={() => undefined}
        onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
        onSend={() => onSendRecorded?.(draft.method)}
        onSave={() => onSaveRecorded?.(draft.method)}
        sending={false}
        isSaved={false}
        dirty={false}
        error={null}
      />
      <output data-testid="draft-method">{draft.method}</output>
    </>
  );
}

describe('MethodSelect', () => {
  it('[AC-001] reemplaza el select nativo por un combobox', () => {
    const { container } = render(<BuilderHarness />);

    expect(container.querySelector('select')).toBeNull();
    const trigger = screen.getByRole('combobox', { name: 'Método HTTP' });
    expect(trigger).toHaveClass('method-trigger');
    expect(trigger).toHaveAttribute('data-method', 'GET');
    expect(trigger).toHaveTextContent('GET');
    expect(trigger.querySelector('.method-chevron')).toHaveAttribute('aria-hidden', 'true');

    const triggerCss = cssBlock('.method-trigger {');
    expect(triggerCss).toMatch(/font-family:\s*var\(--mono\)/);
    expect(triggerCss).toMatch(/font-weight:\s*700/);
  });

  it('[AC-002] color diferenciador por metodo', () => {
    const { trigger } = renderSelect('GET');
    fireEvent.click(trigger);

    for (const method of HTTP_METHODS) {
      const option = screen.getByRole('option', { name: method });
      expect(option).toHaveAttribute('data-method', method);
      expect(option.querySelector('.method-dot')).toHaveAttribute('aria-hidden', 'true');

      const expected = METHOD_COLORS[method];
      expect(cssBlock(`.method-trigger[data-method='${method}'`)).toMatch(
        new RegExp(`color:\\s*var\\(--${expected.color}\\)`),
      );
      expect(cssBlock(`.method-option[data-method='${method}'`)).toMatch(
        new RegExp(`color:\\s*var\\(--${expected.color}\\)`),
      );
    }

    expect(cssBlock('.method-dot')).toMatch(/background:\s*currentColor/);
    expect(screen.getByRole('option', { name: 'GET' }).querySelector('.method-check')).toHaveTextContent(
      '✓',
    );
    expect(screen.getByRole('option', { name: 'POST' }).querySelector('.method-check')).toBeNull();
  });

  it('[AC-003] diseno del menu de metodos', () => {
    const { trigger } = renderSelect('PUT');
    fireEvent.click(trigger);

    const listbox = screen.getByRole('listbox', { name: 'Método HTTP' });
    expect(listbox).toHaveClass('method-menu');

    const menuCss = cssBlock('.method-menu {');
    expect(menuCss).toMatch(/position:\s*absolute/);
    expect(menuCss).toMatch(/top:\s*calc\(100% \+ 4px\)/);
    expect(menuCss).toMatch(/left:\s*0/);
    expect(menuCss).toMatch(/z-index:\s*30/);
    expect(menuCss).toMatch(/min-width:\s*148px/);
    expect(menuCss).toMatch(/background:\s*var\(--input\)/);
    expect(menuCss).toMatch(/border:\s*1px solid var\(--border-strong\)/);
    expect(menuCss).toMatch(/border-radius:\s*var\(--radius-sm\)/);
    expect(menuCss).toMatch(/box-shadow:\s*0 12px 32px var\(--shadow\)/);

    const active = screen.getByRole('option', { name: 'PUT' });
    expect(active).toHaveAttribute('data-active', 'true');
    const activeCss = cssBlock(".method-option[data-active='true'],");
    expect(activeCss).toMatch(/background:\s*var\(--bg\)/);
    expect(activeCss).toMatch(/box-shadow:\s*inset 2px 0 0 currentColor/);
    expect(styles).toMatch(
      /\.method-option\[data-active='true'\]\s*\{\s*outline:\s*2px solid var\(--accent\);\s*outline-offset:\s*-2px;/,
    );
  });

  it('[AC-004] colores solo con tokens de la paleta', () => {
    const withoutRoot = styles.replace(/:root\s*\{[\s\S]*?\n\}/, '');
    expect(withoutRoot).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(withoutRoot).not.toMatch(/rgba?\(/);

    for (const method of HTTP_METHODS) {
      const expected = METHOD_COLORS[method];
      expect(cssBlock(`.method-trigger[data-method='${method}'`)).toContain(`var(--${expected.color})`);
      expect(cssBlock(`.method-option[data-method='${method}'`)).toContain(`var(--${expected.color})`);
    }

    for (const method of HTTP_METHODS) {
      const expected = METHOD_COLORS[method];
      const badgeCss = cssBlock(`.badge[data-method='${method}']`);
      expect(badgeCss).toMatch(new RegExp(`color:\\s*var\\(--${expected.color}\\)`));
      expect(badgeCss).toMatch(new RegExp(`background:\\s*var\\(--${expected.soft}\\)`));
    }
  });

  it('[AC-005] contraste y seleccion no solo por color', () => {
    const input = tokens.input ?? '#000000';
    const bg = tokens.bg ?? '#000000';
    const accent = tokens.accent ?? '#000000';

    for (const method of HTTP_METHODS) {
      const color = tokens[METHOD_COLORS[method].color] ?? '#000000';
      expect(contrast(color, input), `${method} sobre --input`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color, bg), `${method} sobre --bg`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(accent, bg)).toBeGreaterThanOrEqual(3);

    const focusCss = cssBlock('.method-trigger:focus-visible');
    expect(focusCss).toMatch(/outline:\s*2px solid var\(--accent\)/);
    expect(focusCss).toMatch(/outline-offset:\s*2px/);

    const { trigger } = renderSelect('POST');
    fireEvent.click(trigger);
    const selected = screen.getByRole('option', { name: 'POST' });
    expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(selected).toHaveTextContent('✓');
    expect(selected.querySelector('.method-check')).toHaveAttribute('aria-hidden', 'true');
  });

  it('[AC-006] teclado abre navega selecciona y cierra', () => {
    const { trigger, onChange } = renderSelect('GET');
    trigger.focus();

    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-activedescendant', 'method-option-GET');

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-activedescendant', 'method-option-POST');
    expect(screen.getByRole('option', { name: 'POST' })).toHaveAttribute('data-active', 'true');

    fireEvent.keyDown(trigger, { key: 'End' });
    expect(trigger).toHaveAttribute('aria-activedescendant', 'method-option-OPTIONS');

    fireEvent.keyDown(trigger, { key: 'Home' });
    expect(trigger).toHaveAttribute('aria-activedescendant', 'method-option-GET');

    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    expect(trigger).toHaveAttribute('aria-activedescendant', 'method-option-OPTIONS');

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger).toHaveFocus();

    fireEvent.keyDown(trigger, { key: ' ' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: ' ' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('POST');
    expect(screen.queryByRole('listbox')).toBeNull();

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();

    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Tab' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('[AC-007] raton selecciona y clic fuera cierra', () => {
    const { trigger, onChange } = renderSelect('GET');

    fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.click(trigger);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(trigger);
    const patch = screen.getByRole('option', { name: 'PATCH' });
    fireEvent.mouseDown(patch);
    fireEvent.click(patch);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('PATCH');
    expect(screen.queryByRole('listbox')).toBeNull();

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);

    fireEvent.click(trigger);
    const selected = screen.getByRole('option', { name: 'GET' });
    fireEvent.click(selected);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('[AC-008] roles y nombres accesibles', () => {
    const { trigger } = renderSelect('GET');

    expect(trigger).toHaveAttribute('role', 'combobox');
    expect(trigger).toHaveAccessibleName('Método HTTP');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-controls', 'method-listbox');
    expect(trigger).not.toHaveAttribute('aria-activedescendant');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-activedescendant', 'method-option-GET');

    const listbox = screen.getByRole('listbox');
    expect(listbox).toHaveAttribute('id', 'method-listbox');
    expect(listbox).toHaveAccessibleName('Método HTTP');

    const options = screen.getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'GET✓',
      'POST',
      'PUT',
      'PATCH',
      'DELETE',
      'HEAD',
      'OPTIONS',
    ]);
    for (const method of HTTP_METHODS) {
      const option = screen.getByRole('option', { name: method });
      expect(option).toHaveAttribute('id', `method-option-${method}`);
      expect(option).toHaveAttribute('aria-selected', method === 'GET' ? 'true' : 'false');
    }
    expect(screen.getByRole('option', { name: 'GET' }).querySelectorAll('span')).toHaveLength(3);
  });

  it('[AC-009] badges con el mismo color por metodo', () => {
    const { container } = render(
      <div>
        {HTTP_METHODS.map((method) => (
          <MethodBadge key={method} method={method} />
        ))}
        <MethodBadge method="TRACE" />
      </div>,
    );

    for (const method of HTTP_METHODS) {
      const badge = container.querySelector(`.badge[data-method='${method}']`);
      expect(badge).not.toBeNull();
      expect(badge).toHaveTextContent(method);
    }
    expect(container.querySelector('.badge[data-method="TRACE"]')).not.toBeNull();

    const baseBadgeCss = cssBlock('.badge {');
    expect(baseBadgeCss).toMatch(/color:\s*var\(--muted\)/);
    expect(baseBadgeCss).toMatch(/background:\s*var\(--neutral-soft\)/);

    expect(cssBlock(".badge[data-method='PATCH']")).toMatch(/color:\s*var\(--accent\)/);
    expect(cssBlock(".badge[data-method='PATCH']")).toMatch(/background:\s*var\(--accent-soft\)/);
    expect(cssBlock(".badge[data-method='PUT']")).toMatch(/color:\s*var\(--blue\)/);
    expect(cssBlock(".badge[data-method='HEAD']")).toMatch(/color:\s*var\(--text-soft\)/);
    expect(cssBlock(".badge[data-method='OPTIONS']")).toMatch(/color:\s*var\(--muted\)/);
    expect(styles).not.toContain(".badge[data-method='PUT'],\n.badge[data-method='PATCH']");
    expect(styles).not.toContain(".badge[data-method='HEAD'],\n.badge[data-method='OPTIONS']");
  });

  it('[AC-010] encaja en la ventana minima', () => {
    const wrapperCss = cssBlock('.method-select {');
    expect(wrapperCss).toMatch(/position:\s*relative/);
    expect(wrapperCss).toMatch(/width:\s*116px/);
    expect(wrapperCss).toMatch(/flex:\s*none/);

    const triggerCss = cssBlock('.method-trigger {');
    expect(triggerCss).toMatch(/display:\s*flex/);
    expect(triggerCss).toMatch(/width:\s*100%/);
    expect(triggerCss).toMatch(/padding:\s*7px 10px/);
    expect(triggerCss).toMatch(/border:\s*1px solid var\(--border\)/);
    expect(cssBlock('.url-input')).toMatch(/font-size:\s*13px/);
    expect(triggerCss).toMatch(/font-size:\s*13px/);

    const optionCss = cssBlock('.method-option {');
    expect(optionCss).toMatch(/white-space:\s*nowrap/);

    const menuCss = cssBlock('.method-menu {');
    expect(menuCss).toMatch(/min-width:\s*148px/);
    expect(menuCss).toMatch(/z-index:\s*30/);

    const { trigger } = renderSelect('GET');
    fireEvent.click(trigger);
    expect(screen.getAllByRole('option')).toHaveLength(7);
    for (const method of HTTP_METHODS) {
      expect(screen.getByRole('option', { name: method })).toBeInTheDocument();
    }
  });

  it('[AC-011] conserva la seleccion y los textos', () => {
    const onSendRecorded = vi.fn();
    const onSaveRecorded = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const builder = render(
      <BuilderHarness onSendRecorded={onSendRecorded} onSaveRecorded={onSaveRecorded} />,
    );

    for (const label of ['Enviar', 'Guardar']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    for (const tab of ['Params', 'Headers', 'Body', 'Auth']) {
      expect(screen.getByRole('tab', { name: tab })).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Método HTTP')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('combobox', { name: 'Método HTTP' }));
    fireEvent.click(screen.getByRole('option', { name: 'PATCH' }));
    expect(screen.getByTestId('draft-method')).toHaveTextContent('PATCH');
    expect(screen.getByRole('combobox', { name: 'Método HTTP' })).toHaveTextContent('PATCH');

    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(onSendRecorded).toHaveBeenCalledWith('PATCH');
    expect(onSaveRecorded).toHaveBeenCalledWith('PATCH');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    builder.unmount();

    const localOnChange = vi.fn<(method: HttpMethod) => void>();
    const view = render(<MethodSelect value="GET" onChange={localOnChange} />);
    const trigger = screen.getByRole('combobox', { name: 'Método HTTP' });
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    view.rerender(<MethodSelect value="DELETE" onChange={localOnChange} />);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(trigger).toHaveTextContent('DELETE');
    expect(trigger).toHaveAttribute('data-method', 'DELETE');
  });

  it('[AC-012] pruebas y dependencias sin cambios', () => {
    const pkg = JSON.parse(packageJson) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    expect(Object.keys(pkg.dependencies)).toEqual(['@httpmotion/shared', 'react', 'react-dom']);
    expect(Object.keys(pkg.devDependencies)).toEqual([
      '@biomejs/biome',
      '@testing-library/dom',
      '@testing-library/jest-dom',
      '@testing-library/react',
      '@types/react',
      '@types/react-dom',
      '@vitejs/plugin-react',
      '@vitest/coverage-v8',
      'jsdom',
      'typescript',
      'vite',
      'vitest',
    ]);
  });
});
