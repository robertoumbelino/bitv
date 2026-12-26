"use client";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
} from "react";
const eventName = "bitv:navigate";
const beforePush = "bitv:before-push";

// Keep filters and pagination with the history entry that owns them.
export function usePageState<T>(initial: T) {
  const state = useState<T>(() =>
    typeof window === "undefined"
      ? initial
      : (window.history.state?.bitvView ?? initial),
  );
  const [value] = state;
  useEffect(() => {
    const save = (event: Event) => {
      (event as CustomEvent).detail.bitvView = value;
    };
    window.addEventListener(beforePush, save);
    return () => window.removeEventListener(beforePush, save);
  }, [value]);
  return state;
}
function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  window.addEventListener("popstate", notify);
  window.addEventListener(eventName, notify);
  return () => {
    window.removeEventListener("hashchange", notify);
    window.removeEventListener("popstate", notify);
    window.removeEventListener(eventName, notify);
  };
}
const snapshot = () => window.location.pathname + window.location.search;
const serverSnapshot = () => "/";
function navigate(
  href: string,
  replace = false,
  options?: { scroll?: boolean },
) {
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin) {
    window.location.assign(url.href);
    return;
  }
  if (replace) {
    window.history.replaceState({ ...window.history.state }, "", url);
  } else {
    if (url.href === window.location.href) return;
    const active = document.activeElement;
    const entry = {
      ...window.history.state,
      bitvFocus:
        active instanceof HTMLAnchorElement && active.closest("main")
          ? {
              href: active.getAttribute("href"),
              section: active
                .closest(".media-section")
                ?.getAttribute("aria-label"),
            }
          : undefined,
    };
    window.dispatchEvent(new CustomEvent(beforePush, { detail: entry }));
    window.history.replaceState(entry, "");
    window.history.pushState({ bitvFrom: snapshot() }, "", url);
  }
  window.dispatchEvent(new Event(eventName));
  if (options?.scroll !== false)
    window.scrollTo({ top: 0, behavior: "instant" });
}
const router = {
  push: (href: string, options?: { scroll?: boolean }) =>
    navigate(href, false, options),
  replace: (href: string, options?: { scroll?: boolean }) =>
    navigate(href, true, options),
  back: () => window.history.back(),
};
export function useRouter() {
  return router;
}
// Wait until hydration to decide whether this visit needs a library.
export function useHash() {
  return useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => null,
  );
}
export function usePathname() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot).split(
    "?",
  )[0];
}
export function useSearchParams() {
  const value = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  return useMemo(
    () =>
      new URLSearchParams(
        value.includes("?") ? value.slice(value.indexOf("?") + 1) : "",
      ),
    [value],
  );
}
export default function Link({
  href,
  onClick,
  back,
  children,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; back?: boolean }) {
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          props.download ||
          (props.target && props.target !== "_self") ||
          href.startsWith("#")
        )
          return;
        const url = new URL(href, window.location.href);
        if (
          url.origin !== window.location.origin ||
          !/^https?:$/.test(url.protocol)
        )
          return;
        event.preventDefault();
        if (back && window.history.state?.bitvFrom === href)
          window.history.back();
        else navigate(href);
      }}
    >
      {children}
    </a>
  );
}
