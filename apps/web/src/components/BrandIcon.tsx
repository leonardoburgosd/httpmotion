import { useState } from 'react';

interface BrandIconProps {
  size?: number;
}

/** Icono de la marca; si el archivo no carga muestra la marca anterior como respaldo. */
export function BrandIcon({ size = 24 }: BrandIconProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span
        className="brand-mark brand-icon-fallback"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        ⇄
      </span>
    );
  }

  return (
    <span className="brand-mark brand-icon" style={{ width: size, height: size }} aria-hidden="true">
      <img
        src="/icon.png"
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        draggable={false}
        onError={() => setFailed(true)}
      />
    </span>
  );
}
