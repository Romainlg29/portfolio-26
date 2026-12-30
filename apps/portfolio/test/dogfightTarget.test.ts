import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { Combat } from "@/dogfight/combat/Combat";
import { NO_DAMAGE, WHOLE } from "@/dogfight/combat/parts";
import { TargetChoice } from "@/dogfight/combat/TargetChoice";
import type { Rules } from "@/dogfight/flight/Rules";
import { readSituation, targetOfMissile } from "@/dogfight/hud/readSituation";
import { PilotInput } from "@/dogfight/input/PilotInput";
import type {
  Matched,
  PilotMessage,
  SensorTrack,
  View,
} from "@/dogfight/net/messages";
import { CombatSeat } from "@/dogfight/seat/CombatSeat";
import { followTarget } from "@/jet/cockpit/flyingActions";
import { pickTrack } from "@/jet/cockpit/pages/sensorParts";
import { takeSeat } from "@/jet/cockpit/seat";
import { useSensors } from "@/jet/sensors";

/** So many degrees to the right of north, and so far off. */
const trackAt = (
  id: number,
  degrees: number,
  rangeMeters: number | null = 9000,
  sources: SensorTrack["sources"] = ["radar"],
): SensorTrack => {
  const angle = (degrees * Math.PI) / 180;

  return {
    id,
    sources,
    direction: [Math.sin(angle), 0, -Math.cos(angle)],
    rangeMeters,
    velocity: [0, 0, 0],
    closingSpeed: 0,
    ageSeconds: sources.length > 0 ? 0 : 3,
  };
};

const NORTH = new Vector3(0, 0, -1);

describe("the next target", () => {
  const press = (
    choice: TargetChoice,
    tracks: readonly SensorTrack[],
    targetId: number | null,
  ) => choice.next(tracks, { targetId, look: NORTH });

  it("goes out from where the pilot looks, through all and round again", () => {
    const choice = new TargetChoice();
    const tracks = [trackAt(1, 50), trackAt(2, -5), trackAt(3, 20)];
    let target = 1;
    const chosen = Array.from({ length: 5 }, () => {
      target = press(choice, tracks, target)!;

      return target;
    });

    expect(chosen).toEqual([2, 3, 1, 2, 3]);
  });

  it("goes on though the server has not answered the last press yet", () => {
    const choice = new TargetChoice();
    const tracks = [trackAt(1, 50), trackAt(2, -5), trackAt(3, 20)];

    expect(press(choice, tracks, 1)).toBe(2);
    expect(press(choice, tracks, 1)).toBe(3);
  });

  it("starts from where the pilot looks again after a while", () => {
    const choice = new TargetChoice();
    const tracks = [trackAt(1, 0), trackAt(2, 10), trackAt(3, 20)];

    expect(press(choice, tracks, 1)).toBe(2);
    choice.advance(10);
    expect(press(choice, tracks, 2)).toBe(1);
  });

  it("takes a jet that is seen before one that is only remembered", () => {
    const tracks = [trackAt(1, 90), trackAt(2, 0, 9000, []), trackAt(3, 60)];

    expect(press(new TargetChoice(), tracks, 1)).toBe(3);
  });

  it("is nobody where there is no other", () => {
    expect(press(new TargetChoice(), [trackAt(1, 0)], 1)).toBeNull();
    expect(press(new TargetChoice(), [], null)).toBeNull();
  });
});

describe("the nearest target", () => {
  it("is the nearest of those whose range is known", () => {
    const tracks = [
      trackAt(1, 0, 9000),
      trackAt(2, 170, 2000),
      trackAt(3, 0, null, ["das"]),
      trackAt(4, 0, 500, []),
    ];

    expect(new TargetChoice().nearest(tracks)).toBe(2);
    expect(new TargetChoice().nearest([trackAt(3, 0, null)])).toBeNull();
  });
});

const jetAt = (x: number, z: number) => ({
  position: [x, 0, z],
  velocity: [0, 0, 0],
  attitude: [0, 0, 0, 1],
  surfaces: [0, 0, 0, 0],
  airframe: WHOLE,
  damage: NO_DAMAGE,
});

const PLACES: Readonly<Record<number, [number, number]>> = {
  1: [0, -5000],
  2: [3000, -4000],
};

let step = 0;

