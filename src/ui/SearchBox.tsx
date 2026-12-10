"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Suggestion } from "./types";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onPickCompany: (slug: string) => void;
  onSubmitQuery: (q: string) => void;
};

/** Accessible combobox with debounced, abortable autocomplete. */
export function SearchBox({ value, onChange, onPickCompany, onSubmitQuery }: Props) {
  const id = useId();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = value.trim();
    if (!q) return;
    const t = setTimeout(async () => {
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        const res = await fetch(`/api/autocomplete?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (!res.ok) return;
        const body = (await res.json()) as { items: Suggestion[] };
        setItems(body.items);
        setActive(-1);
      } catch {
        /* aborted or offline: keep previous suggestions */
      }
    }, 120);
    return () => clearTimeout(t);
  }, [value]);

  function pick(s: Suggestion) {
    setOpen(false);
    if (s.type === "company") {
      onChange("");
      onPickCompany(s.slug);
    } else {
      onChange(s.label);
      onSubmitQuery(s.label);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const s = items[active];
      if (open && s) pick(s);
      else {
        setOpen(false);
        onSubmitQuery(value.trim());
      }
    } else if (e.key === "Escape" && open && items.length > 0) {
      // First Escape only closes suggestions; native search inputs would otherwise clear the text.
      e.preventDefault();
      setOpen(false);
    }
  }

  const showList = open && value.trim().length > 0 && items.length > 0;
  return (
    <div className="search">
      <label htmlFor={`${id}-input`} className="sr-only">
        Search companies and roles
      </label>
      <input
        id={`${id}-input`}
        className="search__input"
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
        placeholder="Search a company or a role"
        autoComplete="off"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          if (!e.target.value) onSubmitQuery("");
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul id={`${id}-list`} role="listbox" className="search__list">
          {items.map((s, i) => (
            <li
              key={`${s.type}:${s.label}`}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              className="search__opt"
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
            >
              <span>{s.label}</span>
              <span className="search__kind num">{s.type === "company" ? "Company" : `${s.count} open`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
