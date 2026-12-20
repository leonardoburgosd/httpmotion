import { type KeyboardEvent, useEffect, useRef, useState } from 'react';

import { HTTP_METHODS, type HttpMethod } from '@httpmotion/shared';

interface MethodSelectProps {
  value: HttpMethod;
  onChange: (method: HttpMethod) => void;
}

const LISTBOX_ID = 'method-listbox';
const optionId = (method: HttpMethod) => `method-option-${method}`;
const indexOfMethod = (method: HttpMethod) => Math.max(0, HTTP_METHODS.indexOf(method));

export function MethodSelect({ value, onChange }: MethodSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() => indexOfMethod(value));
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const activeMethod = HTTP_METHODS[activeIndex] ?? value;

  useEffect(() => {
    setOpen(false);
    setActiveIndex(indexOfMethod(value));
  }, [value]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && containerRef.current?.contains(target)) return;
      setOpen(false);
      setActiveIndex(indexOfMethod(value));
    };

    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, value]);

  const openMenu = () => {
    setActiveIndex(indexOfMethod(value));
    setOpen(true);
  };

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    setActiveIndex(indexOfMethod(value));
    if (restoreFocus) triggerRef.current?.focus();
  };

  const selectMethod = (method: HttpMethod) => {
    if (method !== value) onChange(method);
    setOpen(false);
    setActiveIndex(indexOfMethod(method));
    triggerRef.current?.focus();
  };

  const handleTriggerClick = () => {
    if (open) closeMenu();
    else openMenu();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const { key } = event;
    const isSpace = key === ' ' || key === 'Spacebar';

    if (!open) {
      if (key === 'Enter' || isSpace || key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    switch (key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((current) => (current + 1) % HTTP_METHODS.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((current) => (current - 1 + HTTP_METHODS.length) % HTTP_METHODS.length);
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(HTTP_METHODS.length - 1);
        break;
      case 'Enter':
      case ' ':
      case 'Spacebar':
        event.preventDefault();
        selectMethod(activeMethod);
        break;
      case 'Escape':
        event.preventDefault();
        closeMenu(true);
        break;
      case 'Tab':
        closeMenu();
        break;
      default:
        break;
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: el teclado se delega desde el combobox y el listbox con aria-activedescendant.
    <div className="method-select" ref={containerRef} onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        className="method-trigger"
        aria-label="Método HTTP"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={LISTBOX_ID}
        aria-activedescendant={open ? optionId(activeMethod) : undefined}
        data-method={value}
        onClick={handleTriggerClick}
      >
        <span className="method-trigger-label">{value}</span>
        <span className="method-chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      {open ? (
        <div
          role="listbox"
          id={LISTBOX_ID}
          aria-label="Método HTTP"
          className="method-menu"
        >
          {HTTP_METHODS.map((method, index) => {
            const selected = method === value;
            return (
              // biome-ignore lint/a11y/useFocusableInteractive: el foco permanece en el combobox; la opción activa se anuncia con aria-activedescendant.
              // biome-ignore lint/a11y/useKeyWithClickEvents: el teclado lo maneja el combobox con Enter, Espacio, flechas, Inicio y Fin.
              <div
                key={method}
                id={optionId(method)}
                role="option"
                aria-selected={selected}
                data-method={method}
                data-active={index === activeIndex ? 'true' : undefined}
                className="method-option"
                onClick={() => selectMethod(method)}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <span className="method-dot" aria-hidden="true" />
                <span>{method}</span>
                {selected ? (
                  <span className="method-check" aria-hidden="true">
                    ✓
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
