import { Vector3 } from "three";
import { uniform } from "three/tsl";
import type { Node } from "three/webgpu";

/** Red, green and blue in the scene's light: over one, and under none, count. */
type Rgb = readonly [red: number, green: number, blue: number];

/** All that has the colour of what burns, and nothing that glows by its heat. */
export type FlameColors = {
  /** The gas where it leaves, then whitened, and where it cools */
  root: Rgb;
  middle: Rgb;
  end: Rgb;
  /** Its end of a flame that is given less fuel */
  leanEnd: Rgb;
  /** The diamonds and the thread they sit on, near the nozzle and far */
  hotRoot: Rgb;
  hotEnd: Rgb;
  /** The thin gas round it, near and far */
  haloRoot: Rgb;
  haloEnd: Rgb;
  /** The fire up the nozzle, behind the flame holder */
  pipe: Rgb;
  /** What it throws on the hangar, on the jet and on the floor */
  light: Rgb;
  /** What the jet's paint makes of that, lit by it and mirroring it */
  onPaint: Rgb;
  inPaint: Rgb;
  /** The tunnel's mouth, flame and hot steel as one, and it in the paint */
  mouth: Rgb;
  mouthInPaint: Rgb;
  /** Its light on the tunnel's lip, whose own glow is not of it */
  onLip: Rgb;
  /** Its image in the wet floor, and what each unit of light adds to that */
  inFloor: Rgb;
  inFloorBright: Rgb;
  /** The steam at the tunnel, and the dust the jet lifts */
  steam: Rgb;
  dust: Rgb;
};

/**
 * What can be burnt. Soot is what makes a flame orange: without it there is only
 * the gas's own light, blue where it burns hot and violet round that.
 */
export type FuelName = "standard" | "blue" | "pink";

export const FUEL_COLORS: Readonly<Record<FuelName, FlameColors>> = {
  // AgX greys what is bright: less than no blue keeps an orange from being tan
  standard: {
    root: [0.3, 0.6, 1.75],
    middle: [1.2, 0.58, 0.2],
    end: [1.3, 0.12, 0],
    leanEnd: [0.95, 0.11, 0.045],
    hotRoot: [0.95, 0.88, 1],
    hotEnd: [1.3, 0.24, 0.02],
    haloRoot: [0.3, 0.46, 1.1],
    haloEnd: [1, 0.24, 0.02],
    pipe: [0.62, 0.36, 0.18],
    light: [1, 0.32, 0.06],
    onPaint: [1, 0.55, -1.4],
    inPaint: [1, 0.65, -0.8],
    mouth: [1, 0.27, 0.02],
    mouthInPaint: [1, 0.2, -0.05],
    onLip: [1, 0.26, 0.04],
    // As `emberColor` has it: its image runs into the lip's
    inFloor: [1, 0.05, -0.09],
    inFloorBright: [0, 0.045, 0.018],
    steam: [1, 0.42, 0.14],
    dust: [1, 0.62, 0.36],
  },
  blue: {
    root: [0.12, 0.4, 2],
    middle: [0.2, 0.48, 1.6],
    end: [-0.03, 0.2, 1.35],
    leanEnd: [0.14, 0.24, 1.1],
    hotRoot: [0.8, 0.95, 1.2],
    hotEnd: [0.35, 0.6, 1.6],
    haloRoot: [0.3, 0.46, 1.1],
    haloEnd: [0.04, 0.24, 1.1],
    pipe: [0.24, 0.4, 0.8],
    light: [0.16, 0.38, 1],
    onPaint: [0.6, 0.8, 0.9],
    inPaint: [0.6, 0.8, 0.9],
    mouth: [0.24, 0.36, 0.9],
    mouthInPaint: [0.2, 0.34, 0.9],
    onLip: [0.2, 0.38, 1],
    inFloor: [0.06, 0.2, 0.9],
    inFloorBright: [0.03, 0.045, 0.02],
    steam: [0.3, 0.55, 1],
    dust: [0.4, 0.6, 1],
  },
  pink: {
    root: [0.35, 0.4, 2],
    middle: [0.8, 0.28, 1.5],
    end: [1.2, -0.06, 0.72],
    leanEnd: [0.85, 0.02, 0.85],
    hotRoot: [1, 0.88, 1.2],
    hotEnd: [1.4, 0.3, 1.15],
    haloRoot: [0.4, 0.4, 1.2],
    haloEnd: [0.9, 0.02, 0.7],
    pipe: [0.6, 0.3, 0.66],
    light: [1, 0.34, 0.75],
    onPaint: [0.8, 0.7, 0.95],
    inPaint: [0.8, 0.7, 0.95],
    mouth: [1, 0.24, 0.6],
    mouthInPaint: [0.9, 0.2, 0.55],
    onLip: [1, 0.26, 0.66],
    inFloor: [0.9, 0.07, 0.6],
    inFloorBright: [0.02, 0.04, 0.03],
    steam: [1, 0.4, 0.8],
    dust: [1, 0.55, 0.85],
  },
};

