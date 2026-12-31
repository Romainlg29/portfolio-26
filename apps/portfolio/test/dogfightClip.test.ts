import { Vector3 } from "three";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClipSound } from "@/dogfight/clips/ClipSound";
import { ClipStudio } from "@/dogfight/clips/ClipStudio";
import {
  clipSizeFor,
  fitFrame,
  pixelRatioFor,
  shapeFor,
} from "@/dogfight/clips/clipPicture";
import { LONGEST_CLIP_SECONDS, paceAt } from "@/dogfight/clips/clipEdit";
import type { Written } from "@/dogfight/clips/ClipRecorder";
import { planClip, planSection } from "@/dogfight/clips/planClip";
import { NO_CLIP, useClip } from "@/dogfight/clips/useClip";
import { useClipStyle } from "@/dogfight/clips/useClipStyle";
import type { FlownFlight } from "@/dogfight/flights/flight";
import { Rules } from "@/dogfight/flight/Rules";
import type { ServerMessage } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { FlightReplay } from "@/dogfight/replay/FlightReplay";
import { useFlightReplay } from "@/dogfight/replay/useFlightReplay";
import { presetNamed } from "@/jet/hardpoints/presets";

const FRAME = 1 / 30;
const STEPS_A_SECOND = 60;
const SECONDS_BETWEEN_LAUNCHES = 4;
const SIZE = { width: 1280, height: 720 };
const CANVAS = {} as HTMLCanvasElement;

const LIKED = useClipStyle.getState();

const written = vi.hoisted(() => ({
  titles: [] as string[],
  isFull: false,
  isBroken: false,
  isCancelled: false,
}));

vi.mock("@/dogfight/clips/ClipRecorder", () => ({
  FRAME_SECONDS: 1 / 30,
  ClipRecorder: {
    create: () => {
      if (written.isBroken) {
        return Promise.reject(new Error("No video can be written here"));
      }

      return Promise.resolve({
        get seconds() {
          return written.titles.length / 30;
        },
        add: (_picture: unknown, _part: unknown, { caption }: Written) => {
          written.titles.push(caption?.words ?? "");

          return written.isFull ? new Promise(() => {}) : Promise.resolve();
        },
        finish: () => Promise.resolve(new ArrayBuffer(8)),
        cancel: () => {
          written.isCancelled = true;

          return Promise.resolve();
        },
      });
    },
  },
}));

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const createRules = () => new Rules(new WebAssembly.Instance(module));

/** Shoots drones down in the playground, flying straight on. */
const flyAtDrones = (seconds: number): FlownFlight => {
  const kept: FlownFlight[] = [];
  let lock = 0;
  let launchedAt = -Infinity;
  const line = new TrainingLine(
    createRules(),
    {
      onMessage: (message: ServerMessage) => {
        if (message.type === "view") ({ lock } = message.you);
      },
    },
    (flight) => kept.push(flight),
  );

  line.send({
    type: "playground",
    drill: "drones",
    loadout: {
      assignment: presetNamed("missiles").assignment,
      arePylonsFitted: true,
    },
  });
  line.send({ type: "ready" });
  for (let number = 1; number <= seconds * STEPS_A_SECOND; number += 1) {
    const now = number / STEPS_A_SECOND;

    if (lock === 0 && number % STEPS_A_SECOND === 0) {
      line.send({ type: "lock" });
    }
    if (lock >= 1 && now - launchedAt > SECONDS_BETWEEN_LAUNCHES) {
      line.send({ type: "launch" });
      launchedAt = now;
    }
    line.send({
      type: "controls",
      number,
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: 0.9,
      airbrake: 0,
      isFiring: false,
      isLimiterOff: false,
      switches: 0,
    });
  }
  line.close();

  return kept[0]!;
};

const flown = flyAtDrones(30);

const createStudio = () => {
  const film = new FlightReplay(createRules());
  const studio = new ClipStudio(film);

  film.open(flown.file, {
    side: "one",
    opponent: "Drone",
    players: [],
    paints: [],
  });
  useFlightReplay.setState({ isPlaying: false });

  /** Draws as the page does, until the clip is made or so many frames are. */
  const draw = async (frames = 1000): Promise<void> => {
    for (let i = 0; i < frames; i += 1) {
      if (useClip.getState().stage !== "filming") return;

      film.advance(studio.stepOf(FRAME));
      studio.take(CANVAS);
      // What the recorder promised is only settled in between
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }
  };

  return { film, studio, draw };
};

beforeEach(() => {
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("innerHeight", 900);
  useClipStyle.setState(LIKED);
  written.titles = [];
  written.isFull = false;
  written.isBroken = false;
  written.isCancelled = false;
  useClip.setState(NO_CLIP);
});

afterEach(() => useFlightReplay.setState({ flight: null, isPlaying: false }));

