import { useSyncExternalStore } from "react";
import { matchRoute, type Route } from "./routes";

const listeners = new Set<() => void>();
let current: Route = matchRoute(
  typeof location === "undefined" ? "/" : location.pathname,
);

const read = (): void => {
  const next = matchRoute(location.pathname);

  if (next.path === current.path) return;

  current = next;
  for (const listener of listeners) listener();
};

/** Goes to an address of the site, keeping the page. */
export const navigate = (path: string): void => {
  if (path === location.pathname) return;

  history.pushState(null, "", path);
  read();
};

export const currentRoute = (): Route => current;

/** Calls back whenever the route changes, by a link or by the back button. */
export const subscribeToRoute = (listener: () => void): (() => void) => {
  if (listeners.size === 0) addEventListener("popstate", read);
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) removeEventListener("popstate", read);
  };
};

/** The route, rendering when it changes. */
export const useRoute = (): Route =>
  useSyncExternalStore(subscribeToRoute, currentRoute, currentRoute);

const isPlainClick = (event: MouseEvent): boolean =>
  event.button === 0 &&
  !event.defaultPrevented &&
  !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** A file beside the pages, such as the feed. */
const FILE = /\.\w+$/;

/**
 * Follows every link to a page of the site without loading it again, wherever
 * it is: the overlay's and the document's are both plain anchors.
 */
export const followLinks = (): (() => void) => {
  const onClick = (event: MouseEvent) => {
    const anchor = (event.target as Element | null)?.closest?.("a");

    if (!anchor || !isPlainClick(event)) return;

    const isPage =
      anchor.origin === location.origin &&
      anchor.target === "" &&
      !FILE.test(anchor.pathname) &&
      anchor.dataset.view === undefined;

    if (!isPage) return;

    event.preventDefault();
    navigate(anchor.pathname);
  };

  document.addEventListener("click", onClick);

  return () => document.removeEventListener("click", onClick);
};
