import { readFileSync } from "node:fs";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FlownFlight } from "@/dogfight/flights/flight";
import { Rules } from "@/dogfight/flight/Rules";
import {
  goToMoment,
  markSection,
  nextSpeed,
  toggleSection,
} from "@/dogfight/menu/film/moments";
import { graphOf } from "@/dogfight/menu/film/graphOf";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { FlightReplay } from "@/dogfight/replay/FlightReplay";
import { PLACES_A_SECOND } from "@/dogfight/replay/FlightTracks";
import { ReplayCamera } from "@/dogfight/replay/ReplayCamera";
import {
  type Angle,
  ANGLES,
  useFlightReplay,
} from "@/dogfight/replay/useFlightReplay";

const FRAME = 1 / 60;
const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const createRules = () => new Rules(new WebAssembly.Instance(module));

/** Flies on against the best bot, until that wins. */
const flyOnce = (): FlownFlight => {
  const kept: FlownFlight[] = [];
  const line = new TrainingLine(
    createRules(),
    { onMessage: () => {} },
    (flight) => kept.push(flight),
  );

  line.send({
    type: "train",
    skill: "ace",
    loadout: { assignment: {}, arePylonsFitted: false },
  });
  line.send({ type: "ready" });
  for (let number = 1; number < 120 / FRAME && kept.length === 0; number += 1) {
    line.send({
      type: "controls",
      number,
      pitch: 0.1,
      roll: 0,
      yaw: 0,
      throttle: 0.8,
      airbrake: 0,
      isFiring: false,
      isLimiterOff: false,
      switches: 0,
    });
  }
  line.close();

  return kept[0]!;
};

let flown: FlownFlight;

beforeAll(() => {
  flown = flyOnce();
});

const open = () => {
  const film = new FlightReplay(createRules());
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 4e5);
  const watcher = new ReplayCamera(film.groundHeight);

  film.hand = watcher;
  film.open(flown.file, {
    side: "one",
    opponent: "Ace",
    players: [],
    paints: [],
  });

  /** One frame of it, as the theatre has them. */
  const go = (seconds = FRAME): number => {
    const passed = film.advance(seconds);

    watcher.place(camera, film, passed, seconds);

    return passed;
  };
  /** Where a jet is in the picture, from -1 to 1 each way. */
  const placeOf = (position: Vector3): Vector3 =>
    position.clone().sub(film.own.position).project(camera);

  return { film, camera, watcher, go, placeOf };
};

beforeEach(() => useFlightReplay.setState({ flight: null }));

describe("going about in a replay", () => {
  it("steps by one frame while it waits, there and back", () => {
    const { film, go } = open();

    film.seek(3);
    film.step(1);
    expect(go()).toBeCloseTo(1 / 15);
    expect(go()).toBe(0);
    film.step(-1);
    expect(film.seconds).toBeCloseTo(3);
    expect(useFlightReplay.getState().isPlaying).toBe(false);
  });

  it("shows a part of it over and over", () => {
    const { film, go } = open();

    film.seek(3);
    markSection(film, "fromSeconds", 2);
    markSection(film, "untilSeconds", 4);
    for (let i = 0; i < 90; i += 1) go();

    expect(film.seconds).toBeLessThan(3);
    expect(film.seconds).toBeGreaterThanOrEqual(2);
  });

  it("never has the ends of that part pass each other", () => {
    const { film } = open();

    film.seek(5);
    toggleSection(film);
    markSection(film, "fromSeconds", 100);

    const { fromSeconds, untilSeconds } = useFlightReplay.getState().section!;

    expect(fromSeconds).toBeLessThan(untilSeconds);
    toggleSection(film);
    expect(useFlightReplay.getState().section).toBeNull();
  });

  it("goes from one event to the next, and back to the start", () => {
    const { film } = open();

    goToMoment(film, 1);
    expect(film.seconds).toBeGreaterThan(0);
    for (let i = 0; i < 50; i += 1) goToMoment(film, -1);
    expect(film.seconds).toBe(0);
  });

  it("goes through every speed by one key, the slow ones first", () => {
    const { film } = open();
    const speeds = Array.from({ length: 7 }, () => {
      nextSpeed(film);

      return useFlightReplay.getState().speed;
    });

    expect(speeds).toEqual([0.5, 0.25, 0.1, 2, 4, 8, 1]);
  });
});

