/** A link of the page's head, by the names of its properties in a script. */
export type PageLink = {
  rel: "preload" | "modulepreload";
  href: string;
  as?: "fetch" | "font";
  type?: string;
};

/**
 * Where they go: after the script that chooses the view, and before the style
 * sheet, which any script after it would wait for.
 */
const PLACE = "<!--links-->";

/** Puts something of the page's head where its links go. */
export const addToHead = (html: string, content: string): string =>
  html.replace(PLACE, () => `${content}\n    ${PLACE}`);

/**
 * Asks for files with the page, when it is to show this view: the other one
 * has no use for them.
 */
export const addLinksOf = (
  view: "hangar" | "text",
  html: string,
  links: readonly PageLink[],
): string =>
  addToHead(
    html,
    `<script>
      if (document.documentElement.dataset.view === "${view}") {
        for (const link of ${JSON.stringify(links)}) {
          document.head.append(
            Object.assign(document.createElement("link"), link, { crossOrigin: "anonymous" }),
          );
        }
      }
    </script>`,
  );
