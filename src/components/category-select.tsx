"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { categoryLabel, searchKey } from "@/lib/media";

export function CategorySelect({
  categories,
  value,
  onChange,
  label = "Categoria",
  fullLabel = false,
}: {
  categories: string[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
  fullLabel?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [opensAbove, setOpensAbove] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const options = useMemo(() => {
    const items = categories.map((category) => ({
      value: category,
      label: fullLabel ? category : categoryLabel(category),
    }));
    const isDailyGames = (category: string) =>
      searchKey(categoryLabel(category)).trim() === "jogos do dia";
    return [
      ...items.filter((item) => isDailyGames(item.value)),
      { value: "", label: "Todas as categorias" },
      ...items.filter((item) => !isDailyGames(item.value)),
    ];
  }, [categories, fullLabel]);
  const filtered = options.filter((option) =>
    searchKey(option.label).includes(searchKey(query).trim()),
  );
  const activeIndex = Math.min(active, filtered.length - 1);
  const selectedLabel = options.find((option) => option.value === value)?.label;

  useEffect(() => {
    if (!open) return;
    const position = () => {
      const bounds = trigger.current?.getBoundingClientRect();
      if (bounds) {
        const available = window.innerHeight - bounds.bottom;
        setOpensAbove(available < 360 && bounds.top > available);
      }
    };
    position();
    window.addEventListener("resize", position);
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("resize", position);
    };
  }, [open]);
  useEffect(() => {
    if (open)
      list.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const choose = (category: string) => {
    onChange(category);
    setOpen(false);
    trigger.current?.focus();
  };
  const show = () => {
    setQuery("");
    setActive(0);
    setOpen(true);
  };

  return (
    <div
      className="category-select"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        className="category-trigger"
        ref={trigger}
        aria-label={`${label}: ${selectedLabel ?? "Todas as categorias"}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? `${id}-popup` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show();
          }
        }}
      >
        <span>{selectedLabel ?? "Todas as categorias"}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          className={`category-popup ${opensAbove ? "opens-above" : ""}`}
          id={`${id}-popup`}
          role="dialog"
          aria-label={label}
        >
          <div className="category-search">
            <Search size={16} aria-hidden="true" />
            <input
              autoFocus
              role="combobox"
              aria-label="Buscar categoria"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls={`${id}-list`}
              aria-activedescendant={
                activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined
              }
              placeholder="Buscar categoria…"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
                if (list.current) list.current.scrollTop = 0;
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive(
                    Math.max(
                      0,
                      Math.min(
                        filtered.length - 1,
                        activeIndex + (event.key === "ArrowDown" ? 1 : -1),
                      ),
                    ),
                  );
                } else if (event.key === "Enter" && filtered[activeIndex]) {
                  event.preventDefault();
                  choose(filtered[activeIndex].value);
                }
              }}
            />
          </div>
          <div
            className="category-options"
            role="listbox"
            aria-label={label}
            id={`${id}-list`}
            ref={list}
          >
            {filtered.map((option, index) => (
              <div
                key={option.value}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={value === option.value}
                className={`category-option ${index === activeIndex ? "active" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option.value)}
              >
                <span>{option.label}</span>
                {value === option.value && (
                  <Check size={15} aria-hidden="true" />
                )}
              </div>
            ))}
          </div>
          {!filtered.length && (
            <p className="category-empty" role="status">
              Nenhuma categoria encontrada.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
