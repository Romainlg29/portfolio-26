import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Combat } from "../src/dogfight/combat/Combat";
import type { SensorTrack, View } from "../src/dogfight/net/messages";
import { SensorReader } from "../src/dogfight/seat/SensorReader";
import { heardLines } from "../src/jet/cockpit/pages/heard";
import { tacticalPage } from "../src/jet/cockpit/pages/tactical";
import { readIncoming } from "../src/jet/cockpit/readTracks";
import { type FlyingSeat, takeSeat } from "../src/jet/cockpit/seat";

type SensorPicture = View["sensors"];

const track: SensorTrack = {
  id: 1,
  sources: ["radar"],
  direction: [0, 0, -1],
  rangeMeters: 30_000,
  closingSpeed: 400,
  velocity: [0, 0, 200],
  ageSeconds: 0,
};

const picture: SensorPicture = {
  radar: { mode: "search", rangeMeters: 160_000, reachRadians: 1.2 },
  tracks: [track],
  selectedTrackId: null,
  targetId: null,
  radarWarnings: [],
  missileWarnings: [],
};

const heardMissile = {
  id: 7,
  direction: [1, 0, 0] as [number, number, number],
  isBurning: true,
};

const readerOf = (
  sensors: Partial<SensorPicture>,
  { heading = 0, missiles = new Map<number, unknown>() } = {},
) =>
  new SensorReader(
    {
      own: { position: new Vector3(), velocity: new Vector3() },
      missiles,
      view: { sensors: { ...picture, ...sensors } },
    } as unknown as Combat,
    () => heading,
  );

describe("what a fight's sensors know", () => {
  it("has a jet with a range where it is, and how it closes", () => {
    const [seen] = readerOf({}).tracks();

    expect(seen).toMatchObject({ id: "01", closureMetersPerSecond: 400 });
    expect(seen!.rangeMeters).toBeCloseTo(30_000);
    expect(seen!.seenBy).toEqual({ radar: true });
  });

  it("makes no range up for a jet that is only a direction", () => {
    const reader = readerOf({
      tracks: [{ ...track, sources: ["infrared"], rangeMeters: null }],
    });

    expect(reader.tracks()).toHaveLength(0);
    expect(reader.sightings()).toMatchObject([
      { id: "01", kind: "fighter", bearingDegrees: 0 },
    ]);
  });

  it("has directions from the nose", () => {
    const [seen] = readerOf(
      { missileWarnings: [heardMissile] },
      { heading: 180 },
    ).sightings();

    expect(seen!.bearingDegrees).toBeCloseTo(-90);
  });
});

describe("what a fight's sensors tell of missiles", () => {
  it("tells of a missile once, when it is near enough to have a place", () => {
    const follower = {
      position: new Vector3(3000, 0, 0),
      velocity: new Vector3(-900, 0, 0),
    };
    const reader = readerOf(
      { missileWarnings: [heardMissile] },
      { missiles: new Map([[7, { follower, isYours: false }]]) },
    );

    expect(reader.sightings()).toHaveLength(0);
    expect(
      reader.tracks().find(({ kind }) => kind === "missile"),
    ).toMatchObject({ allegiance: "hostile", closureMetersPerSecond: 900 });
  });

  it("tells no more of a missile that has passed", () => {
    const follower = {
      position: new Vector3(3000, 0, 0),
      velocity: new Vector3(900, 0, 0),
    };
    const reader = readerOf(
      {},
      { missiles: new Map([[7, { follower, isYours: false }]]) },
    );

    expect(reader.tracks().some(({ kind }) => kind === "missile")).toBe(false);
    expect(reader.sightings()).toHaveLength(0);
  });
});

describe("what a fight's radars tell", () => {
  it("has a radar that is heard from the nose, across north too", () => {
    const [heard] = readerOf(
      {
        radarWarnings: [
          { kind: "track", bearingRadians: Math.PI / 18, strength: 0.5 },
        ],
      },
      { heading: 350 },
    ).emitters();

    expect(heard!.bearingDegrees).toBeCloseTo(20);
  });

  it("stays on a jet only while the radar tracks it", () => {
    const radar = { ...picture.radar, mode: "track" as const };

    expect(readerOf({ selectedTrackId: 1 }).lockedId()).toBeNull();
    expect(readerOf({ radar, selectedTrackId: 1 }).lockedId()).toBe("01");
  });
});

describe("the screens of a jet that knows only directions", () => {
  let leave = (): void => undefined;

  beforeEach(() => {
    const reader = readerOf({
      tracks: [{ ...track, sources: ["infrared"], rangeMeters: null }],
      missileWarnings: [heardMissile],
      radarWarnings: [{ kind: "launch", bearingRadians: 0, strength: 1 }],
    });

    leave = takeSeat({
      readTracks: () => reader.tracks(),
      readSightings: () => reader.sightings(),
      readEmitters: () => reader.emitters(),
      readLockedId: () => reader.lockedId(),
      readRadarReach: () => 70,
      readRadar: () => "search",
    } as unknown as FlyingSeat);
  });

  afterEach(() => leave());

  it("warns of a missile, with no range and no time", () => {
    expect(readIncoming()).toEqual({
      bearingDegrees: 90,
      range: null,
      isBurning: true,
      turn: "left",
    });
  });

  it("has the missile above the jet in the list, neither with a range", () => {
    const spoken = tacticalPage(null)
      .tiles()
      .filter(({ id }) => id.startsWith("track-"))
      .map((tile) => tile.spoken);

    expect(spoken).toHaveLength(2);
    expect(spoken[0]).toContain("missile");
    expect(spoken[1]).toContain("range not known");
  });

  it("names what a radar does that is heard", () => {
    expect(heardLines()).toEqual([["F Guiding missile", "000°"]]);
  });
});
