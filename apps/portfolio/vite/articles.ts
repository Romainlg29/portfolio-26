import { globSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Plugin } from "vite";
import { parseArticle } from "./markdown.ts";

const MODULE = "virtual:articles";
const RESOLVED = `\0${MODULE}`;

/** Turns `content/articles/*.md` into data, so no Markdown parser is shipped. */
export const articles = (): Plugin => {
  let folder = "";

  return {
    name: "portfolio:articles",
    configResolved: (config) => {
      folder = join(config.root, "content/articles");
    },
    resolveId: (id) => (id === MODULE ? RESOLVED : undefined),
    load(id) {
      if (id !== RESOLVED) return;

      const found = globSync("*.md", { cwd: folder })
        .filter((name) => name !== "README.md")
        .map((name) => {
          const path = join(folder, name);

          this.addWatchFile(path);

          return parseArticle(
            basename(name, ".md"),
            readFileSync(path, "utf8"),
          );
        })
        .toSorted((left, right) => right.date.localeCompare(left.date));

      return `export const articles = ${JSON.stringify(found)};`;
    },
  };
};
