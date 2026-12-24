/** The address whose text is in the page: the one it was loaded with, at first. */
let shownPath = location.pathname;
let request: AbortController | null = null;

const putIn = (html: string): void => {
  const page = new DOMParser().parseFromString(html, "text/html");
  const holder = document.querySelector("#document")!;
  const wasRead = holder.contains(document.activeElement);

  holder.replaceChildren(...page.querySelector("#document")!.childNodes);
  document.title = page.title;
  if (wasRead) document.querySelector<HTMLElement>("#text")?.focus();
};

/**
 * Brings the text of another address into the page, from the page written for
 * it: behind the hangar, a screen reader then has what the camera went to see.
 * @returns Whether the page now has it
 */
export const showTextOf = async (path: string): Promise<boolean> => {
  if (path === shownPath) return true;

  request?.abort();
  request = new AbortController();

  try {
    const response = await fetch(path, { signal: request.signal });

    putIn(await response.text());
    shownPath = path;

    return true;
  } catch {
    return false;
  }
};