describe("the cameras of a replay", () => {
  const settle = (angle: Angle) => {
    const opened = open();

    opened.film.seek(6);
    opened.watcher.cut();
    opened.go();
    opened.film.film(angle);
    for (let i = 0; i < 5; i += 1) opened.go();

    return opened;
  };

  it.each(ANGLES)("stay where they are something: %s", (angle) => {
    const { camera } = settle(angle);

    expect(
      camera.position.toArray().every((value) => Number.isFinite(value)),
    ).toBe(true);
    expect(camera.quaternion.length()).toBeCloseTo(1);
  });

  it("has a jet that comes by in the middle", () => {
    const { film, placeOf } = settle("flyby");
    const { x, y } = placeOf(film.own.position);

    expect(Math.hypot(x, y)).toBeLessThan(0.01);
  });

  it("has every jet in the picture from above", () => {
    const { film, placeOf } = settle("above");

    for (const { position } of [film.own, film.foe]) {
      const { x, y } = placeOf(position);

      expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(1);
    }
  });

  it("rolls with the jet that it is on, and a hand turns its head", () => {
    const { film, camera, go } = settle("nose");

    expect(camera.quaternion.angleTo(film.own.attitude)).toBeLessThan(0.1);
    film.turn(100, 0);
    for (let i = 0; i < 60; i += 1) go();
    expect(camera.quaternion.angleTo(film.own.attitude)).toBeCloseTo(0.4, 1);
    expect(useFlightReplay.getState().angle).toBe("nose");
  });

  it("stands in the air where it was flown to", () => {
    const { film, camera, watcher, go } = settle("free");
    const placeNow = () => camera.position.clone().add(film.own.position);
    const before = placeNow();

    for (let i = 0; i < 30; i += 1) go();
    expect(placeNow().distanceTo(before)).toBeLessThan(0.01);

    watcher.flown.fly(0, 1, 0, false);
    for (let i = 0; i < 60; i += 1) go();
    expect(placeNow().distanceTo(before)).toBeGreaterThan(50);
  });

  it("are the director's until a hand takes one", () => {
    const { film } = open();

    film.film("auto");
    expect(useFlightReplay.getState().shot).toBe("auto");
    film.follow("foe");
    expect(useFlightReplay.getState()).toMatchObject({ followed: "foe" });
    expect(useFlightReplay.getState().shot).not.toBe("auto");
  });
});

describe("the ways that all flew", () => {
  const survey = () => {
    const { film } = open();

    while (!film.tracks.isWhole) film.tracks.readOn(50);

    return film;
  };

  it("are where the replay has the jets", () => {
    const film = survey();
    const place = new Vector3();

    for (const seconds of [0, 4, 7]) {
      film.seek(seconds);
      film.tracks.jets.get("foe")!.write(place, seconds * PLACES_A_SECOND);
      expect(place.distanceTo(film.foe.position)).toBeLessThan(5);
    }
  });

  it("make a graph from the least to the most", () => {
    const film = survey();
    const { jets } = useFlightReplay.getState().flight!;
    const { endSeconds } = film;
    const draw = (graph: "speed" | "distance") =>
      graphOf(film.tracks, jets, { graph, endSeconds });

    expect(draw("speed")).toHaveLength(2);
    expect(draw("distance")).toHaveLength(1);
    expect(draw("distance")[0]!.path).toMatch(/^M0\.0000 \d/);
    expect(
      draw("speed")
        .map(({ path }) => path)
        .join(""),
    ).not.toContain("NaN");
  });
});

describe("the light of a replay", () => {
  it("can be another than it was flown in", () => {
    const { film } = open();

    expect(film.sky).toBe("day");
    useFlightReplay.setState({ sky: "nightStorm" });
    expect(film.sky).toBe("nightStorm");
  });
});
