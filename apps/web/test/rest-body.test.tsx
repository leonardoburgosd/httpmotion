import type { ProjectSummary, SourceEndpoint } from '@httpmotion/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMock = vi.hoisted(() => ({
  state: vi.fn(),
  projects: vi.fn(),
  endpoints: vi.fn(),
}));

vi.mock('../src/lib/client', () => ({ api: apiMock }));

import { App } from '../src/App';

const RAW = JSON.stringify({ name: '', email: '', age: 0 }, null, 2);

const project: ProjectSummary = {
  id: 'project-nest',
  name: 'Users NestJS',
  rootPath: 'F:\\Proyectos\\Users',
  createdAt: '2026-12-21T00:00:00.000Z',
  baseUrl: 'http://localhost:3000',
  fileCount: 2,
  requestCount: 1,
  stack: {
    kind: 'backend',
    languages: ['TypeScript'],
    technologies: ['NestJS'],
    signals: ['package.json'],
  },
};

const endpoint: SourceEndpoint = {
  file: 'src/users/users.controller.ts',
  line: 6,
  method: 'POST',
  path: '/users',
  name: 'UsersController.create',
  framework: 'NestJS',
  headers: [],
  body: { mode: 'json', raw: RAW },
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.state.mockResolvedValue({ collections: [], history: [] });
  apiMock.projects.mockResolvedValue([project]);
  apiMock.endpoints.mockResolvedValue([endpoint]);
});

describe('Body JSON de DTO NestJS en el editor', () => {
  it('[AC-010] muestra el body del endpoint en el editor', async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: /Users NestJS/ }));
    fireEvent.click(await screen.findByRole('button', { name: /UsersController\.create/ }));

    const paramsTab = await screen.findByRole('tab', { name: 'Params' });
    expect(paramsTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(screen.getByRole('tab', { name: 'Body' }));

    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'JSON' })).toHaveClass('active');

    const textarea = document.querySelector<HTMLTextAreaElement>('textarea.body-textarea');
    expect(textarea).not.toBeNull();
    expect(textarea?.value).toBe(RAW);
    expect(textarea?.disabled).toBe(false);
    expect(apiMock.endpoints).toHaveBeenCalledWith('project-nest');
  });
});
