import { type Assignment, EMPTY, isSameAssignment } from "./assignment";

export type Preset = {
  id: string;
  name: string;
  note: string;
  assignment: Assignment;
};

const airToAir: Assignment = {
  "bay-1": "aam_long_range",
  "bay-2": "aam_short_range",
  "bay-3": "aam_long_range",
  "bay-4": "aam_long_range",
  "bay-5": "aam_short_range",
  "bay-6": "aam_long_range",
};

const strike: Assignment = {
  "bay-1": "aam_long_range",
  "bay-2": "gbu_small",
  "bay-3": "aam_long_range",
  "bay-4": "gbu_small",
  "bay-5": "gbu_small",
  "bay-6": "gbu_small",
};

export const presets: readonly Preset[] = [
  { id: "empty", name: "Empty", note: "Nothing at all", assignment: EMPTY },
  {
    id: "air",
    name: "Air to air",
    note: "4 long range, 2 short range missiles",
    assignment: airToAir,
  },
  {
    id: "strike",
    name: "Strike",
    note: "2 long range missiles, 4 small bombs",
    assignment: strike,
  },
  {
    id: "heavy",
    name: "Heavy",
    note: "Strike, 2 fuel tanks and 2 cruise missiles under the wings",
    assignment: {
      ...strike,
      "left-wing-1": "cruise_missile",
      "left-wing-2": "fuel_tank",
      "right-wing-1": "cruise_missile",
      "right-wing-2": "fuel_tank",
    },
  },
  {
    id: "missiles",
    name: "Missiles",
    note: "8 long range, 8 short range missiles, most on racks under the wings",
    assignment: {
      ...airToAir,
      "left-wing-1": "aam_long_range_2",
      "left-wing-2": "aam_short_range_3",
      "right-wing-1": "aam_long_range_2",
      "right-wing-2": "aam_short_range_3",
    },
  },
];

export const presetNamed = (id: string): Preset =>
  presets.find((preset) => preset.id === id) ?? presets[0]!;

/** The preset an assignment is, or null for one of the visitor's own. */
export const presetOf = (assignment: Assignment): Preset | null =>
  presets.find((preset) => isSameAssignment(preset.assignment, assignment)) ??
  null;
