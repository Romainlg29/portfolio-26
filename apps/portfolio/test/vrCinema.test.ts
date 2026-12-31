import { Raycaster, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { useSpectator } from "@/dogfight/combat/useSpectator";
import { useFlightReplay } from "@/dogfight/replay/useFlightReplay";
import { CinemaDesk } from "@/dogfight/vr/CinemaDesk";
import type { GlassBoard } from "@/headset/GlassBoard";

const pen = new Proxy(
  {},
  { get: () => () => ({ width: 60 }), set: () => true },
);

const film = {
  endSeconds: 60,
  togglePlay: vi.fn<() => void>(),
  seek: vi.fn<(seconds: number) => void>(),
  skip: vi.fn<(seconds: number) => void>(),
  turn: vi.fn<(right: number, down: number) => void>(),
  zoom: vi.fn<(times: number) => void>(),
  close: vi.fn<() => void>(),
  film: vi.fn<(shot: string) => void>(),
  follow: vi.fn<(who: string) => void>(),
  followMissile: vi.fn<(id: number) => void>(),
  followNextMissile: vi.fn<() => void>(),
  teamOfMissile: () => "foe",
};
const flight = {
  moments: [],
  jets: [
    { who: "own", callsign: "You", team: "own" },
    { who: "foe", callsign: "Ace", team: "foe" },
  ],
  hasMissiles: false,
} as never;
const next = vi.fn<() => void>();
const dogfight = {
  film,
  combat: { spectator: { next } },
} as unknown as Dogfight;

const createDesk = () => {
  const desk = new CinemaDesk(dogfight);
  const boards = desk.children as GlassBoard[];
  const follow = (): void => {
    desk.follow();
    desk.updateMatrixWorld(true);
  };
  const shown = () =>
    boards
      .filter(({ visible }) => visible)
      .flatMap((board) => board.parts.map((part) => ({ board, part })));
  /** From the eyes to somewhere on a part, as a share of its width. */
  const rayTo = (id: string, share = 0.5): Raycaster => {
    const { board, part } = shown().find((one) => one.part.id === id)!;
    const { width, height } = board.size;
    const { boundingBox } = board.geometry;
    const at = board.localToWorld(
      new Vector3(
        (part.x + part.width * share - width / 2) / 1000,
        boundingBox!.max.y - (part.y + part.height / 2) / 1000,
        0,
      ),
    );

    expect(height).toBeGreaterThan(0);

    return new Raycaster(new Vector3(), at.normalize());
  };

  for (const board of boards) board.geometry.computeBoundingBox();
  follow();

  return {
    desk,
    follow,
    rayTo,
    shown: () => shown().map(({ part }) => part.id),
    press: (id: string): void => {
      desk.meet(rayTo(id))?.item.press();
      follow();
    },
  };
};

const thumbs = (across: number, down: number) =>
  ({
    source: { gamepad: { axes: [0, 0, across, down], buttons: [] } },
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("Path2D", vi.fn());
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => pen }),
  });
  useDogfight.setState({ stage: "debrief", isEndSeen: false, watching: null });
  useFlightReplay.setState({ flight: null, seconds: 0, isPlaying: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the desk under a headset's screen", () => {
  it("only skips the end of a fight", () => {
    const { press, shown } = createDesk();

    expect(shown()).toEqual(["skip"]);
    press("skip");
    expect(useDogfight.getState().isEndSeen).toBe(true);
  });

  it("plays a whole flight, and goes where its knob is dragged", () => {
    useFlightReplay.setState({ flight });

    const { desk, follow, press, rayTo } = createDesk();

    press("play");
    expect(film.togglePlay).toHaveBeenCalledOnce();

    const hand = rayTo("rail");
    const { item } = desk.meet(hand)!;

    item.take!(hand);
    expect(film.seek.mock.lastCall![0]).toBeCloseTo(30, 0);

    // Past its end, and off the rail: it still has the knob
    hand.ray.copy(rayTo("rail", 1.2).ray);
    follow();
    expect(film.seek.mock.lastCall![0]).toBe(60);
    expect(desk.meet(hand)?.item).toBe(item);

    item.letGo!();
    hand.ray.copy(rayTo("rail", 0.2).ray);
    film.seek.mockClear();
    follow();
    expect(film.seek).not.toHaveBeenCalled();
  });

  it("chooses the camera and whom to follow from lists, which it shuts", () => {
    useFlightReplay.setState({ flight, followed: "own", shot: "auto" });

    const { desk, follow, press, shown } = createDesk();

    press("camera");
    press("tail");
    expect(film.film).toHaveBeenCalledWith("tail");
    expect(shown()).not.toContain("tail");

    press("followed");
    press("foe");
    expect(film.follow).toHaveBeenCalledWith("foe");

    // The way back shuts a list before it shuts the replay
    press("camera");
    desk.leave();
    follow();
    expect(shown()).not.toContain("tail");
    expect(film.close).not.toHaveBeenCalled();
  });

  it("shuts by the way back that a hand has everywhere", () => {
    useFlightReplay.setState({ flight });
    createDesk().desk.leave();
    expect(film.close).toHaveBeenCalledOnce();
  });
});

describe("the missiles on the desk", () => {
  it("lists each missile in the air, or the next one", () => {
    useFlightReplay.setState({
      flight: { ...(flight as object), hasMissiles: true } as never,
      airborne: [3, 5],
    });

    const { press, shown } = createDesk();

    press("followed");
    expect(shown()).toEqual(expect.arrayContaining(["missile-3", "missile-5"]));
    expect(shown()).not.toContain("missile");
    press("missile-5");
    expect(film.followMissile).toHaveBeenCalledWith(5);

    // More than the list has room for
    const airborne = Array.from({ length: 20 }, (_none, id) => id);

    useFlightReplay.setState({ airborne });
    press("followed");
    expect(shown()).toContain("missile-10");
    press("missile");
    expect(film.followNextMissile).toHaveBeenCalledOnce();
  });
});

describe("what else a hand does before the screen", () => {
  it("has the thumbs turn the camera, come nearer and go on", () => {
    useFlightReplay.setState({ flight });

    const { desk } = createDesk();

    desk.steer({ left: thumbs(0, 0), right: thumbs(0, 0) }, 0.1);
    expect(film.turn).not.toHaveBeenCalled();

    desk.steer({ left: thumbs(1, -1), right: thumbs(1, 0) }, 0.1);
    expect(film.turn.mock.calls[0]![0]).toBeLessThan(0);
    expect(film.zoom.mock.calls[0]![0]).toBeLessThan(1);
    expect(film.skip.mock.calls[0]![0]).toBeGreaterThan(0);

    // Each step is a cut: not in every frame
    desk.steer({ left: thumbs(1, 0), right: thumbs(0, 0) }, 0.1);
    expect(film.skip).toHaveBeenCalledOnce();
  });

  it("goes from jet to jet and camera to camera in a fight that is on", () => {
    useDogfight.setState({ stage: "fight", watching: "CODE" });
    useSpectator.setState({ angle: "chase" });

    const { press } = createDesk();

    press("nextJet");
    expect(next).toHaveBeenCalledOnce();
    press("camera");
    press("tail");
    expect(useSpectator.getState().angle).toBe("tail");
  });
});
