import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";

const point = z.tuple([z.number(), z.number(), z.number()]);
const state = z.enum(["lit", "daylight"]);

const framing = z.object({
  position: point,
  target: point,
  fov: z.number().min(5).max(120),
  motion: z.object({
    right: z.number(),
    up: z.number(),
    forward: z.number(),
  }),
});

const view = z.object({ state, wide: framing, portrait: framing });

const stations = z.object({
  views: z.object({
    desk: view,
    console: view,
    "screen-left": view,
    "screen-right": view,
    jet: view,
    "jet-bay": view,
    "jet-rear": view,
    "jet-flames": view,
    "jet-nozzles": view,
    doors: view,
    cockpit: view,
  }),
});

const map = z.object({ file: z.string(), scale: z.number().positive() });

const lightingState = z.object({
  environment: z.string(),
  environment_max: z.number().positive(),
  maps: z.record(z.string(), map),
});

const lighting = z.object({
  materials: z.record(z.string(), z.string()),
  environment_gain: z.number().positive(),
  states: z.object({ lit: lightingState, daylight: lightingState }),
  environment_intensity: z.record(z.string(), z.number()),
});

const read = <Schema extends z.ZodType>(
  path: string,
  schema: Schema,
): z.infer<Schema> | null =>
  existsSync(path)
    ? schema.parse(JSON.parse(readFileSync(path, "utf8")))
    : null;

/** The hangar's camera stations. A wrong file fails the build. */
export const readStations = (folder: string) =>
  read(`${folder}/models/stations.json`, stations)?.views ?? null;

/** Which light was baked for which material, and how bright each map is. */
export const readLighting = (folder: string) =>
  read(`${folder}/textures/hangar/lighting.json`, lighting);
