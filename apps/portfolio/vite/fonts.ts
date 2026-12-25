import type { Plugin } from "vite";
import { addLinksOf, addToHead, type PageLink } from "./viewLinks.ts";

/** What the consoles and the hangar's page are written with. */
const HANGAR_TYPEFACES = /\/b612(?:-mono)?-latin-400-normal-[\w-]+\.woff2$/;
/** What the text is typed with. */
const TEXT_TYPEFACES =
  /\/courier-prime-latin-(?:400|700)-normal-[\w-]+\.woff2$/;

const linksTo = (files: readonly string[], typefaces: RegExp): PageLink[] =>
  files
    .filter((file) => typefaces.test(file))
    .map((file) => ({
      rel: "preload",
      href: `/${file}`,
      as: "font",
      type: "font/woff2",
    }));

/** The same for a browser without scripts, which only shows the text. */
const withoutScripts = (links: readonly PageLink[]): string =>
  `<noscript>${links
    .map(
      ({ rel, href, as, type }) =>
        `<link rel="${rel}" href="${href}" as="${as}" type="${type}" crossorigin />`,
    )
    .join("")}</noscript>`;

/**
 * Asks for a view's own typefaces with the page, so no line is set twice, and
 * for none of the other's.
 */
export const preloadedFonts = (): Plugin => ({
  name: "portfolio:fonts",
  transformIndexHtml: {
    order: "post",
    handler: (html, { bundle }) => {
      if (!bundle) return html;

      const files = Object.keys(bundle);
      const textLinks = linksTo(files, TEXT_TYPEFACES);
      const withHangar = addLinksOf(
        "hangar",
        html,
        linksTo(files, HANGAR_TYPEFACES),
      );

      return addToHead(
        addLinksOf("text", withHangar, textLinks),
        withoutScripts(textLinks),
      );
    },
  },
});
