import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tears } from "@/dogfight/combat/Tears";
import type { Combat } from "@/dogfight/combat/Combat";
import { type Damage, NO_DAMAGE, WHOLE } from "@/dogfight/combat/parts";
import type { Caution } from "@/dogfight/hud/cautions";
import type { FightEvent, View } from "@/dogfight/net/messages";
import { buffetOf, roughnessOf, strainOf } from "@/dogfight/scene/buffet";
import { Jolt, shockOf } from "@/dogfight/scene/Jolt";
import { PilotCamera } from "@/dogfight/scene/PilotCamera";
import { Annunciator } from "@/dogfight/sound/Annunciator";
import { STRIKES } from "@/dogfight/sound/bursts";
import { heardOf } from "@/dogfight/sound/heardOf";
import { runningOf } from "@/dogfight/sound/runningOf";
import { createQuietLanding } from "./noAirfields";

const FRAME = 1 / 60;

const hit = (on: "one" | "two", weapon: "gun" | "longRange") =>
  ({ type: "hit", on, weapon, damage: 10 }) as const;

describe("what is heard of a hit", () => {
  it("is nothing when it is the other jet's", () => {
    expect(heardOf(hit("two", "gun"), "one", 50)).toBeNull();
    expect(heardOf(hit("two", "longRange"), "one", 50)).toBeNull();
  });

  it("does not tell by a missile's end whether it has hit", () => {
    const endOf = (hasHit: boolean) =>
      heardOf({ type: "missileEnded", missile: 1, hasHit }, "one", 400);

    expect(endOf(true)).toEqual(endOf(false));
  });

  it("is a blow on one's own jet, louder of a missile than of a round", () => {
    const loudness = (weapon: "gun" | "longRange"): number => {
      const { name } = heardOf(hit("one", weapon), "one", 5000)!;

      return Math.max(...STRIKES[name].bursts.map(({ level }) => level));
    };

    expect(loudness("longRange")).toBeGreaterThan(loudness("gun"));
  });

  it("leaves a blast faint from afar, and silent beyond that", () => {
    const boomAt = (meters: number): number =>
      heardOf({ type: "targetDowned" }, "one", meters)?.share ?? 0;

    expect(boomAt(300)).toBeGreaterThan(boomAt(1500));
    expect(boomAt(1500)).toBeLessThan(0.15);
    expect(boomAt(9000)).toBe(0);
  });
});

describe("the tones of the caution panel", () => {
  const fuel: Caution = { word: "FUEL", level: "caution", isBlinking: false };
  const fire: Caution = {
    word: "L ENG FIRE",
    level: "warning",
    isBlinking: true,
  };
  /** The tones of so many seconds. */
  const tonesOf = (
    annunciator: Annunciator,
    cautions: readonly Caution[],
    seconds = 20,
  ): readonly string[] => {
    const tones: string[] = [];

    for (let i = 0; i < seconds * 30; i += 1) {
      const tone = annunciator.advance(cautions, 1 / 30);

      if (tone) tones.push(tone);
    }

    return tones;
  };

  it("chime once for a caution, also when it goes and comes back", () => {
    const annunciator = new Annunciator();

    expect(tonesOf(annunciator, [fuel])).toEqual(["caution"]);
    expect(tonesOf(annunciator, [])).toEqual([]);
    expect(tonesOf(annunciator, [fuel])).toEqual([]);
  });

  it("repeat a warning a few times, then wait for something new", () => {
    const annunciator = new Annunciator();
    const tones = tonesOf(annunciator, [fire]);

    expect(new Set(tones)).toEqual(new Set(["warning"]));
    expect(tones.length).toBeGreaterThan(1);
    expect(tones.length).toBeLessThan(6);
    expect(tonesOf(annunciator, [fire])).toEqual([]);
    expect(tonesOf(annunciator, [fire, fuel])).toEqual(["caution"]);
  });

  it("stop with the fire, and start anew in another fight", () => {
    const annunciator = new Annunciator();

    expect(tonesOf(annunciator, [fire], 0.5)).toEqual(["warning"]);
    expect(tonesOf(annunciator, [])).toEqual([]);

    annunciator.reset();
    expect(tonesOf(annunciator, [fire], 0.5)).toEqual(["warning"]);
  });
});

