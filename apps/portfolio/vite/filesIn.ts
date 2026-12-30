import { globSync } from "node:fs";

/** Files of a folder in order, with the slashes of an address on Windows too. */
export const filesIn = (folder: string, patterns: readonly string[]) =>
  globSync(patterns, { cwd: folder })
    .map((path) => path.replaceAll("\\", "/"))
    .toSorted();
