import { describe, expect, it } from "vitest";
import { FEELS } from "@/dogfight/haptics/feels";
import { SwitchHold, TICK_CLASS } from "@/dogfight/haptics/holdTicks";
import { LoneTap } from "@/dogfight/haptics/tapTicks";
import { TickRun, ticksOf } from "@/dogfight/haptics/TickRun";
import { Vibrator } from "@/dogfight/haptics/Vibrator";
import { keepTouch } from "@/dogfight/menu/keepTouch";

/** A phone that can only tick, and whose vibrations became ticks. */
const createPhone = () => {
  const run = new TickRun();
  let now = 0;
  const vibrator = new Vibrator((pattern) =>
    run.play(pattern === 0 ? [] : [pattern].flat(), now),
  );

  return {
    vibrator,
    at: (milliseconds: number) => {
      now = milliseconds;

      return now;
    },
    take: (milliseconds: number) => run.take(milliseconds),
  };
};

/** How many ticks a thumb feels that moves sixty times a second. */
const countMoving = (
  take: (milliseconds: number) => boolean,
  from: number,
  until: number,
): number => {
  let count = 0;

  for (let now = from; now < until; now += 16) if (take(now)) count += 1;

  return count;
};

describe("a pattern as ticks", () => {
  it("has one for the shortest part, and a buzz for a long one", () => {
    expect(ticksOf([14])).toEqual([0]);
    expect(ticksOf([12, 48, 12, 48])).toEqual([0, 60]);
    expect(ticksOf([60, 40, 30])).toEqual([0, 26, 52, 100, 126]);
    expect(ticksOf([])).toEqual([]);
  });

  it("feels stronger for what is stronger", () => {
    const { press, launch, struck, crash } = FEELS;
    const counts = [press, launch, struck, crash].map(
      ({ pattern }) => ticksOf(pattern).length,
    );

    expect(counts).toEqual(counts.toSorted((one, other) => one - other));
    expect(new Set(counts).size).toBe(counts.length);
  });
});

describe("what is felt on an iPhone by the thumb that steers", () => {
  it("is a hit, a launch and a warning, and not only a key", () => {
    for (const name of ["struck", "round", "launch", "warning"] as const) {
      const phone = createPhone();

      phone.vibrator.feel(name, phone.at(1000));
      expect(countMoving(phone.take, 1000, 1700)).toBeGreaterThan(1);
    }
  });

  it("is over with what is felt", () => {
    const phone = createPhone();

    phone.vibrator.feel("struck", phone.at(0));
    phone.take(0);
    phone.vibrator.stop();
    expect(countMoving(phone.take, 10, 500)).toBe(0);
  });

  it("comes a little late from a thumb at rest, and never much", () => {
    const phone = createPhone();

    phone.vibrator.feel("round", phone.at(0));
    expect(phone.take(300)).toBe(true);
    expect(phone.take(301)).toBe(false);

    phone.vibrator.feel("round", phone.at(1000));
    expect(phone.take(1800)).toBe(false);
  });
});

describe("the switch under a finger", () => {
  it("is on the finger's other side for each tick, and stays for none", () => {
    const hold = new SwitchHold();
    const begin = hold.begin(1000);
    const places = [1300, 1316, 1332].map((now) => hold.move(now, () => true));

    expect(places.map((place) => Math.sign(place ?? 0))).toEqual([-1, 1, -1]);
    expect(begin).toBeGreaterThan(0);
    expect(hold.move(1348, () => false)).toBeNull();
  });

  it("takes no tick before Safari follows the finger", () => {
    const run = new TickRun();
    const hold = new SwitchHold();

    hold.begin(1000);
    run.play([14], 1000);
    expect(hold.move(1100, (now) => run.take(now))).toBeNull();
    expect(hold.move(1240, (now) => run.take(now))).not.toBeNull();
  });
});

describe("a tap that Safari lets a page tick for", () => {
  const at = { x: 100, y: 100 };

  it("is of one finger alone, in place", () => {
    const tap = new LoneTap();

    tap.begin(1, at);
    expect(tap.end(0, { x: 104, y: 98 })).toBe(true);
    tap.begin(1, at);
    expect(tap.end(0, { x: 160, y: 100 })).toBe(false);
  });

  it("is none while another finger is or was down", () => {
    const tap = new LoneTap();

    tap.begin(1, at);
    tap.begin(2, at);
    expect(tap.end(1, at)).toBe(false);
    expect(tap.end(0, at)).toBe(false);
  });
});

describe("the stick with a switch over it", () => {
  it("leaves a touch to the switch, which only ticks if it has it", () => {
    const place = new EventTarget();
    const leave = keepTouch(place);

    Object.assign(place, { className: TICK_CLASS });
    expect(
      place.dispatchEvent(new Event("touchstart", { cancelable: true })),
    ).toBe(true);
    leave();
  });
});
