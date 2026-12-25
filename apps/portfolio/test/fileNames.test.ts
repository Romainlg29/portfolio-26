import { readdirSync } from "node:fs";
import { expect, test } from "vitest";

const withoutExtension = (path: string): string =>
  path.replace(/\.tsx?$/, "").toLowerCase();

test("no two modules differ by a capital alone, which macOS takes for one", () => {
  const modules = readdirSync(new URL("../src", import.meta.url), {
    recursive: true,
    encoding: "utf8",
  }).filter((path) => /\.tsx?$/.test(path));

  expect(new Set(modules.map((path) => withoutExtension(path))).size).toBe(
    modules.length,
  );
});
