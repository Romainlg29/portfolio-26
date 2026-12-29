import {
  button,
  type ControlPanel,
  guard,
  handle,
  hat,
  knob,
  lever,
  pedal,
  stick,
  toggle,
} from "./controlRow";
import {
  cabinCelsiusAt,
  oxygenPercentAt,
} from "./environment/environmentModel";

const AUTO_OR_OFF = ["Auto", "Off"] as const;
const RELEASE_OR_OFF = ["Release", "Off"] as const;

/** What the pilot's right hand reaches, from ahead to beside the seat. */
export const rightPanels: readonly ControlPanel[] = [
  {
    id: "armament",
    name: "Weapons, defence and sensors",
    controls: [
      guard("arm-guard", "MasterArm_R", "Master arm guard", {
        guards: "master-arm",
      }),
      toggle("master-arm", "MasterArm_R", "Master arm", {
        ends: ["Armed", "Safe"],
      }),
      toggle("chaff", "Chaff_R", "Chaff", { ends: RELEASE_OR_OFF }),
      toggle("flares", "Flare_R", "Flares", { ends: RELEASE_OR_OFF }),
      toggle("jammer", "Jammer_R", "Jammer", {
        ends: ["Transmitting", "Standby"],
      }),
      button("radar", "Console_R_03", "Radar"),
      toggle("laser", "Laser_R", "Laser rangefinder", {
        ends: ["Armed", "Safe"],
      }),
    ],
  },
  {
    id: "radios",
    name: "Radios",
    controls: [
      knob("first-volume", "Console_R_01", "Radio 1 volume: warnings"),
      knob("second-volume", "Console_R_02", "Radio 2 volume: seeker"),
    ],
  },
  {
    id: "stick",
    name: "Stick",
    controls: [
      stick("stick", "Pitch", "Stick"),
      hat("trigger", "Trigger_Stick_01", "Trigger"),
      button("release", "Stick_01", "Weapon release"),
      hat("trim", "Hat_Stick_01", "Trim to neutral"),
    ],
  },
  {
    id: "environment",
    name: "Environment",
    controls: [
      button("oxygen", "Console_R_01", "Oxygen"),
      button("air-conditioning", "Console_R_02", "Air conditioning"),
      knob("cabin-temperature", "CabinTemperature_R", "Cabin temperature", {
        read: (share) => `${Math.round(cabinCelsiusAt(share))} °C`,
      }),
      toggle("pressurization", "Pressurization_R", "Pressurisation", {
        ends: ["Normal", "Dump"],
      }),
      toggle("defog", "Defog_R", "Canopy defog", { ends: ["High", "Low"] }),
      toggle("suit-vent", "SuitVent_R", "Suit ventilation", {
        ends: AUTO_OR_OFF,
      }),
    ],
  },
  {
    id: "oxygen-regulator",
    name: "Oxygen regulator",
    controls: [
      knob("oxygen-flow", "OxygenFlow_R", "Oxygen flow"),
      knob("oxygen-mixture", "OxygenMixture_R", "Oxygen mixture", {
        read: (share) => `${Math.round(oxygenPercentAt(share))} % oxygen`,
      }),
      toggle("oxygen-supply", "OxygenSupply_R", "Oxygen supply"),
      toggle("oxygen-emergency", "OxygenEmergency_R", "Emergency oxygen", {
        ends: ["100 %", "Normal"],
      }),
    ],
  },
  {
    id: "way-out",
    name: "Canopy and seat",
    controls: [
      lever("canopy", "Handle_Canopy_R", "Canopy handle"),
      handle("eject", "Eject_C", "Eject"),
    ],
  },
  {
    id: "pedals",
    name: "Pedals",
    controls: [
      pedal("left-pedal", "L", "Left pedal", { isOutOfSight: true }),
      pedal("right-pedal", "R", "Right pedal", { isOutOfSight: true }),
    ],
  },
];
