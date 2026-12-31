import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import type { Combat } from "@/dogfight/combat/Combat";
import { launchOf } from "@/dogfight/hud/launchZone";
import { readSituation } from "@/dogfight/hud/readSituation";
import { Scope } from "@/dogfight/hud/Scope";
import { resetHelmet, useHelmet } from "@/dogfight/hud/useHelmet";
import type { View } from "@/dogfight/net/messages";
import { wearGhost } from "@/dogfight/scene/ghost";
import { CombatSeat } from "@/dogfight/seat/CombatSeat";
import { flightStateTiles } from "@/jet/cockpit/pages/flightState";
import { takeSeat } from "@/jet/cockpit/seat";
import { createEmptyApproach } from "./noAirfields";

afterEach(() => vi.unstubAllGlobals());

describe("the launch zone", () => {
  const BOTH = { radar: true, infrared: true, das: true };
  const reach = { mostMeters: 40_000, noEscapeMeters: 18_000 };
  const launchAt = (meters: number | null, offNose = 0, sensors = BOTH) =>
    launchOf("aam_long_range", { meters, sensors, reach }, offNose);

  it("says why nothing can be launched at a target", () => {
    expect(launchAt(20_000).refusal).toBeNull();
    expect(launchAt(500).refusal).toBe("TOO CLOSE");
    expect(launchAt(80_000).refusal).toBe("TOO FAR");
  });

  it("takes a target from any side, by whatever sensor has it", () => {
    const cameras = { radar: false, infrared: false, das: true };
    const none = { radar: false, infrared: false, das: false };

    expect(launchAt(20_000, Math.PI, cameras).refusal).toBeNull();
    expect(launchAt(20_000, 0, none).refusal).toBe("NO TRACK");
  });

  it("calls to shoot only where the target cannot outrun it", () => {
    expect([10_000, 30_000, 50_000].map((at) => launchAt(at).cue)).toEqual([
      "SHOOT",
      "IN RANGE",
      "TOO FAR",
    ]);
  });

  it("has its marks in order, with the target among them", () => {
    const { least, target, most } = launchAt(30_000).zone!;

    expect(least).toBeLessThan(target);
    expect(target).toBeLessThan(most);
    expect(most).toBeLessThan(1);
    expect(launchAt(500_000).zone?.target).toBe(1);
  });

  it("claims nothing of a range that nothing tells", () => {
    const { zone, refusal } = launchAt(null);

    expect(zone).toBeNull();
    expect(refusal).toBeNull();
  });

  it("keeps its scale, however far the missile gets just now", () => {
    const zoneFor = (known: typeof reach | null) =>
      launchOf(
        "aam_long_range",
        { meters: 20_000, sensors: BOTH, reach: known },
        0,
      ).zone;

    expect(zoneFor(null)).toEqual(zoneFor(reach));
    expect(zoneFor({ mostMeters: 0, noEscapeMeters: 0 })).toEqual(
      zoneFor(reach),
    );
  });
});

describe("the launch zone of a missile that goes by heat", () => {
  const BOTH = { radar: true, infrared: true, das: true };
  const reach = { mostMeters: 40_000, noEscapeMeters: 18_000 };

  it("goes by the missile that is chosen", () => {
    const heat = (sensors: typeof BOTH) =>
      launchOf("aam_short_range", { meters: 900, sensors, reach }, 0.8).refusal;

    expect(heat({ radar: false, infrared: true, das: false })).toBeNull();
    expect(heat({ radar: true, infrared: false, das: false })).toBe("NO HEAT");
  });

  it("lets a missile that goes by heat go for what the cameras see behind", () => {
    const sensors = { radar: false, infrared: false, das: true };
    const behind = (meters: number) =>
      launchOf("aam_short_range", { meters, sensors, reach }, Math.PI).refusal;

    expect(behind(3000)).toBeNull();
    expect(behind(1500)).toBe("TOO CLOSE");
    expect(behind(36_000)).toBe("TOO FAR");
  });
});

