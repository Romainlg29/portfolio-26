import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  placeOnTrack,
  readTrack,
  Start,
  type Track,
  TrackRecorder,
  writeTrack,
} from "@/dogfight/school/ghosts/Track";
import { readBest } from "@/dogfight/school/ghosts/tracks";
import { instructors } from "@/dogfight/school/instructor/instructors";
import { useAids } from "@/dogfight/school/useAids";
import { useRecords } from "@/deck/useRecords";
import { useSchool } from "@/dogfight/school/useSchool";
import { beginSchoolDays, flySchool, type SchoolDay } from "./flySchool";

const NORTH = new Vector3(0, 0, -1);
const EAST = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);

/** Straight on from a place, at 200 m/s. */
const recordStraight = (from: Vector3, heading: Vector3): Track => {
  const recorder = new TrackRecorder();
  const attitude = new Quaternion().setFromUnitVectors(NORTH, heading);

  recorder.begin(from, heading);
  for (let frame = 0; frame <= 60; frame += 1) {
    const seconds = frame / 30;
    const position = from.clone().addScaledVector(heading, seconds * 200);

    recorder.add(seconds, position, attitude);
  }

  return recorder.end(2)!;
};

const placeAfter = (track: Track, start: Start, seconds: number) => {
  const target = { position: new Vector3(), attitude: new Quaternion() };
  const isOn = placeOnTrack(track, start, seconds, target);

  return { ...target, isOn };
};

describe("a track", () => {
  const track = recordStraight(new Vector3(500, 3000, 800), NORTH);

  it("is flown from any start, the way that one goes", () => {
    const start = new Start();

    start.set(new Vector3(0, 1000, 0), EAST);

    const { position, attitude, isOn } = placeAfter(track, start, 1.1);

    expect(isOn).toBe(true);
    expect(position.distanceTo(new Vector3(220, 1000, 0))).toBeLessThan(8);
    expect(NORTH.clone().applyQuaternion(attitude).angleTo(EAST)).toBeLessThan(
      0.01,
    );
  });

  it("stays level right the other way round", () => {
    const start = new Start();

    start.set(new Vector3(), new Vector3(0, 0, 1));

    const { attitude } = placeAfter(track, start, 1);

    expect(UP.clone().applyQuaternion(attitude).y).toBeCloseTo(1, 3);
  });

  it("is over after its last moment", () => {
    expect(placeAfter(track, new Start(), 9).isOn).toBe(false);
  });

  it("is the same once it was written and read", () => {
    expect(readTrack(track.seconds, writeTrack(track))).toEqual(track);
  });

  it("is none where the text is spoilt", () => {
    expect(readTrack(3, "no track!")).toBeNull();
    expect(readTrack(3, btoa("short"))).toBeNull();
  });
});

beginSchoolDays();

describe("a ghost in a lesson", () => {
  const fly = instructors["over-the-top"]!;

  it("is the pilot's own flight the next time, and is raced", () => {
    const first = flySchool("over-the-top", fly);
    const best = readBest("over-the-top");

    expect([...best.keys()]).toEqual([0, 1, 2]);
    expect(best.get(0)!.seconds).toBeCloseTo(first.run.marks[0]!.seconds);

    const seen: SchoolDay[] = [];

    flySchool("over-the-top", fly, { onFrame: (day) => seen.push(day) });

    expect(seen.some(({ rival }) => rival === "best")).toBe(true);
    // The same hands in another wind: never far off
    expect(Math.max(...seen.map(({ meters }) => meters))).toBeLessThan(3000);
  });

  it("is not there for who wants none", () => {
    flySchool("over-the-top", fly);
    useAids.setState({ ghost: "off" });

    const seen: SchoolDay[] = [];

    flySchool("over-the-top", fly, {
      mostSeconds: 20,
      onFrame: (day) => seen.push(day),
    });

    expect(seen.every(({ rival }) => rival === null)).toBe(true);
  });
});

describe("the instructor", () => {
  it("shows a lesson to its end, for no stars and no ghost", () => {
    const { run } = flySchool("hard-turn", () => {}, { isShown: true });

    expect(run.isPassed).toBe(true);
    expect(useSchool.getState().result).toMatchObject({
      isPassed: true,
      isAssisted: true,
      stars: 0,
    });
    expect(useRecords.getState().records.size).toBe(0);
    expect(readBest("hard-turn").size).toBe(0);
  });

  it("gives the jet back to who pulls the stick, and not before", () => {
    const flying: boolean[] = [];

    flySchool(
      "hard-turn",
      ({ demand, run }) => {
        // Still held from before, let go of, and taken again
        if (run.seconds < 1 || run.seconds > 4) demand.pitch = 1;
      },
      {
        mostSeconds: 14,
        onFrame: ({ isShown }) => flying.push(isShown),
        isShown: true,
      },
    );

    expect(flying.slice(0, 100).every(Boolean)).toBe(true);
    expect(flying.at(-1)).toBe(false);
  });
});
