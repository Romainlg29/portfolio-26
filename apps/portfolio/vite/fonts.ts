import type { Plugin } from "vite";
import { addLinksOf, type PageLink } from "./viewLinks.ts";

/** What the consoles are written with. The pages are in the device's own typeface. */
const HANGAR_TYPEFACES = /\/b612(?:-mono)?-latin-400-normal-[\w-]+\.woff2$/;

const linksTo = (files: readonly string[]): PageLink[] =>
  files
    .filter((file) => HANGAR_TYPEFACES.test(file))
    .map((file) => ({
      rel: "preload",
      href: `/${file}`,
      as: "font",
      type: "font/woff2",
    }));

/**
 * Asks for the typefaces of the consoles with the page of the hangar. The text
 * has no use for them.
 */
export const preloadedFonts = (): Plugin => ({
  name: "portfolio:fonts",
  transformIndexHtml: {
    order: "post",
    handler: (html, { bundle }) => {
      if (!bundle) return html;

      return addLinksOf("hangar", html, linksTo(Object.keys(bundle)));
    },
  },
});
