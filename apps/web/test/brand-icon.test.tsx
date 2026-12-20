import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { BrandIcon } from '../src/components/BrandIcon';
import { TitleBar } from '../src/components/TitleBar';

describe('BrandIcon', () => {
  it('[AC-001] muestra el icono en la cabecera a 36 × 36 px', () => {
    const { container } = render(
      <TitleBar view="proyectos" onViewChange={() => undefined} onNewRequest={() => undefined} />,
    );

    const img = container.querySelector('header img[src="/icon.png"]');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('width', '36');
    expect(img).toHaveAttribute('height', '36');
    expect(screen.getByText('HttpMotion')).toBeInTheDocument();
  });

  it('[AC-004] marca el icono como decorativo', () => {
    const { container } = render(<BrandIcon />);
    const img = container.querySelector('img');

    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('aria-hidden', 'true');
    expect(img).toHaveAttribute('draggable', 'false');
  });

  it('[AC-004] usa el respaldo ⇄ si el icono no carga', () => {
    const { container } = render(<BrandIcon />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();

    fireEvent.error(img as HTMLImageElement);

    expect(container.querySelector('img')).toBeNull();
    const fallback = screen.getByText('⇄');
    expect(fallback).toHaveAttribute('aria-hidden', 'true');
    expect(fallback).toHaveClass('brand-icon-fallback');
    expect(fallback).toHaveStyle({ width: '36px', height: '36px' });
  });

  it('[AC-011] respeta el tamaño solicitado del icono', () => {
    for (const size of [24, 36, 48]) {
      const { container, unmount } = render(<BrandIcon size={size} />);
      const img = container.querySelector('img');
      expect(img).toHaveAttribute('width', String(size));
      expect(img).toHaveAttribute('height', String(size));
      unmount();
    }
  });
});
