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

const RAW = JSON.stringify({ sub: '', email: '', roleId: 0 }, null, 2);

const project: ProjectSummary = {
  id: 'project-admin',
  name: 'Admin C#',
  rootPath: 'F:\\Proyectos\\Admin',
  createdAt: '2026-12-20T00:00:00.000Z',
  baseUrl: 'http://localhost:3000',
  fileCount: 2,
  requestCount: 1,
  stack: {
    kind: 'backend',
    languages: ['C#'],
    technologies: ['ASP.NET Core'],
    signals: ['Admin.csproj'],
  },
};

const endpoint: SourceEndpoint = {
  file: 'Controllers/AdministratorController.cs',
  line: 12,
  method: 'POST',
  path: '/api/v1/Administrator',
  name: 'Administrator.CreateAdministrator',
  framework: 'ASP.NET Core',
  headers: [],
  body: { mode: 'json', raw: RAW },
};

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.state.mockResolvedValue({ collections: [], history: [] });
  apiMock.projects.mockResolvedValue([project]);
  apiMock.endpoints.mockResolvedValue([endpoint]);
});

describe('Body JSON de DTO C# en el editor', () => {
  it('[AC-003] muestra el JSON del DTO al abrir el endpoint', async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole('button', { name: /Admin C#/ }));
    fireEvent.click(
      await screen.findByRole('button', { name: /Administrator\.CreateAdministrator/ }),
    );

    const paramsTab = await screen.findByRole('tab', { name: 'Params' });
    expect(paramsTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(screen.getByRole('tab', { name: 'Body' }));

    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'JSON' })).toHaveClass('active');

    const textarea = document.querySelector<HTMLTextAreaElement>('textarea.body-textarea');
    expect(textarea).not.toBeNull();
    expect(textarea?.value).toBe(RAW);
    expect(textarea?.value).not.toBe('{}');
    expect(textarea?.disabled).toBe(false);
    expect(apiMock.endpoints).toHaveBeenCalledWith('project-admin');
  });
});
