import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { LESSON_IDS } from "@/deck/lessons";
import type { Combat } from "@/dogfight/combat/Combat";
import type { View } from "@/dogfight/net/messages";
import { instructors } from "@/dogfight/school/instructor/instructors";
import { briefingOf, Lecture } from "@/dogfight/school/Lecture";
import { syllabus } from "@/dogfight/school/syllabus";
import {
  INSTRUCTOR_VOICES,
  nextPlaneVoice,
  PLANE_VOICES,
  useAids,
} from "@/dogfight/school/useAids";
import {
  INSTRUCTOR,
  type InstructorLine,
  type Line,
  lineOfCaution,
  PLANE,
  PLANE_LINES,
} from "@/dogfight/voices/lines";
import { PlaneCalls } from "@/dogfight/voices/PlaneCalls";
import { Speaker } from "@/dogfight/voices/Speaker";
import { beginSchoolDays, flySchool } from "./flySchool";
import { createEmptyApproach } from "./noAirfields";

const read = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), "utf8");
const written = JSON.parse(read("../../../tools/voices/lines.json")) as Record<
  "plane" | "instructor",
  Record<string, string>
>;

beginSchoolDays();

describe("the recordings", () => {
  it("are asked for by numbers that are on the list", () => {
    const taught = [
      ...LESSON_IDS.flatMap((id) => [
        briefingOf(id),
        ...syllabus[id].goals.flatMap(({ moves }) =>
          moves.map(({ line }) => line!),
        ),
      ]),
      ...Object.values(INSTRUCTOR),
    ];

    expect(taught.filter((line) => !(line in written.instructor))).toEqual([]);
    expect([...new Set(PLANE_LINES)].toSorted()).toEqual(
      Object.keys(written.plane).toSorted(),
    );
  });

  it("begin with the words that are written on the display", () => {
    const plain = (words: string): string =>
      words.toLowerCase().replaceAll(/[^a-z ]/g, "");
    const apart = LESSON_IDS.flatMap((id) =>
      syllabus[id].goals.flatMap(({ moves }) =>
        moves.filter(({ cue, line = "" }) => {
          const [first = ""] = plain(cue).split(" ");

          return !plain(written.instructor[line] ?? "").includes(first);
        }),
      ),
    );

    expect(apart).toEqual([]);
  });

  it("are there for every voice", () => {
    const fileOf = (voice: string, line: string): URL =>
      new URL(`../public/voices/${voice}/${line}.webm`, import.meta.url);
    const missing = [
      ...PLANE_VOICES.map((voice) => [voice, written.plane] as const),
      ...INSTRUCTOR_VOICES.map((voice) => [voice, written.instructor] as const),
    ].flatMap(([voice, lines]) =>
      voice === "off"
        ? []
        : Object.keys(lines).filter((line) => !existsSync(fileOf(voice, line))),
    );

    expect(missing).toEqual([]);
  });
});

