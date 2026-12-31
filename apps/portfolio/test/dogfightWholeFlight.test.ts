import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Vector3 } from "three";
import type { FlownFlight } from "@/dogfight/flights/flight";
import { readHeader } from "@/dogfight/flights/readHeader";
import { Rules } from "@/dogfight/flight/Rules";
import { type ServerMessage, trainingReport } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { FlightReplay } from "@/dogfight/replay/FlightReplay";
import { useFlightReplay } from "@/dogfight/replay/useFlightReplay";

const FLIGHT = new URL("../src/dogfight/flight/", import.meta.url);
const module = new WebAssembly.Module(
  readFileSync(new URL("rules.wasm", FLIGHT)),
);
const STEPS_A_SECOND = 60;
const FRAME = 1 / STEPS_A_SECOND;
const NEAR_METERS = 0.1;
const LOADOUT = { assignment: {}, arePylonsFitted: false };

const createRules = () => new Rules(new WebAssembly.Instance(module));

type Views = Extract<ServerMessage, { type: "view" }>[];

/** Trains against the best bot, and flies on in a slight turn. */
const createFlight = () => {
  const kept: FlownFlight[] = [];
  const views: Views = [];
  const rules = createRules();
  const line = new TrainingLine(
    rules,
    {
      onMessage: (message) => {
        if (message.type === "view") views.push(message);
      },
    },
    (flight) => kept.push(flight),
  );
  let number = 0;
  const fly = (seconds: number): void => {
    for (let step = 0; step < seconds * STEPS_A_SECOND; step += 1) {
      number += 1;
      line.send({
        type: "controls",
        number,
        pitch: 0.1,
        roll: number % 240 < 20 ? 0.3 : 0,
        yaw: 0,
        throttle: 0.8,
        airbrake: 0,
        isFiring: false,
        isLimiterOff: false,
        switches: 0,
      });
    }
  };
  const train = (): void => {
    line.send({ type: "train", skill: "ace", loadout: LOADOUT });
    line.send({ type: "ready" });
  };

  return { kept, views, rules, line, fly, train };
};

const whole = createFlight();

whole.train();
whole.fly(120);

const [flown] = whole.kept as [FlownFlight];
const live = whole.views.filter(({ phase }) => phase === "live");

/** The step of the first frame, which comes just after the first live view. */
const startStep = (() => {
  const rules = createRules();

  rules.openRecording(flown.file);

  return trainingReport.parse(rules.showFrame(0, "one")).view.step;
})();

/** Where a jet was at a moment of the flight. Unlike a replay, the pilot does not always see the foe. */
const flownAt = (
  seconds: number,
  who: "you" | "foe" = "you",
): Vector3 | null => {
  const step = startStep + seconds * STEPS_A_SECOND;
  const index = whole.views.findIndex((view) => view.step >= step);
  const after = whole.views[index]!;
  const before = whole.views[index - 1] ?? after;
  const from = before[who];
  const next = after[who];
  const share = (step - before.step) / Math.max(after.step - before.step, 1);

  if (!from || !next) return null;

  return new Vector3()
    .fromArray(from.position)
    .lerp(new Vector3().fromArray(next.position), share);
};

/** All but the last, which the end is told in. */
const everySecond = Array.from(
  { length: Math.floor(flown.seconds) },
  (_none, second) => second,
);

const open = (file = flown.file) => {
  const listener = {
    onCut: vi.fn(),
    onEvent: vi.fn(),
    onFall: vi.fn(),
    onTurn: vi.fn(),
  };
  const replay = new FlightReplay(createRules());

  replay.listen(listener);

  return {
    listener,
    replay,
    isOpen: replay.open(file, {
      side: "one",
      opponent: "Ace",
      players: [],
      paints: [],
    }),
  };
};

const play = (replay: FlightReplay, seconds: number): void => {
  for (let now = 0; now < seconds; now += FRAME) replay.advance(FRAME);
};