export const DEFAULT_FUEL: FuelName = "pink";

type Part = keyof FlameColors;

const PARTS = Object.keys(FUEL_COLORS[DEFAULT_FUEL]) as readonly Part[];

const byPart = <Value>(valueOf: (part: Part) => Value): Record<Part, Value> =>
  Object.fromEntries(PARTS.map((part) => [part, valueOf(part)])) as Record<
    Part,
    Value
  >;

/**
 * The colours of the flames as they are now. Every shader reads these same
 * uniforms, so another fuel is a few numbers, and no pipeline.
 */
export const flameColors = byPart((part) =>
  uniform(new Vector3(...FUEL_COLORS[DEFAULT_FUEL][part])),
);

/**
 * What the paint makes of the light multiplies it. Each blended by itself, the
 * standard's lack of blue would meet the last fuel's blue: a yellow jet.
 */
const ON_LIGHT = ["onPaint", "inPaint"] as const satisfies readonly Part[];

/** How long one fuel takes to burn out of the pipes, and the next to come. */
const BLEND_SECONDS = 0.5;

/** Takes the colours of the flames from one fuel to the next. */
export class FuelBlend {
  protected _fuel: FuelName;
  protected _share = 1;
  protected readonly _from = byPart(() => new Vector3());
  protected readonly _to = byPart(() => new Vector3());
  protected readonly _seen = new Vector3();

  constructor(fuel: FuelName) {
    this._fuel = fuel;
    this._aimAt(fuel);
    this.settle();
  }

  /** Starts for another fuel, from wherever the colours are. */
  turnTo(fuel: FuelName): void {
    if (fuel === this._fuel) return;

    this._fuel = fuel;
    this._share = 0;
    this._aimAt(fuel);
  }

  /**
   * @returns Whether the colours have changed
   * @hot
   */
  step(deltaSeconds: number): boolean {
    if (this._share === 1) return false;

    this._share += deltaSeconds / BLEND_SECONDS;
    if (this._share >= 1) {
      this.settle();

      return true;
    }

    const eased = this._share * this._share * (3 - 2 * this._share);

    for (const part of PARTS) {
      flameColors[part].value.lerpVectors(
        this._from[part],
        this._to[part],
        eased,
      );
    }
    for (const part of ON_LIGHT) this._blendOnLight(part, eased);

    return true;
  }

  /** Is there at once. */
  settle(): void {
    this._share = 1;
    for (const part of PARTS) flameColors[part].value.copy(this._to[part]);
  }

  /**
   * Blends what is seen, the part times the light, and not the part.
   * @hot
   */
  protected _blendOnLight(part: Part, share: number): void {
    flameColors[part].value
      .copy(this._to[part])
      .multiply(this._to.light)
      .multiplyScalar(share)
      .addScaledVector(
        this._seen.copy(this._from[part]).multiply(this._from.light),
        1 - share,
      )
      .divide(flameColors.light.value);
  }

  protected _aimAt(fuel: FuelName): void {
    for (const part of PARTS) {
      this._from[part].copy(flameColors[part].value);
      this._to[part].set(...FUEL_COLORS[fuel][part]);
    }
  }
}

/** How bright a light is, whichever its colour: a blue one has little red. */
export const strongestOf = (light: Node<"vec3">): Node<"float"> =>
  light.x.max(light.y).max(light.z);
