import {
  matchingDelimiter,
  parseLiteralValue,
  type JsonValue,
} from './body-schema.js';

export interface LanguageSourceFile {
  relativePath: string;
  content: string;
}

export type LanguageId =
  | 'python'
  | 'java'
  | 'kotlin'
  | 'go'
  | 'php'
  | 'ruby'
  | 'rust'
  | 'elixir'
  | 'generic';

interface MaskedSource {
  /** Sin comentarios; cadenas intactas. */
  clean: string;
  /** Sin comentarios y con el contenido de las cadenas en blanco (posiciones conservadas). */
  code: string;
}

const C_LIKE: LanguageId[] = ['java', 'kotlin', 'go', 'rust', 'php'];

/** Separa comentarios y enmascara cadenas conservando longitud y líneas. */
export function maskLanguageSource(source: string, language: LanguageId): MaskedSource {
  const cleanOut: string[] = [];
  const codeOut: string[] = [];
  let index = 0;

  const pushSame = (segment: string) => {
    cleanOut.push(segment);
    codeOut.push(segment);
  };
  const pushComment = (segment: string) => {
    const blanked = segment.replace(/[^\r\n]/g, ' ');
    cleanOut.push(blanked);
    codeOut.push(blanked);
  };
  const pushString = (start: number, end: number, maskContents: boolean) => {
    const segment = source.slice(start, end);
    cleanOut.push(segment);
    if (maskContents && end - start >= 2) {
      const first = segment[0] ?? '';
      const last = segment[segment.length - 1] ?? '';
      const inner = segment.slice(1, -1).replace(/[^\r\n]/g, ' ');
      codeOut.push(`${first}${inner}${last}`);
    } else {
      codeOut.push(segment);
    }
  };

  const cLike = C_LIKE.includes(language);
  while (index < source.length) {
    const ch = source[index] ?? '';
    const next = source[index + 1] ?? '';

    if (language === 'python') {
      if (ch === '#') {
        let end = index;
        while (end < source.length && source[end] !== '\n' && source[end] !== '\r') end += 1;
        pushComment(source.slice(index, end));
        index = end;
        continue;
      }
      if ((ch === '"' || ch === "'") && source[index + 1] === ch && source[index + 2] === ch) {
        const triple = ch.repeat(3);
        let end = index + 3;
        while (end < source.length && source.slice(end, end + 3) !== triple) end += 1;
        end = Math.min(source.length, end + 3);
        const segment = source.slice(index, end);
        cleanOut.push(segment);
        codeOut.push(segment.replace(/[^\r\n]/g, ' '));
        index = end;
        continue;
      }
    } else if (language === 'elixir' || language === 'ruby' || language === 'php') {
      if (ch === '#') {
        let end = index;
        while (end < source.length && source[end] !== '\n' && source[end] !== '\r') end += 1;
        pushComment(source.slice(index, end));
        index = end;
        continue;
      }
    }

    if (cLike && ch === '/' && next === '/') {
      let end = index;
      while (end < source.length && source[end] !== '\n' && source[end] !== '\r') end += 1;
      pushComment(source.slice(index, end));
      index = end;
      continue;
    }
    if (cLike && ch === '/' && next === '*') {
      let end = index + 2;
      while (end < source.length && !(source[end] === '*' && source[end + 1] === '/')) end += 1;
      if (end < source.length) end += 2;
      pushComment(source.slice(index, end));
      index = end;
      continue;
    }
    if (language === 'elixir' && ch === '"' && source[index + 1] === '"' && source[index + 2] === '"') {
      let end = index + 3;
      while (end < source.length && source.slice(end, end + 3) !== '"""') end += 1;
      end = Math.min(source.length, end + 3);
      pushString(index, end, true);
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
      pushString(index, end, true);
      index = end;
      continue;
    }

    pushSame(ch);
    index += 1;
  }

  return { clean: cleanOut.join(''), code: codeOut.join('') };
}

export function parseLanguageLiteral(text: string): JsonValue | undefined {
  let value = text.trim();
  if (value === '') return undefined;
  value = value
    .replace(/\bTrue\b/g, 'true')
    .replace(/\bFalse\b/g, 'false')
    .replace(/\bNone\b/g, 'null')
    .replace(/\bnil\b/g, 'null');
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }
  const parsed = parseLiteralValue(value);
  return parsed;
}

export function readStringAt(
  source: string,
  quoteIndex: number,
): { value: string; end: number } | null {
  const quote = source[quoteIndex] ?? '';
  if (quote !== '"' && quote !== "'" && quote !== '`') return null;
  let end = quoteIndex + 1;
  let value = '';
  while (end < source.length) {
    const ch = source[end] ?? '';
    if (ch === '\\') {
      const escaped = source[end + 1] ?? '';
      const map: Record<string, string> = { n: '\n', r: '\r', t: '\t', '\\': '\\', "'": "'", '"': '"', '`': '`' };
      value += map[escaped] ?? escaped;
      end += 2;
      continue;
    }
    if (ch === quote) return { value, end: end + 1 };
    if (ch === '\n' && quote !== '`') return null;
    value += ch;
    end += 1;
  }
  return null;
}

export function splitTopLevelText(input: string, delimiter = ','): string[] {
  const parts: string[] = [];
  let start = 0;
  let paren = 0;
  let bracket = 0;
  let brace = 0;
  let angle = 0;
  let quote: string | null = null;
  for (let index = 0; index < input.length; index += 1) {
    const ch = input[index] ?? '';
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
    else if (ch === delimiter && paren === 0 && bracket === 0 && brace === 0 && angle === 0) {
      parts.push(input.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

export function topLevelFind(text: string, needle: string): number {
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

export function extractBetween(text: string, open: number, openChar: string, closeChar: string): string | null {
  if (text[open] !== openChar) return null;
  const close = matchingDelimiter(text, open, openChar, closeChar);
  if (close === -1) return null;
  return text.slice(open + 1, close);
}

export function lineNumberAtText(source: string, index: number): number {
  let line = 1;
  for (let position = 0; position < index; position += 1) {
    if (source[position] === '\n') line += 1;
  }
  return line;
}

export function joinEndpointPath(...parts: Array<string | null | undefined>): string {
  const normalized = parts
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '' && part !== '/')
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter((part) => part !== '');
  return normalized.length === 0 ? '/' : `/${normalized.join('/')}`;
}

/** Devuelve la línea inicial y final (exclusiva) del cuerpo indentado tras `headerLine`. */
export function indentedBlock(
  lines: string[],
  headerLine: number,
  headerIndent: number,
): { start: number; end: number } {
  let end = headerLine + 1;
  while (end < lines.length) {
    const line = lines[end] ?? '';
    if (line.trim() === '') {
      end += 1;
      continue;
    }
    const indent = /^\s*/.exec(line)?.[0].length ?? 0;
    if (indent <= headerIndent) break;
    end += 1;
  }
  return { start: headerLine + 1, end };
}
