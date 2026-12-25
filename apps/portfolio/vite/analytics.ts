import type { Plugin } from "vite";

const PLACE = "<!--analytics-->";

/** Rybbit, but not for our own visits to a local copy. */
const SCRIPT = `<script>
      if (
        !/^(localhost|127(\\.\\d+){3}|\\[::1\\])$|\\.local$/.test(location.hostname)
      ) {
        const script = document.createElement("script");

        script.src =
          "https://analytics.romain-legall.fr/api/script.js?siteId=0c068dde3577";
        script.async = true;
        document.head.append(script);
      }
    </script>`;

/** Puts the analytics into each page that has a place for them. */
export const analytics = (): Plugin => ({
  name: "portfolio:analytics",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => html.replace(PLACE, () => SCRIPT),
  },
});
