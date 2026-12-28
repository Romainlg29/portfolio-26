import { PerspectiveCamera, Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fallenOf } from "@/dogfight/combat/fallenOf";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { Recording } from "@/dogfight/replay/Recording";
import { Replay } from "@/dogfight/replay/Replay";
import { ReplayCamera } from "@/dogfight/replay/ReplayCamera";

const FRAME = 1 / 60;
const SPEED = 240;

/** Both fly north, the visitor 400 m behind, with a missile in between. */
const record = (seconds: number): Recording => {
  const recording = new Recording();
  const own = new ShownJet();
  const foe = new ShownJet();
  const follower = { position: new Vector3(), velocity: new Vector3() };
  const missiles = new Map([
    [4, { follower, kind: "aam_short_range" as const, isBurning: true }],
  ]);

  own.isSeen = true;
  foe.isSeen = true;
  for (const jet of [own, foe]) jet.velocity.set(0, 0, -SPEED);
  for (let now = 0; now < seconds; now += FRAME) {
    own.position.set(0, 2000, -SPEED * now);
    foe.position.set(0, 2100, -400 - SPEED * now);
    follower.position.set(0, 2050, -200 - SPEED * now);
    recording.add({ own, foe, missiles }, FRAME);
  }

  return recording;
};

const overSea = () => 0;

const listen = () => ({ onCut: vi.fn(), onEvent: vi.fn(), onFall: vi.fn() });

describe("the last seconds of a fight", () => {
  it("are all that is kept of a long one", () => {
    const recording = record(30);

    expect(recording.endSeconds).toBeCloseTo(30, 0);
    expect(recording.endSeconds - recording.startSeconds).toBeCloseTo(9, 0);
    for (let i = 1; i < recording.length; i += 1) {
      expect(recording.frame(i).seconds).toBeGreaterThan(
        recording.frame(i - 1).seconds,
      );
    }
  });

  it("are forgotten for the next one", () => {
    const recording = record(4);

    recording.clear();
    expect(recording.length).toBe(0);
    expect(recording.events).toEqual([]);
  });
});

describe("a replay", () => {
  let listener = listen();

  beforeEach(() => {
    listener = listen();
  });

  it("shows the jets where they were, without a jolt between two frames", () => {
    const replay = new Replay(record(5), listener, overSea);
    let last = Number.NaN;

    replay.start({ own: false, foe: true });
    while (replay.secondsFromEnd < -1) {
      replay.advance(FRAME);
      if (!Number.isNaN(last)) {
        expect(last - replay.own.position.z).toBeCloseTo(SPEED * FRAME, 1);
      }
      last = replay.own.position.z;
    }
    expect(replay.missiles.size).toBe(1);
  });

  it("tells what happened again, and loses the jet at the end", () => {
    const recording = record(5);

    recording.tell({ type: "hit", on: "two", weapon: "gun", damage: 9 });

    const replay = new Replay(recording, listener, overSea);

    replay.start({ own: false, foe: true });
    while (replay.secondsFromEnd < 0.1) replay.advance(FRAME);

    expect(listener.onEvent).toHaveBeenCalledOnce();
    expect(listener.onFall).toHaveBeenCalledOnce();
    expect(replay.foe.isSeen).toBe(false);
    expect(replay.own.isSeen).toBe(true);
    expect(replay.missiles.size).toBe(0);
  });

  it("goes on with what is left of the jet, as it falls behind", () => {
    const replay = new Replay(record(5), listener, overSea);

    replay.start({ own: false, foe: true });
    while (replay.secondsFromEnd < 0.1) replay.advance(FRAME);

    const { y } = replay.foe.position;

    while (replay.secondsFromEnd < 5) replay.advance(FRAME);
    expect(replay.foe.position.y).toBeLessThan(y - 50);
    expect(replay.foe.velocity.length()).toBeLessThan(SPEED);
    // Whoever flies on was 400 m behind, and catches up with it
    expect(replay.own.position.z - replay.foe.position.z).toBeLessThan(300);
  });

  it("is shown once, and is over then", () => {
    const replay = new Replay(record(5), listener, overSea);

    replay.start({ own: true, foe: false });
    expect(replay.isOver).toBe(false);
    for (let i = 0; i < 60 * 19; i += 1) replay.advance(FRAME);

    expect(replay.isOver).toBe(true);
    expect(listener.onCut).toHaveBeenCalledOnce();
  });
});

describe("the camera of a replay", () => {
  it("leaves a jet where it hit the ground, in sight of the camera", () => {
    // Uphill to the north. The last frame is a little inside of the hill
    const groundHeight = (_x: number, z: number) => 2110 - (z + 1600) * 0.3;
    const replay = new Replay(record(5), listen(), groundHeight);
    const watcher = new ReplayCamera(groundHeight);
    const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 1e5);
    const between = new Vector3();

    replay.start({ own: false, foe: true });
    while (replay.secondsFromEnd < 0) replay.advance(FRAME);

    const { position } = replay.foe;
    const lies = position.clone();

    expect(lies.y).toBeGreaterThan(groundHeight(lies.x, lies.z));
    while (replay.secondsFromEnd < 3) {
      replay.advance(FRAME);
      watcher.place(camera, replay, FRAME);
      // Its fire rises, but goes nowhere
      expect(position.distanceTo(lies)).toBeLessThan(20);
      for (let share = 0; share <= 1; share += 0.1) {
        between
          .addVectors(camera.position, replay.own.position)
          .lerp(lies, share);
        expect(between.y).toBeGreaterThan(groundHeight(between.x, between.z));
      }
    }
  });

  it("is always seen from over the sea, with a jet before the camera", () => {
    const replay = new Replay(record(6), listen(), overSea);
    const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 1e5);
    const watcher = new ReplayCamera(overSea);
    const seen = new Vector3();

    replay.start({ own: false, foe: true });
    while (replay.secondsFromEnd < 0) {
      replay.advance(FRAME);
      watcher.place(camera, replay, FRAME);
      expect(camera.position.y + replay.own.position.y).toBeGreaterThan(5);
      seen
        .subVectors(
          replay.secondsFromEnd < -2.4
            ? replay.own.position
            : replay.foe.position,
          replay.own.position,
        )
        .project(camera);
      expect(Math.abs(seen.x)).toBeLessThan(0.9);
      expect(Math.abs(seen.y)).toBeLessThan(0.9);
    }
  });
});

it("knows who does not come home", () => {
  const rating = null;

  expect(
    fallenOf({ type: "ended", score: "drawn", ending: "collided", rating }),
  ).toEqual({ own: true, foe: true });
  expect(
    fallenOf({ type: "ended", score: "lost", ending: "timeUp", rating }),
  ).toEqual({ own: false, foe: false });
});
