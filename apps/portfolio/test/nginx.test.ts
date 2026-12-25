import { readFileSync } from "node:fs";
import { describe, expect, it, test } from "vitest";

const settings = readFileSync(
  new URL("../nginx.conf", import.meta.url),
  "utf8",
);

test("an address with a count in braces is quoted, or nginx does not start", () => {
  const bare = settings
    .split("\n")
    .filter((line) => /^\s*~\*?[^"\s]*\{\d/.test(line));

  expect(bare).toEqual([]);
});

describe("who is sent brotli", () => {
  const pattern = /"~\*(.+)" \/brotli;/.exec(settings)![1]!;
  const takesBrotli = (header: string) => new RegExp(pattern, "i").test(header);

  it("is a browser that takes it", () => {
    expect(takesBrotli("gzip, deflate, br, zstd")).toBe(true);
    expect(takesBrotli("br")).toBe(true);
    expect(takesBrotli("gzip;q=0.8, br;q=1.0")).toBe(true);
    expect(takesBrotli("br;q=0.5,gzip")).toBe(true);
  });

  it("is not one that does not, or says so", () => {
    expect(takesBrotli("")).toBe(false);
    expect(takesBrotli("gzip, deflate")).toBe(false);
    expect(takesBrotli("gzip, br;q=0")).toBe(false);
    expect(takesBrotli("br; q=0.0, gzip")).toBe(false);
    expect(takesBrotli("gzip, brotli-like")).toBe(false);
  });

  it("is told so of the page of an unknown address too", () => {
    expect(settings).toContain(
      "add_header Content-Encoding $sent_encoding always;",
    );
  });
});