describe("what a clip shows", () => {
  const KILLS = [20, 60];

  it("is the last kill of a replay that was not taken anywhere", () => {
    expect(planClip(4, 60, KILLS).killSeconds).toBe(60);
    expect(planClip(60, 60, KILLS).killSeconds).toBe(60);
  });

  it("is the kill near to where the replay is", () => {
    expect(planClip(14, 60, KILLS).killSeconds).toBe(20);
  });

  it("is the moment itself where no kill is near", () => {
    expect(planClip(40, 60, KILLS)).toEqual({
      fromSeconds: 35,
      untilSeconds: 45,
      killSeconds: null,
    });
  });

  it.each([0, 2, 28, 30])("stays within the flight at %d seconds", (now) => {
    const { fromSeconds, untilSeconds } = planClip(now, 30, []);

    expect(fromSeconds).toBeGreaterThanOrEqual(0);
    expect(untilSeconds).toBeLessThanOrEqual(30);
    expect(untilSeconds - fromSeconds).toBeCloseTo(10);
  });

  it("is the part that the visitor marked, as far as a clip can be", () => {
    const marked = { fromSeconds: 20, untilSeconds: 32 };

    expect(planSection(marked, [10, 30])).toEqual({
      ...marked,
      killSeconds: 30,
    });
    expect(planSection({ fromSeconds: 20, untilSeconds: 500 }, [300])).toEqual({
      fromSeconds: 20,
      untilSeconds: 20 + LONGEST_CLIP_SECONDS,
      killSeconds: null,
    });
  });

  it("is slower only round a kill", () => {
    expect(paceAt(57, KILLS, "kills")).toBe(1);
    expect(paceAt(60, KILLS, "kills")).toBeLessThan(1);
    expect(paceAt(62, KILLS, "kills")).toBe(1);
    expect(paceAt(60, KILLS, "none")).toBe(1);
    expect(paceAt(40, KILLS, "all")).toBeLessThan(1);
  });
});

