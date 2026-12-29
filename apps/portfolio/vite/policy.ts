import type { Plugin } from "vite";

const PLACE = "<!--policy-->";

/** Where the page asks the combat server, or nothing for a site without one. */
const originOf = (serverAddress: string): string =>
  serverAddress === ""
    ? "'none'"
    : new URL(serverAddress.replace(/^ws/, "http")).origin;

/** Nothing but the site's own files, and the one server that the accounts are on. */
const policyOf = (serverAddress: string): string =>
  [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    `connect-src ${originOf(serverAddress)}`,
    "base-uri 'none'",
    "form-action 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types 'none'",
  ].join("; ");

/**
 * Says in the pages with a place for it what they may load, so that a script that got in
 * from elsewhere would neither run nor have anybody to tell. While the site is worked on, Vite
 * needs scripts of its own there.
 */
export const policy = (): Plugin => {
  let serverAddress = "";

  return {
    name: "portfolio:policy",
    apply: "build",
    configResolved: ({ env }) => {
      serverAddress = String(env.VITE_COMBAT_SERVER ?? "");
    },
    transformIndexHtml: {
      order: "post",
      handler: (html) =>
        html.replace(
          PLACE,
          () =>
            `<meta http-equiv="Content-Security-Policy" content="${policyOf(serverAddress)}" />`,
        ),
    },
  };
};
