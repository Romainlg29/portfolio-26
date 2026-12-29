import {
  button,
  type ControlPanel,
  hat,
  lever,
  throttle,
  guard,
  KEYPAD_KEYS,
  type KeypadKey,
  knob,
  toggle,
} from "./controlRow";
import { readTrim } from "./trim";

const AUTO_OR_OFF = ["Auto", "Off"] as const;

const KEY_NAMES: Readonly<Partial<Record<KeypadKey, string>>> = {
  BIT: "Built-in test",
  MRK: "Mark",
  CLR: "Clear",
  ENT: "Enter",
  Dash: "Dash",
  Point: "Point",
};

/** What the pilot's left hand reaches, from ahead to beside the seat. */
export const leftPanels: readonly ControlPanel[] = [
  {
    id: "emergency",
    name: "Gear and emergency",
    controls: [
      lever("gear", "Lever_Gear_L", "Landing gear"),
      guard("engine-guard", "Console_L_03", "Engine master guard", {
        guards: "engine-master",
      }),
      toggle("engine-master", "Console_L_03", "Engine master"),
      guard("fuel-guard", "Console_L_02", "Fuel dump guard", {
        guards: "fuel-dump",
      }),
      toggle("fuel-dump", "Console_L_02", "Fuel dump"),
      guard("jettison-guard", "Console_L_01", "Jettison guard", {
        guards: "jettison",
      }),
      toggle("jettison", "Console_L_01", "Emergency jettison"),
    ],
  },
  {
    id: "electrics",
    name: "Electrical power and engines",
    columnCount: 2,
    controls: [
      toggle("battery", "Battery_L", "Battery"),
      toggle("external-power", "ExternalPower_L", "External power"),
      toggle("first-generator", "Generator_01_L", "Generator 1"),
      toggle("second-generator", "Generator_02_L", "Generator 2"),
      toggle("first-engine", "Engine_01_L", "Engine 1"),
      toggle("second-engine", "Engine_02_L", "Engine 2"),
      toggle("air-brake-switch", "AirBrake_L", "Air brake", {
        ends: ["Out", "In"],
      }),
    ],
  },
  {
    id: "lights",
    name: "Lights",
    controls: [
      knob("navigation-light", "NavigationLight_L", "Position lights"),
      knob("formation-light", "FormationLight_L", "Formation lights"),
      toggle("strobe", "Strobe_L", "Anti-collision lights"),
      knob("console-light", "ConsoleLight_L", "Console light"),
      knob("flood-light", "FloodLight_L", "Flood light"),
      button("all-lights", "Console_L_03", "Outside lights"),
    ],
  },
  {
    id: "engine-start",
    name: "Engine start",
    controls: [
      button("auxiliary-power", "Console_L_01", "Auxiliary power unit"),
      button("engine-start", "Console_L_02", "Automatic engine start"),
      toggle("ignition", "Ignition_L", "Ignition", { ends: ["Normal", "Off"] }),
      toggle("engine-control", "EngineControl_L", "Engine control", {
        ends: ["Primary", "Secondary"],
      }),
      toggle("fuel-boost", "FuelBoost_L", "Fuel boost", { ends: AUTO_OR_OFF }),
      toggle("anti-ice", "AntiIce_L", "Anti-ice", { ends: AUTO_OR_OFF }),
    ],
  },
  {
    id: "throttle",
    name: "Throttle",
    controls: [
      throttle("throttle", "C", "Throttle"),
      button("air-brake", "Throttle_01", "Air brake button"),
      hat("cursor", "Hat_Throttle_01", "Screen cursor"),
    ],
  },
  {
    id: "trim",
    name: "Trim and flight controls",
    columnCount: 2,
    controls: [
      knob("trim-roll", "TrimRoll_L", "Roll trim", { read: readTrim }),
      knob("trim-yaw", "TrimYaw_L", "Yaw trim", { read: readTrim }),
      toggle("autopilot", "Autopilot_L", "Autopilot"),
      toggle("flight-controls", "FlightControls_L", "Flight controls", {
        ends: ["Testing", "Normal"],
      }),
    ],
  },
  {
    id: "keypad",
    name: "Data entry",
    columnCount: 4,
    controls: KEYPAD_KEYS.map((key) =>
      button(`keypad-${key}`, `Keypad_L_${key}`, KEY_NAMES[key] ?? key),
    ),
  },
];
