import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { type Plugin, type ResolvedConfig, runnerImport } from "vite";
import { articles } from "./articles.ts";
import type * as DocumentModule from "../src/document/render.tsx";

const SOURCE = "/src/document/render.tsx";
const PLACE = "<!--document-->";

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

/**
 * Writes the whole content into the page as HTML, and a page for each address,
 * so it can be read before, or without, any script.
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
      handler: async (html) =>
        html.replace(PLACE, (await importDocument(config)).renderDocument()),
    },
    async closeBundle() {
      if (config.command !== "build") return;

      const { pageHead, pagePaths } = await importDocument(config);
      const folder = resolve(config.root, config.build.outDir);
      const home = readFileSync(join(folder, "index.html"), "utf8");

      for (const path of pagePaths()) {
        const file = join(folder, path, "index.html");

        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(
          file,
          home.replace(/<!--head-->[\s\S]*<!--\/head-->/, pageHead(path)),
        );
      }
    },
  };
};
