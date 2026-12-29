import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Combat } from "@/dogfight/combat/Combat";
import { useDogfight, type Wish } from "@/dogfight/combat/useDogfight";
import { Rules } from "@/dogfight/flight/Rules";
import { type Demand, PilotInput } from "@/dogfight/input/PilotInput";
import type { Skill } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { Coach } from "@/dogfight/school/coach/Coach";
import { TIPS } from "@/dogfight/school/coach/tips";
import { nameControls } from "@/dogfight/school/controlNames";
import { Moment } from "@/dogfight/school/Moment";
import { School } from "@/dogfight/school/School";
import type { Loadout } from "@/dogfight/net/messages";
import { steerTo } from "@/dogfight/school/instructor/steering";
import { toggleCoach, useAids } from "@/dogfight/school/useAids";
import { beginSchoolDays } from "./flySchool";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const FRAME_SECONDS = 1 / 30;
/** Nothing but the gun. */
const CLEAN: Loadout = { assignment: {}, arePylonsFitted: false };

type Told = { id: string; at: number };

/** Has a pilot who only ever goes for the other jet fight a bot. */
const fightBot = (
  skill: Skill,
  mostSeconds: number,
  onFrame?: (seconds: number) => void,
): readonly Told[] => {
  const rules = new Rules(new WebAssembly.Instance(module));
  const wish: Wish = { type: "train", skill };
  const fight = { isOver: false };
  const line = new TrainingLine(rules, {
    onMessage: (message) => {
      if (message.type === "matched") {
        combat.begin(message, CLEAN);
        useDogfight.setState({ stage: "fight", mode: "training" });
        school.begin(null);
      } else if (message.type === "view") combat.take(message);
      else if (message.type === "events") combat.tell(message.events);
      else if (message.type === "ended") fight.isOver = true;
    },
  });
  const hands = {
    read: (demand: Demand) => {
      if (!combat.view?.foe) return;

      steerTo(
        { combat, run: null!, moment: school.moment, demand },
        combat.toFoe,
      );
    },
    release: () => {},
    dispose: () => {},
  };
  const combat = new Combat(rules, line, new PilotInput([hands]));
  const school: School = new School(combat, rules, () => {});
  const told: Told[] = [];
  let before: string | null = null;

  useDogfight.setState({ lastWish: wish });
  line.send({ type: "train", skill, loadout: CLEAN });
  line.send({ type: "ready" });
  for (let at = 0; at < mostSeconds && !fight.isOver; at += FRAME_SECONDS) {
    combat.advance(FRAME_SECONDS);
    school.advance(FRAME_SECONDS);
    onFrame?.(at);

    const id = school.coach.tip?.id ?? null;

    if (id !== null && id !== before) told.push({ id, at });
    before = id;
  }

  return told;
};

/** Two jets, as one frame after the other finds them. */
type Scene = Partial<Moment> & { foeTurn?: number; ownTurn?: number };

const UP = new Vector3(0, 1, 0);

/** Shows the coach a scene for a while. Returns what is said in its first seconds. */
const coachOf = (
  { foeTurn = 0, ownTurn = 0, ...scene }: Scene,
  seconds = 1.5,
): Coach => {
  const coach = new Coach();
  const moment = new Moment();

  Object.assign(moment, {
    hasFoe: true,
    speed: 250,
    metersOverGround: 4000,
    velocity: new Vector3(0, 0, -250),
    foeVelocity: new Vector3(0, 0, -250),
    toFoe: new Vector3(0, 0, -6000),
    ...scene,
  });
  for (let at = 0; at < seconds; at += FRAME_SECONDS) {
    coach.advance(moment, FRAME_SECONDS);
    moment.foeVelocity.applyAxisAngle(UP, foeTurn * FRAME_SECONDS);
    moment.velocity.applyAxisAngle(UP, ownTurn * FRAME_SECONDS);
  }

  return coach;
};

const saidOf = (scene: Scene): string | null => coachOf(scene).tip?.id ?? null;

