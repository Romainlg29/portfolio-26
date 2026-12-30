import type { ParticleKind } from "./Particles";

/** What there is in the air of a dogfight. */
export const particleKinds = {
  tracer: {
    lifeSeconds: 1.4,
    meters: 0.6,
    growth: 0.9,
    drag: 0,
    lengthMeters: 18,
    color: [9, 4.2, 1.2],
    glow: 1,
  },
  muzzle: {
    lifeSeconds: 0.05,
    meters: 1.2,
    growth: 0,
    drag: 0,
    lengthMeters: 0,
    color: [6, 4, 2],
    glow: 1,
  },
  /** What a hard turn wrings out of the air over the wings */
  wingVapour: {
    lifeSeconds: 0.22,
    meters: 2.6,
    growth: 5,
    drag: 0.4,
    lengthMeters: 0,
    color: [0.6, 0.64, 0.7],
    // Thin: the wing shows through
    glow: 0.65,
  },
  tipVapour: {
    lifeSeconds: 1.1,
    meters: 0.35,
    growth: 0.9,
    drag: 0.8,
    lengthMeters: 12,
    color: [1.7, 1.78, 1.88],
    glow: 0,
  },
  smoke: {
    lifeSeconds: 8,
    meters: 4,
    growth: 3.4,
    drag: 0.6,
    lengthMeters: 0,
    color: [1.7, 1.75, 1.8],
    glow: 0,
  },
  spark: {
    lifeSeconds: 0.5,
    meters: 0.7,
    growth: -0.6,
    drag: 1.4,
    lengthMeters: 3,
    color: [10, 6, 2.4],
    glow: 1,
  },
  /** Metal that the runway grinds off */
  groundSpark: {
    lifeSeconds: 0.55,
    meters: 0.09,
    growth: -0.08,
    drag: 1.1,
    lengthMeters: 1.6,
    color: [13, 6.5, 1.8],
    glow: 1,
  },
  /** And the dust and smoke of that */
  groundDust: {
    lifeSeconds: 2.6,
    meters: 0.7,
    growth: 2.8,
    drag: 1.4,
    lengthMeters: 0,
    color: [0.17, 0.165, 0.16],
    glow: 0.6,
  },
  /** Foil that turns in the sun, and stays where it was let go */
  chaff: {
    lifeSeconds: 1.8,
    meters: 0.3,
    growth: 0.2,
    drag: 2.4,
    lengthMeters: 0,
    color: [2.6, 2.7, 2.9],
    glow: 0.5,
  },
  /** A flare of a jet too far off for more */
  farFlare: {
    lifeSeconds: 3,
    meters: 2.2,
    growth: -0.5,
    drag: 0.9,
    lengthMeters: 0,
    color: [14, 10, 6],
    glow: 1,
  },
  /** The first moment of a blast */
  flash: {
    lifeSeconds: 0.22,
    meters: 34,
    growth: 90,
    drag: 1.2,
    lengthMeters: 0,
    color: [9, 6.5, 4],
    glow: 1,
  },
  fireball: {
    lifeSeconds: 0.7,
    meters: 8,
    growth: 34,
    drag: 1.2,
    lengthMeters: 0,
    color: [7, 3, 0.9],
    glow: 1,
  },
  /** What still burns after it */
  embers: {
    lifeSeconds: 1.6,
    meters: 6,
    growth: 10,
    drag: 1.2,
    lengthMeters: 0,
    color: [2.4, 0.5, 0.06],
    glow: 0.35,
  },
  blackSmoke: {
    lifeSeconds: 6,
    meters: 5,
    growth: 6,
    drag: 1.2,
    lengthMeters: 0,
    color: [0.05, 0.05, 0.055],
    glow: 0,
  },
  /** Over a wreck that burns on the ground */
  pyre: {
    lifeSeconds: 1.1,
    meters: 4.2,
    growth: 1,
    drag: 0.3,
    lengthMeters: 0,
    color: [3, 0.95, 0.14],
    glow: 0.6,
  },
  pyreSmoke: {
    lifeSeconds: 12,
    meters: 5.5,
    growth: 3.2,
    drag: 0.08,
    lengthMeters: 0,
    color: [0.03, 0.029, 0.029],
    glow: 0,
  },
  /** The sea where a wreck went in */
  splash: {
    lifeSeconds: 2.4,
    meters: 2.5,
    growth: 5.5,
    drag: 1.3,
    lengthMeters: 0,
    color: [0.95, 1.03, 1.12],
    glow: 0.3,
  },
  /** Earth and splinters that a wreck throws up */
  debris: {
    lifeSeconds: 0.55,
    meters: 0.7,
    growth: 4.5,
    drag: 3,
    lengthMeters: 0,
    color: [0.5, 0.5, 0.52],
    glow: 0.3,
  },
  /** Sea water, thrown up behind a jet */
  spray: {
    lifeSeconds: 1.3,
    meters: 0.5,
    growth: 13,
    drag: 1.5,
    lengthMeters: 0,
    color: [0.95, 1.03, 1.12],
    glow: 0.45,
  },
  /** The heavier of it, in streaks */
  sprayStreak: {
    lifeSeconds: 0.8,
    meters: 0.7,
    growth: 3,
    drag: 1.1,
    lengthMeters: 9,
    color: [1.4, 1.48, 1.56],
    glow: 0.15,
  },
  /** Drops off the waves' tops, as they go by the canopy */
  seaMist: {
    lifeSeconds: 0.6,
    meters: 0.35,
    growth: 0.5,
    drag: 0,
    lengthMeters: 9,
    color: [1.3, 1.38, 1.46],
    glow: 0.3,
  },
} as const satisfies Record<string, ParticleKind>;

