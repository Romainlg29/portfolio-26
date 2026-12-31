import { Vector3 } from "three";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClipSound } from "@/dogfight/clips/ClipSound";
import { ClipStudio } from "@/dogfight/clips/ClipStudio";
import { type ClipEdit, lengthOf } from "@/dogfight/clips/clipEdit";
import { TITLE_ID, withText } from "@/dogfight/clips/clipTexts";
import type { Written } from "@/dogfight/clips/ClipRecorder";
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
const CANVAS = {} as HTMLCanvasElement;

// The page tells it, and there is none
vi.mock("@/quality", () => ({ readQuality: () => ({ tier: "medium" }) }));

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
        add: (_picture: unknown, _part: unknown, { texts }: Written) => {
          written.titles.push(texts.at(-1)?.text.words ?? "");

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

const createStudio = (isLit?: () => boolean) => {
  const film = new FlightReplay(createRules());
  const studio = new ClipStudio(film, isLit);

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

describe("the studio", () => {
  it("films a kill from its missile, and says so once it is one", async () => {
    const { film, studio, draw } = createStudio();

    expect(film.kills.length).toBeGreaterThan(0);
    studio.open();
    await studio.film();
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
    await studio.film();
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
    await studio.film();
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
    await studio.film();

    expect(useFlightReplay.getState()).toMatchObject({
      shot: "orbit",
      followed: "own",
    });
  });

  it("stops when a fight closes the replay", async () => {
    const { film, studio, draw } = createStudio();

    studio.open();
    await studio.film();
    await draw(80);
    film.close();

    expect(useClip.getState()).toEqual(NO_CLIP);
    expect(written.isCancelled).toBe(true);
    expect(studio.stepOf(FRAME)).toBe(FRAME);
  });

  it("closes a replay that was only opened for the clip", async () => {
    const { film, studio, draw } = createStudio();

    studio.open(true);
    await studio.film();
    await draw();
    studio.close();

    expect(film.isOpen).toBe(false);
  });

  it("says when no video can be written", async () => {
    const { studio } = createStudio();

    written.isBroken = true;
    studio.open();
    await studio.film();

    expect(useClip.getState().stage).toBe("failed");
  });
});

/** What the replay is seen from just now. */
const seen = () => {
  const { shot, followed } = useFlightReplay.getState();

  return { shot, followed };
};

/** A clip of the first drone's end, by two cameras. */
const cutInTwo = (studio: ClipStudio): ClipEdit => {
  const edit = useClip.getState().edit!;
  const view = { jet: "own", missile: null, pose: null, speed: 1 } as const;
  const next: ClipEdit = {
    ...edit,
    parts: [
      { ...view, id: 1, shot: "tail", fromSeconds: 6, untilSeconds: 7.5 },
      { ...view, id: 2, shot: "above", fromSeconds: 3, untilSeconds: 4.5 },
    ],
    texts: [],
  };

  studio.change(next);

  return next;
};

describe("a clip that is edited", () => {
  it("is shown over and over, one part after the other", () => {
    const { film, studio } = createStudio();

    studio.open();
    cutInTwo(studio);
    studio.preview.goTo(0);

    const places: number[] = [];

    for (let i = 0; i < 7 / FRAME; i += 1) {
      const { place } = useClip.getState();

      if (places.at(-1) !== place) places.push(place);
      film.advance(studio.stepOf(FRAME));
      expect(studio.preview.elapsed).toBeLessThanOrEqual(3 + 1e-6);
    }
    expect(places).toEqual([0, 1, 0, 1, 0]);
    expect(useFlightReplay.getState().isPlaying).toBe(true);
  });

  it("stays in one part while that is worked on", () => {
    const { film, studio } = createStudio();

    studio.open();
    cutInTwo(studio);
    studio.preview.goTo(2);
    studio.preview.isLooping = true;
    for (let i = 0; i < 4 / FRAME; i += 1) {
      film.advance(studio.stepOf(FRAME));
    }

    expect(useClip.getState().place).toBe(1);
  });

  it("has small pictures only of a world in full light", () => {
    const light = { isOn: false };
    const { film, studio } = createStudio(() => light.isOn);
    const keep = vi
      .spyOn(studio.preview.thumbs, "keep")
      .mockImplementation(() => {});

    vi.stubGlobal("innerWidth", 1280);
    studio.open();
    film.frame = { left: 0, top: 0, width: 1280, height: 720 };
    for (let i = 0; i < 30; i += 1) studio.take(CANVAS);
    expect(keep).not.toHaveBeenCalled();

    light.isOn = true;
    for (let i = 0; i < 3; i += 1) studio.take(CANVAS);
    expect(keep).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("is made of its parts in their order, and has no words", async () => {
    const { studio, draw } = createStudio();

    studio.open();
    cutInTwo(studio);
    await studio.film();
    // With what is flown before the first picture
    await draw(60);
    expect(seen()).toEqual({ shot: "tail", followed: "own" });
    await draw(80);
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

    const edit = withText(useClip.getState().edit!, TITLE_ID, {
      words: "Look at this",
    });

    studio.change(edit);
    await studio.film();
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

    const after = useClip.getState().edit!;
    const [part] = after.parts;

    expect(part!.fromSeconds).toBeLessThan(first!);
    expect(part!.untilSeconds).toBeGreaterThan(first!);
    expect(part!.missile).not.toBeNull();
    expect(lengthOf(after)).toBeCloseTo(lengthOf(before), 1);
  });

  it("takes changes back one by one, and a whole drag at once", () => {
    const { studio } = createStudio();

    studio.open();

    const first = useClip.getState().edit!;
    const two = cutInTwo(studio);

    for (const words of ["a", "ab", "abc"]) {
      studio.change({ ...two, kills: [words.length] }, "drag");
    }
    studio.settle();
    studio.undo();
    expect(useClip.getState().edit).toBe(two);
    studio.undo();
    expect(useClip.getState().edit).toBe(first);
    studio.undo();
    expect(useClip.getState().edit).toBe(first);
    studio.redo();
    studio.redo();
    expect(useClip.getState().edit!.kills).toEqual([3]);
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
