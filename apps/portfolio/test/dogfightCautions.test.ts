import { describe, expect, it } from "vitest";
import type { Combat } from "@/dogfight/combat/Combat";
import {
  type Airframe,
  type Damage,
  NO_DAMAGE,
  type System,
  SYSTEMS,
  WHOLE,
} from "@/dogfight/combat/parts";
import { cautionsOf } from "@/dogfight/hud/cautions";
import { Flicker } from "@/dogfight/hud/Flicker";
import { paintCautions } from "@/dogfight/hud/paintCautions";
import { paintFight } from "@/dogfight/hud/paintFight";
import { readSituation } from "@/dogfight/hud/readSituation";
import type { Scope, Spot } from "@/dogfight/hud/Scope";
import { CombatSeat } from "@/dogfight/seat/CombatSeat";
import type { Painter } from "@/consoles";
import { systemsPage } from "@/jet/cockpit/pages/systems";
import { takeSeat } from "@/jet/cockpit/seat";
import { Quaternion, Vector3 } from "three";
import { createEmptyApproach } from "./noAirfields";

const FULL_TANKS = 6000;

const broken = (shares: Partial<Record<System, number>>): Damage => ({
  ...NO_DAMAGE,
  systems: SYSTEMS.map((system) => shares[system] ?? 1),
});

/** The panel as `word level`, for a jet with enough fuel unless told. */
const panelOf = (
  damage: Damage,
  airframe: Airframe = WHOLE,
  fuelKilograms: number | undefined = FULL_TANKS,
): readonly string[] =>
  cautionsOf(airframe, damage, fuelKilograms).map(
    ({ word, level }) => `${word} ${level}`,
  );

describe("the caution panel", () => {
  it("is dark on a whole jet, also with a server that tells no fuel", () => {
    expect(panelOf(NO_DAMAGE)).toEqual([]);
    expect(cautionsOf(WHOLE, NO_DAMAGE)).toEqual([]);
  });

  it("warns of each fire by its place", () => {
    expect(panelOf({ ...NO_DAMAGE, fires: [0.5, 0, 0] })).toEqual([
      "L ENG FIRE warning",
    ]);
    expect(panelOf({ ...NO_DAMAGE, fires: [0, 1, 0.3] })).toEqual([
      "R ENG FIRE warning",
      "FUEL FIRE warning",
    ]);
  });

  it("turns from a caution to a warning as the hydraulics run out", () => {
    expect(panelOf(broken({ hydraulics: 0.8 }))).toEqual([]);
    expect(panelOf(broken({ hydraulics: 0.4 }))).toEqual(["HYD caution"]);
    expect(panelOf(broken({ hydraulics: 0.05 }))).toEqual(["HYD warning"]);
  });

  it("says of a lost wing only that the jet does not answer, unblinking", () => {
    expect(cautionsOf([0, 1, 1, 1, 1], NO_DAMAGE, FULL_TANKS)).toEqual([
      { word: "FLT CTRL", level: "warning", isBlinking: false },
    ]);
    expect(panelOf(NO_DAMAGE, [0.4, 1, 1, 1, 1])).toEqual([]);
  });

  it("warns of the flight controls by the worst of them", () => {
    expect(panelOf(broken({ leftElevon: 0.6 }))).toEqual(["FLT CTRL caution"]);
    expect(panelOf(broken({ leftElevon: 0.6, rudders: 0.1 }))).toEqual([
      "FLT CTRL warning",
    ]);
  });

  it("goes by the fuel gauges, and never names a leak", () => {
    const leaking = { ...NO_DAMAGE, leaks: [0.6, 0, 0] };

    expect(panelOf(leaking)).toEqual(["FUEL caution"]);
    expect(panelOf({ ...NO_DAMAGE, leaks: [0.1, 0, 0] })).toEqual([]);
    expect(panelOf(leaking, WHOLE, 800)).toEqual(["FUEL LOW caution"]);
    expect(panelOf(leaking, WHOLE, 200)).toEqual(["FUEL LOW warning"]);
  });

  it("tells of engines that stopped, by a hit or without fuel", () => {
    expect(panelOf(NO_DAMAGE, [1, 1, 0.3, 0, 1])).toEqual(["R ENG caution"]);
    expect(panelOf(NO_DAMAGE, WHOLE, 0)).toEqual([
      "FUEL LOW warning",
      "L ENG caution",
      "R ENG caution",
    ]);
  });
});