describe("a training flight", () => {
  it("is handed over once with how it went", () => {
    expect(whole.kept).toHaveLength(1);
    expect(flown).toMatchObject({ opponent: "Ace", score: "lost" });
    expect(startStep - live[0]!.step).toBeLessThanOrEqual(1);
    expect(flown.ending).not.toBeNull();
    expect(flown.seconds).toBeGreaterThan(5);
    expect(readHeader(flown.file)).not.toBeNull();
  });

  it("is kept when the next one takes its place, or it is closed", () => {
    const { kept, line, fly, train } = createFlight();

    train();
    fly(12);
    train();
    fly(12);
    line.close();
    line.close();

    expect(kept).toHaveLength(2);
    expect(new Set(kept.map(({ id }) => id)).size).toBe(2);
    expect(kept[0]).toMatchObject({ score: null, ending: null });
  });

  it("is the same one when the page is left, and come back to", () => {
    const { kept, line, fly, train } = createFlight();

    train();
    fly(12);
    line.save();
    fly(2);
    line.close();

    expect(kept.map(({ id }) => id)).toEqual([kept[0]!.id, kept[0]!.id]);
    expect(kept[1]!.seconds).toBeGreaterThan(kept[0]!.seconds);
  });

  it("is not kept when it was hardly flown", () => {
    const { kept, line, fly, train } = createFlight();

    train();
    fly(6);
    line.close();

    expect(kept).toEqual([]);
  });

  it("goes on when its recording fails", () => {
    const { views, kept, line, rules, fly, train } = createFlight();

    vi.spyOn(rules, "record").mockImplementation(() => {
      throw new Error("No memory");
    });
    train();
    fly(12);
    line.save();
    fly(1);

    expect(kept).toEqual([]);
    expect(views.at(-1)!.phase).toBe("live");
  });
});

describe("the replay of a whole flight", () => {
  beforeEach(() => useFlightReplay.setState({ flight: null }));
  afterEach(() => vi.restoreAllMocks());

  it("shows both jets where they were flown", () => {
    const { replay, isOpen } = open();

    expect(isOpen).toBe(true);
    let timesFoeWasSeen = 0;

    for (const seconds of [...everySecond, 7.03, 3.51, 2]) {
      const foe = flownAt(seconds, "foe");

      replay.seek(seconds);
      expect(
        replay.own.position.distanceTo(flownAt(seconds)!),
        `own at ${seconds} s`,
      ).toBeLessThan(NEAR_METERS);
      expect(replay.foe.isSeen).toBe(true);
      if (!foe) continue;

      timesFoeWasSeen += 1;
      expect(
        replay.foe.position.distanceTo(foe),
        `foe at ${seconds} s`,
      ).toBeLessThan(NEAR_METERS);
    }
    expect(timesFoeWasSeen).toBeGreaterThan(5);
  });

  it("goes smoothly between the recorded frames", () => {
    const { replay } = open();
    const last = replay.own.position.clone();

    for (let i = 0; i < 5 * STEPS_A_SECOND; i += 1) {
      const speed = replay.own.velocity.length();

      last.copy(replay.own.position);
      replay.advance(FRAME);
      expect(replay.own.position.distanceTo(last) / FRAME / speed).toBeCloseTo(
        1,
        1,
      );
    }
    expect(replay.own.position.distanceTo(flownAt(5)!)).toBeLessThan(0.5);
  });
});

describe("the controls of a replay", () => {
  beforeEach(() => useFlightReplay.setState({ flight: null }));

  it("tells events only when they are come by, and cuts on a jump", () => {
    const { replay, listener } = open();

    replay.seek(flown.seconds - 1);
    replay.seek(1);
    expect(listener.onEvent).not.toHaveBeenCalled();
    expect(listener.onCut).toHaveBeenCalledTimes(3);
    replay.setSpeed(4);
    play(replay, flown.seconds);
    expect(listener.onEvent).toHaveBeenCalled();
    expect(listener.onCut).toHaveBeenCalledTimes(3);
  });

  it("ends with the fall, waits there, and begins again", () => {
    const { replay, listener } = open();

    replay.seek(flown.seconds - 1);
    play(replay, 10);

    const { isPlaying, seconds, flight } = useFlightReplay.getState();

    expect(isPlaying).toBe(false);
    expect(seconds).toBeCloseTo(flight!.endSeconds);
    expect(listener.onFall).toHaveBeenCalledTimes(1);
    expect(replay.advance(FRAME)).toBe(0);
    replay.togglePlay();
    expect(replay.own.isSeen).toBe(true);
    expect(replay.own.position.distanceTo(flownAt(0)!)).toBeLessThan(
      NEAR_METERS,
    );
  });

  it("goes by at the speed that was chosen, and waits", () => {
    const { replay } = open();

    replay.setSpeed(2);
    expect(replay.advance(FRAME)).toBeCloseTo(2 * FRAME);
    replay.togglePlay();
    expect(replay.advance(FRAME)).toBe(0);
  });
});

