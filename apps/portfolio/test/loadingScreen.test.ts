import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawJet } from "../vite/jetDrawing.ts";
import { readStations } from "../vite/hangarFiles.ts";

const publicFolder = new URL("../public", import.meta.url).pathname;
const { desk } = readStations(publicFolder)!;

/** The places a drawing's lines start at, in thousandths of the window. */
const startsOf = (drawing: string, name: string): number[][] => {
  const path = new RegExp(`class="${name}" d="([^"]+)"`).exec(drawing)![1]!;

  return [...path.matchAll(/M(-?\d+) (-?\d+)/g)].map(([, x, y]) => [
    Number(x) / 4,
    Number(y) / 4,
  ]);
};

describe("the drawing of the loading screen", () => {
  it("has the jet's nose where the desk's camera sees it", () => {
    const [wide] = startsOf(drawJet(desk.wide, "wide"), "jet-rim");
    const [upright] = startsOf(drawJet(desk.portrait, "upright"), "jet-rim");

    // Read off the hangar's own picture, from the middle of the window
    expect(wide![0]).toBeCloseTo(-190, -1);
    expect(wide![1]).toBeCloseTo(-134, -1);
    expect(upright![0]).toBeCloseTo(-104, -1);
    expect(upright![1]).toBeCloseTo(-30, -1);
  });

  it("stays small enough to come with the page", () => {
    const drawing =
      drawJet(desk.wide, "wide") + drawJet(desk.portrait, "upright");

    expect(drawing.length).toBeLessThan(12_000);
  });
});

it("the canvas knows every element that aeronautic's components name", () => {
  const known = readFileSync(
    new URL("../src/shell/HangarCanvas.tsx", import.meta.url),
    "utf8",
  );
  const folder = new URL("../node_modules/@aeronautic/", import.meta.url)
    .pathname;
  const packages = ["afterburner", "controls", "core", "lights"];
  const named = packages.flatMap((name) =>
    globSync("dist/**/*.js", { cwd: `${folder}${name}` }).flatMap((file) =>
      [
        ...readFileSync(`${folder}${name}/${file}`, "utf8").matchAll(
          /jsxs?\("(\w+)"/g,
        ),
      ].map(([, element]) => element!),
    ),
  );
  const missing = [...new Set(named)].filter(
    (element) =>
      element !== "primitive" &&
      !known.includes(element[0]!.toUpperCase() + element.slice(1)),
  );

  expect(named).toContain("group");
  expect(missing).toEqual([]);
});
