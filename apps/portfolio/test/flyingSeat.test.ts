import { Quaternion, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Painter } from "../src/consoles";
import type { Combat } from "../src/dogfight/combat/Combat";
import type { SensorTrack } from "../src/dogfight/net/messages";
import { CombatSeat } from "../src/dogfight/seat/CombatSeat";
import { press } from "../src/jet/cockpit/actions";
import { flyingStoresPage } from "../src/jet/cockpit/pages/flyingStores";
import { readTracks } from "../src/jet/cockpit/readTracks";
import { readFlown, takeSeat } from "../src/jet/cockpit/seat";
import { takeOff } from "../src/jet/cockpit/takeOff";
import {
  pagesShown,
  readPage,
  useCockpit,
} from "../src/jet/cockpit/useCockpit";
import { engineReadings, useEngines } from "../src/jet/engines";
import { storeOf } from "../src/jet/hardpoints";
import { useWeightOnWheels } from "../src/jet/sensors";

const UP = new Vector3(0, 1, 0);
const NOSE = new Vector3(0, 0, -1);
const quarter = Math.PI / 2;

const still = (x: number, y: number, z: number) => ({
  position: new Vector3(x, y, z),
  velocity: new Vector3(),
});

/** The other jet as radar and eyes have it, from a jet that stands still. */
const trackedAt = (foe: ReturnType<typeof still>): SensorTrack => {
  const away = foe.position.clone().sub(still(0, 1000, 0).position);
  const direction = away.clone().normalize();

  return {
    id: 1,
    sources: ["eyes", "radar"],
    direction: direction.toArray(),
    rangeMeters: away.length(),
    closingSpeed: -direction.dot(foe.velocity),
    velocity: foe.velocity.toArray(),
    ageSeconds: 0,
  };
};

/** A fight of which only what the seat reads is there. */
const fightWith = (attitude: Quaternion, foe = still(0, 1000, -2000)): Combat =>
  ({
    own: { attitude, ...still(0, 1000, 0) },
    missiles: new Map(),
    input: { controls: {}, trim: {} },
    view: {
      sensors: {
        radar: { mode: "search", rangeMeters: 160_000, reachRadians: 1.2 },
        tracks: [trackedAt(foe)],
        selectedTrackId: null,
        radarWarnings: [],
        missileWarnings: [],
      },
    },
  }) as unknown as Combat;

const seatOf = (attitude: Quaternion, foe?: ReturnType<typeof still>) =>
  new CombatSeat(fightWith(attitude, foe));

let leave = (): void => undefined;

afterEach(() => leave());

describe("the seat of a jet that flies", () => {
  it("reads level and north with nothing turned", () => {
    const flown = seatOf(new Quaternion()).readFlown();

    expect(flown.pitchDegrees).toBeCloseTo(0);
    expect(flown.bankDegrees).toBeCloseTo(0);
    expect(flown.headingDegrees).toBeCloseTo(0);
    expect(flown.altitudeMeters).toBe(1000);
  });

  it("reads east after a turn to the right, and the right wing down", () => {
    const east = new Quaternion().setFromAxisAngle(UP, -quarter);
    const banked = new Quaternion().setFromAxisAngle(NOSE, quarter / 3);

    expect(seatOf(east).readFlown().headingDegrees).toBeCloseTo(90);
    expect(seatOf(banked).readFlown().bankDegrees).toBeCloseTo(30);
  });

  it("has the other jet where it is from the nose, not from north", () => {
    const [ahead] = seatOf(new Quaternion()).readTracks();
    const east = new Quaternion().setFromAxisAngle(UP, -quarter);
    const [left] = seatOf(east).readTracks();

    expect(ahead!.bearingDegrees).toBeCloseTo(0);
    expect(ahead!.rangeMeters).toBeCloseTo(2000);
    expect(left!.bearingDegrees).toBeCloseTo(-90);
  });

  it("has the closure positive as they near", () => {
    const foe = still(0, 1000, -2000);

    foe.velocity.set(0, 0, 100);
    const [track] = seatOf(new Quaternion(), foe).readTracks();

    expect(track!.closureMetersPerSecond).toBeCloseTo(100);
  });

  it("gives the cockpit its world until it is left", () => {
    leave = takeSeat(seatOf(new Quaternion()));
    expect(readFlown().altitudeMeters).toBe(1000);
    expect(readTracks()).toHaveLength(1);
    expect(pagesShown()).not.toContain("checklist");
    leave();
    expect(readFlown().altitudeMeters).toBe(0);
    expect(pagesShown()).toContain("checklist");
  });

  it("has the menu button leave the wide screen on the fight", () => {
    leave = takeOff(seatOf(new Quaternion()), "dogfight");

    const { page } = useCockpit.getState();

    press("menu");
    readPage("dogfight");
    readPage("checklist");

    expect(useCockpit.getState()).toMatchObject({ page, smallPage: "menu" });

    leave();
    press("menu");
    expect(useCockpit.getState().page).toBe("home");
  });

  it("takes off with its engines run up", () => {
    leave = takeOff(seatOf(new Quaternion()), "dogfight");
    expect(useWeightOnWheels.getState().isOnWheels).toBe(false);
    expect(useEngines.getState().phase).toBe("running");
    expect(engineReadings.coreShare).toBeGreaterThan(0.95);
  });
});

describe("the stores page of a jet that flies", () => {
  it("shows what is left on a rack", () => {
    const written: string[] = [];
    const painter = {
      text: (text: string) => written.push(text),
      fillBox: vi.fn(),
      outline: vi.fn(),
    } as unknown as Painter;
    const combat = {
      view: {
        you: {
          stores: {
            "bay-2": "aam_short_range",
            "left-wing-1": "aam_short_range_3:1",
            "right-wing-1": "aam_short_range_3",
            "right-wing-2": "gbu_small_2:0",
          },
          weapon: "aam_short_range",
        },
      },
    } as unknown as Combat;
    const { shortName } = storeOf("aam_short_range");

    leave = takeSeat(new CombatSeat(combat));
    flyingStoresPage.paint(painter);
    expect(written).toContain(`${shortName}×1`);
    expect(written).toContain(`${shortName}×3`);
    expect(written).toContain(`${storeOf("gbu_small").shortName}×0`);
    expect(written[written.indexOf("LEFT") + 1]).toBe("5");
  });
});
