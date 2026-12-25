import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin, Rolldown } from "vite";
import { addressOf } from "./assets.ts";
import { addLinksOf, type PageLink } from "./viewLinks.ts";

/** What the first picture of the hangar is made of. */
const FIRST_FILES = [
  "models/{hangar,cables,desk,jet-2}.glb",
  "textures/hangar/{lit_*,floor_ao,tunnel_plate}.avif",
];
const HANGAR_CODE = /\/shell\/mount\.tsx$/;

/** What the first picture reads its light with. */
const WORKERS = /\/environment\.worker-[\w-]+\.js$/;

const isHangar = (file: Rolldown.OutputAsset | Rolldown.OutputChunk) =>
  file.type === "chunk" && HANGAR_CODE.test(file.facadeModuleId ?? "");

/** A chunk and all that it imports, however far: one left out comes late. */
const withImports = (
  bundle: Rolldown.OutputBundle,
  fileName: string,
  found = new Set<string>(),
): Set<string> => {
  const file = bundle[fileName];

  if (file?.type !== "chunk" || found.has(fileName)) return found;

  found.add(fileName);
  for (const imported of file.imports) withImports(bundle, imported, found);

  return found;
};

const codeLinks = (bundle: Rolldown.OutputBundle): PageLink[] => {
  const chunk = Object.values(bundle).find((file) => isHangar(file));

  if (chunk === undefined) return [];

  const workers = Object.keys(bundle).filter((file) => WORKERS.test(file));

  return [...withImports(bundle, chunk.fileName), ...workers].map((file) => ({
    rel: "modulepreload",
    href: `/${file}`,
  }));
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
