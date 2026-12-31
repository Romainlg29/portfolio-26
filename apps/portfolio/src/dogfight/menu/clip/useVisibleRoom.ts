import { type RefObject, useEffect } from "react";

/**
 * Has a page that is as large as the window be only in what a keyboard on the screen leaves
 * of it: the browser of a phone lays that over the page, and moves the page up behind it.
 */
export const useVisibleRoom = (
  page: RefObject<HTMLElement | null>,
  isWriting: boolean,
): void => {
  useEffect(() => {
    const { visualViewport: seen } = window;
    const { style } = page.current!;

    if (!isWriting || !seen) return;

    const fit = (): void => {
      style.top = `${seen.offsetTop}px`;
      style.bottom = "auto";
      style.height = `${seen.height}px`;
      // Its picture is placed anew
      dispatchEvent(new Event("resize"));
    };
    const listening = new AbortController();
    const { signal } = listening;

    fit();
    seen.addEventListener("resize", fit, { signal });
    seen.addEventListener("scroll", fit, { signal });

    return () => {
      listening.abort();
      style.top = "";
      style.bottom = "";
      style.height = "";
      dispatchEvent(new Event("resize"));
    };
  }, [page, isWriting]);
};