describe("the picture of a clip", () => {
  it("is upright on a phone that is", () => {
    expect(clipSizeFor(shapeFor({ width: 390, height: 844 }), false)).toEqual({
      width: 720,
      height: 1280,
    });
    expect(clipSizeFor(shapeFor({ width: 1440, height: 900 }), true)).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  it("fills the clip and keeps its shape", () => {
    const window = { width: 1440, height: 900 };
    const ratio = pixelRatioFor(window, SIZE);
    const picture = {
      width: window.width * ratio,
      height: window.height * ratio,
    };
    const { width, height, left, top } = fitFrame(picture, SIZE);

    expect(width).toBeGreaterThanOrEqual(SIZE.width - 1e-6);
    expect(width / height).toBeCloseTo(SIZE.width / SIZE.height);
    expect(left * 2 + width).toBeCloseTo(picture.width);
    expect(top * 2 + height).toBeCloseTo(picture.height);
  });
});

describe("the studio", () => {
  it("films a kill from its missile, and says so once it is one", async () => {
    const { film, studio, draw } = createStudio();

    expect(film.kills.length).toBeGreaterThan(0);
    studio.open();
    await studio.film(SIZE);
    await draw(60);
    expect(useFlightReplay.getState().followed).toBe("missile");
    await draw();

    const { stage, file } = useClip.getState();

    expect(stage).toBe("ready");
    expect(file).toMatchObject({
      name: "dogfight-drone.mp4",
      type: "video/mp4",
    });
    expect(written.titles[0]).toBe("Against Drone");
    expect(written.titles.at(-1)).toBe("");
    expect(written.titles).toContain("Drone shot down");
    // Longer than what it shows, as part of it is slow
    expect(written.titles.length * FRAME).toBeGreaterThan(9);
    expect(written.titles.length * FRAME).toBeLessThan(13);
  });

  it("waits with the flight while the recorder has no room", async () => {
    const { film, studio, draw } = createStudio();

    written.isFull = true;
    studio.open();
    await studio.film(SIZE);
    await draw(200);

    const { seconds } = film;

    await draw(20);
    expect(written.titles).toHaveLength(1);
    expect(film.seconds).toBe(seconds);
  });

  it("gives the replay back as it was", async () => {
    const { film, studio, draw } = createStudio();

    film.seek(3);
    film.setSpeed(2);
    film.film("cinematic");
    studio.open();
    await studio.film(SIZE);
    await draw();
    studio.close();

    expect(useClip.getState()).toEqual(NO_CLIP);
    expect(useFlightReplay.getState()).toMatchObject({
      speed: 2,
      shot: "cinematic",
      followed: "own",
      isPlaying: false,
      seconds: 3,
    });
    expect(film.pace).toBeNull();
    expect(film.frame).toBeNull();
  });
});

describe("a clip of the studio", () => {
  it("leaves a camera to the visitor who has set it up", async () => {
    const { film, studio } = createStudio();

    film.film("orbit");
    studio.open();
    await studio.film(SIZE);

    expect(useFlightReplay.getState()).toMatchObject({
      shot: "orbit",
      followed: "own",
    });
  });

  it("stops when a fight closes the replay", async () => {
    const { film, studio, draw } = createStudio();

    studio.open();
    await studio.film(SIZE);
    await draw(80);
    film.close();

    expect(useClip.getState()).toEqual(NO_CLIP);
    expect(written.isCancelled).toBe(true);
    expect(studio.stepOf(FRAME)).toBe(FRAME);
  });

  it("closes a replay that was only opened for the clip", async () => {
    const { film, studio, draw } = createStudio();

    studio.open(true);
    await studio.film(SIZE);
    await draw();
    studio.close();

    expect(film.isOpen).toBe(false);
  });

  it("says when no video can be written", async () => {
    const { studio } = createStudio();

    written.isBroken = true;
    studio.open();
    await studio.film(SIZE);

    expect(useClip.getState().stage).toBe("failed");
  });
});

describe("a clip that is edited", () => {
  const seen = () => {
    const { shot, followed } = useFlightReplay.getState();

    return { shot, followed };
  };

  it("is shown over and over until it is made", () => {
    const { film, studio } = createStudio();

    studio.open();

    const { fromSeconds, untilSeconds } = useClip.getState().edit!;

    for (let i = 0; i < 15 / FRAME; i += 1) {
      film.advance(studio.stepOf(FRAME));
      expect(film.seconds).toBeGreaterThanOrEqual(fromSeconds);
      expect(film.seconds).toBeLessThanOrEqual(untilSeconds);
    }
    expect(useFlightReplay.getState().isPlaying).toBe(true);
  });

  it("has the length and the views that were chosen, and no words", async () => {
    const { film, studio, draw } = createStudio();

    film.seek(8);
    studio.open();
    useClipStyle.setState({ hasTitle: false, hasKills: false, motion: "none" });

    const { edit } = useClip.getState();
    const view = { jet: "own", missile: null, pose: null } as const;

    studio.change({
      ...edit!,
      fromSeconds: 6,
      untilSeconds: 9,
      cuts: [
        { ...view, shot: "tail", seconds: 0 },
        { ...view, shot: "above", seconds: 7.5 },
      ],
    });
    await studio.film(SIZE);
    // With what is flown before the first picture
    await draw(75);
    expect(seen()).toEqual({ shot: "tail", followed: "own" });
    await draw(30);
    expect(seen()).toEqual({ shot: "above", followed: "own" });
    await draw();

    expect(useClip.getState().stage).toBe("ready");
    expect(new Set(written.titles)).toEqual(new Set([""]));
    expect(written.titles.length * FRAME).toBeCloseTo(3, 0);
  });
});

describe("a clip that is changed", () => {
  it("can be changed after it was made, from where it was", async () => {
    const { studio, draw } = createStudio();

    studio.open();

    const edit = { ...useClip.getState().edit!, title: "Look at this" };

    studio.change(edit);
    await studio.film(SIZE);
    await draw();
    expect(written.titles[0]).toBe("Look at this");
    studio.reopen();

    expect(useClip.getState()).toMatchObject({ stage: "editing", edit });
  });

  it("goes to another kill, and stays as long as it was", () => {
    const { film, studio } = createStudio();

    studio.open();

    const [first] = film.kills;
    const before = useClip.getState().edit!;

    expect(film.kills.length).toBeGreaterThan(1);
    studio.choose(first!);

    const { fromSeconds, untilSeconds, cuts } = useClip.getState().edit!;

    expect(fromSeconds).toBeLessThan(first!);
    expect(untilSeconds).toBeGreaterThan(first!);
    expect(untilSeconds).toBeLessThan(before.untilSeconds);
    expect(cuts[0]!.missile).not.toBeNull();
  });
});

describe("the sound of a clip", () => {
  it("has a frame for each picture, and the blast of a kill", () => {
    const { film } = createStudio();
    const sound = new ClipSound(film);

    sound.follow();
    sound.tell({ type: "targetDowned" }, 2, () => "foe");

    expect(sound.frames).toHaveLength(1);
    expect(sound.cues).toContainEqual({ name: "boom", at: 2, share: 1 });
  });

  it("has the boom of a jet that goes by faster than sound", () => {
    const sound = new ClipSound(createStudio().film);

    sound.boom(1, { from: new Vector3(0, 100, 0), pascals: 4000 });
    sound.boom(3, { from: new Vector3(0, 9000, 0), pascals: 40 });

    const [near, far] = sound.cues;

    expect(near).toEqual({ name: "sonicBoom", at: 1, share: 1 });
    expect(far!.share).toBeGreaterThan(0.1);
    expect(far!.share).toBeLessThan(0.5);
  });
});