describe("what runs dry later, on the caution panel", () => {
  it("falls from a caution to a warning with the oil of an engine", () => {
    expect(panelOf({ ...NO_DAMAGE, oil: [0.9, 1] })).toEqual([]);
    expect(panelOf({ ...NO_DAMAGE, oil: [0.5, 1] })).toEqual(["L OIL caution"]);
    expect(panelOf({ ...NO_DAMAGE, oil: [1, 0] })).toEqual(["R OIL warning"]);
  });

  it("says no more of the oil once that engine has stopped", () => {
    expect(panelOf({ ...NO_DAMAGE, oil: [0, 1] }, [1, 1, 0, 1, 1])).toEqual([
      "L ENG caution",
    ]);
  });
});

describe("the sensors on the caution panel", () => {
  it("loses the radar with the nose, or with the avionics", () => {
    expect(panelOf(NO_DAMAGE, [1, 1, 1, 1, 0])).toEqual([
      "RADAR caution",
      "IRST caution",
    ]);
    expect(panelOf(broken({ avionics: 0.3 }))).toContain("AVIONICS caution");
    expect(panelOf(broken({ avionics: 0.3 }))).not.toContain("RADAR caution");
    expect(panelOf(broken({ avionics: 0 }))).toEqual([
      "FLT CTRL warning",
      "RADAR caution",
      "DAS caution",
      "AVIONICS caution",
    ]);
  });
});

describe("the order of the cautions", () => {
  it("puts every warning before every caution", () => {
    const levels = cautionsOf(
      [1, 1, 0, 1, 0],
      { ...broken({ hydraulics: 0.4, rudders: 0 }), fires: [0, 1, 0] },
      100,
    ).map(({ level }) => level);

    expect(levels).toEqual([...levels].sort().reverse());
    expect(levels[0]).toBe("warning");
  });
});

const RUINED: Damage = {
  systems: SYSTEMS.map(() => 0),
  fires: [1, 1, 1],
  leaks: [1, 1, 1],
  oil: [0, 0],
};
const GONE: Airframe = [0, 0, 0, 0, 0];

type Suffering = { health: number; airframe: Airframe; damage: Damage };

const FIT: Suffering = { health: 100, airframe: WHOLE, damage: NO_DAMAGE };
const DYING: Suffering = { health: 5, airframe: GONE, damage: RUINED };

/** Systems with nothing broken, wheels in. */
const WORKING = {
  engines: [1, 1],
  auxiliary: 0,
  gear: 0,
  ice: 0,
  legs: [1, 1, 1],
  tyres: [1, 1, 1],
};

const fightWith = (you: Suffering, foe: Suffering): Combat => {
  const jet = {
    position: new Vector3(0, 3000, 0),
    velocity: new Vector3(0, 0, -250),
    attitude: new Quaternion(),
    throttle: 0.8,
    loadFactor: 1,
    systems: WORKING,
  };

  return {
    own: jet,
    foe: jet,
    others: { seen: new Map() },
    gunAid: { isHolding: false },
    launchReach: { current: null },
    missiles: new Map(),
    approach: createEmptyApproach(),
    arenaMeters: 0,
    input: { trigger: null },
    isPlayground: false,
    downed: 0,
    view: {
      phase: "live",
      seconds: 100,
      you: {
        ...you,
        fuelKilograms: FULL_TANKS,
        stores: {},
        weapon: "aam_short_range",
        rounds: 100,
        decoys: 10,
        chaff: 10,
        lock: 0,
        isBayOpen: false,
        isTracked: false,
        secondsOutside: 0,
        overspeeds: [],
      },
      foe: { ...foe, seenBy: { eyes: true, radar: true, infrared: false } },
      others: [],
      sensors: {
        radar: { mode: "search", rangeMeters: 50_000, reachRadians: 1 },
        tracks: [
          {
            id: 1,
            sources: ["radar"],
            direction: [0, 0, -1],
            rangeMeters: 900,
            velocity: null,
            closingSpeed: null,
            ageSeconds: 0,
          },
        ],
        missileWarnings: [],
      },
    },
  } as unknown as Combat;
};

const ignore = (): void => {};

/** Every word on the visor. */
const visorOf = (combat: Combat): readonly string[] => {
  const words: string[] = [];
  const scope = {
    width: 1000,
    height: 800,
    middleX: 500,
    middleY: 400,
    scale: 1,
    text: (word: string) => void words.push(word),
    placed: (_item: string, paint: () => void) => paint(),
    line: ignore,
    ring: ignore,
    shape: ignore,
    isCovered: () => false,
    rowY: (row: number) => row,
    boxY: 400,
    isOverThumbs: false,
    context: { setLineDash: ignore },
    strokes: ignore,
    faded: (_share: number, work: () => void) => work(),
    floorUnder: () => 800,
    radiansFromSight: () => 0,
    isOnPicture: () => true,
    spotOf: (_direction: Vector3, spot: Spot) =>
      Object.assign(spot, { x: 500, y: 400, isAhead: true }),
  } as unknown as Scope;

  const view = combat.view!;

  paintFight(scope, {
    combat,
    view,
    situation: readSituation(combat, view),
    isAside: false,
    isMarking: true,
    markShare: 1,
    isCalm: true,
  });
  paintCautions(scope, view, true);

  return words;
};

