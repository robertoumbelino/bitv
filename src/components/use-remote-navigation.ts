"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "@/lib/navigation";
import { adjacent, gridIndex, remoteKey, type Direction } from "@/lib/remote";

const controls = "a[href],button:enabled,input:enabled,.player";
const groups = [
  ".app-header",
  ".mobile-nav",
  ".hero-buttons",
  ".media-rail",
  ".media-grid",
  ".episodes-grid",
  ".catalog-toolbar",
  ".filter-pills",
  ".channel-row",
  ".control-row",
  ".watch-actions",
  ".settings-actions",
  ".provider-options",
  ".playlist-field",
  ".channel-sidebar .search-field",
  "dialog",
].join(",");
const skip = [
  ".brand",
  ".rail-actions",
  ".card-title",
  ".favorite-button",
  ".remove-progress-button",
  ".watched-toggle.compact",
  ".big-play",
  'input[type="range"]',
  ".dropdown-popup",
].join(",");

function header() {
  const active = document.querySelector<HTMLElement>(".app-header .active");
  if (active?.offsetWidth) return active;
  const first = document.querySelector<HTMLElement>(".app-header nav a");
  return first?.offsetWidth
    ? first
    : document.querySelector<HTMLElement>(".header-actions a");
}

function primary() {
  const main = document.querySelector("main");
  if (!main) return;
  return (
    main.querySelector<HTMLElement>(
      ".hero-buttons .primary,.watch-page .player,.channel-row.selected .channel-select,.onboarding .provider-options input:checked",
    ) ??
    main.querySelector<HTMLElement>(".media-grid .card-image-link") ??
    main.querySelector<HTMLElement>(controls)
  );
}

function focus(element?: HTMLElement | null) {
  if (!element) return;
  element.focus({ preventScroll: true });
  reveal(element);
}

