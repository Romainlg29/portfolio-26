import {
  Box3,
  Group,
  Mesh,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Vector3,
} from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@/deck/board";
import { CockpitHand } from "@/headset/CockpitHand";
import { putInReach } from "@/headset/cockpitInReach";
import { Fingertip } from "@/headset/Fingertip";
import { leanOf } from "@/headset/lean";
import { useBoardOnScreen } from "@/jet/cockpit/boardOnScreen";
import { CockpitAim, createReached } from "@/jet/cockpit/CockpitAim";
import { type ControlId, controlNamed } from "@/jet/cockpit/controls";
import { useCockpit } from "@/jet/cockpit/useCockpit";

const CENTIMETER = 0.01;
/** Where each control of the test's cockpit is, from left to right. */
const PLACES = { menu: 0, trigger: 0.5, "flood-light": 1, battery: 1.5 };

const createAim = (screens: never[] = []): CockpitAim => {
  const model = new Group();

  for (const [id, x] of Object.entries(PLACES)) {
    const node = new Object3D();

    node.name = controlNamed(id as ControlId).node;
    node.position.set(x, 0, -1);
    node.userData.touchBox = new Box3(
      new Vector3(-CENTIMETER, -CENTIMETER, -CENTIMETER),
      new Vector3(CENTIMETER, CENTIMETER, CENTIMETER),
    );
    model.add(node);
  }
  model.updateMatrixWorld();

  return new CockpitAim(
    {} as HTMLCanvasElement,
    new PerspectiveCamera(),
    model,
    screens,
  );
};

/** A hand held out along the nose, a little before the controls. */
const holdOut = (x: number, far = 0.25) => ({
  raycaster: new Raycaster(
    new Vector3(x, 0, -0.8),
    new Vector3(0, 0, -1),
    0,
    far,
  ),
  place: new Vector3(x, 0, -0.8),
  twistRadians: 0,
});

let takeAway = (): void => {};

const sitDown = (screens?: never[]): CockpitHand => {
  takeAway = putInReach(createAim(screens));

  return new CockpitHand();
};

afterEach(() => {
  takeAway();
  useCockpit.setState(useCockpit.getInitialState());
  useBoardOnScreen.setState(useBoardOnScreen.getInitialState());
});

describe("a finger that comes to a thing", () => {
  it("presses it once, and again only after it was lifted", () => {
    const finger = new Fingertip();
    const comes = [0.05, 0.001, -0.02, 0.005, 0.001].map((meters) =>
      finger.follow(meters),
    );

    // One that trembles on it has not left it
    expect(comes).toEqual([false, true, false, false, false]);
    expect(finger.follow(0.02)).toBe(false);
    expect(finger.hasLeft).toBe(true);
    expect(finger.follow(0)).toBe(true);
  });

  it("presses nothing that it was in already, or came to from behind", () => {
    const finger = new Fingertip();

    expect(finger.follow(null)).toBe(false);
    expect(finger.follow(-0.03)).toBe(false);
  });
});

describe("a hand held out to the cockpit", () => {
  it("is on a switch that is near, and on nothing farther", () => {
    const hand = sitDown();

    // Its box is a little larger to a hand than it is
    expect(hand.reach(holdOut(0))).toBeCloseTo(0.2 - 0.018);
    expect(hand.found?.control?.id).toBe("menu");
    expect(hand.reach(holdOut(0, 0.1))).toBeNull();
    expect(hand.reach(holdOut(0.2))).toBeNull();
    expect(hand.found).toBeNull();
  });

  it("presses a button by a finger, and no switch", () => {
    const hand = sitDown();
    const isOn = () => useCockpit.getState().switchedOn.has("battery");
    const before = isOn();

    hand.reach(holdOut(PLACES.menu));
    hand.touch(holdOut(PLACES.menu));
    expect(useCockpit.getState().pressed.has("menu")).toBe(true);

    // A switch wants to be gripped
    hand.reach(holdOut(PLACES.battery));
    hand.touch(holdOut(PLACES.battery));
    expect(isOn()).toBe(before);
  });

  it("never presses what is on the stick: it would fire", () => {
    const hand = sitDown();

    expect(hand.reach(holdOut(PLACES.trigger))).toBeNull();
    hand.touch(holdOut(PLACES.trigger));
    hand.take(holdOut(PLACES.trigger));
    expect(useCockpit.getState().pressed.has("trigger")).toBe(false);
  });

  it("turns a knob as it is turned itself, to the right for more", () => {
    const hand = sitDown();
    const share = () => useCockpit.getState().knobs["flood-light"] ?? 0;
    const place = holdOut(PLACES["flood-light"]);

    useCockpit.setState(({ knobs }) => ({
      knobs: { ...knobs, "flood-light": 0.3 },
    }));
    hand.reach(place);
    hand.take(place);
    hand.reach({ ...place, twistRadians: -0.5 });
    expect(share()).toBeGreaterThan(0.4);

    const turned = share();

    hand.letGo();
    expect(share()).toBe(turned);
  });

  it("is on the menu's screen from anywhere, past the switches", () => {
    const mesh = new Mesh(new PlaneGeometry(1, 0.5));

    mesh.position.z = -3;
    mesh.updateMatrixWorld();

    const aim = createAim([{ mesh }] as never[]);
    const found = createReached();
    const { raycaster } = holdOut(0, Infinity);

    expect(aim.screenAlong(raycaster, found)).toBe(true);
    expect(found.point?.across).toBeCloseTo(0.5);
    expect(found.distance).toBeCloseTo(2.2);

    const hand = sitDown([
      { mesh, console: { regionAt: vi.fn<() => null>(() => null) } },
    ] as never[]);

    // Only that there is one counts
    useBoardOnScreen.setState({ board: {} as Board });
    expect(hand.reach(holdOut(0, Infinity))).toBeCloseTo(2.2);
    expect(hand.found?.control).toBeNull();
  });
});

describe("the lean of a hand on the stick", () => {
  const at = (x: number, z: number, attitude = new Quaternion()) => ({
    place: new Vector3(x, 0, z),
    attitude,
  });

  it("counts an arm that moves as it does a wrist that turns", () => {
    const lean = { pitch: 0, roll: 0 };

    leanOf(at(0.07, 0.14), at(0, 0), lean);
    expect(lean).toMatchObject({ roll: 0.5, pitch: 1 });

    const wrist = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.25);

    leanOf(at(0, 0, wrist), at(0, 0), lean);
    expect(lean.pitch).toBeCloseTo(0.5, 2);
    expect(lean.roll).toBeCloseTo(0);
  });
});
