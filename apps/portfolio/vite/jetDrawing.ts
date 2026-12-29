import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { readStations } from "./hangarFiles.ts";
import lines from "./jetLines.json" with { type: "json" };

type Point = readonly [number, number, number];

/** What the drawing needs of a camera's station. */
type View = { position: Point; target: Point; fov: number };

/** The height of the window, in the drawing's own unit. */
const WINDOW_UNITS = 4000;
/** Where a page has the drawing, and where the drawing has its lines. */
const PLACE = "<!--jet-->";
const LINES = "<!--lines-->";
const DRAWING = new URL("loadingJet.html", import.meta.url);

const minus = (left: Point, right: Point): Point => [
  left[0] - right[0],
  left[1] - right[1],
  left[2] - right[2],
];

const dot = (left: Point, right: Point): number =>
  left[0] * right[0] + left[1] * right[1] + left[2] * right[2];

const cross = (left: Point, right: Point): Point => [
  left[1] * right[2] - left[2] * right[1],
  left[2] * right[0] - left[0] * right[2],
  left[0] * right[1] - left[1] * right[0],
];

const unit = (vector: Point): Point => {
  const length = Math.sqrt(dot(vector, vector));

  return [vector[0] / length, vector[1] / length, vector[2] / length];
};

/** Where a camera sees a point, from the middle of the window. */
const projector = ({ position, target, fov }: View) => {
  const ahead = unit(minus(target, position));
  const right = unit(cross(ahead, [0, 1, 0]));
  const up = cross(right, ahead);
  const scale = WINDOW_UNITS / 2 / Math.tan((fov * Math.PI) / 360);

  return (point: Point): [number, number] => {
    const from = minus(point, position);
    const depth = dot(from, ahead);

    return [
      Math.round((dot(from, right) / depth) * scale),
      Math.round((-dot(from, up) / depth) * scale),
    ];
  };
};

/** One line as a path: a place, then steps, which are shorter to write. */
const toPath = (points: readonly (readonly [number, number])[]): string => {
  let [lastX, lastY] = points[0]!;
  let path = `M${lastX} ${lastY}l`;

  for (const [x, y] of points.slice(1)) {
    path += `${x - lastX} ${y - lastY} `;
    [lastX, lastY] = [x, y];
  }

  return path.trimEnd();
};

const joined = (paths: readonly (readonly [number, number])[][]): string =>
  paths.map((path) => toPath(path)).join("");

/**
 * The jet's lines as the first picture's camera sees them, a path for each
 * tone, so that the drawing gives way to the jet itself at the same place.
 */
export const drawJet = (view: View, id: string): string => {
  const project = projector(view);
  const tones = new Set(lines.map(({ tone }) => tone));
  const pathsOf = (tone: string) =>
    lines
      .filter((line) => line.tone === tone)
      .map(({ points }) => points.map(([x, y, z]) => project([x!, y!, z!])));
  // Both outlines go from the nose to the tail: there, and back again
  const body = [
    ...pathsOf("rim"),
    ...pathsOf("under").map((line) => line.toReversed()),
  ];
  const drawn = [...tones].filter((tone) => tone !== "lamp");

  return [
    `<g id="lamps-${id}"><path d="${joined(pathsOf("lamp"))}"/></g>`,
    `<g id="body-${id}"><path d="${toPath(body.flat())}"/></g>`,
    `<g id="jet-${id}">`,
    ...drawn.map(
      (tone) => `<path class="jet-${tone}" d="${joined(pathsOf(tone))}"/>`,
    ),
    "</g>",
  ].join("");
};

/** Writes the drawing of the loading screen in the pages with one: it asks for no file. */
export const jetDrawing = (): Plugin => {
  let folder = "";

  return {
    name: "portfolio:jet-drawing",
    configResolved: (config) => {
      folder = config.publicDir;
    },
    transformIndexHtml: {
      order: "pre",
      handler: (html) => {
        const desk = readStations(folder)?.desk;

        if (desk === undefined) return html;

        return html.replace(PLACE, () =>
          readFileSync(DRAWING, "utf8").replace(
            LINES,
            () =>
              drawJet(desk.wide, "wide") + drawJet(desk.portrait, "upright"),
          ),
        );
      },
    },
  };
};
