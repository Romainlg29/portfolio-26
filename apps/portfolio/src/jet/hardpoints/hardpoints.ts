import type { Vector3Tuple } from "three";
import type { LoadId } from "./loads";

export type HardpointId =
  | "bay-1"
  | "bay-2"
  | "bay-3"
  | "bay-4"
  | "bay-5"
  | "bay-6"
  | "left-wing-1"
  | "left-wing-2"
  | "right-wing-1"
  | "right-wing-2";

export type HardpointPlace = "bay" | "wing";

export type Hardpoint = {
  id: HardpointId;
  name: string;
  place: HardpointPlace;
  /** Its node in the jet's models */
  node: string;
  /** Where that node is, for a model without it, in the jet's frame, metres */
  at: Vector3Tuple;
};

const bay = (index: 1 | 2 | 3 | 4 | 5 | 6, at: Vector3Tuple): Hardpoint => ({
  id: `bay-${index}`,
  name: `Bay ${index}`,
  place: "bay",
  node: `HP_Bay_C_0${index}`,
  at,
});

const wing = (
  side: "left" | "right",
  index: 1 | 2,
  at: Vector3Tuple,
): Hardpoint => ({
  id: `${side}-wing-${index}`,
  name: `${side === "left" ? "Left" : "Right"} wing ${index}`,
  place: "wing",
  node: `HP_Wing_${side === "left" ? "L" : "R"}_0${index}`,
  at,
});

/** Every hardpoint: the bay's front to back, then the wings' from the body out. */
export const hardpoints: readonly Hardpoint[] = [
  bay(1, [0.31, -0.34, -1.95]),
  bay(2, [0, -0.52, -2.05]),
  bay(3, [-0.31, -0.34, -1.95]),
  bay(4, [0.31, -0.34, 1.05]),
  bay(5, [0, -0.52, 0.95]),
  bay(6, [-0.31, -0.34, 1.05]),
  wing("left", 1, [-2.9, -0.19, 1.2]),
  wing("left", 2, [-4.6, -0.22, 2.9]),
  wing("right", 1, [2.9, -0.19, 1.2]),
  wing("right", 2, [4.6, -0.22, 2.9]),
];

const byId = new Map(hardpoints.map((hardpoint) => [hardpoint.id, hardpoint]));

export const hardpointOf = (id: HardpointId): Hardpoint => byId.get(id)!;

const FITTING: Readonly<Record<HardpointPlace, readonly LoadId[]>> = {
  bay: ["aam_long_range", "aam_short_range", "gbu_small"],
  wing: [
    "aam_long_range",
    "aam_long_range_2",
    "aam_short_range",
    "aam_short_range_2",
    "aam_short_range_3",
    "gbu_small",
    "gbu_small_2",
    "gbu_small_3",
    "fuel_tank",
    "cruise_missile",
  ],
};

/** What fits on a hardpoint: the bay is too small for the wings' big stores and racks. */
export const fittingAt = (id: HardpointId): readonly LoadId[] =>
  FITTING[hardpointOf(id).place];
