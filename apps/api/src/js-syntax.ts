/** Utilidades de sintaxis JavaScript/TypeScript sin dependencias externas. */

export interface LiteralParse {
  value: unknown;
  end: number;
}

/** Reemplaza comentarios por espacios conservando líneas y posiciones. */
/** Reemplaza el contenido de cadenas por espacios conservando comillas, saltos y posiciones. */
export function maskJsStrings(source: string): string {
  const out: string[] = [];
  let index = 0;
  while (index < source.length) {
    const ch = source[index] ?? '';
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      let end = index + 1;
      while (end < source.length) {
        const current = source[end] ?? '';
        if (current === '\\') {
          end += 2;
          continue;
        }
        if (current === quote) break;
        if (quote !== '`' && (current === '\n' || current === '\r')) break;
        end += 1;
      }
      const inner = source.slice(index + 1, end);
      out.push(quote);
      out.push(inner.replace(/[^\r\n]/g, ' '));
      if (end < source.length && source[end] === quote) {
        out.push(quote);
        index = end + 1;
      } else {
        index = end;
      }
      continue;
    }
    out.push(ch);
    index += 1;
  }
  return out.join('');
}

export function stripJsComments(source: string): string {
  const out: string[] = [];
  let index = 0;
  while (index < source.length) {
    const ch = source[index] ?? '';
    const next = source[index + 1] ?? '';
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
      out.push(source.slice(index, end));
      index = end;
      continue;
    }
    if (ch === '/' && next === '/') {
      let end = index;
      while (end < source.length && source[end] !== '\n' && source[end] !== '\r') end += 1;
      out.push(source.slice(index, end).replace(/[^\r\n]/g, ' '));
      index = end;
      continue;
    }
    if (ch === '/' && next === '*') {
      let end = index + 2;
      while (end < source.length && !(source[end] === '*' && source[end + 1] === '/')) end += 1;
      if (end < source.length) end += 2;
      out.push(source.slice(index, end).replace(/[^\r\n]/g, ' '));
      index = end;
      continue;
    }
    out.push(ch);
    index += 1;
  }
  return out.join('');
}

function skipWs(source: string, index: number): number {
  let cursor = index;
  while (cursor < source.length && /\s/.test(source[cursor] ?? '')) cursor += 1;
  return cursor;
}

function decodeString(raw: string): string {
  return raw.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (_match, code: string) => {
    if (code.startsWith('u')) return String.fromCharCode(Number.parseInt(code.slice(1), 16));
    if (code.startsWith('x')) return String.fromCharCode(Number.parseInt(code.slice(1), 16));
    const escapes: Record<string, string> = {
      n: '\n',
      r: '\r',
      t: '\t',
      b: '\b',
      f: '\f',
      '0': '\0',
      '\\': '\\',
      "'": "'",
      '"': '"',
      '`': '`',
    };
    return escapes[code] ?? code;
  });
}

/** Lee un literal JS (cadena, número, booleano, null, array u objeto) sin evaluar código. */
export function parseLiteralAt(source: string, start: number): LiteralParse | null {
  const index = skipWs(source, start);
  if (index >= source.length) return null;
  const ch = source[index] ?? '';

  if (ch === '"' || ch === "'" || ch === '`') {
    let end = index + 1;
    while (end < source.length) {
      const current = source[end] ?? '';
      if (current === '\\') {
        end += 2;
        continue;
      }
      if (current === ch) {
        end += 1;
        return { value: decodeString(source.slice(index + 1, end - 1)), end };
      }
      if (ch !== '`' && (current === '\n' || current === '\r')) return null;
      end += 1;
    }
    return null;
  }

  if (ch === '[') {
    const values: unknown[] = [];
    let cursor = index + 1;
    for (;;) {
      cursor = skipWs(source, cursor);
      if (source[cursor] === ']') return { value: values, end: cursor + 1 };
      if (cursor >= source.length) return null;
      const item = parseLiteralAt(source, cursor);
      if (!item) return null;
      values.push(item.value);
      cursor = skipWs(source, item.end);
      if (source[cursor] === ',') {
        cursor += 1;
        continue;
      }
      if (source[cursor] === ']') return { value: values, end: cursor + 1 };
      return null;
    }
  }

  if (ch === '{') {
    const object: Record<string, unknown> = {};
    let cursor = index + 1;
    for (;;) {
      cursor = skipWs(source, cursor);
      if (source[cursor] === '}') return { value: object, end: cursor + 1 };
      if (cursor >= source.length) return null;
      let key: string | null = null;
      const current = source[cursor] ?? '';
      if (current === '"' || current === "'" || current === '`') {
        const parsedKey = parseLiteralAt(source, cursor);
        if (!parsedKey || typeof parsedKey.value !== 'string') return null;
        key = parsedKey.value;
        cursor = skipWs(source, parsedKey.end);
      } else {
        const match = /^(?:[A-Za-z_$][\w$-]*|\d+)/.exec(source.slice(cursor));
        if (!match) return null;
        key = match[0];
        cursor = skipWs(source, cursor + key.length);
      }
      if (source[cursor] !== ':') return null;
      const parsedValue = parseLiteralAt(source, cursor + 1);
      if (!parsedValue) return null;
      object[key] = parsedValue.value;
      cursor = skipWs(source, parsedValue.end);
      if (source[cursor] === ',') {
        cursor += 1;
        continue;
      }
      if (source[cursor] === '}') return { value: object, end: cursor + 1 };
      return null;
    }
  }

  const numberMatch = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(source.slice(index));
  if (numberMatch) {
    const value = Number(numberMatch[0]);
    if (Number.isFinite(value)) return { value, end: index + numberMatch[0].length };
  }

  const keyword = /^(true|false|null)\b/.exec(source.slice(index));
  if (keyword) {
    const map: Record<string, unknown> = { true: true, false: false, null: null };
    return { value: map[keyword[1] ?? ''], end: index + keyword[0].length };
  }

  return null;
}

