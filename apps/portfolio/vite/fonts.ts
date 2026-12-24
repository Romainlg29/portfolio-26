import type { HtmlTagDescriptor, Plugin } from "vite";

/** What both the text and the consoles are written with. */
const TYPEFACES =
  /(?:b612(?:-mono)?-latin-400|courier-prime-latin-(?:400|700))-normal-[\w-]+\.woff2$/;

/** Asks for the typefaces with the page, so the text is never set twice. */
export const preloadedFonts = (): Plugin => ({
  name: "portfolio:fonts",
  transformIndexHtml: {
    order: "post",
    handler: (_html, { bundle }) =>
      Object.keys(bundle ?? {})
        .filter((file) => TYPEFACES.test(file))
        .map((file): HtmlTagDescriptor => ({
          tag: "link",
          attrs: {
            rel: "preload",
            href: `/${file}`,
            as: "font",
            type: "font/woff2",
            crossorigin: "",
          },
          injectTo: "head-prepend",
        })),
  },
});