const missile = (isYours: boolean, isGuided: boolean) => ({
  follower: { position: new Vector3(0, 4000, -900) },
  isYours,
  isGuided,
});
/** What the server says of the first missile while it comes. */
const coming = { id: 0, direction: [0, 0, -1], isBurning: true };
const combatWith = (missiles: unknown[], height = 4000) => {
  const foe = {
    position: new Vector3(0, height, -2000),
    velocity: new Vector3(0, 0, 150),
  };

  return {
    own: {
      position: new Vector3(0, height, 0),
      velocity: new Vector3(0, 0, -250),
      attitude: new Quaternion(),
    },
    foe,
    others: { seen: new Map([[1, foe]]) },
    missiles: new Map(missiles.entries()),
    approach: createEmptyApproach(),
  } as unknown as Combat;
};
const track = (changes: object = {}) => ({
  id: 1,
  sources: ["radar", "das"],
  direction: [1, 0, 0],
  rangeMeters: 2000,
  velocity: null,
  closingSpeed: null,
  ageSeconds: 0,
  ...changes,
});
const viewWith = (
  {
    tracks = [track()],
    missileWarnings = [],
    ...changes
  }: {
    tracks?: unknown[];
    missileWarnings?: unknown[];
    foe?: unknown;
  } = {},
  you: object = {},
) =>
  ({
    phase: "live",
    foe: { seenBy: { radar: true, infrared: false } },
    you: { secondsOutside: 0, overspeeds: [], isTracked: false, ...you },
    sensors: { radar: { rangeMeters: 50_000 }, tracks, missileWarnings },
    ...changes,
  }) as unknown as View;

describe("what the display is told of others", () => {
  it("has the target's range, how fast it closes, and who has it", () => {
    const { target } = readSituation(combatWith([]), viewWith());

    expect(target?.meters).toBe(2000);
    expect(target?.closing).toBeCloseTo(400);
    expect(target?.words).toBe("RDR DAS");
  });

  it("makes up no range for a jet that only its direction is known of", () => {
    const view = viewWith({
      tracks: [track({ sources: ["infrared"], rangeMeters: null })],
    });
    const { target } = readSituation(combatWith([]), view);

    expect(target).toMatchObject({ meters: null, closing: null, drift: null });
  });

  it("keeps where a jet was last had, and that it is old", () => {
    const view = viewWith({
      foe: null,
      tracks: [track({ sources: [], ageSeconds: 4 })],
    });
    const combat = combatWith([]);

    combat.others.seen.clear();
    const { target } = readSituation(combat, view);

    expect(target?.towards.x).toBe(2000);
    expect(target?.ageSeconds).toBe(4);
    expect(target?.sensors).toEqual({
      radar: false,
      infrared: false,
      das: false,
    });
  });

  it("has no target that the sensors do not have", () => {
    const view = viewWith({ foe: null, tracks: [] });

    expect(readSituation(combatWith([]), view).target).toBeNull();
  });
});

describe("what the display is told of what comes", () => {
  it("tells the missiles that come from the visitor's own", () => {
    const combat = combatWith([
      missile(false, true),
      missile(true, true),
      missile(true, false),
    ]);
    const { threats, guided } = readSituation(
      combat,
      viewWith({ missileWarnings: [coming] }),
    );

    expect(threats.map((towards) => towards.toArray())).toEqual([[0, 0, -900]]);
    expect(guided).toHaveLength(1);
  });

  it("says no more of a missile that has passed, though it is in sight", () => {
    const { threats, warning } = readSituation(
      combatWith([missile(false, true)]),
      viewWith(),
    );

    expect(threats).toEqual([]);
    expect(warning).toBeNull();
  });

  it("points to a missile that only the cameras have", () => {
    const view = viewWith({
      missileWarnings: [{ id: 9, direction: [0, 0, 1], isBurning: true }],
    });
    const { threats, warning } = readSituation(combatWith([]), view);

    expect(threats.map((towards) => towards.toArray())).toEqual([[0, 0, 1]]);
    expect(warning?.words).toBe("MISSILE");
  });

  it("warns of what kills first, and only that", () => {
    const wordsOf = (combat: Combat, you?: object) =>
      readSituation(combat, viewWith({}, you)).warning?.words;
    const low = combatWith([missile(false, true)], 50);
    const warned = viewWith({ missileWarnings: [coming] });

    expect(readSituation(low, warned).warning?.words).toBe("MISSILE");
    expect(wordsOf(combatWith([], 50), { isTracked: true })).toBe("PULL UP");
    expect(wordsOf(combatWith([]), { secondsOutside: 3.5 })).toBe(
      "TURN BACK 27",
    );
    expect(wordsOf(combatWith([]), { isTracked: true })).toBe("TRACKED");
    expect(wordsOf(combatWith([]))).toBeUndefined();
  });
});