describe("the missiles of a replay", () => {
  beforeEach(() => useFlightReplay.setState({ flight: null }));

  const launches = readHeader(flown.file)!.events.filter(
    ([, { type }]) => type === "launched",
  );

  it("are gone to at their launch, one after the other", () => {
    const { replay } = open();
    const seen: number[] = [];

    expect(launches.length).toBeGreaterThan(0);
    for (const [step, { missile }] of launches) {
      replay.seek((step - startStep) / STEPS_A_SECOND - 0.1);
      // One that is in the air already comes first
      while (replay.trackedMissile !== missile) replay.followNextMissile();
      seen.push(replay.trackedMissile);
      expect(replay.missiles.has(missile!)).toBe(true);
      expect(replay.isHeld).toBe(false);
      expect(replay.subject.position).toEqual(
        replay.missiles.get(missile!)!.follower.position,
      );
    }
    expect(seen).toEqual(launches.map(([, { missile }]) => missile));
  });

  it("are all told of while they fly", () => {
    const { replay } = open();
    const flying = (): readonly number[] =>
      [...replay.missiles.keys()].toSorted((one, other) => one - other);
    const most = { told: 0 };

    for (const second of everySecond) {
      replay.seek(second);
      expect(useFlightReplay.getState().airborne).toEqual(flying());
      play(replay, 0.5);
      expect(useFlightReplay.getState().airborne).toEqual(flying());
      most.told = Math.max(most.told, flying().length);
    }
    expect(most.told).toBeGreaterThan(0);
  });

  it("give the camera back to the jet that was followed", () => {
    const { replay } = open();

    replay.follow("foe");
    replay.followNextMissile();
    expect(useFlightReplay.getState().followed).toBe("missile");
    replay.seek(0);
    expect(useFlightReplay.getState()).toMatchObject({
      followed: "foe",
      missile: null,
    });
    expect(replay.subject).toBe(replay.foe);
  });

  it("are looked at past their end, unless the flight ends with them", () => {
    const { replay } = open();

    replay.followNextMissile();

    const id = replay.trackedMissile!;

    while (replay.missiles.has(id)) replay.advance(FRAME);
    expect(replay.isHeld).toBe(true);
    expect(replay.trackedMissile).toBe(id);
    play(replay, 4);

    const { followed, seconds, flight } = useFlightReplay.getState();

    expect(followed).toBe(seconds < flight!.endSeconds ? "own" : "missile");
  });
});

describe("a missile that hits in a replay", () => {
  it("leaves the camera with the jet that it hit", () => {
    const { replay } = open();
    const hit = readHeader(flown.file)!.events.findLast(
      ([, { type }]) => type === "hit",
    )!;

    replay.seek((hit[0] - startStep) / STEPS_A_SECOND - 0.5);
    replay.followNextMissile();
    play(replay, 2);

    expect(replay.isHeld).toBe(true);
    expect(replay.subject.position).toEqual(replay.own.position);
  });

  it("gives way to the jet that falls when another one hit it", () => {
    const { replay } = open();

    replay.seek(flown.seconds - 0.5);
    replay.followMissile(999);
    // Longer than the flight still takes: it is slower round a loss
    play(replay, 2);

    expect(useFlightReplay.getState().followed).toBe("own");
  });
});

describe("a recording that is opened", () => {
  beforeEach(() => useFlightReplay.setState({ flight: null }));

  it("shows no more missiles than there are at a moment", () => {
    const { replay } = open();

    for (let seconds = flown.seconds; seconds >= 0; seconds -= 1) {
      const view = live.findLast(
        ({ step }) => step <= startStep + seconds * STEPS_A_SECOND,
      )!;

      replay.seek(seconds);
      expect(
        Math.abs(replay.missiles.size - view.missiles.length),
      ).toBeLessThanOrEqual(1);
    }
    expect(replay.missiles.size).toBe(0);
  });

  it("does not disturb a fight that the same rules have on", () => {
    const { rules, fly, train, views } = createFlight();
    const other = createFlight();
    const replay = new FlightReplay(rules);
    // Both in the same wind
    const seed = vi.spyOn(Math, "random").mockReturnValue(0.4);

    train();
    other.train();
    seed.mockRestore();
    fly(5);
    other.fly(5);
    replay.open(flown.file, {
      side: "one",
      opponent: "Ace",
      players: [],
      paints: [],
    });
    replay.seek(3);
    fly(5);
    other.fly(5);

    expect(views.at(-1)).toEqual({
      ...other.views.at(-1),
      fight: views.at(-1)!.fight,
    });
  });

  it("refuses what is no recording, or only a part of one", () => {
    const garbage = new Uint8Array(4000).fill(7);

    expect(open(garbage).isOpen).toBe(false);
    expect(open(new Uint8Array()).isOpen).toBe(false);
    expect(open(flown.file.slice(0, 40)).isOpen).toBe(false);
    expect(useFlightReplay.getState().flight).toBeNull();
  });
});
