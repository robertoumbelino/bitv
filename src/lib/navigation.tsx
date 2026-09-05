"use client";
import {
  useMemo,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
} from "react";
const eventName = "bitv:navigate";
function subscribe(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener(eventName, notify);
  return () => {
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
  window.history[replace ? "replaceState" : "pushState"](null, "", url);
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
  children,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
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
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}