describe("the words of the display", () => {
  const written = (isUrgent: boolean, y: number) => {
    const words: string[] = [];
    const context = new Proxy(
      {
        canvas: { clientWidth: 800, clientHeight: 600, width: 0, height: 0 },
        fillText: (word: string) => void words.push(word),
      } as Record<string, unknown>,
      { get: (target, key: string) => target[key] ?? (() => {}) },
    );

    vi.stubGlobal("matchMedia", () => ({ matches: false }));

    const scope = new Scope(context as unknown as CanvasRenderingContext2D);
    const camera = new PerspectiveCamera(60, 800 / 600);

    camera.updateMatrixWorld();
    scope.begin(camera, 1);
    // A screen ahead and under the eyes, in the jet's frame
    scope.keepClear(
      [
        new Vector3(-0.3, -0.2, -1),
        new Vector3(0.3, -0.2, -1),
        new Vector3(0.3, -0.5, -1),
        new Vector3(-0.3, -0.5, -1),
      ],
      new Quaternion(),
    );
    scope.text("GUN 180", { x: 400, y }, { align: "center", isUrgent });

    return words;
  };

  it("are never over a screen of the cockpit, unless they will not wait", () => {
    expect(written(false, 200)).toEqual(["GUN 180"]);
    expect(written(false, 450)).toEqual([]);
    expect(written(true, 450)).toEqual(["GUN 180"]);
  });
});

describe("the helmet", () => {
  beforeEach(resetHelmet);

  it("is set from the cockpit's screen, and is put on anew", () => {
    const combat = {
      view: null,
      own: { fuelKilograms: 1000 },
      input: { controls: { isLimiterOff: false } },
    };
    const seat = new CombatSeat(combat as unknown as Combat);
    const leave = takeSeat(seat);

    for (const id of ["seeThrough", "nightView", "helmetMarks"]) {
      flightStateTiles(seat).find((tile) => tile.id === `helmet-${id}`)!
        .activate!();
    }
    expect(seat.readHelmet()).toEqual({
      seeThrough: true,
      nightView: true,
      thermalView: false,
      helmetMarks: false,
    });
    leave();

    resetHelmet();
    expect(useHelmet.getState()).toEqual({
      hasCameras: true,
      isMarking: true,
      isSeeThrough: false,
      isNightView: false,
      isThermalView: false,
    });
  });

  it("puts the jet back as it was", () => {
    const solid = new MeshBasicMaterial();
    const glass = new MeshBasicMaterial({ transparent: true });
    const jet = new Group();
    const hull = new Mesh(new BoxGeometry(), solid);
    const canopy = new Mesh(new BoxGeometry(), glass);

    jet.add(hull, canopy);
    canopy.layers.set(2);

    const layersOf = canopy.layers.mask;
    const takeOff = wearGhost(jet);

    expect(hull.material).not.toBe(solid);
    expect(canopy.layers.mask).toBe(0);

    takeOff();
    expect(hull.material).toBe(solid);
    expect(canopy.material).toBe(glass);
    expect(canopy.layers.mask).toBe(layersOf);
  });

  it("leaves the cockpit's screens to be read", () => {
    const solid = new MeshBasicMaterial();
    const screen = new Mesh(new BoxGeometry(), solid);
    const jet = new Group();

    screen.name = "CKPT_Screen_Main_C";
    jet.add(screen);
    wearGhost(jet);

    expect(screen.material).toBe(solid);
  });
});