function reveal(element: HTMLElement) {
  if (element.closest(".app-header,.mobile-nav,.is-fullscreen,dialog")) return;
  const target =
    element.closest(
      ".media-card,.episode-card,.channel-row,.provider-options label",
    ) ?? element;
  target.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// Most key presses move within a grid. Measure just its columns instead of
// reading the bounds of every title in a long catalog on each key repeat.
function moveInGrid(active: HTMLElement, direction: Direction) {
  const card = active.closest<HTMLElement>(".media-card,.episode-card");
  const grid = card?.parentElement;
  if (!grid || !card) return;
  const cards = grid.children;
  const index = Array.prototype.indexOf.call(cards, card);
  const columns = grid.matches(".media-rail")
    ? cards.length
    : getComputedStyle(grid).gridTemplateColumns.split(" ").length;
  const next = gridIndex(index, columns, cards.length, direction);
  return next === undefined ? undefined : cards[next].querySelector("a");
}

function move(active: HTMLElement, direction: Direction) {
  const card = moveInGrid(active, direction);
  if (card) return card;
  const channel = active.closest(".channel-row");
  if (channel && (direction === "ArrowUp" || direction === "ArrowDown")) {
    const row =
      direction === "ArrowUp"
        ? channel.previousElementSibling
        : channel.nextElementSibling;
    if (row?.matches(".channel-row"))
      return row.querySelector<HTMLElement>(
        active.matches(".channel-favorite")
          ? ".channel-favorite"
          : ".channel-select",
      );
  }
  if (direction === "ArrowDown") {
    if (active.matches(".player"))
      return active.querySelector<HTMLElement>(
        ".control-row button,.player-error button",
      );
    if (active.closest(".season-select"))
      return document.querySelector<HTMLElement>(".episode-card a");
    if (active.closest(".catalog-toolbar,.catalog-page .filter-pills")) {
      if (
        active.closest(".catalog-toolbar") &&
        document.querySelector(".filter-pills")
      )
        return document.querySelector<HTMLElement>(".filter-pills .active");
      return document.querySelector<HTMLElement>(
        ".media-grid .card-image-link,.empty-state button",
      );
    }
  }
  const dialog = document.querySelector("dialog[open]");
  const fullscreen = document.querySelector(".player.is-fullscreen");
  const scope = dialog ?? fullscreen ?? document;
  const sidebar = active.closest(".channel-sidebar");
  const stage = active.closest(".live-stage");
  const horizontal = direction === "ArrowLeft" || direction === "ArrowRight";
  if (
    !fullscreen &&
    !dialog &&
    active.closest(".app-header") &&
    direction === "ArrowDown"
  ) {
    return (
      document.querySelector<HTMLElement>(".hero .primary") ??
      document.querySelector<HTMLElement>(`main :is(${controls})`)
    );
  }

  const elements =
    scope === document
      ? document.querySelectorAll<HTMLElement>(
          `.app-header a, main :is(${controls}), .mobile-nav a`,
        )
      : scope.querySelectorAll<HTMLElement>(controls);
  const targets = [];
  if (fullscreen instanceof HTMLElement)
    targets.push({
      item: fullscreen,
      row: fullscreen,
      x: 0,
      top: 0,
      bottom: 0,
    });
  for (const item of elements) {
    if (item.closest(skip)) continue;
    if (
      (stage && item.closest(".channel-sidebar")) ||
      (!stage && !fullscreen && item.closest(".live-stage"))
    )
      continue;
    const rect = item.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const row = item.closest<HTMLElement>(groups) ?? item;
    targets.push({
      item,
      row,
      top: rect.top,
      bottom: rect.bottom,
      x: rect.left + rect.width / 2,
    });
  }
  const current =
    active.closest(".media-card,.episode-card")?.querySelector("a") ??
    (active.matches(".big-play")
      ? active.closest<HTMLElement>(".player")
      : active) ??
    active;
  const next = adjacent<HTMLElement>(targets, current, direction);
  if (next?.closest(".app-header") && !horizontal) return header();
  if (next) return next;
  if (fullscreen || dialog) return;
  if (sidebar && direction === "ArrowRight")
    return document.querySelector<HTMLElement>(".live-stage .player");
  if (stage && direction === "ArrowLeft")
    return (
      document.querySelector<HTMLElement>(
        ".channel-row.selected .channel-select",
      ) ??
      document.querySelector<HTMLElement>(
        ".channel-select, .compact-empty button",
      )
    );
  const section = active.closest(".media-section");
  if (section && direction === "ArrowRight" && !active.closest(".rail-actions"))
    return section.querySelector<HTMLElement>(".rail-actions a");
  if (section && active.closest(".rail-actions"))
    return section.querySelector<HTMLElement>(
      ".media-card:last-child .card-image-link",
    );
}

export function usePaginatedListFocus(limit: number) {
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef(limit);
  useLayoutEffect(() => {
    if (
      limit > previous.current &&
      document.documentElement.hasAttribute("data-remote")
    ) {
      focus(
        list.current?.children[previous.current]?.querySelector<HTMLElement>(
          controls,
        ),
      );
    }
    previous.current = limit;
  }, [limit]);
  return list;
}

export function useRemotePageFocus(sourceId?: string) {
  const path = usePathname();
  const episode = useSearchParams().get("episode");

  useLayoutEffect(() => {
    if (!document.documentElement.hasAttribute("data-remote")) return;
    const saved = window.history.state?.bitvFocus;
    // Lazy routes and the episode list can arrive after the route changes.
    const restore = () => {
      if (!document.documentElement.hasAttribute("data-remote")) return true;
      const link =
        saved &&
        Array.from(document.querySelectorAll<HTMLAnchorElement>("main a")).find(
          (a) =>
            a.getAttribute("href") === saved.href &&
            a.closest(".media-section")?.getAttribute("aria-label") ===
              saved.section,
        );
      if (
        !link &&
        saved &&
        document.querySelector(".episodes-section") &&
        document.querySelector(".subtle-status")
      )
        return false;
      const target =
        link ??
        (path === "/search"
          ? document.querySelector<HTMLInputElement>("main input")
          : primary());
      if (!target)
        return !document.querySelector(
          ".loading-skeleton,.app-loading,.empty-state .spin",
        );
      focus(target);
      // Native history restoration runs after popstate and can move the page
      // again, especially when a new Continue Watching rail just appeared.
      requestAnimationFrame(() => {
        if (document.activeElement === target) reveal(target);
      });
      return true;
    };
    if (restore()) return;
    const observer = new MutationObserver(() => {
      if (restore()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [path, episode, sourceId]);
}

export function useRemoteNavigation() {
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    const root = document.documentElement;
    const reset = () => root.removeAttribute("data-remote");
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Tab") reset();
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.isComposing
      )
        return;
      const key = remoteKey(event);
      if (!key) return;
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || active.isContentEditable) return;
      const text =
        active instanceof HTMLInputElement &&
        !active.matches('[type="checkbox"],[type="radio"],[type="range"]');
      if (text && (event.key === "Backspace" || event.keyCode === 8)) return;
      if (key === "Back") {
        const dialog =
          document.querySelector<HTMLDialogElement>("dialog[open]");
        if (dialog) {
          event.preventDefault();
          dialog.dispatchEvent(new Event("cancel"));
        } else if (window.history.state?.bitvFrom) {
          event.preventDefault();
          if (!event.repeat) router.back();
        } else if (path !== "/" && document.querySelector(".app-header")) {
          event.preventDefault();
          if (!event.repeat) router.replace("/");
        }
        return;
      }
      if (
        active.closest(".dropdown-popup") ||
        active.getAttribute("aria-expanded") === "true"
      )
        return;
      if (text) {
        if (key === "Enter") return;
        if (key === "ArrowLeft" && active.selectionStart !== 0) return;
        if (key === "ArrowRight" && active.selectionEnd !== active.value.length)
          return;
      }
      if (active.matches('input[type="range"]')) {
        if (key === "ArrowLeft" || key === "ArrowRight") return;
        event.preventDefault();
        focus(active.closest<HTMLElement>(".player"));
        return;
      }
      if (
        key === "Enter" &&
        !root.hasAttribute("data-remote") &&
        active !== document.body &&
        event.key === "Enter"
      )
        return;
      event.preventDefault();
      root.setAttribute("data-remote", "");
      if (
        !active.matches(controls) ||
        active.matches(".brand,.skip-link,.toast button")
      ) {
        focus(
          key === "ArrowUp" || key === "ArrowRight"
            ? (header() ?? primary())
            : (primary() ?? header()),
        );
      } else if (key === "Enter") {
        if (!event.repeat) active.click();
      } else {
        focus(move(active, key));
      }
    };
    window.addEventListener("keydown", handle);
    window.addEventListener("pointerdown", reset);
    return () => {
      window.removeEventListener("keydown", handle);
      window.removeEventListener("pointerdown", reset);
    };
  }, [path, router]);
}
