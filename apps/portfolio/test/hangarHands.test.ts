import {
  type Intersection,
  Object3D,
  Quaternion,
  Raycaster,
  Vector3,
} from "three";
import { beforeEach, describe, expect, it } from "vitest";
import { SceneTouch } from "@/headset/SceneHand";
import { ParkedLevers } from "@/headset/ParkedLevers";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { flight } from "@/jet/settings";

/** The scene's own events, as React Three Fiber answers them. */
const createEvents = () => {
  const told: string[] = [];
  const events: Record<string, unknown> = {
    compute: () => {},
    handlers: Object.fromEntries(
      [
        "onPointerMove",
        "onPointerDown",
        "onPointerUp",
        "onClick",
        "onWheel",
        "onPointerCancel",
      ].map((name) => [
        name,
        (event: { target: { setPointerCapture: () => void } }) => {
          told.push(name);
          if (name === "onPointerDown" && isSlider) {
            event.target.setPointerCapture();
          }
        },
      ]),
    ),
  };
  let isSlider = false;
  const store = {
    getState: () => ({
      events,
      setEvents: (next: object) => Object.assign(events, next),
    }),
  };

  return {
    store: store as never,
    told,
    events,
    holdSlider: () => {
      isSlider = true;
    },
  };
};

describe("a hand on what answers a mouse in the hangar", () => {
  it("presses it as a mouse does, down, up and then a click", () => {
    const { store, told } = createEvents();
    const touch = new SceneTouch(store);
    const hand = touch.createHand();

    hand.reach(new Raycaster());
    hand.take();
    hand.letGo(true);

    expect(told).toStrictEqual([
      "onPointerMove",
      "onPointerDown",
      "onPointerUp",
      "onClick",
    ]);
  });

  it("lets go of a slider at once, as no frame of the window comes", () => {
    const { store, told, holdSlider } = createEvents();
    const touch = new SceneTouch(store);
    const hand = touch.createHand();

    holdSlider();
    hand.take();
    hand.letGo(false);

    expect(told.at(-1)).toBe("onPointerCancel");
  });

  it("shares the scene with the other, and is on another thing at once", () => {
    const { store, events } = createEvents();
    const touch = new SceneTouch(store);
    const [first, second] = [touch.createHand(), touch.createHand()];
    const monitor = { distance: 1, object: new Object3D() } as Intersection;
    const jet = { distance: 5, object: new Object3D() } as Intersection;

    first!.isFirst = true;
    expect(first!.note([monitor])).toStrictEqual([monitor]);
    // Of one thing the first hand alone is told
    expect(second!.note([monitor])).toStrictEqual([]);
    expect(second!.note([jet])).toStrictEqual([jet]);
    expect(events.filter).toBeTypeOf("function");
  });

  it("gives the page's mouse its own aim back", () => {
    const { store, events } = createEvents();
    const { compute } = events;
    const touch = new SceneTouch(store);

    expect(events.compute).not.toBe(compute);
    touch.dispose();
    expect(events.compute).toBe(compute);
  });
});

/** A controller, and where its hand is in the seat. */
const createController = () => {
  const buttons = Array.from({ length: 6 }, () => ({ value: 0 }));
  const axes = [0, 0, 0, 0];

  return {
    axes,
    squeeze: (value: number) => void (buttons[1]!.value = value),
    hand: {
      place: new Vector3(),
      attitude: new Quaternion(),
      isTracked: true,
      isTaken: false,
      get isSqueezed() {
        return buttons[1]!.value > 0.5;
      },
      source: { gamepad: { buttons, axes } } as unknown as XRInputSource,
    },
  };
};

const createSeat = () => {
  const left = createController();
  const right = createController();
  const grips = new ParkedLevers();
  const step = () => grips.track({ left: left.hand, right: right.hand }, 0.1);

  return { left, right, grips, step };
};

const parkJet = (): void => {
  flight.set({ throttle: 0.5, roll: 0, pitch: 0, yaw: 0 });
};

describe("the parked jet's stick and throttle in two hands", () => {
  beforeEach(parkJet);

  it("stay where they are for a hand that has a switch", () => {
    const { left, step } = createSeat();
    const { throttle } = flight.values;

    left.hand.isTaken = true;
    left.squeeze(1);
    step();
    left.hand.place.z -= 0.1;
    step();
    expect(flight.values.throttle).toBe(throttle);
  });

  it("have both at once, each by the hand that squeezes its grip", () => {
    const { left, right, grips, step } = createSeat();

    left.squeeze(1);
    right.squeeze(1);
    step();
    expect(grips.isHolding("left")).toBe(true);
    expect(grips.isHolding("right")).toBe(true);

    left.hand.place.z = -0.05;
    right.hand.attitude.setFromAxisAngle(new Vector3(0, 0, 1), -0.3);
    step();
    expect(flight.values.throttle).toBeGreaterThan(0.6);
    // Fine near the middle, as in the air
    expect(flight.values.roll).toBeGreaterThan(0.1);
    expect(flight.values.roll).toBeLessThan(0.46);
  });

  it("stay, and spring back, where they are let go", () => {
    const { left, right, step } = createSeat();

    left.squeeze(1);
    right.squeeze(1);
    step();
    left.hand.place.z = 0.05;
    right.axes[2] = 1;
    step();

    const { throttle } = flight.values;

    left.squeeze(0);
    right.squeeze(0);
    right.axes[2] = 0;
    left.hand.place.z = -1;
    step();
    expect(flight.values.throttle).toBe(throttle);
    expect(useCockpit.getState().isLetGo).toBe(true);
  });
});

describe("the thumbs over the parked jet's stick and throttle", () => {
  beforeEach(parkJet);

  it("move them, but for the throttle that a hand holds", () => {
    const { left, right, grips, step } = createSeat();

    left.axes[3] = -1;
    step();
    expect(grips.push).toBeNull();

    const { throttle } = flight.values;

    expect(throttle).toBeGreaterThan(0.5);
    left.squeeze(1);
    right.squeeze(1);
    right.axes[2] = 1;
    step();
    // The one thumb has the cursor then, and the other the pedals
    expect(flight.values.throttle).toBe(throttle);
    expect(grips.push).toEqual({ across: 0, down: -1 });
    expect(flight.values).toMatchObject({ roll: 0, yaw: 1 });
  });

  it("have the throttle still held by a hand that is out of sight", () => {
    const { left, grips, step } = createSeat();

    left.squeeze(1);
    step();
    left.hand.isTracked = false;
    left.hand.place.z = -1;
    left.axes[3] = -1;
    step();
    expect(grips.isHolding("left")).toBe(true);
    expect(flight.values.throttle).toBeCloseTo(0.5);
    left.squeeze(0);
    step();
    expect(grips.isHolding("left")).toBe(false);
  });
});
