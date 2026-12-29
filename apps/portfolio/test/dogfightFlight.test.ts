import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Vector3 } from "three";
import { Combat } from "@/dogfight/combat/Combat";
import { Follower } from "@/dogfight/flight/Follower";
import { OwnJet, STEP_SECONDS } from "@/dogfight/flight/OwnJet";
import { Rules } from "@/dogfight/flight/Rules";
import { type Demand, PilotInput } from "@/dogfight/input/PilotInput";
import type { ServerMessage, View } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { fingerprintRules } from "../scripts/rules-fingerprint";

const FLIGHT = new URL("../src/dogfight/flight/", import.meta.url);
const LOADOUT = { assignment: {}, arePylonsFitted: false };

const module = new WebAssembly.Module(
  readFileSync(new URL("rules.wasm", FLIGHT)),
);
const createRules = (): Rules => new Rules(new WebAssembly.Instance(module));

/** A pilot who pulls and rolls, harder at some times than at others. */
const createPilot = (): PilotInput => {
  let seconds = 0;
  const read = (demand: Demand, step: number): void => {
    seconds += step;
    demand.pitch = 0.4 + 0.3 * Math.sin(seconds * 2);
    demand.roll = 0.6 * Math.sin(seconds * 1.3);
    demand.lever = 1;
  };

  return new PilotInput([{ read, release: () => {}, dispose: () => {} }]);
};

/** A training fight whose words reach the page some steps late. */
const createFight = (stepsLate: number) => {
  const rules = createRules();
  // The page flies ahead with rules of its own, as it does against a server
  const inbox: { message: ServerMessage; at: number }[] = [];
  let steps = 0;
  const line = new TrainingLine(createRules(), {
    onMessage: (message) => {
      inbox.push({ message, at: steps + stepsLate });
      // As in training: the word comes while the step is still flown
      if (stepsLate === 0) deliver();
    },
  } as ConstructorParameters<typeof TrainingLine>[1]);
  const combat = new Combat(rules, line, createPilot());
  const views: View[] = [];
  const deliver = (): void => {
    while (inbox[0] && inbox[0].at <= steps) {
      const { message } = inbox.shift()!;

      if (message.type === "matched") combat.begin(message, LOADOUT);
      if (message.type === "view") {
        views.push(message);
        combat.take(message);
      }
    }
  };

  line.send({ type: "train", skill: "rookie", loadout: LOADOUT });
  steps += stepsLate;
  deliver();
  combat.beReady();

  return {
    combat,
    views,
    step: () => {
      steps += 1;
      deliver();
      combat.advance(STEP_SECONDS);
    },
  };
};

describe("the rules in the page", () => {
  it("are those of the server: `pnpm rules` after a change to them", () => {
    const built = readFileSync(new URL("rules.fingerprint", FLIGHT), "utf8");

    expect(built.trim()).toBe(fingerprintRules());
  });
});

describe("the visitor's own jet", () => {
  it.each([0, 6, 15])(
    "is where the fight then has it, with word of it %i steps late",
    (stepsLate) => {
      const { combat, step } = createFight(stepsLate);
      const before = new Vector3();
      const moved = new Vector3();
      let farthest = 0;
      let live = 0;

      for (let i = 0; i < 700; i += 1) {
        before.copy(combat.own.position);
        step();
        if (combat.view?.phase !== "live") continue;

        live += 1;
        moved.subVectors(combat.own.position, before);
        // The first word of the fight is when it starts to move
        if (live > 30) {
          const expected = combat.own.velocity.length() * STEP_SECONDS;

          farthest = Math.max(farthest, Math.abs(moved.length() - expected));
        }
      }

      expect(live).toBeGreaterThan(300);
      // A jump would show as more than a step's way, or less
      expect(farthest).toBeLessThan(0.1);
    },
  );

  it("does not stray when no word comes for long", () => {
    const { views, step } = createFight(0);

    for (let i = 0; i < 400; i += 1) step();

    const rules = createRules();
    const jet = new OwnJet(rules);
    const view = views.at(-1)!;

    rules.hang(LOADOUT);
    jet.correct(view);
    for (let i = 0; i < 1000; i += 1) {
      jet.step({ ...createPilot().controls, pitch: 1 });
    }
    jet.correct({ ...view, you: { ...view.you, acknowledged: jet.number } });
    jet.show(1, 10);

    const [x, y, z] = view.you.position;

    expect(jet.position.distanceTo(new Vector3(x, y, z))).toBeLessThan(1);
  });
});

describe("the angle limiter", () => {
  /** The furthest angle of a full pull, in degrees, and how the fight has it. */
  const pull = (isLimiterOff: boolean) => {
    const { combat, views, step } = createFight(6);
    let most = 0;
    let steps = 0;
    // It has to be slow for it: any faster, the load is still held at 9 g. Then
    // its nozzles need thrust to push the nose up with
    const read = (demand: Demand): void => {
      demand.pitch = 1;
      demand.lever = steps < 600 ? -1 : 1;
    };

    combat.input.add({ read, release: () => {}, dispose: () => {} });
    if (isLimiterOff) combat.act("toggleLimiter");
    for (; steps < 800; steps += 1) {
      step();
      most = Math.max(most, combat.own.angleOfAttackRadians);
    }

    return { degrees: (most * 180) / Math.PI, combat, you: views.at(-1)!.you };
  };

  it("holds the nose near the wing's stall until it is switched off", () => {
    expect(pull(false).degrees).toBeLessThan(30);
    expect(pull(true).degrees).toBeGreaterThan(45);
  });

  it("burns the fuel ahead of the server, by the same rules", () => {
    const { combat, you } = pull(true);

    expect(you.fuelKilograms).toBeLessThan(3000);
    expect(combat.own.fuelKilograms).toBeLessThan(you.fuelKilograms);
    // Some steps of full reheat, and no more
    expect(you.fuelKilograms - combat.own.fuelKilograms).toBeLessThan(5);
  });

  it("is on again for the next fight", () => {
    const { combat } = pull(true);

    combat.input.release();
    expect(combat.input.controls.isLimiterOff).toBe(false);
  });
});

