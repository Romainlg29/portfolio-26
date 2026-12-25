import { useJetSide } from "@/camera";
import { useBench } from "@/jet/bench/useBench";
import {
  ENGINE_SIDES,
  engineReadings,
  onEngineReadings,
  useEngines,
} from "@/jet/engines";
import { useFuel } from "@/jet/fuel";
import { hardpoints } from "@/jet/hardpoints";
import { useLoadout } from "@/jet/hardpoints/useLoadout";
import { usePower } from "@/jet/power";
import { type LightSwitch, useJetSettings } from "@/jet/settings";
import { record } from "./record";

const onOff = (isOn: boolean): string => (isOn ? "on" : "off");
const openShut = (isOpen: boolean): string => (isOpen ? "open" : "shut");

const LIGHTS: readonly LightSwitch[] = [
  "navigation",
  "anticollision",
  "landing",
];

/** Each engine as it is started, runs and is stopped, and by whom. */
const watchEngines = (): (() => void) =>
  useEngines.subscribe(({ phases }, before) => {
    const by = usePower.getState().automatic ? "automatic" : "hand";

    for (const side of ENGINE_SIDES) {
      const phase = phases[side];

      if (phase !== before.phases[side]) record("engine", { side, phase, by });
    }
  });

/** The afterburner, each time it is lit. */
const watchReheat = (): (() => void) => {
  let wasLit = false;

  return onEngineReadings(() => {
    const isLit = engineReadings.reheatShare > 0;

    if (isLit && !wasLit) record("afterburner");
    wasLit = isLit;
  });
};

const watchProcedures = (): (() => void) =>
  usePower.subscribe(({ automatic }, before) => {
    if (automatic && automatic.id !== before.automatic?.id) {
      record("automatic-procedure", { procedure: automatic.id });
    }
  });

const watchSettings = (): (() => void) =>
  useJetSettings.subscribe((now, before) => {
    if (now.isCanopyOpen !== before.isCanopyOpen) {
      record("canopy", { state: openShut(now.isCanopyOpen) });
    }
    if (now.isBayOpen !== before.isBayOpen) {
      record("weapon-bay", { state: openShut(now.isBayOpen) });
    }
    if (now.isCheckingControls && !before.isCheckingControls) {
      record("control-check");
    }
    for (const light of LIGHTS) {
      if (now.lights[light] !== before.lights[light]) {
        record("jet-light", { light, state: onOff(now.lights[light]) });
      }
    }
  });

/** One store as it is hung, or a whole load. */
const watchLoadout = (): (() => void) =>
  useLoadout.subscribe(({ assignment }, before) => {
    const changed = hardpoints.filter(
      ({ id }) => assignment[id] !== before.assignment[id],
    );
    const [first] = changed;

    if (!first) return;
    if (changed.length > 1) {
      record("loadout", { stores: Object.keys(assignment).length });

      return;
    }

    record("store", {
      hardpoint: first.id,
      store: assignment[first.id] ?? "none",
    });
  });

/** What is tried of the jet, from the bench, beside it or in its seat. */
export const watchJet = (): (() => void) => {
  const stops = [
    watchEngines(),
    watchReheat(),
    watchProcedures(),
    watchSettings(),
    watchLoadout(),
    useJetSide.subscribe(({ side }, before) => {
      if (side !== before.side) record("jet-side", { side });
    }),
    useFuel.subscribe(({ fuel }, before) => {
      if (fuel !== before.fuel) record("engine-fuel", { fuel });
    }),
    useBench.subscribe(({ group }, before) => {
      if (group !== before.group) record("bench-group", { group });
    }),
  ];

  return () => {
    for (const stop of stops) stop();
  };
};
