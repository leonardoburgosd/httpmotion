import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { SendResponse } from '@httpmotion/shared';

import { ResponsePanel } from '../src/components/ResponsePanel';

const success: SendResponse = {
  ok: true,
  result: {
    status: 200,
    statusText: 'OK',
    headers: { 'content-type': 'application/json' },
    body: '{"ok":true}',
    contentType: 'application/json',
    bodyBytes: 11,
    truncated: false,
    timeMs: 12,
    finalUrl: 'http://localhost:4000/api/health',
  },
};

describe('ResponsePanel', () => {
  it('shows status, time and pretty-printed body on success', () => {
    render(<ResponsePanel response={success} sending={false} />);

    expect(screen.getByText('200 OK')).toBeInTheDocument();
    expect(screen.getByText('12 ms')).toBeInTheDocument();
    expect(screen.getByText(/"ok": true/)).toBeInTheDocument();
  });

  it('shows the empty state before sending', () => {
    render(<ResponsePanel response={null} sending={false} />);

    expect(screen.getByText('Sin respuesta todavía.')).toBeInTheDocument();
  });

  it('shows the error state when the proxy fails', () => {
    render(<ResponsePanel response={{ ok: false, error: 'Timeout del proxy' }} sending={false} />);

    expect(screen.getByText('Timeout del proxy')).toBeInTheDocument();
  });

  it('shows a sending indicator', () => {
    render(<ResponsePanel response={null} sending />);

    expect(screen.getByText('Enviando la request…')).toBeInTheDocument();
  });
});
