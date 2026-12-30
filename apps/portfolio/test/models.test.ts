import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { WHEELS } from "@/dogfight/airfields/wheels";
import { TUNNEL } from "@/hangar/tunnelFire";
import { controls } from "@/jet/cockpit/controls";
import {
  hardpoints,
  PYLON,
  PYLON_MASS_KILOGRAMS,
  stores,
} from "@/jet/hardpoints";
import { GEAR_CLIP } from "@/jet/landingGear";
import { readLighting, readStations } from "../vite/hangarFiles";

const PUBLIC = new URL("../public", import.meta.url).pathname;
const HEADER_BYTES = 20;

const gltf = z.object({
  nodes: z.array(
    z.object({
      name: z.string(),
      extras: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
  animations: z.array(z.object({ name: z.string() })).default([]),
});

/** What a model says it has, by the JSON a GLB starts with. */
const readModel = (model: string) => {
  const file = readFileSync(`${PUBLIC}/models/${model}.glb`);
  const json = file.subarray(
    HEADER_BYTES,
    HEADER_BYTES + file.readUInt32LE(12),
  );

  return gltf.parse(JSON.parse(json.toString()));
};

const nodesOf = (model: string) =>
  new Map(
    readModel(model).nodes.map(({ name, extras }) => [name, extras ?? {}]),
  );

const clipsOf = (model: string): readonly string[] =>
  readModel(model).animations.map(({ name }) => name);

describe("the exhaust tunnel", () => {
  it("stands where its fire is worked out", () => {
    expect(nodesOf("hangar").get("TUNNEL_Liner")).toMatchObject({
      mouth_m: TUNNEL.mouthMeters,
      height_m: TUNNEL.heightMeters,
      length_m: TUNNEL.lengthMeters,
      rib_pitch_m: TUNNEL.ribPitchMeters,
      radius_m: TUNNEL.radiusMeters,
    });
  });

  it("has its outside apart from the room's, in the room's baked light", () => {
    const lighting = readLighting(PUBLIC);

    expect(nodesOf("hangar").has("HANGAR_Tunnel")).toBe(true);
    expect(lighting?.materials).toMatchObject({ Tunnel_Frame: "hangar" });
  });
});

/** What the scene looks for by name, which a new export must keep. */
describe("the models", () => {
  it("give the desk its screens, its button, its mouse and its keys", () => {
    const desk = nodesOf("desk");
    const keys = [...desk].filter(([name]) => name.startsWith("KEY_"));

    expect([...desk.keys()]).toEqual(
      expect.arrayContaining([
        "SCREEN_Left",
        "SCREEN_Right",
        "MOUSE_Root",
        "MOUSE_Button_L",
        "MOUSE_Button_R",
        "BUTTON_Jet_Root",
      ]),
    );
    expect(keys.length).toBeGreaterThan(60);
    for (const [, extras] of keys) {
      expect(extras).toHaveProperty("travel_m");
      expect(extras).toHaveProperty("legend_uv_offset");
    }
  });

  it("give the hangar its floor and its doors", () => {
    const hangar = nodesOf("hangar");

    expect(hangar.get("ROOT_Hangar")).toHaveProperty("floor_y");
    expect(hangar.has("FLOOR_Hangar")).toBe(true);
    expect(hangar.get("DOOR_Hangar_L")).toHaveProperty("travel_m");
    expect(hangar.get("DOOR_Hangar_R")).toHaveProperty("travel_m");
  });

  it.each(["jet-0", "jet-1"])("give %s what its settings move", (level) => {
    const jet = nodesOf(level);

    for (const name of [
      "CTRL_Canopy_C",
      "CKPT_Screen_Main_C",
      "CKPT_Screen_Standby_C",
      "LIGHT_Nav_L_Anchor",
      "LIGHT_Landing_C_Anchor",
      ...hardpoints.map(({ node }) => node),
      ...controls.map(({ node }) => node),
    ]) {
      expect(jet.has(name), name).toBe(true);
    }
  });

  it("have every store that can be hung, and the pylon under a wing", () => {
    const nodes = nodesOf("stores");
    const masses = new Map(
      [...nodes.values()].map(({ store_kind: kind, mass_kg: mass }) => [
        kind,
        mass,
      ]),
    );

    for (const { kind, massKilograms } of stores) {
      expect(masses.get(kind), kind).toBe(massKilograms);
    }
    expect(masses.get(PYLON)).toBe(PYLON_MASS_KILOGRAMS);
    expect(nodes.has("HP_Pylon_C")).toBe(true);
  });
});

describe("the jet's landing gear", () => {
  it.each([0, 1, 2])("has legs that fold in level %i", (level) => {
    const jet = nodesOf(`jet-${level}`);

    for (const { part, wheel } of WHEELS) {
      expect(jet.has(wheel), wheel).toBe(true);
      expect(jet.has(`CTRL_Gear_${part}_Oleo`), part).toBe(true);
    }
    expect(jet.has("CTRL_Gear_Nose_C_Steer")).toBe(true);
    expect(clipsOf(`jet-${level}`)).toContain(GEAR_CLIP);
  });
});

describe("the hangar's files", () => {
  it("have a view for every station, and the light for both states", () => {
    const lighting = readLighting(PUBLIC);

    expect(readStations(PUBLIC)).not.toBeNull();
    expect(Object.keys(lighting!.states.lit.maps)).toEqual(
      Object.keys(lighting!.states.daylight.maps),
    );
  });
});
