import { describe, expect, it } from 'vitest';

import {
  REPORT_LIMITS,
  REPORT_REPOSITORY,
  TRUNCATED_TRACE_MARKER,
  buildReport,
  mergeFailure,
  redactSecrets,
  truncateTrace,
  type AppFailure,
  type BuildInfo,
  type ReportDraft,
} from '../src/index.js';

const buildInfo: BuildInfo = { version: '0.7.0', commit: 'c0ffee1' };

function failure(overrides: Partial<AppFailure> = {}): AppFailure {
  return {
    id: 'f1',
    sequence: 1,
    at: '2026-12-20T10:00:00.000Z',
    kind: 'renderer',
    fatal: false,
    message: 'Error de prueba',
    stack: 'Error: Error de prueba\n    at App (app.tsx:1:1)',
    context: 'linea 1\nlinea 2',
    count: 1,
    lastAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

function draft(overrides: Partial<ReportDraft> = {}): ReportDraft {
  return {
    description: 'La app falló al enviar la request',
    contact: 'ana@example.com',
    includeTrace: true,
    failureId: 'f1',
    ...overrides,
  };
}

describe('redactSecrets', () => {
  it('[AC-010] redacta credenciales de la traza', () => {
    const text = [
      'Authorization: Bearer abc123',
      'apiKey=valor',
      'clave sk-live-123',
      'password: secreto',
    ].join('\n');
    const redacted = redactSecrets(text);

    expect(redacted).not.toContain('abc123');
    expect(redacted).not.toContain('sk-live-123');
    expect(redacted).not.toContain('valor');
    expect(redacted).not.toContain('secreto');
    expect(redacted).toContain('[oculto]');
  });

  it('redacta tokens Basic, GitHub y AWS', () => {
    const redacted = redactSecrets(
      'Basic YWJjOmRlZg== ghp_12345678 AKIA1234567890ABCD xoxb-123456-abcdef',
    );
    expect(redacted).not.toContain('YWJjOmRlZg==');
    expect(redacted).not.toContain('ghp_12345678');
    expect(redacted).not.toContain('AKIA1234567890ABCD');
    expect(redacted).not.toContain('xoxb-123456-abcdef');
  });
});

describe('truncateTrace', () => {
  it('[AC-016] recorta lineas y marca el corte', () => {
    const text = Array.from({ length: 200 }, (_, index) => `linea ${index}`).join('\n');
    const truncated = truncateTrace(text, 40);
    expect(truncated.split('\n')).toHaveLength(40);
    expect(truncated).toContain(TRUNCATED_TRACE_MARKER);
    expect(truncated).not.toContain('linea 199');
  });

  it('no modifica un texto por debajo del limite', () => {
    expect(truncateTrace('a\nb', 5)).toBe('a\nb');
  });
});

describe('buildReport', () => {
  it('[AC-003] compone el issue del repositorio', () => {
    const report = buildReport(draft(), [failure()], buildInfo, 'win32');
    const expectedTitle = '[Reporte] Error de prueba';

    expect(report.title).toBe(expectedTitle);
    expect(report.labels).toEqual(['bug']);
    expect(report.url.startsWith(`https://github.com/${REPORT_REPOSITORY}/issues/new?`)).toBe(true);
    expect(report.url).toContain(`title=${encodeURIComponent(expectedTitle)}`);
    expect(report.url).toContain('labels=bug');
    expect(report.url).toContain(`body=${encodeURIComponent(report.body)}`);
    expect(report.body).toContain('### Qué pasó');
    expect(report.body).toContain('### Contacto');
    expect(report.body).toContain('### Detalles técnicos');
    expect(report.body).toContain('| Versión | 0.7.0 |');
    expect(report.body).toContain('| Commit | c0ffee1 |');
    expect(report.body).toContain('| Sistema | win32 |');
    expect(report.body).toContain('| Origen | renderer |');
    expect(report.body).toContain('**Stack**');
    expect(report.body).toContain('**Últimas líneas de log**');
    expect(report.body).not.toContain('<img onerror');
  });

  it('[AC-003] usa la descripcion como titulo si no hay fallo', () => {
    const report = buildReport(
      draft({ failureId: null, description: 'No puedo abrir la app desde el inicio' }),
      [],
      buildInfo,
      'linux',
    );
    expect(report.title).toBe('[Reporte] No puedo abrir la app desde el inicio');
  });

  it('[AC-011] excluye los detalles tecnicos cuando el interruptor esta apagado', () => {
    const report = buildReport(
      draft({ includeTrace: false }),
      [failure({ stack: 'stack-secreto', context: 'log-secreto' })],
      buildInfo,
      'win32',
    );
    expect(report.body).toContain('La app falló al enviar la request');
    expect(report.body).toContain('ana@example.com');
    expect(report.body).not.toContain('0.7.0');
    expect(report.body).not.toContain('c0ffee1');
    expect(report.body).not.toContain('win32');
    expect(report.body).not.toContain('stack-secreto');
    expect(report.body).not.toContain('log-secreto');
    expect(report.body).not.toContain('### Detalles técnicos');
  });

  it('[AC-010] redacta la traza en el cuerpo final', () => {
    const report = buildReport(
      draft(),
      [
        failure({
          stack: 'Authorization: Bearer abc123\nclave sk-live-123',
          context: 'apiKey=valor',
        }),
      ],
      buildInfo,
      'win32',
    );
    expect(report.body).not.toContain('abc123');
    expect(report.body).not.toContain('sk-live-123');
    expect(report.body).not.toContain('valor');
    expect(report.body).toContain('[oculto]');
  });

  it('[AC-016] recorta la traza y avisa cuando no cabe', () => {
    const stack = Array.from({ length: 200 }, (_, index) => `at frame ${index} ${'x'.repeat(120)}`).join(
      '\n',
    );
    const context = Array.from(
      { length: 500 },
      (_, index) => `log ${index} ${'y'.repeat(120)}`,
    ).join('\n');
    const report = buildReport(
      draft(),
      [failure({ stack, context })],
      buildInfo,
      'win32',
    );

    expect(report.truncated).toBe(true);
    expect(report.body.length).toBeLessThanOrEqual(REPORT_LIMITS.maxBody);
    expect(report.body).toContain(TRUNCATED_TRACE_MARKER);
    expect(report.url.length).toBeLessThan(8000);
  });

  it('neutraliza markdown y HTML en la descripcion', () => {
    const report = buildReport(
      draft({ description: '<img onerror=alert(1)> **negrita** `code`' }),
      [],
      buildInfo,
      'win32',
    );
    expect(report.body).not.toContain('<img');
    expect(report.body).not.toContain('**negrita**');
    expect(report.body).not.toContain('`code`');
  });

  it('[AC-018] no incluye cuerpos ni respuestas de la request', () => {
    const report = buildReport(
      draft(),
      [
        failure({
          message: 'No se pudo conectar con el destino.',
          stack: 'Error: connect ECONNREFUSED 127.0.0.1:4010',
          context: 'ultimo log',
        }),
      ],
      buildInfo,
      'win32',
    );
    expect(report.body).toContain('No se pudo conectar con el destino.');
    expect(report.body).toContain('ECONNREFUSED');
    expect(report.body).not.toContain('{"password":"secreto"}');
    expect(report.body).not.toContain('respuesta confidencial');
  });
});

describe('mergeFailure', () => {
  it('[AC-013] conserva solo los 20 fallos recientes', () => {
    let failures: AppFailure[] = [];
    for (let index = 0; index < 25; index += 1) {
      const merged = mergeFailure(
        failures,
        { kind: 'api', fatal: false, message: `fallo ${index}` },
        1_000_000 + index * 1_000,
      );
      failures = merged.failures;
    }

    expect(failures).toHaveLength(20);
    expect(failures[0]?.message).toBe('fallo 24');
    expect(failures.at(-1)?.message).toBe('fallo 5');
    expect(failures.some((item) => item.message === 'fallo 0')).toBe(false);
    expect(failures.map((item) => item.sequence)).toEqual(
      [...failures.map((item) => item.sequence)].sort((left, right) => right - left),
    );
  });

  it('[AC-017] agrupa fallos repetidos y guarda la hora del ultimo', () => {
    let failures: AppFailure[] = [];
    let last: AppFailure | null = null;
    const start = 2_000_000;
    for (let index = 0; index < 5; index += 1) {
      const merged = mergeFailure(
        failures,
        { kind: 'renderer', fatal: false, message: 'mismo error', stack: 'stack' },
        start + index * 10_000,
      );
      failures = merged.failures;
      last = merged.failure;
    }

    expect(failures).toHaveLength(1);
    expect(last?.count).toBe(5);
    expect(last?.lastAt).toBe(new Date(start + 40_000).toISOString());
    expect(last?.at).toBe(new Date(start).toISOString());
  });

  it('no agrupa fallos separados mas de dos minutos', () => {
    const first = mergeFailure(
      [],
      { kind: 'api', fatal: false, message: 'error' },
      3_000_000,
    );
    const second = mergeFailure(
      first.failures,
      { kind: 'api', fatal: false, message: 'error' },
      3_000_000 + REPORT_LIMITS.repeatWindowMs + 1,
    );
    expect(second.failures).toHaveLength(2);
  });
});