/** Two others are seen, and one of them is the target. */
const viewOf = (targetId: 1 | 2): View => {
  const other = targetId === 1 ? 2 : 1;

  step += 3;

  return {
    fight: 1,
    step,
    phase: "live",
    you: { ...jetAt(0, 0), stores: {}, acknowledged: 0, fuelKilograms: 1 },
    foe: jetAt(...PLACES[targetId]!),
    others: [{ ...jetAt(...PLACES[other]!), id: other, isFriend: false }],
    missiles: [],
    sensors: {
      radar: { mode: "search", rangeMeters: 50_000, reachRadians: 1 },
      tracks: [trackAt(1, 0, 5000), trackAt(2, 37, 5001)],
      targetId,
      selectedTrackId: null,
      radarWarnings: [],
      missileWarnings: [],
    },
  } as unknown as View;
};

const flying = () => {
  const sent: PilotMessage[] = [];
  const combat = new Combat(
    {
      hang: vi.fn(),
      reset: vi.fn(),
      airfields: () => [],
      groundHeight: () => 0,
    } as unknown as Rules,
    { send: (message) => sent.push(message), close: vi.fn() },
    new PilotInput([]),
  );

  // How the visitor's own jet flies is nothing to these
  vi.spyOn(combat.own, "correct").mockImplementation(() => {});
  vi.spyOn(combat.own, "reset").mockImplementation(() => {});
  combat.begin(
    { fight: 1, side: "one", battle: "dogfight" } as unknown as Matched,
    { assignment: {}, arePylonsFitted: false },
  );
  combat.take(viewOf(1));

  return { combat, sent };
};

const showAll = (combat: Combat): void => {
  // Where the visitor's own jet is, for what is seen from it
  combat.own.position.set(0, 0, 0);
  combat.others.show(0, 0);
};

describe("a fight with several others", () => {
  it("asks for the next one, and has it for the foe where it already was", () => {
    const { combat, sent } = flying();
    const [first, second] = [
      combat.others.seen.get(1),
      combat.others.seen.get(2),
    ];

    expect(combat.foe).toBe(first);
    combat.act("nextTarget");
    expect(sent).toEqual([{ type: "select", id: 2 }]);

    combat.take(viewOf(2));
    showAll(combat);
    expect(combat.foe).toBe(second);
    expect(combat.foe.position.toArray()).toEqual([3000, 0, -4000]);
    expect(combat.others.seen.get(1)).toBe(first);
    expect(combat.others.hasChoice).toBe(true);
  });

  it("asks for nothing when the nearest is the target already", () => {
    const { combat, sent } = flying();

    combat.act("nearestTarget");
    expect(sent).toEqual([]);
  });

  it("forgets a jet that is no longer seen", () => {
    const { combat } = flying();

    combat.take({ ...viewOf(1), others: [] });
    expect([...combat.others.seen.keys()]).toEqual([1]);
    combat.take({ ...viewOf(1), foe: null, others: [] });
    expect(combat.others.seen.size).toBe(0);
  });

  it("marks the target apart from the others, and a missile's own", () => {
    const { combat } = flying();
    const view = viewOf(2);

    combat.take(view);
    showAll(combat);

    const { target, others } = readSituation(combat, view);

    expect(target?.id).toBe(2);
    expect(target?.towards.toArray()).toEqual([3000, 0, -4000]);
    expect(others.map(({ id }) => id)).toEqual([1]);
    expect(targetOfMissile(combat, view, 1)?.towards.toArray()).toEqual([
      0, 0, -5000,
    ]);
  });
});

describe("a track picked on a screen of the cockpit", () => {
  it("is gone for, and the screens follow the target", () => {
    const { combat, sent } = flying();
    const leave = takeSeat(new CombatSeat(combat));

    try {
      followTarget();
      expect(useSensors.getState().selectedId).toBe("01");

      pickTrack("02");
      expect(sent).toEqual([{ type: "select", id: 2 }]);

      // A missile has its numbers shown, and is no target
      pickTrack("09");
      followTarget();
      expect(sent).toHaveLength(1);
      expect(useSensors.getState().selectedId).toBe("09");

      combat.take(viewOf(2));
      followTarget();
      expect(useSensors.getState().selectedId).toBe("02");
    } finally {
      leave();
    }
  });
});
