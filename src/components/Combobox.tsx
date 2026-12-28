"use client";

import { useId, useRef, useState, type ReactNode } from "react";

export interface ComboItem {
  value: string;
  /** Conteúdo da linha; sem informar, o próprio texto. */
  content?: ReactNode;
  dimmed?: boolean;
}

/**
 * Campo de texto com uma lista de sugestões embaixo. Aceita qualquer texto; a
 * lista só ajuda a escolher (toque, mouse ou setas e Enter).
 */
export function Combobox({
  name,
  value,
  onChange,
  items,
  ariaLabel,
  placeholder,
  maxLength,
  className = "",
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  /** Sugestões já filtradas para o que está digitado. */
  items: ComboItem[];
  ariaLabel: string;
  placeholder?: string;
  maxLength?: number;
  className?: string;
}) {
  const listId = `${useId()}-lista`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const show = open && items.length > 0;

  function pick(text: string) {
    onChange(text);
    setOpen(false);
    setActive(-1);
    inputRef.current?.focus();
  }

  return (
    <div className={`relative ${className}`}>
      <input
        ref={inputRef}
        name={name}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
        placeholder={placeholder}
        maxLength={maxLength}
        className="field w-full"
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        // depois de escolher, o foco continua no campo: tocar de novo reabre
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, -1));
          } else if (e.key === "Enter" && show && active >= 0) {
            e.preventDefault();
            pick(items[active].value);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {show && (
        <ul id={listId} role="listbox" className="team-ac-list">
          {items.map((item, i) => (
            <li
              key={item.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown antes do blur do campo: a escolha não se perde
              onMouseDown={(e) => {
                e.preventDefault();
                pick(item.value);
              }}
              onMouseEnter={() => setActive(i)}
              className={`team-ac-item ${i === active ? "team-ac-on" : ""} ${item.dimmed ? "opacity-60" : ""}`}
            >
              {item.content ?? <span className="min-w-0 flex-1 truncate">{item.value}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
