import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chapters, type LessonId } from "@/deck/lessons";
import { rankAt, useRecords } from "@/deck/useRecords";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { mostPoints, pointsOf, starsFor } from "@/dogfight/school/scoring";
import { useSchool } from "@/dogfight/school/useSchool";
import { bankTo, flySchool, type Pupil, steerTo } from "./flySchool";

const ahead = new Vector3();
const level: Pupil = (cockpit) => {
  const { velocity } = cockpit.combat.own;

  bankTo(cockpit, 0);
  cockpit.demand.pitch -= velocity.y / 150;
};

const flyGates: Pupil = (cockpit) => {
  const { combat, run, demand } = cockpit;
  const gate = run.course?.next;

  demand.lever = 1;
  if (gate) steerTo(cockpit, ahead.subVectors(gate.place, combat.own.position));
  else level(cockpit);
};

const turnHard: Pupil = (cockpit) => {
  const { cue } = cockpit.run.move ?? { cue: "" };

  cockpit.demand.lever = 1;
  if (cue === "EASE OFF" || cue === "") {
    level(cockpit);

    return;
  }

  const load = cockpit.combat.own.loadFactor;
  const wanted = cue === "PULL HARDER" ? 8.5 : 5.6;

  bankTo(cockpit, Math.acos(1 / Math.max(wanted, 2)));
  if (cue !== "ROLL ON EDGE") {
    cockpit.demand.pitch += wanted / 9 + (wanted - load) * 0.1;
  }
};

const flyFigures: Pupil = (cockpit) => {
  const { demand, run, combat } = cockpit;
  const cue = run.move?.cue ?? "";

  demand.lever = 1;
  if (cue === "ROLL UPRIGHT" || cue === "") level(cockpit);
  else if (cue === "ROLL ON YOUR BACK") bankTo(cockpit, Math.PI);
  else if (cue === "LEVEL OUT" && combat.own.velocity.y > -40) level(cockpit);
  else demand.pitch = 0.75;
};

const shoot: Pupil = (cockpit) => {
  const { combat, demand } = cockpit;
  const { foe, own, view } = combat;

  // One that falls is left to it, rather than followed into the ground
  if (!view?.foe || own.position.y < 1500) {
    level(cockpit);

    return;
  }

  const meters = combat.toFoe.length();
  const drift = foe.velocity.clone().sub(own.velocity);

  ahead.copy(combat.toFoe).addScaledVector(drift, meters / 1050);
  ahead.y += (9.8 * (meters / 1050) ** 2) / 2;
  steerTo(cockpit, ahead, 14);
  demand.lever = Math.min(
    Math.max((meters - 500) / 400 - own.velocity.length() / 60 + 4, -1),
    1,
  );
  const nose = new Vector3(0, 0, -1).applyQuaternion(own.attitude);

  demand.isFiring = meters < 1000 && nose.angleTo(ahead) < 0.05;
};

/** The same wind on every run: the pupil is no better than it has to be. */
const drawAlike = (): (() => number) => {
  let state = 7;

  return () => {
    state = (state * 16_807) % 2_147_483_647;

    return state / 2_147_483_647;
  };
};

beforeEach(() => {
  vi.spyOn(Math, "random").mockImplementation(drawAlike());
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  useRecords.setState({ records: new Map() });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  useDogfight.setState(useDogfight.getInitialState());
});

describe("a lesson, flown by the real rules", () => {
  it.each([
    ["gates", flyGates],
    ["hard-turn", turnHard],
    ["over-the-top", flyFigures],
    ["gun-pass", shoot],
  ] as const satisfies readonly (readonly [LessonId, Pupil])[])(
    "can be passed: %s",
    (lesson, pupil) => {
      const { run, ended } = flySchool(lesson, pupil, 300);

      expect(run.isPassed).toBe(true);
      expect(ended?.ending).toBe("forfeited");
      expect(useSchool.getState().result).toMatchObject({
        lesson,
        isPassed: true,
        isBest: true,
      });
      expect(useRecords.getState().records.get(lesson)?.stars).toBe(run.stars);
    },
  );

  it("is not passed by flying straight on", () => {
    for (const { id } of chapters.flatMap(({ lessons }) => lessons)) {
      const { run } = flySchool(id, level, 60);

      expect(run.isPassed, id).toBe(false);
    }
  });
});

describe("the points of a lesson", () => {
  it("are fewer the later, and never none", () => {
    expect(pointsOf(5, 10, 1)).toBe(1000);
    expect(pointsOf(20, 10, 0)).toBeLessThan(1000);
    expect(pointsOf(500, 10, 0)).toBe(300);
  });

  it("grow with each perfect goal after another, up to twice as many", () => {
    expect([1, 2, 3, 9].map((streak) => pointsOf(1, 10, streak))).toEqual([
      1000, 1250, 1500, 2000,
    ]);
  });

  it("bring three stars for all of them, and one for any end", () => {
    expect(starsFor(mostPoints(4), 4)).toBe(3);
    expect(starsFor(mostPoints(4) * 0.6, 4)).toBe(2);
    expect(starsFor(1200, 4)).toBe(1);
  });
});

describe("a pilot's rank", () => {
  it("goes by the stars, and says how far the next one is", () => {
    expect(rankAt(0)).toMatchObject({ name: "Cadet" });
    expect(rankAt(9)).toMatchObject({
      name: "Wingman",
      next: { name: "Flight lead", missing: 11 },
    });
    expect(rankAt(60).next).toBeNull();
  });
});
