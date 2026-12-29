import { type Mesh, Raycaster, Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { useSpectator } from "@/dogfight/combat/useSpectator";
import { useFlightReplay } from "@/dogfight/replay/useFlightReplay";
import { CinemaDesk } from "@/dogfight/vr/CinemaDesk";

// Words are written on a canvas, which there is none of here
vi.mock("@/headset/Plate", async () => {
  const { Mesh: Plain, PlaneGeometry } = await import("three");

  return {
    Plate: class extends Plain {
      words = "";

      constructor(heightMeters: number) {
        super(new PlaneGeometry(heightMeters * 8, heightMeters));
      }

      say(words: string): void {
        this.words = words;
      }

      override dispose(): void {}
    },
  };
});

const film = {
  endSeconds: 60,
  togglePlay: vi.fn<() => void>(),
  seek: vi.fn<(seconds: number) => void>(),
  skip: vi.fn<(seconds: number) => void>(),
  turn: vi.fn<(right: number, down: number) => void>(),
  zoom: vi.fn<(times: number) => void>(),
  close: vi.fn<() => void>(),
};
const next = vi.fn<() => void>();
const dogfight = {
  film,
  combat: { spectator: { next } },
} as unknown as Dogfight;

const createDesk = () => {
  const desk = new CinemaDesk(dogfight);

  desk.follow();
  desk.light([]);
  desk.updateMatrixWorld(true);

  const plates = desk.children as (Mesh & { words?: string })[];
  const pressAt = (place: Vector3): void => {
    const raycaster = new Raycaster(new Vector3(), place.normalize());

    desk.meet(raycaster)?.item.press();
  };

  return {
    desk,
    pressAt,
    shown: () => plates.filter(({ visible }) => visible),
    press: (words: string): void => {
      const plate = plates.find(
        (one) => one.visible && one.words?.startsWith(words) === true,
      );

      pressAt(plate!.getWorldPosition(new Vector3()));
    },
  };
};

const thumbs = (across: number, down: number) =>
  ({
    source: { gamepad: { axes: [0, 0, across, down], buttons: [] } },
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  useDogfight.setState({ stage: "debrief", isEndSeen: false, watching: null });
  useFlightReplay.setState({ flight: null, seconds: 0, isPlaying: true });
});

describe("the desk under a headset's screen", () => {
  it("only skips the end of a fight", () => {
    const { press, shown } = createDesk();

    expect(shown()).toHaveLength(1);
    press("Skip");
    expect(useDogfight.getState().isEndSeen).toBe(true);
  });

  it("plays a whole flight, and goes to where its rail is pressed", () => {
    useFlightReplay.setState({ flight: {} as never });

    const { desk, press, pressAt } = createDesk();

    press("Pause");
    expect(film.togglePlay).toHaveBeenCalledOnce();

    // The middle of the rail, over the first row
    pressAt(desk.localToWorld(new Vector3(0, 0.075, 0)));
    expect(film.seek.mock.calls[0]![0]).toBeCloseTo(30, 1);
  });

  it("has the thumbs turn the camera, come nearer and go on", () => {
    useFlightReplay.setState({ flight: {} as never });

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

    press("Next jet");
    expect(next).toHaveBeenCalledOnce();
    press("Camera: Behind");
    expect(useSpectator.getState().angle).toBe("tail");
  });

  it("shuts by the way back that a hand has everywhere", () => {
    useFlightReplay.setState({ flight: {} as never });
    createDesk().desk.leave();
    expect(film.close).toHaveBeenCalledOnce();
  });
});
