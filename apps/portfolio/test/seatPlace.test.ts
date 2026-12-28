import { Quaternion, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  moveSeat,
  parseSeat,
  type SeatMove,
  seatOffset,
  useSeatPlace,
} from "@/headset/seatPlace";
import { stanceOf } from "@/headset/stances";
import { Wearer } from "@/headset/Wearer";

const offset = () => seatOffset(new Vector3());

afterEach(() => {
  useSeatPlace.setState({ aheadMeters: 0, upMeters: 0 });
  vi.unstubAllGlobals();
});

describe("a seat that a headset's wearer moves", () => {
  it.each<[SeatMove, SeatMove]>([
    ["closer", "farther"],
    ["higher", "lower"],
  ])("goes %s, and %s again", (there, back) => {
    moveSeat(there);
    expect(offset().length()).toBeGreaterThan(0);

    moveSeat(back);
    expect(offset().length()).toBeCloseTo(0);
  });

  it("stops before the screens, and keeps out of the canopy", () => {
    for (let i = 0; i < 100; i += 1) {
      moveSeat("closer");
      moveSeat("higher");
    }

    // The wide screen is 0.6 m before the eyes
    expect(-offset().z).toBeLessThan(0.4);
    expect(offset().y).toBeLessThan(0.2);
  });

  it("is where the hangar seats them the next time", () => {
    const { eye } = stanceOf("cockpit");

    moveSeat("closer");
    expect(stanceOf("cockpit").eye.z).toBeLessThan(eye.z);
  });

  it.each([null, "", "{", "7", '{"aheadMeters":"x"}', '{"upMeters":null}'])(
    "is where it was made when %j was kept",
    (text) => {
      expect(parseSeat(text)).toStrictEqual({ aheadMeters: 0, upMeters: 0 });
    },
  );
});

/** A room that tells how far back it was moved. */
const createRoom = () => {
  const moves: number[] = [];
  const space = {
    addEventListener: () => {},
    removeEventListener: () => {},
    getOffsetReferenceSpace: ({ position }: { position: { z: number } }) => {
      moves.push(position.z);

      return space;
    },
  };
  const xr = { getReferenceSpace: () => space, setReferenceSpace: () => {} };
  const orientation = new Quaternion();
  const transform = { position: new Vector3(), orientation };
  const frame = { getViewerPose: () => ({ transform }) };

  return { moves, renderer: { xr } as never, frame: frame as never };
};

describe("whoever sits in the seat as it is moved", () => {
  it.each([
    { view: "cockpit", count: 1 },
    { view: "jet", count: 0 },
  ] as const)("moves $count times at $view", ({ view, count }) => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal(
      "XRRigidTransform",
      class {
        readonly position: { z: number };

        constructor(position: { z: number }) {
          this.position = position;
        }
      },
    );

    const { moves, renderer, frame } = createRoom();
    const wearer = new Wearer(renderer, view);

    wearer.track(frame);
    moves.length = 0;
    moveSeat("closer");
    wearer.dispose();

    expect(moves).toHaveLength(count);
    // The room goes back for its wearer to go ahead
    expect(moves.every((back) => back > 0)).toBe(true);
  });
});
