import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { press } from "@/jet/cockpit/actions";
import {
  paintWideScreen,
  wideScreenTiles,
} from "@/jet/cockpit/paintWideScreen";
import { Painter } from "@/consoles/Painter";
import { shownTrack } from "@/jet/cockpit/pages/radar";
import { lockedTrack } from "@/jet/cockpit/pages/sensorParts";
import { paintName } from "@/jet/cockpit/pages/symbols";
import {
  type PageId,
  PAGES,
  showPage,
  useCockpit,
} from "@/jet/cockpit/useCockpit";
import { liveOf } from "@/jet/cockpit/useLivePage";
import { chosenWeapon } from "@/jet/cockpit/weapon";
import { useLoadout } from "@/jet/hardpoints";
import {
  type Contact,
  exercise,
  inPicture,
  lockTrack,
  lookTo,
  missileWarning,
  observe,
  onBearingScope,
  onPlan,
  pickNearest,
  recording,
  selectTrack,
  sweepShare,
  tracksAt,
  turnGaze,
  useSensors,
  useWeightOnWheels,
} from "@/jet/sensors";
import { flyRacetrack } from "@/jet/sensors/racetrack";

const cockpit = useCockpit.getState();
const sensors = useSensors.getState();

beforeEach(() => {
  useCockpit.setState(cockpit, true);
  useSensors.setState(sensors, true);
  useWeightOnWheels.setState({ isOnWheels: true });
  recording.seconds = 20;
});

/** In the air the pilot has the radar on, and the exercise round them. */
const fly = (): void => {
  useWeightOnWheels.setState({ isOnWheels: false });
  press("radar");
};

const contact = (change: Partial<Contact> = {}): Contact => ({
  id: "01",
  kind: "fighter",
  allegiance: "hostile",
  eastMeters: 0,
  northMeters: 40_000,
  altitudeMeters: 0,
  headingDegrees: 180,
  metersPerSecond: 300,
  ...change,
});

const only = (change: Partial<Contact> = {}, isRadarOn = true) =>
  observe([contact(change)], isRadarOn)[0];

describe("a racetrack", () => {
  const track = {
    eastMeters: 1000,
    northMeters: -2000,
    headingDegrees: 70,
    legMeters: 9000,
    radiusMeters: 2000,
    startMeters: 500,
  };

  it("is flown without a jump, the way it points", () => {
    const step = 50;

    for (let flown = 0; flown < 60_000; flown += step) {
      const from = flyRacetrack(track, flown);
      const to = flyRacetrack(track, flown + step);
      const east = to.eastMeters - from.eastMeters;
      const north = to.northMeters - from.northMeters;
      const heading = (from.headingDegrees * Math.PI) / 180;
      const ahead = east * Math.sin(heading) + north * Math.cos(heading);

      expect(Math.hypot(east, north)).toBeCloseTo(step, 0);
      expect(ahead).toBeGreaterThan(step * 0.99);
    }
  });
});

describe("the exercise", () => {
  it("is the same for the same second", () => {
    expect(exercise.contactsAt(321.5)).toEqual(exercise.contactsAt(321.5));
  });

  it("never has one contact twice, nor one that stands on the jet", () => {
    for (let seconds = 0; seconds < 900; seconds += 7) {
      const contacts = exercise.contactsAt(seconds);

      expect(new Set(contacts.map(({ id }) => id)).size).toBe(contacts.length);
      for (const { eastMeters, northMeters } of contacts) {
        expect(Math.hypot(eastMeters, northMeters)).toBeGreaterThan(1000);
      }
    }
  });

  it("launches a missile that comes nearer, then is gone", () => {
    const warnings = [80, 100, 120, 140, 150].map((seconds) =>
      missileWarning(tracksAt(exercise, seconds, true)),
    );

    expect(warnings[0]).toBeNull();
    expect(warnings[1]!.track.rangeMeters).toBeGreaterThan(
      warnings[2]!.track.rangeMeters,
    );
    expect(warnings[2]!.secondsLeft).toBeGreaterThan(warnings[3]!.secondsLeft);
    expect(warnings[4]).toBeNull();
  });
});