describe("one who speaks", () => {
  const CLIP = { duration: 1 } as AudioBuffer;
  const listen = (
    find: (line: Line) => AudioBuffer | null | undefined = () => CLIP,
  ) => {
    const stop = vi.fn<() => void>();
    const play = vi.fn<(clip: AudioBuffer) => { stop: () => void }>(() => ({
      stop,
    }));

    return { speaker: new Speaker(find, play), play, stop };
  };

  it("says one line after the other", () => {
    const { speaker, play } = listen();

    speaker.say(["F01", "M05"]);
    speaker.advance(0);
    speaker.advance(0.5);
    expect(play).toHaveBeenCalledTimes(1);
    speaker.advance(1.2);
    expect(play).toHaveBeenCalledTimes(2);
    speaker.advance(2.5);
    expect(speaker.isBusy).toBe(false);
  });

  it("breaks off for something newer", () => {
    const { speaker, play, stop } = listen();

    speaker.say(["B01", "M01"]);
    speaker.advance(0);
    speaker.say(["M02"]);
    expect(stop).toHaveBeenCalledTimes(1);
    speaker.advance(0.1);
    speaker.advance(5);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("waits for a recording that is on its way, and for whoever speaks", () => {
    const here = new Map<Line, AudioBuffer>();
    const { speaker, play } = listen((line) => here.get(line));

    speaker.say(["M01"]);
    speaker.advance(0);
    here.set("M01", CLIP);
    speaker.advance(0.1, false);
    expect(play).not.toHaveBeenCalled();
    speaker.advance(0.2);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("leaves out what is missing, or was worth saying a while ago", () => {
    const { speaker, play } = listen((line) => (line === "P05" ? null : CLIP));

    speaker.add(["P05"]);
    speaker.add(["P06"], 3);
    speaker.add(["P07"]);
    speaker.advance(4);
    expect(play).toHaveBeenCalledTimes(1);
    expect(speaker.isBusy).toBe(true);
    speaker.advance(6);
    expect(speaker.isBusy).toBe(false);
  });
});

describe("an instructor", () => {
  const listenTo = (isShown = false): InstructorLine[] => {
    const heard: InstructorLine[] = [];

    flySchool("gates", instructors.gates!, {
      isShown,
      onSay: (lines) => heard.push(...lines),
    });

    return heard;
  };

  it("says what a lesson is for, each move, and how it went", () => {
    const heard = listenTo();

    expect(heard.slice(0, 2)).toEqual(["B01", "M01"]);
    expect(heard.filter((line) => line.startsWith("M"))).toEqual([
      "M01",
      "M02",
      "M03",
    ]);
    expect(heard.at(-1)).toBe("F04");
  });

  it("says so where they fly themselves", () => {
    expect(listenTo(true)[0]).toBe("D01");
  });

  it("stays in the school: the challenge of a day has none", () => {
    const heard: InstructorLine[] = [];
    const { run } = flySchool(1, () => {}, {
      mostSeconds: 5,
      onSay: (lines) => heard.push(...lines),
    });

    expect(run.move?.cue).toBeTruthy();
    expect(heard).toEqual([]);
  });

  it("has nothing at hand for a fight that is no lesson", () => {
    const lecture = new Lecture();

    lecture.begin(null);
    lecture.advance(false);
    expect(lecture.lines).toEqual([]);
  });
});

const YOU = {
  health: 1,
  airframe: {},
  damage: { systems: {}, fires: [0, 0, 0], leaks: [], oil: [1, 1] },
  fuelKilograms: 5000,
  rounds: 100,
  decoys: 2,
  chaff: 2,
  stores: {},
  weapon: "aam_short_range",
  lock: 0,
  isTracked: false,
  secondsOutside: 0,
  overspeeds: [],
  serviceSeconds: null,
};
const fly = (you: object = {}, height = 3000): Combat =>
  ({
    side: 0,
    own: { position: { y: height }, velocity: { y: 0 } },
    missiles: new Map(),
    approach: createEmptyApproach(),
    input: { controls: { isLimiterOff: false } },
    view: {
      phase: "live",
      you: { ...YOU, ...you },
      sensors: { missileWarnings: [], tracks: [] },
    } as unknown as View,
  }) as unknown as Combat;

describe("the plane", () => {
  it("warns of the sea, and again while it lasts, but not all the time", () => {
    const calls = new PlaneCalls();
    const said = Array.from({ length: 100 }, () =>
      calls.advance(fly({}, 50), 0.05),
    ).filter(({ urgent }) => urgent === PLANE.pullUp);

    // Five seconds of it
    expect(said).toHaveLength(3);
  });

  it("tells once of what has run out", () => {
    const calls = new PlaneCalls();

    expect(calls.advance(fly(), 0.1).others).toEqual([]);
    expect(calls.advance(fly({ decoys: 0 }), 0.1).others).toEqual([
      PLANE.flaresOut,
    ]);
    expect(calls.advance(fly({ decoys: 0 }), 0.1).others).toEqual([]);
  });

  it("tells once of a light, and again as it gets worse", () => {
    const calls = new PlaneCalls();

    expect(calls.advance(fly({ fuelKilograms: 800 }), 0.1).others).toEqual([
      lineOfCaution({ word: "FUEL LOW", level: "caution" }),
    ]);
    expect(calls.advance(fly({ fuelKilograms: 800 }), 0.1).others).toEqual([]);
    expect(calls.advance(fly({ fuelKilograms: 200 }), 0.1).others).toEqual([
      lineOfCaution({ word: "FUEL LOW", level: "warning" }),
    ]);
  });

  it("tells how the pilot's own missile ended, and nobody else's", () => {
    const calls = new PlaneCalls();
    const combat = fly();
    const launch = (by: number, missile: number): void =>
      calls.hear(
        { type: "launched", by, missile, weapon: "aam_short_range" } as never,
        combat,
      );

    launch(0, 1);
    launch(1, 2);
    calls.hear({ type: "missileEnded", missile: 2, hasHit: true }, combat);
    calls.hear({ type: "missileEnded", missile: 1, hasHit: false }, combat);

    expect(calls.advance(combat, 0.1).others).toEqual([PLANE.missed]);
  });
});

describe("the plane on its limits, and on the ground", () => {
  it.each([
    ["airframe", PLANE.overspeed],
    ["gear", PLANE.gearOverspeed],
    ["bay", PLANE.bayOverspeed],
  ])("warns of too much speed for the %s", (part, line) => {
    const told = new PlaneCalls().advance(fly({ overspeeds: [part] }), 0.1);

    expect(told).toEqual({ urgent: line, others: [] });
  });

  it.each([
    [{ isGearForgotten: true }, PLANE.gearForgotten],
    [{ isLanding: true, isSinkingTooFast: true }, PLANE.sinkRate],
  ])("warns of a landing that goes wrong: %o", (how, line) => {
    const approach = { isLanding: false, isLeaving: false, ...how };
    const combat = Object.assign(fly({}, 50), { approach });

    expect(new PlaneCalls().advance(combat, 0.1).urgent).toBe(line);
  });

  it("tells when a crew is done, and of what breaks after that", () => {
    const calls = new PlaneCalls();
    const low = { fuelKilograms: 800 };
    const fuelLow = lineOfCaution({ word: "FUEL LOW", level: "caution" });
    const hear = (you: object) => calls.advance(fly(you), 0.1).others;

    expect(hear(low)).toEqual([fuelLow]);
    expect(hear({ ...low, serviceSeconds: 3 })).toEqual([]);
    expect(hear({ serviceSeconds: 0 })).toEqual([PLANE.serviced]);
    expect(hear({ serviceSeconds: 0 })).toEqual([]);
    expect(hear(low)).toEqual([fuelLow]);
  });

  it("has words for what landings and leaks break", () => {
    const lights = [
      ["L OIL", "warning"],
      ["R OIL", "caution"],
      ["GEAR JAM", "caution"],
      ["GEAR LOST", "warning"],
      ["TYRE", "caution"],
      ["BAY DOOR", "caution"],
    ] as const;

    for (const [word, level] of lights) {
      expect(lineOfCaution({ word, level }), word).not.toBeNull();
    }
  });
});

describe("the choice of a voice", () => {
  it("goes round, silence among them", () => {
    const heard = PLANE_VOICES.map(() => {
      nextPlaneVoice();

      return useAids.getState().planeVoice;
    });

    expect(heard).toEqual(["plane-8", "off", "plane-9"]);
  });
});
