"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { remoteKey } from "@/lib/remote";
import { searchKey } from "@/lib/media";

export function DropdownSelect<Value extends string | number>({
  options,
  value,
  onChange,
  label,
  className = "",
  search,
  placement = "auto",
}: {
  options: { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  label: string;
  className?: string;
  search?: { label: string; placeholder: string; empty: string };
  placement?: "auto" | "above";
}) {
  const [open, setOpen] = useState(false);
  const [opensAbove, setOpensAbove] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const typeahead = useRef({ text: "", time: 0 });
  const id = useId();
  const filtered = search
    ? options.filter((option) =>
        searchKey(option.label).includes(searchKey(query).trim()),
      )
    : options;
  const activeIndex = Math.min(active, filtered.length - 1);
  const selectedLabel =
    options.find((option) => option.value === value)?.label ?? label;
  const activeId =
    open && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined;

  useEffect(() => {
    if (!open) return;
    const position = () => {
      const bounds = trigger.current?.getBoundingClientRect();
      if (bounds) {
        const available = window.innerHeight - bounds.bottom;
        const height = (popup.current?.offsetHeight ?? 0) + 6;
        setOpensAbove(available < height && bounds.top > available);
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

  const choose = (nextValue: Value) => {
    onChange(nextValue);
    setOpen(false);
    trigger.current?.focus();
  };
  const show = () => {
    setQuery("");
    setActive(
      search
        ? 0
        : Math.max(
            0,
            options.findIndex((option) => option.value === value),
          ),
    );
    typeahead.current = { text: "", time: 0 };
    setOpen(true);
  };
  const navigate = (event: KeyboardEvent<HTMLElement>) => {
    const key = remoteKey(event);
    if (key === "ArrowDown" || key === "ArrowUp") {
      if (!open) return;
      event.preventDefault();
      setActive(
        Math.max(
          0,
          Math.min(
            filtered.length - 1,
            activeIndex + (key === "ArrowDown" ? 1 : -1),
          ),
        ),
      );
    } else if (open && (key === "Enter" || (!search && event.key === " "))) {
      event.preventDefault();
      if (!event.repeat && filtered[activeIndex])
        choose(filtered[activeIndex].value);
    } else if (
      !search &&
      open &&
      (event.key === "Home" || event.key === "End")
    ) {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : filtered.length - 1);
    } else if (
      !search &&
      event.key.length === 1 &&
      event.key !== " " &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      const text = searchKey(event.key);
      const previous =
        Date.now() - typeahead.current.time < 700 ? typeahead.current.text : "";
      const term = previous === text ? text : previous + text;
      typeahead.current = { text: term, time: Date.now() };
      const start = open
        ? activeIndex
        : options.findIndex((option) => option.value === value);
      for (let offset = 1; offset <= options.length; offset++) {
        const index = (start + offset) % options.length;
        if (searchKey(options[index].label).startsWith(term)) {
          setActive(index);
          setOpen(true);
          break;
        }
      }
    }
  };

  return (
    <div
      className={`dropdown-select ${className}`}
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (
          open &&
          remoteKey(event) === "Back" &&
          !(search && (event.key === "Backspace" || event.keyCode === 8))
        ) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        className="dropdown-trigger"
        ref={trigger}
        role={search ? undefined : "combobox"}
        aria-label={`${label}: ${selectedLabel}`}
        aria-expanded={open}
        aria-haspopup={search ? "dialog" : "listbox"}
        aria-controls={open ? `${id}-${search ? "popup" : "list"}` : undefined}
        aria-activedescendant={search ? undefined : activeId}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={navigate}
      >
        <span>{selectedLabel}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          className={`dropdown-popup ${placement === "above" || opensAbove ? "opens-above" : ""}`}
          id={`${id}-popup`}
          ref={popup}
          role={search ? "dialog" : undefined}
          aria-label={search ? label : undefined}
        >
          {search && (
            <div className="dropdown-search">
              <Search size={16} aria-hidden="true" />
              <input
                autoFocus
                role="combobox"
                aria-label={search.label}
                aria-expanded="true"
                aria-autocomplete="list"
                aria-controls={`${id}-list`}
                aria-activedescendant={activeId}
                placeholder={search.placeholder}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                  if (list.current) list.current.scrollTop = 0;
                }}
                onKeyDown={navigate}
              />
            </div>
          )}
          <div
            className="dropdown-options"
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
                className={`dropdown-option ${index === activeIndex ? "active" : ""}`}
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
          {search && !filtered.length && (
            <p className="dropdown-empty" role="status">
              {search.empty}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