export function parseJsValue(text: string): unknown {
  const parsed = parseLiteralAt(text, 0);
  if (!parsed) return undefined;
  if (text.slice(parsed.end).trim() !== '') return undefined;
  return parsed.value;
}

export interface ObjectPropertyText {
  key: string;
  valueText: string;
  optional: boolean;
}

/** Extrae las propiedades de primer nivel de un objeto `{ ... }` ya sin llaves exteriores. */
export function parseObjectPropertyTexts(
  body: string,
  options: { newlineSeparators?: boolean } = {},
): ObjectPropertyText[] {
  const properties: ObjectPropertyText[] = [];
  let index = 0;

  const skipSpace = (cursor: number): number => {
    let current = cursor;
    while (current < body.length) {
      const ch = body[current] ?? '';
      if (/\s/.test(ch)) {
        current += 1;
        continue;
      }
      if (ch === '/' && body[current + 1] === '/') {
        while (current < body.length && body[current] !== '\n') current += 1;
        continue;
      }
      if (ch === '/' && body[current + 1] === '*') {
        const end = body.indexOf('*/', current + 2);
        current = end === -1 ? body.length : end + 2;
        continue;
      }
      break;
    }
    return current;
  };

  while (index < body.length) {
    index = skipSpace(index);
    if (index >= body.length) break;
    const ch = body[index] ?? '';
    if (ch === ',' || ch === ';') {
      index += 1;
      continue;
    }

    let key = '';
    if (ch === '"' || ch === "'" || ch === '`') {
      const parsed = parseLiteralAt(body, index);
      if (!parsed || typeof parsed.value !== 'string') {
        index += 1;
        continue;
      }
      key = parsed.value;
      index = parsed.end;
    } else if (ch === '[') {
      // Propiedad calculada: se omite.
      const end = body.indexOf(']', index);
      index = end === -1 ? body.length : end + 1;
      continue;
    } else {
      const match = /^[A-Za-z_$][\w$-]*/.exec(body.slice(index));
      if (!match) {
        index += 1;
        continue;
      }
      key = match[0];
      index += key.length;
    }

    index = skipSpace(index);
    let optional = false;
    if (body[index] === '?') {
      optional = true;
      index += 1;
      index = skipSpace(index);
    }
    if (body[index] !== ':') {
      // Miembro sin valor (por ejemplo un método): se salta hasta el siguiente separador.
      index = skipValue(body, index, options.newlineSeparators === true);
      continue;
    }
    index += 1;
    const start = skipSpace(index);
    const end = skipValue(body, start, options.newlineSeparators === true);
    const valueText = body.slice(start, end).trim();
    if (key !== '') properties.push({ key, valueText, optional });
    index = end;
    if (body[index] === ',' || body[index] === ';') index += 1;
  }

  return properties;
}

/** Avanza hasta el siguiente separador de primer nivel sin romper paréntesis/llaves/ángulos. */
export function skipValue(body: string, start: number, newlineSeparator: boolean): number {
  let index = start;
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let angle = 0;
  let quote: string | null = null;
  let lastSignificant = '';
  for (; index < body.length; index += 1) {
    const ch = body[index] ?? '';
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      lastSignificant = ch;
      continue;
    }
    if (ch === '(') paren += 1;
    else if (ch === ')') paren = Math.max(0, paren - 1);
    else if (ch === '[') bracket += 1;
    else if (ch === ']') bracket = Math.max(0, bracket - 1);
    else if (ch === '{') brace += 1;
    else if (ch === '}') {
      if (brace === 0) break;
      brace -= 1;
    } else if (ch === '<') angle += 1;
    else if (ch === '>') {
      if (body[index - 1] !== '=') angle = Math.max(0, angle - 1);
    } else if (
      paren === 0 &&
      bracket === 0 &&
      brace === 0 &&
      angle === 0 &&
      (ch === ',' || ch === ';')
    ) {
      break;
    } else if (
      paren === 0 &&
      bracket === 0 &&
      brace === 0 &&
      angle === 0 &&
      newlineSeparator &&
      (ch === '\n' || ch === '\r') &&
      lastSignificant !== '' &&
      !/[|&:,<([=+\-*/.]/.test(lastSignificant)
    ) {
      break;
    }
    if (!/\s/.test(ch)) lastSignificant = ch;
  }
  return index;
}

/** Devuelve el texto entre `{` y `}` equilibrados a partir de `open`. */
export function objectBodyAt(source: string, open: number): { body: string; end: number } | null {
  if (source[open] !== '{') return null;
  let depth = 0;
  let quote: string | null = null;
  for (let index = open; index < source.length; index += 1) {
    const ch = source[index] ?? '';
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return { body: source.slice(open + 1, index), end: index + 1 };
    }
  }
  return null;
}

/** Divide una lista de argumentos de llamada de primer nivel. */
export function splitCallArguments(text: string): string[] {
  const args: string[] = [];
  let start = 0;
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
    else if (ch === ',' && paren === 0 && bracket === 0 && brace === 0 && angle === 0) {
      args.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  const last = text.slice(start).trim();
  if (last !== '' || args.length > 0) args.push(last);
  return args;
}

/** Encuentra la llamada `name(` cuyo paréntesis empieza en `open`. */
export function callArgumentsAt(source: string, open: number): string | null {
  if (source[open] !== '(') return null;
  let depth = 0;
  let quote: string | null = null;
  for (let index = open; index < source.length; index += 1) {
    const ch = source[index] ?? '';
    if (quote) {
      if (ch === '\\') index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  return null;
}