describe("a fight before the merge", () => {
  it("lets the gun go only once the jets have passed each other", () => {
    const { combat, step } = createFight(0);
    let heldSteps = 0;

    combat.input.controls.isFiring = true;
    for (let i = 0; i < 60 * 60; i += 1) {
      step();
      // The pilot flies on without a trigger of their own
      combat.input.controls.isFiring = true;

      const { view, isGunFiring } = combat;

      if (view?.phase !== "live") continue;
      if (view.isFireHeld !== true) break;

      heldSteps += 1;
      expect(isGunFiring).toBe(false);
      expect(view.you.rounds).toBe(180);
    }

    expect(heldSteps).toBeGreaterThan(600);
    expect(combat.view?.isFireHeld).toBe(false);
    expect(combat.isGunFiring).toBe(true);
  });
});

describe("a broken jet", () => {
  /** How the visitor's jet lies after a second's pull with these parts left. */
  const rightWingAfterPull = (airframe: View["you"]["airframe"]): number => {
    // One start for all: where a fight begins and how its air moves are drawn by
    // chance, and both tilt the jet a little
    const draw = vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { views, step } = createFight(0);
    draw.mockRestore();

    for (let i = 0; i < 400; i += 1) step();

    const rules = createRules();
    const jet = new OwnJet(rules);
    const view = views.at(-1)!;
    const { you } = view;

    rules.hang(LOADOUT);
    jet.correct({
      ...view,
      you: {
        ...you,
        airframe,
        attitude: [0, 0, 0, 1],
        velocity: [0, 0, -230],
        rates: [0, 0, 0],
        acknowledged: jet.number,
      },
    });
    for (let i = 0; i < 60; i += 1) {
      jet.step({ ...createPilot().controls, pitch: 1 });
    }
    jet.show(1, 10);

    return new Vector3(1, 0, 0).applyQuaternion(jet.attitude).y;
  };

  it("rolls over the wing that it lost, in the page as on the server", () => {
    expect(rightWingAfterPull([1, 1, 1, 1, 1])).toBeCloseTo(0, 1);
    expect(rightWingAfterPull([0, 1, 1, 1, 1])).toBeGreaterThan(0.2);
    expect(rightWingAfterPull([1, 0, 1, 1, 1])).toBeLessThan(-0.2);
  });
});

describe("the two jets", () => {
  it.each([0, 6])(
    "are shown at the same moment, %i steps late",
    (stepsLate) => {
      const { combat, step } = createFight(stepsLate);
      const expected = new Vector3();
      let farthest = 0;
      let seen = 0;

      for (let i = 0; i < 700; i += 1) {
        const before = combat.view;

        step();

        const { view } = combat;

        if (!view?.foe || view === before || view.phase !== "live") continue;

        const { you, foe } = view;

        const steps = combat.own.number - you.acknowledged - 1;

        expected
          .fromArray(foe.velocity)
          .sub(new Vector3(...you.velocity))
          .multiplyScalar(steps * STEP_SECONDS)
          .add(new Vector3(...foe.position))
          .sub(new Vector3(...you.position));
        seen += 1;
        if (seen > 5) {
          farthest = Math.max(farthest, combat.toFoe.distanceTo(expected));
        }
      }

      expect(seen).toBeGreaterThan(50);
      expect(farthest).toBeLessThan(0.5);
    },
  );
});

describe("another jet", () => {
  /** On a circle of 1 km at 200 m/s: 4 g. */
  const sightingAt = (seconds: number) => {
    const angle = seconds * 0.2;

    return {
      position: [1000 * Math.cos(angle), 0, 1000 * Math.sin(angle)] as [
        number,
        number,
        number,
      ],
      velocity: [-200 * Math.sin(angle), 0, 200 * Math.cos(angle)] as [
        number,
        number,
        number,
      ],
    };
  };

  it("is shown where it will be, through a steady turn", () => {
    const follower = new Follower();
    const ahead = { seconds: 0, beforeSeconds: 0.05 };

    for (let step = 0; step <= 60; step += 3) {
      follower.see(sightingAt(step * STEP_SECONDS), step, ahead);
    }
    // Long enough for any correction to have faded
    follower.show(0.15, 5);

    const { position } = sightingAt(1.15);

    expect(follower.position.distanceTo(new Vector3(...position))).toBeLessThan(
      0.2,
    );
  });

  it("does not jump when a sighting says that it turned away", () => {
    const follower = new Follower();
    const shown = new Vector3();

    follower.see(sightingAt(0), 0, { seconds: 0, beforeSeconds: 0 });
    follower.show(0.05, 0.016);
    shown.copy(follower.position);

    const elsewhere = sightingAt(0.05);

    elsewhere.position[1] += 4;
    follower.see(elsewhere, 3, { seconds: 0, beforeSeconds: 0.05 });
    follower.show(0, 0);
    expect(follower.position.distanceTo(shown)).toBeLessThan(0.01);

    follower.show(0, 2);
    expect(follower.position.y).toBeCloseTo(4, 3);
  });

  it("takes no word that is older than the last", () => {
    const follower = new Follower();
    const now = { seconds: 0, beforeSeconds: 0 };

    follower.see(sightingAt(1), 60, now);
    follower.see(sightingAt(0), 0, now);
    follower.show(0, 5);

    expect(follower.position.x).toBeCloseTo(1000 * Math.cos(0.2), 2);
  });
});