describe("damaged engines and wings", () => {
  it("run down with each engine, and stop without fuel", () => {
    expect(runningOf(WHOLE, 5000)).toBe(1);
    expect(runningOf([1, 1, 0, 1, 1], 5000)).toBe(0.5);
    expect(runningOf(WHOLE, 0)).toBe(0);
  });

  it("run rough when torn or on fire, and not once they have stopped", () => {
    const burning: Damage = { ...NO_DAMAGE, fires: [0.6, 0, 0] };

    expect(roughnessOf(WHOLE, NO_DAMAGE)).toBe(0);
    expect(roughnessOf([1, 1, 0.7, 1, 1], NO_DAMAGE)).toBeCloseTo(0.3);
    expect(roughnessOf(WHOLE, burning)).toBe(0.6);
    expect(roughnessOf([1, 1, 0, 1, 1], burning)).toBe(0);
    expect(roughnessOf(WHOLE, { ...NO_DAMAGE, oil: [1, 0.5] })).toBe(0);
    expect(roughnessOf(WHOLE, { ...NO_DAMAGE, oil: [1, 0] })).toBeGreaterThan(
      0.4,
    );
  });

  it("buffet more for a wing than for an elevon", () => {
    const elevon = {
      ...NO_DAMAGE,
      systems: NO_DAMAGE.systems.map((share, index) => (index > 0 ? share : 0)),
    };

    expect(buffetOf(WHOLE, NO_DAMAGE)).toBe(0);
    expect([strainOf(100, 9), strainOf(20, 1), strainOf(20, 9)]).toEqual([
      0, 0, 1,
    ]);
    expect(buffetOf([0, 1, 1, 1, 1], NO_DAMAGE)).toBe(1);
    expect(buffetOf(WHOLE, elevon)).toBe(0.5);
  });
});

describe("the jolt of a hit", () => {
  it("is big and long of a missile, small and sharp of a round", () => {
    const round = shockOf("gun");

    for (const weapon of ["longRange", "shortRange"] as const) {
      expect(shockOf(weapon).meters).toBeGreaterThan(round.meters * 3);
      expect(shockOf(weapon).seconds).toBeGreaterThan(round.seconds * 3);
    }
  });

  it("is not cut short by a round after a missile", () => {
    const jolt = new Jolt();

    jolt.take({ weapon: "longRange" });

    const before = jolt.meters;

    jolt.take({ weapon: "gun" });
    expect(jolt.meters).toBe(before);
  });
});

/** Has a pilot sit in a jet that flies level, and says how far the eye moves. */
const seat = (isCalm = false, isWorn = false) => {
  const listeners: ((event: FightEvent, combat: Combat) => void)[] = [];
  const shown = { own: { airframe: WHOLE, damage: NO_DAMAGE, health: 100 } };
  const tears = new Tears();
  const combat = {
    side: "one",
    own: {
      attitude: new Quaternion(),
      velocity: new Vector3(0, 0, -250),
      loadFactor: 1,
      angleOfAttackRadians: 0,
      throttle: 0.8,
    },
    head: {
      worn: isWorn ? { place: vi.fn() } : null,
      leanMeters: 0,
      attitude: new Quaternion(),
    },
    isGunFiring: false,
    view: { phase: "live", you: { overspeeds: [] } },
    shown,
    tears,
    landing: createQuietLanding(),
    onEvent: (listener: (typeof listeners)[number]) => {
      listeners.push(listener);

      return () => void listeners.splice(listeners.indexOf(listener), 1);
    },
  } as unknown as Combat;
  const camera = new PerspectiveCamera(58, 1.6);
  const pilot = new PilotCamera(combat, isCalm);

  pilot.place(camera, FRAME);

  const rest = camera.position.clone();

  return {
    shown,
    pilot,
    tears,
    tell: (event: FightEvent) => {
      for (const listener of listeners) listener(event, combat);
    },
    shake: (): number => {
      pilot.place(camera, FRAME);

      return camera.position.distanceTo(rest);
    },
  };
};

describe("the pilot's head", () => {
  beforeEach(() => vi.spyOn(Math, "random").mockReturnValue(0.5));
  afterEach(() => vi.restoreAllMocks());

  it("is thrown by hits on its own jet, and by no others", () => {
    const { tell, shake } = seat();

    tell(hit("two", "longRange"));
    expect(shake()).toBe(0);

    tell(hit("one", "gun"));

    const byRound = shake();

    tell(hit("one", "longRange"));
    expect(byRound).toBeGreaterThan(0);
    expect(shake()).toBeGreaterThan(byRound * 3);
  });

  it("drops to the side that a piece breaks off, and more with a wing", () => {
    const { tears, shake } = seat();
    const after = (leftWing: number) => {
      const airframe = [leftWing, 1, 1, 1, 1];
      const you = { airframe, damage: NO_DAMAGE } as unknown as View["you"];

      tears.watch({ fight: 1, you });

      return shake();
    };

    expect(after(1)).toBe(0);

    const byTip = after(0.6);

    expect(byTip).toBeGreaterThan(0);
    expect(after(0)).toBeGreaterThan(byTip);
  });

  it("stays still while a leak slowly takes the jet's health", () => {
    const { shown, shake } = seat();

    shown.own.damage = { ...NO_DAMAGE, leaks: [1, 0, 0] };
    for (let i = 0; i < 20; i += 1) {
      shown.own.health -= 1;
      expect(shake()).toBe(0);
    }
  });

  it("is left alone for whoever wants calm or wears a headset", () => {
    for (const still of [seat(true), seat(false, true)]) {
      still.tell(hit("one", "longRange"));
      expect(still.shake()).toBe(0);
    }
  });

  it("feels nothing more once it is freed", () => {
    const { pilot, tell, shake } = seat();

    pilot.free();
    tell(hit("one", "longRange"));
    expect(shake()).toBe(0);
  });
});