/**
 * What a damaged jet gives off, at its least and at its most. Some `glow` on
 * smoke is no light, but thins it: less of what is behind is hidden, so its
 * color is that much darker too.
 */
export const damageLooks = {
  flame: {
    least: {
      lifeSeconds: 0.1,
      meters: 0.7,
      growth: 1,
      drag: 0.5,
      lengthMeters: 0,
      color: [2.2, 0.8, 0.16],
      glow: 0.8,
    },
    most: {
      lifeSeconds: 0.24,
      meters: 1.7,
      growth: 5,
      drag: 0.5,
      lengthMeters: 0,
      color: [3.4, 1.1, 0.16],
      glow: 0.7,
    },
  },
  /** Of burning fuel and oil: it hangs in the air long after the jet */
  soot: {
    least: {
      lifeSeconds: 2.8,
      meters: 2.2,
      growth: 3,
      drag: 2,
      lengthMeters: 0,
      color: [0.09, 0.09, 0.095],
      glow: 0.45,
    },
    most: {
      lifeSeconds: 8,
      meters: 4.6,
      growth: 4.6,
      drag: 2,
      lengthMeters: 0,
      color: [0.022, 0.021, 0.021],
      glow: 0,
    },
  },
  /** Oil in a hot engine that still runs */
  haze: {
    least: {
      lifeSeconds: 0.5,
      meters: 0.7,
      growth: 1.4,
      drag: 1.5,
      lengthMeters: 14,
      color: [0.03, 0.03, 0.032],
      glow: 0.9,
    },
    most: {
      lifeSeconds: 1.2,
      meters: 0.9,
      growth: 1.8,
      drag: 1.5,
      lengthMeters: 14,
      color: [0.08, 0.08, 0.085],
      glow: 0.75,
    },
  },
  /** Fuel turns to vapour in the wind */
  fuel: {
    least: {
      lifeSeconds: 0.6,
      meters: 0.35,
      growth: 0.9,
      drag: 1.5,
      lengthMeters: 14,
      color: [0.35, 0.36, 0.38],
      glow: 0.75,
    },
    most: {
      lifeSeconds: 1.3,
      meters: 0.7,
      growth: 1.8,
      drag: 1.5,
      lengthMeters: 14,
      color: [0.75, 0.77, 0.8],
      glow: 0.5,
    },
  },
} as const satisfies Record<
  string,
  Readonly<{ least: ParticleKind; most: ParticleKind }>
>;