/** Every word on the cockpit's systems page. */
const screenOf = (combat: Combat): readonly string[] => {
  const words: string[] = [];
  const painter = new Proxy(
    {
      text: (word: string) => void words.push(word),
      context: new Proxy({}, { get: () => ignore, set: () => true }),
    },
    { get: (target, key) => (Reflect.get(target, key) as unknown) ?? ignore },
  );
  const leave = takeSeat(new CombatSeat(combat));

  systemsPage.paint(painter as unknown as Painter);
  leave();

  return words;
};

describe("what the displays tell", () => {
  it("is nothing of missiles where there are only guns", () => {
    const armed = visorOf(fightWith(FIT, FIT)).join(" ");
    const combat = Object.assign(fightWith(FIT, FIT), { isGunsOnly: true });
    const words = visorOf(combat).join(" ");

    expect(armed).toMatch(/HEAT|RADAR/);
    expect(words).toContain("GUN");
    expect(words).not.toMatch(/HEAT|RADAR|FLR|CHF|LOCK|MSL/);
  });

  it("is the same whether the other jet is whole or falls apart", () => {
    expect(visorOf(fightWith(FIT, DYING))).toEqual(
      visorOf(fightWith(FIT, FIT)),
    );
    expect(screenOf(fightWith(FIT, DYING))).toEqual(
      screenOf(fightWith(FIT, FIT)),
    );
  });

  it("is never a hit, a lost part or a figure of one's own jet", () => {
    const words = visorOf(fightWith(DYING, FIT));

    expect(visorOf(fightWith(DYING, FIT))).toContain("L ENG FIRE");
    expect(screenOf(fightWith(DYING, FIT))).toContain("L ENG FIRE");
    expect(words.join("\n")).not.toMatch(/HIT|OFF|OUT|LEAK|WING|AIRFRAME/);
    expect(visorOf(fightWith({ ...FIT, health: 5 }, FIT))).toEqual(
      visorOf(fightWith(FIT, FIT)),
    );
  });
});

describe("the missiles on the visor", () => {
  it("are counted under the wings too, one by one as a rack empties", () => {
    const combat = fightWith(FIT, FIT);
    const { you } = combat.view!;
    const carrying = (stores: Record<string, string>) =>
      visorOf({
        ...combat,
        view: { ...combat.view!, you: { ...you, stores } },
      } as unknown as Combat);

    expect(
      carrying({
        "bay-1": "aam_short_range",
        "left-wing-1": "aam_short_range_3",
        "right-wing-1": "aam_short_range_2:1",
        "right-wing-2": "aam_long_range_2",
      }),
    ).toContain("HEAT 5");
    expect(carrying({ "left-wing-1": "aam_short_range_3:0" })).toContain(
      "HEAT 0",
    );
  });
});

describe("the one trigger of a headset", () => {
  it("says on the visor what it lets go, and says nothing without one", () => {
    const combat = fightWith(FIT, FIT);
    const chosen = (trigger: "gun" | "missile" | null) =>
      visorOf({ ...combat, input: { trigger } } as unknown as Combat).filter(
        (words) => words.startsWith("> "),
      );

    expect(chosen("gun")).toEqual([expect.stringContaining("GUN")]);
    expect(chosen("missile")).toEqual([expect.stringMatching(/HEAT|RADAR/)]);
    expect(chosen(null)).toEqual([]);
  });
});

describe("the flicker of the head-up display", () => {
  it("only comes with bad avionics, ends, and stays readable", () => {
    const flicker = new Flicker();
    let faintest = 1;

    flicker.strike();
    for (let i = 0; i < 40; i += 1) {
      flicker.advance(0.02);
      expect(flicker.strengthOf(1)).toBe(1);
      faintest = Math.min(faintest, flicker.strengthOf(0.2));
    }

    expect(faintest).toBeLessThan(0.7);
    expect(faintest).toBeGreaterThan(0.4);

    flicker.advance(0.1);
    expect(flicker.strengthOf(0.2)).toBe(1);
  });
});
