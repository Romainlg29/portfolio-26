import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { type Plugin, type ResolvedConfig, runnerImport } from "vite";
import { articles } from "./articles.ts";
import type * as DocumentModule from "../src/document/render.tsx";

const SOURCE = "/src/document/render.tsx";
const HEAD = /<!--head-->[\s\S]*<!--\/head-->/;
const TEXT = /<!--text-->[\s\S]*<!--\/text-->/;

const importDocument = async (config: ResolvedConfig) => {
  const { module } = await runnerImport<typeof DocumentModule>(
    join(config.root, SOURCE),
    {
      configFile: false,
      root: config.root,
      logLevel: "error",
      plugins: [articles()],
      resolve: { alias: config.resolve.alias },
    },
  );

  return module;
};

/** Puts an address's own head and text in the page all of them share. */
const fill = (
  html: string,
  { head, text }: ReturnType<typeof DocumentModule.renderPage>,
): string =>
  html
    .replace(HEAD, () => `<!--head-->${head}<!--/head-->`)
    .replace(TEXT, () => `<!--text-->${text}<!--/text-->`);

/**
 * Writes a page for each address, with its own words as HTML, so it can be
 * read before, or without, any script; then the sitemap and the feed.
 */
export const prerenderedDocument = (): Plugin => {
  let config: ResolvedConfig;

  return {
    name: "portfolio:document",
    configResolved: (resolved) => {
      config = resolved;
    },
    transformIndexHtml: {
      order: "pre",
      handler: async (html, { originalUrl = "/" }) => {
        const { renderPage } = await importDocument(config);
        const { pathname } = new URL(originalUrl, "http://localhost");

        return fill(html, renderPage(pathname));
      },
    },
    /** Serves each address its own page, as nginx does. */
    configurePreviewServer(server) {
      const folder = resolve(config.root, config.build.outDir);

      server.middlewares.use((request, _response, next) => {
        const { pathname, search } = new URL(request.url!, "http://localhost");
        const page = join(decodeURI(pathname), "index.html");

        if (pathname !== "/" && existsSync(join(folder, page))) {
          request.url = `${encodeURI(page)}${search}`;
        }
        next();
      });
    },
    // Not closeBundle: that runs after a failed build too, and would hide why it failed
    async writeBundle() {
      const { pagePaths, renderFeed, renderPage, renderRobots, renderSitemap } =
        await importDocument(config);
      const folder = resolve(config.root, config.build.outDir);
      const home = readFileSync(join(folder, "index.html"), "utf8");

      for (const path of pagePaths()) {
        const file = join(folder, decodeURI(path), "index.html");

        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, fill(home, renderPage(path)));
      }

      writeFileSync(join(folder, "sitemap.xml"), renderSitemap());
      writeFileSync(join(folder, "feed.xml"), renderFeed());
      writeFileSync(join(folder, "robots.txt"), renderRobots());
    },
  };
};
