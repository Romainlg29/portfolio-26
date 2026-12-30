import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dogfight } from "@/dogfight/combat/Dogfight";
import { battleOf, useDogfight } from "@/dogfight/combat/useDogfight";
import { Rules } from "@/dogfight/flight/Rules";
import { readMessage, type ServerMessage } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { createEmptyAirfields } from "./noAirfields";

const MAP_METERS = 120_000;
const LOADOUT = { assignment: {}, arePylonsFitted: false };

/** The rules as the page calls them, with nothing behind. */
const createExports = () => ({
  ...createEmptyAirfields(),
  numbers: () => 0,
  shot: () => 0,
  air: () => 0,
  map_meters: () => MAP_METERS,
  train: vi.fn<(...told: number[]) => void>(),
  practise: vi.fn<(...told: number[]) => void>(),
  release_chaff: vi.fn<() => void>(),
  switch_radar: vi.fn<() => void>(),
});

const createRules = () => {
  const exports = createExports();

  return { exports, rules: new Rules({ exports }) };
};

const createTraining = () => {
  const { exports, rules } = createRules();
  const messages: ServerMessage[] = [];
  const line = new TrainingLine(rules, {
    onMessage: (message) => messages.push(message),
  });

  return { exports, messages, line };
};

describe("training in the page", () => {
  it.each([
    { asked: "bvr", battle: "bvr", number: 1 },
    { asked: "guns", battle: "guns", number: 2 },
    { asked: "dogfight", battle: "dogfight", number: 0 },
    { asked: undefined, battle: "dogfight", number: 0 },
  ] as const)(
    "is the battle that was asked for: $asked",
    ({ asked, battle, number }) => {
      const { exports, messages, line } = createTraining();

      line.send({
        type: "train",
        skill: "ace",
        ...(asked && { battle: asked }),
        loadout: LOADOUT,
      });

      expect(exports.train.mock.calls[0]![3]).toBe(number);
      expect(messages[0]).toMatchObject({
        type: "matched",
        battle,
        arenaMeters: MAP_METERS,
      });
    },
  );

  it("lets chaff go and switches the radar, once a fight is on", () => {
    const { exports, line } = createTraining();

    line.send({ type: "releaseChaff" });
    expect(exports.release_chaff).not.toHaveBeenCalled();

    line.send({
      type: "train",
      skill: "ace",
      battle: "bvr",
      loadout: LOADOUT,
    });
    line.send({ type: "releaseChaff" });
    line.send({ type: "switchRadar" });
    expect(exports.release_chaff).toHaveBeenCalledOnce();
    expect(exports.switch_radar).toHaveBeenCalledOnce();
  });
});

describe("a fight that is asked for", () => {
  const sent: string[] = [];

  class OpenSocket {
    static readonly OPEN = 1;
    readonly readyState = OpenSocket.OPEN;
    addEventListener(): void {}
    close(): void {}
    send(text: string): void {
      sent.push(text);
    }
  }

  beforeEach(() => {
    sent.length = 0;
    vi.stubGlobal("WebSocket", OpenSocket);
    vi.stubGlobal("addEventListener", () => {});
    vi.stubGlobal("document", { addEventListener: () => {} });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useDogfight.setState(useDogfight.getInitialState());
  });

  it.each(["queue", "host"] as const)(
    "tells the server its battle, and again for a rematch: %s",
    (type) => {
      const dogfight = new Dogfight(createRules().rules, "wss://site.test");

      dogfight.ask({ type, battle: "bvr" });
      dogfight.ask(useDogfight.getState().lastWish!);
      dogfight.dispose();

      expect(sent.map((text) => JSON.parse(text) as unknown)).toEqual([
        expect.objectContaining({ type, battle: "bvr" }),
        expect.objectContaining({ type, battle: "bvr" }),
      ]);
    },
  );

  it("is a dogfight unless it says otherwise", () => {
    expect(battleOf({ lastWish: null })).toBe("dogfight");
    expect(battleOf({ lastWish: { type: "queue" } })).toBe("dogfight");
    expect(battleOf({ lastWish: { type: "join", code: "A" } })).toBe(
      "dogfight",
    );
    expect(battleOf({ lastWish: { type: "queue", battle: "bvr" } })).toBe(
      "bvr",
    );
  });
});

describe("a server from before there was BVR", () => {
  it("matches for a dogfight", () => {
    const matched = {
      type: "matched",
      fight: 1,
      mode: "ranked",
      side: "one",
      opponent: { callsign: "Kestrel", rating: 1500 },
      isResumed: false,
      stepsPerSecond: 60,
      arenaMeters: 12_000,
    };

    expect(readMessage(JSON.stringify(matched))).toMatchObject({
      battle: "dogfight",
    });
  });

  it("is read without chaff and sensors, which are not shared", () => {
    const view = JSON.stringify({
      type: "view",
      fight: 1,
      step: 3,
      phase: "live",
      seconds: 200,
      isFireHeld: true,
      you: {
        position: [0, 4000, 0],
        velocity: [0, 0, -250],
        attitude: [0, 0, 0, 1],
        throttle: 0.8,
        rates: [0, 0, 0],
        loadFactor: 1,
        angleOfAttackRadians: 0,
        acknowledged: 3,
        health: 100,
        rounds: 180,
        decoys: 8,
        stores: {},
        weapon: "aam_short_range",
        lock: 0,
        isFiring: false,
        isTracked: false,
        secondsOutside: 0,
      },
      foe: null,
      missiles: [],
    });
    const [first, second] = [readMessage(view), readMessage(view)];

    if (first?.type !== "view" || second?.type !== "view") {
      throw new Error("a view was not read");
    }
    expect(first.you.chaff).toBe(0);
    expect(first.sensors).toMatchObject({ tracks: [], selectedTrackId: null });
    expect(first.sensors.tracks).not.toBe(second.sensors.tracks);
    // Nor does it know of fights among many
    expect(first).toMatchObject({ others: [], fallen: null });
    expect(first.sensors.targetId).toBeNull();
  });
});
