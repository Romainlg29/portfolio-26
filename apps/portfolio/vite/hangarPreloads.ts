import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin, Rolldown } from "vite";
import { addressOf } from "./assets.ts";
import { addLinksOf, type PageLink } from "./viewLinks.ts";

/** What the first picture of the hangar is made of. */
const FIRST_FILES = [
  "models/{hangar,cables,desk,jet-2}.glb",
  "textures/hangar/{lit_*,floor_ao}.avif",
];
const HANGAR_CODE = /\/shell\/mount\.tsx$/;

const isHangar = (file: Rolldown.OutputAsset | Rolldown.OutputChunk) =>
  file.type === "chunk" && HANGAR_CODE.test(file.facadeModuleId ?? "");

const codeLinks = (bundle: Rolldown.OutputBundle): PageLink[] => {
  const chunk = Object.values(bundle).find((file) => isHangar(file)) as
    | Rolldown.OutputChunk
    | undefined;

  return [chunk?.fileName, ...(chunk?.imports ?? [])]
    .filter((file) => file !== undefined)
    .map((file) => ({ rel: "modulepreload", href: `/${file}` }));
};

/**
 * Asks for the hangar's code and files with the page, when the page is to show
 * it: they come side by side, not one after the other.
 */
export const hangarPreloads = (): Plugin => {
  let folder = "";

  return {
    name: "portfolio:hangar-preloads",
    configResolved: (config) => {
      folder = config.publicDir;
    },
    transformIndexHtml: {
      order: "post",
      handler: (html, { bundle }) => {
        if (!bundle) return html;

        const files = globSync(FIRST_FILES, { cwd: folder })
          .toSorted()
          .map((path): PageLink => ({
            rel: "preload",
            href: addressOf(path, readFileSync(join(folder, path))),
            as: "fetch",
          }));

        return addLinksOf("hangar", html, [...codeLinks(bundle), ...files]);
      },
    },
  };
};