describe("the sensors", () => {
  it("measure a contact from the nose", () => {
    const track = only({
      eastMeters: 10_000,
      northMeters: 10_000,
      altitudeMeters: 10_000,
      headingDegrees: 225,
    })!;

    expect(track.bearingDegrees).toBeCloseTo(45);
    expect(track.elevationDegrees).toBeCloseTo(35.26, 1);
    expect(track.rangeMeters).toBeCloseTo(17_320.5, 0);
    expect(track.closureMetersPerSecond).toBeCloseTo(300 * Math.sqrt(2 / 3), 0);
  });

  it("see no farther to the side, or away, than each can", () => {
    expect(only()!.seenBy).toMatchObject({ radar: true, infrared: true });
    expect(only({}, false)!.seenBy.radar).toBe(false);
    // Behind, only its own radar gives it away
    expect(only({ northMeters: -40_000 })!.seenBy).toEqual({
      radar: false,
      infrared: false,
      warning: true,
      link: false,
    });
    expect(only({ kind: "bomber", northMeters: -40_000 })).toBeUndefined();
  });

  it("have a wingman tell of what is near to it", () => {
    const friend = contact({ id: "02", allegiance: "friendly" });
    const tracks = observe(
      [friend, contact({ eastMeters: 9000 }), contact({ northMeters: 1e5 })],
      true,
    );

    expect(tracks.map(({ seenBy }) => seenBy.link)).toEqual([
      true,
      true,
      false,
    ]);
  });
});

describe("the scopes", () => {
  const area = { x: 100, y: 50, width: 300, height: 120 };
  const reach = { reachDegrees: 60, scaleMeters: 80_000 };

  it("put bearing across and range up", () => {
    const at = (bearingDegrees: number, rangeMeters: number) =>
      onBearingScope({ bearingDegrees, rangeMeters }, area, reach);

    expect(at(0, 40_000)).toEqual({ x: 250, y: 110 });
    expect(at(-60, 0)).toEqual({ x: 100, y: 170 });
    expect(at(61, 1000)).toBeNull();
    expect(at(0, 81_000)).toBeNull();
  });

  it("put the nose up on the plan", () => {
    const { x, y } = onPlan(
      { bearingDegrees: 90, rangeMeters: 1000 },
      { x: 10, y: 20 },
      0.01,
    );

    expect(x).toBeCloseTo(20);
    expect(y).toBeCloseTo(20);
  });

  it("have in the middle of a picture what it looks at", () => {
    const gaze = { bearingDegrees: 40, elevationDegrees: 20, fieldDegrees: 30 };
    const middle = inPicture(gaze, gaze, area)!;
    const edge = inPicture(
      { bearingDegrees: 15, elevationDegrees: 0 },
      { bearingDegrees: 0, elevationDegrees: 0, fieldDegrees: 30 },
      area,
    )!;

    expect(middle.x).toBeCloseTo(250);
    expect(middle.y).toBeCloseTo(110);
    expect(edge.x).toBeCloseTo(400);
    expect(
      inPicture({ bearingDegrees: -140, elevationDegrees: 0 }, gaze, area),
    ).toBeNull();
  });

  it("pick the nearest mark, and none from afar", () => {
    const marks = [
      { id: "near", at: { x: 10, y: 10 } },
      { id: "far", at: { x: 22, y: 10 } },
    ];

    expect(pickNearest(marks, { x: 17, y: 10 }, 24)?.id).toBe("far");
    expect(pickNearest(marks, { x: 15, y: 10 }, 24)?.id).toBe("near");
    expect(pickNearest(marks, { x: 90, y: 90 }, 24)).toBeNull();
  });

  it("sweep to the end and back without a jump", () => {
    expect([0, 1, 2, 3, 4].map((at) => sweepShare(at, 4))).toEqual([
      0, 0.5, 1, 0.5, 0,
    ]);
  });
});

const tileNamed = (id: string) =>
  wideScreenTiles(null).find((tile) => tile.id === id)!;

describe("the sensors' pages in the air", () => {
  beforeEach(fly);

  it("lock on the track picked, for as long as the radar is on", () => {
    showPage("radar");
    selectTrack("02");
    tileNamed("lock").activate();
    expect(lockedTrack()?.id).toBe("02");
    press("radar");
    expect(lockedTrack()).toBeNull();
    expect(tileNamed("track-02")).toBeUndefined();
    press("radar");
    expect(lockedTrack()?.id).toBe("02");
  });

  it("give the numbers of the track locked, with none picked", () => {
    useSensors.setState({ selectedId: null });
    expect(shownTrack()).toBeNull();
    lockTrack("02");
    expect(shownTrack()?.id).toBe("02");
  });

  it("let go of a track once another is picked", () => {
    lockTrack("01");
    selectTrack("02");
    expect(useSensors.getState().lockedId).toBeNull();
  });

  it("turn the infrared to a track, and no further than its ball goes", () => {
    showPage("infrared");
    tileNamed("track-01").activate();
    expect(useSensors.getState().gaze.elevationDegrees).toBeGreaterThan(5);
    lookTo(0, 0);
    turnGaze(500, -500);
    expect(useSensors.getState().gaze.bearingDegrees).toBe(75);
    expect(useSensors.getState().gaze.elevationDegrees).toBe(-25);
  });
});

