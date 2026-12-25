import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("an address with a count in braces is quoted, or nginx does not start", () => {
  const settings = readFileSync(
    new URL("../nginx.conf", import.meta.url),
    "utf8",
  );
  const bare = settings
    .split("\n")
    .filter((line) => /^\s*~\*?[^"\s]*\{\d/.test(line));

  expect(bare).toEqual([]);
});
