const keep = (event: Event): void => {
  if (event.cancelable) event.preventDefault();
};

/**
 * As a `ref`: a finger that comes down there is the page's, and not the
 * browser's to swipe, scroll or zoom with. React only listens passively.
 */
export const keepTouch = (element: EventTarget | null) => {
  element?.addEventListener("touchstart", keep, { passive: false });

  return () => element?.removeEventListener("touchstart", keep);
};