describe("the weapons' part of the pages", () => {
  it("show the master arm on every one but the menus, which have all the screen", () => {
    for (const page of PAGES.filter(
      (shown) => shown !== "dogfight" && shown !== "home",
    )) {
      showPage(page);
      expect(
        wideScreenTiles(null).some(({ id }) => id.startsWith("master-arm")),
        page,
      ).toBe(true);
    }
  });

  it("show where the master arm is, and never arm the jet", () => {
    showPage("stores");
    tileNamed("master-arm-line").activate();
    expect(useCockpit.getState().pointedOut).toBe("arm-guard");
    expect(tileNamed("master-arm-line").text).toBe("MASTER SAFE");
    press("master-arm");
    expect(tileNamed("master-arm-line").text).toBe("MASTER ARM");
    press("trigger");
    expect(useCockpit.getState().message).toContain("weight on wheels");
  });

  it("have a weapon for as long as one is aboard", () => {
    useLoadout.getState().load("air");
    expect(chosenWeapon()).toBe("aam_long_range");
    useLoadout.getState().load("empty");
    expect(chosenWeapon()).toBeNull();
  });

  it("draw again only the pages that go on by themselves", () => {
    const live = () => PAGES.filter((page) => liveOf(page) !== undefined);

    expect(live()).toEqual(["home", "checklist", "infrared", "setup"]);
    fly();
    // The fuel is beside the tabs of each of them
    expect(live()).toEqual(PAGES);
  });
});

describe("a page in the hangar", () => {
  afterEach(() => void vi.restoreAllMocks());

  /** All that a page asks of its canvas, at a moment. */
  const drawAt = (page: PageId, milliseconds: number): string => {
    const calls: unknown[] = [];
    const context = new Proxy(
      { canvas: { width: 720 }, measureText: () => ({ width: 10 }) },
      {
        get: (known, name): unknown =>
          Reflect.get(known, name) ??
          ((...values: unknown[]) => void calls.push([name, ...values])),
        set: (_known, name, value) => calls.push([name, value]) > 0,
      },
    ) as unknown as CanvasRenderingContext2D;
    const painter = new Painter(context);

    vi.spyOn(performance, "now").mockReturnValue(milliseconds);
    showPage(page);
    painter.begin(222, { activeId: null, query: "" });
    paintWideScreen(null)(painter, 0);

    return JSON.stringify(calls);
  };

  it("is drawn again by itself if anything on it moves", () => {
    const moving = PAGES.filter(
      (page) => drawAt(page, 0) !== drawAt(page, 700),
    );

    expect(moving).toContain("home");
    expect(moving.filter((page) => liveOf(page) === undefined)).toEqual([]);
  });
});

describe("a track's name", () => {
  const picture = { x: 100, y: 40, width: 300, height: 140 };
  const wide = 30;

  /** Where the name ends up, from its left to its right. */
  const placeName = (x: number, y: number) => {
    let place = { left: 0, right: 0, y: 0 };
    const painter = {
      measure: () => wide,
      text: (_words: string, at: number, down: number, { align = "left" }) => {
        const left = align === "right" ? at - wide : at;

        place = { left, right: left + wide, y: down };
      },
    } as unknown as Painter;

    paintName(
      painter,
      "01 FTR",
      { x, y },
      { picture, reach: 14, size: 10, shade: "bright" },
    );

    return place;
  };

  it("is on the track's right, and on its left where the picture ends", () => {
    expect(placeName(200, 100).left).toBe(214);
    expect(placeName(390, 100).right).toBe(376);
  });

  it("stays in the picture wherever the track is", () => {
    for (const x of [100, 130, 250, 355, 370, 400]) {
      for (const y of [40, 100, 180]) {
        const place = placeName(x, y);

        expect(place.left).toBeGreaterThanOrEqual(picture.x);
        expect(place.right).toBeLessThanOrEqual(picture.x + picture.width);
        expect(place.y).toBeGreaterThan(picture.y);
        expect(place.y).toBeLessThan(picture.y + picture.height);
      }
    }
  });
});
