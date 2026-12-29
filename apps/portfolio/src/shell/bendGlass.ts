import { rimBend } from "./rimBend";

const SVG = "http://www.w3.org/2000/svg";
/** How far the rim's edge shows what is further in, in pixels, there and back. */
const SCALE = 44;

let count = 0;

/**
 * Only Chrome and its kin bend what is behind an element: Safari takes the same style and
 * then draws nothing of it. A phone is spared the work.
 */
const canBend = (): boolean =>
  "userAgentData" in navigator && matchMedia("(pointer: fine)").matches;

const make = (
  name: string,
  values: Readonly<Record<string, string | number>>,
): SVGElement => {
  const element = document.createElementNS(SVG, name);

  for (const [key, value] of Object.entries(values)) {
    element.setAttribute(key, String(value));
  }

  return element;
};

/** The bend of a rim as a picture's address, or null where nothing can be drawn. */
const drawBend = (
  width: number,
  height: number,
  radius: number,
): string | null => {
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");

  if (context === null) return null;

  const pixels = rimBend(width, height, radius);

  context.putImageData(new ImageData(pixels, width, height), 0, 0);

  return canvas.toDataURL();
};

const fill = (filter: SVGElement, element: HTMLElement): void => {
  const { offsetWidth: width, offsetHeight: height } = element;

  if (width === 0 || height === 0) return;

  const radius = Number.parseFloat(getComputedStyle(element).borderRadius);
  const href = drawBend(width, height, radius);

  if (href === null) return;

  const image = { x: 0, y: 0, width, height, result: "bend", href };

  filter.replaceChildren(
    make("feImage", image),
    make("feDisplacementMap", {
      in: "SourceGraphic",
      in2: "bend",
      scale: SCALE,
      xChannelSelector: "R",
      yChannelSelector: "G",
    }),
  );
};

/**
 * Bends what is seen through the rim of a piece of glass, where the browser can. It is a
 * `ref`, and gives what undoes it.
 */
export const bendGlass = (element: HTMLElement | null): (() => void) => {
  if (element === null || !canBend()) return () => {};

  count += 1;

  const id = `glass-${count}`;
  const holder = make("svg", { width: 0, height: 0, "aria-hidden": "true" });
  const filter = make("filter", {
    id,
    x: 0,
    y: 0,
    width: "100%",
    height: "100%",
    "color-interpolation-filters": "sRGB",
  });
  const sizes = new ResizeObserver(() => fill(filter, element));

  holder.style.position = "absolute";
  holder.append(filter);
  document.body.append(holder);
  sizes.observe(element);
  element.style.setProperty("--glass-bend", `url(#${id})`);

  return () => {
    sizes.disconnect();
    holder.remove();
    element.style.removeProperty("--glass-bend");
  };
};
