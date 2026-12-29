import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { Combat } from "@/dogfight/combat/Combat";
import { INTERNAL_FUEL_KILOGRAMS } from "@/dogfight/combat/startingFuel";
import { STEP_SECONDS } from "@/dogfight/flight/OwnJet";
import { Rules } from "@/dogfight/flight/Rules";
import { PilotInput } from "@/dogfight/input/PilotInput";
import type { Battle, Matched, View } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { CombatSeat } from "@/dogfight/seat/CombatSeat";
import { fuelGauge } from "@/jet/cockpit/pages/systems";
import { takeSeat } from "@/jet/cockpit/seat";

const LOADOUT = { assignment: {}, arePylonsFitted: false };
const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const createRules = (): Rules => new Rules(new WebAssembly.Instance(module));

/** A training fight by the real rules, with what it said when it began. */
const startFight = (battle: Battle) => {
  const said: { matched?: Matched; view?: View } = {};
  const line = new TrainingLine(createRules(), {
    onMessage: (message) => {
      if (message.type === "matched") {
        said.matched = message;
        combat.begin(message, LOADOUT);
      }
      if (message.type === "view") {
        said.view ??= message;
        combat.take(message);
      }
    },
  } as ConstructorParameters<typeof TrainingLine>[1]);
  const combat = new Combat(createRules(), line, new PilotInput([]));

  line.send({ type: "train", skill: "rookie", battle, loadout: LOADOUT });
  combat.beReady();
  for (let i = 0; i < 10; i += 1) combat.advance(STEP_SECONDS);

  return { combat, matched: said.matched!, view: said.view! };
};

let leave = (): void => undefined;

afterEach(() => leave());

describe("the fuel gauge", () => {
  it.each(["dogfight", "bvr", "guns"] as const)(
    "is full with what a %s begins with, and half with half of it",
    (battle) => {
      const { combat, view } = startFight(battle);

      leave = takeSeat(new CombatSeat(combat));

      expect(view.you.fuelKilograms).toBeCloseTo(
        INTERNAL_FUEL_KILOGRAMS[battle],
        -1,
      );
      expect(fuelGauge().share).toBeCloseTo(1, 2);
      combat.own.fuelKilograms = INTERNAL_FUEL_KILOGRAMS[battle] / 2;
      expect(fuelGauge().share).toBeCloseTo(0.5, 2);
    },
  );

  it("counts the fuel of tanks under the wings", () => {
    const { combat, view } = startFight("bvr");
    const withTanks = { ...view, you: { ...view.you, fuelKilograms: 6100 } };

    combat.take(withTanks);
    expect(combat.fullFuelKilograms).toBe(6100);
  });

  it("is not full in a fight that is come back to, nor kept for the next", () => {
    const { combat, matched, view } = startFight("bvr");

    combat.begin({ ...matched, isResumed: true }, LOADOUT);
    combat.take({ ...view, you: { ...view.you, fuelKilograms: 2100 } });
    expect(combat.fullFuelKilograms).toBe(4200);

    combat.begin({ ...matched, battle: "dogfight" }, LOADOUT);
    expect(combat.fullFuelKilograms).toBe(3000);
  });
});