describe("the coach", () => {
  it("says nothing while nothing calls for it", () => {
    expect(saidOf({})).toBeNull();
    expect(saidOf({ hasFoe: false })).toBeNull();
  });

  it.each([
    ["missile", { coming: 1, missileMeters: 3000 }],
    ["slow", { speed: 100 }],
    ["tired", { stamina: 0.1, loadFactor: 7 }],
    ["gun", { toFoe: new Vector3(0, 0, -600) }],
    [
      // It turns away ahead, and comes nearer fast
      "high-yo-yo",
      {
        toFoe: new Vector3(0, 0, -2000),
        foeVelocity: new Vector3(-150, 0, -150),
        foeTurn: 0.12,
      },
    ],
    [
      "low-yo-yo",
      {
        toFoe: new Vector3(0, 0, -2000),
        foeVelocity: new Vector3(-120, 0, -260),
        foeTurn: 0.1,
      },
    ],
    [
      "break",
      { toFoe: new Vector3(0, 0, 1500), foeVelocity: new Vector3(0, 0, -260) },
    ],
    [
      "overshoot",
      { toFoe: new Vector3(0, 0, 700), foeVelocity: new Vector3(0, 0, -320) },
    ],
  ] as const)("knows the moment for %s", (id, scene) => {
    expect(saidOf(scene as Scene)).toBe(id);
  });

  it("does not send a pilot down who has no height for it", () => {
    expect(
      saidOf({
        toFoe: new Vector3(0, 0, -2000),
        foeVelocity: new Vector3(-120, 0, -260),
        foeTurn: 0.1,
        metersOverGround: 600,
      }),
    ).toBeNull();
  });
});

describe("the coach after a pass", () => {
  it.each([
    ["two-circle", 0.2],
    ["one-circle", -0.2],
  ] as const)("tells %s by which way both turn after a pass", (id, foeTurn) => {
    const coach = new Coach();
    const moment = new Moment();
    const foe = new Vector3(60, 0, -1000);

    Object.assign(moment, { hasFoe: true, speed: 250, metersOverGround: 4000 });
    moment.velocity.set(0, 0, -250);
    moment.foeVelocity.set(0, 0, 250);
    for (let at = 0; at < 5; at += FRAME_SECONDS) {
      foe.addScaledVector(moment.foeVelocity, FRAME_SECONDS);
      moment.position.addScaledVector(moment.velocity, FRAME_SECONDS);
      moment.toFoe.subVectors(foe, moment.position);
      moment.nose.copy(moment.velocity).normalize();
      coach.advance(moment, FRAME_SECONDS);
      if (at > 2) {
        moment.velocity.applyAxisAngle(UP, 0.2 * FRAME_SECONDS);
        moment.foeVelocity.applyAxisAngle(UP, foeTurn * FRAME_SECONDS);
      }
    }

    expect(coach.tip?.id).toBe(id);
  });
});

describe("how much the coach says", () => {
  beginSchoolDays();

  it("falls silent after a while, and does not say the same again at once", () => {
    expect(coachOf({ speed: 100 }, 4).tip).not.toBeNull();
    expect(coachOf({ speed: 100 }, 20).tip).toBeNull();
  });

  it("speaks of a missile over anything else", () => {
    const coach = new Coach();
    const moment = new Moment();

    Object.assign(moment, { speed: 100, metersOverGround: 4000 });
    for (let i = 0; i < 60; i += 1) coach.advance(moment, FRAME_SECONDS);
    expect(coach.tip?.id).toBe("slow");

    Object.assign(moment, { coming: 1, missileMeters: 2000 });
    for (let i = 0; i < 30; i += 1) coach.advance(moment, FRAME_SECONDS);
    expect(coach.tip?.id).toBe("missile");
  });

  it("names controls that there are", () => {
    for (const { how } of TIPS) {
      expect(nameControls(how, "headset")).not.toContain("{");
    }
  });

  it("speaks up in a real fight against a bot, and not all the time", () => {
    const told = fightBot("rookie", 90);

    expect(told.length).toBeGreaterThan(1);
    expect(told.length).toBeLessThan(10);
  }, 20_000);

  it("is silent at once where the pilot has turned it off", () => {
    const told = fightBot("rookie", 60, (seconds) => {
      if (seconds === 0) toggleCoach();
    });

    expect(told).toEqual([]);
    expect(useAids.getState().isCoached).toBe(false);
  }, 20_000);
});
