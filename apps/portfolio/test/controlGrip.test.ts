import {
  Box3,
  Group,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import { afterEach, describe, expect, it } from "vitest";
import { putInReach } from "@/headset/cockpitInReach";
import { ControlGrip, type Pincer } from "@/headset/ControlGrip";
import { CockpitAim } from "@/jet/cockpit/CockpitAim";
import { type ControlId, controlNamed } from "@/jet/cockpit/controls";
import { heldAt } from "@/jet/cockpit/heldControls";
import { useCockpit } from "@/jet/cockpit/useCockpit";

const DEGREE = Math.PI / 180;
/** Each control stands up from its hinge, which turns about x. */
const LEVER_METERS = 0.02;
const NOWHERE = new Vector3(0, 0, 5);

type Row = { id: ControlId; x: number; limits: [number, number]; at?: number };

const ROWS: readonly Row[] = [
  { id: "battery", x: 0, limits: [-25, 25], at: 25 },
  { id: "master-arm", x: 0.2, limits: [-25, 25], at: 25 },
  { id: "arm-guard", x: 0.2, limits: [0, 100] },
  { id: "flood-light", x: 0.4, limits: [-150, 150] },
  { id: "menu", x: 0.6, limits: [0, 0.003] },
];

let takeAway = (): void => {};

/** The jet may be anywhere, turned anyhow: its cockpit is all in its frame. */
const sitDown = (): Object3D => {
  const jet = new Group();

  jet.position.set(100, 20, -50);
  jet.rotation.set(0.4, 1.1, -0.3);
  for (const { id, x, limits, at = 0 } of ROWS) {
    const hinge = new Object3D();
    const node = new Object3D();
    const [min, max] = limits;

    node.name = controlNamed(id).node;
    node.rotation.x = at * DEGREE;
    node.userData = {
      min,
      max,
      touchBox: new Box3(
        new Vector3(-0.004, 0, -0.004),
        new Vector3(0.004, LEVER_METERS, 0.004),
      ),
    };
    hinge.position.x = x;
    hinge.add(node);
    jet.add(hinge);
  }
  jet.updateMatrixWorld(true);
  takeAway = putInReach(
    new CockpitAim({} as HTMLCanvasElement, new PerspectiveCamera(), jet, []),
  );

  return jet;
};

/** A hand in the jet's own frame. */
const handAt = (jet: Object3D, place: Vector3, twistRadians = 0): Pincer => ({
  pinch: jet.localToWorld(place.clone()),
  turn: jet
    .getWorldQuaternion(new Quaternion())
    .multiply(
      new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), twistRadians),
    ),
});

/** The end of a switch that leans so many degrees. */
const endAt = (x: number, degrees: number): Vector3 =>
  new Vector3(
    x,
    LEVER_METERS * Math.cos(degrees * DEGREE),
    LEVER_METERS * Math.sin(degrees * DEGREE),
  );

const isOn = (id: ControlId): boolean =>
  useCockpit.getState().switchedOn.has(id);

const putOn = (id: ControlId, on: boolean): void =>
  useCockpit.setState(({ switchedOn }) => {
    const next = new Set(switchedOn);

    if (on) next.add(id);
    else next.delete(id);

    return { switchedOn: next };
  });

afterEach(() => {
  takeAway();
  useCockpit.setState(useCockpit.getInitialState());
});

describe("a hand that takes a switch", () => {
  it("flicks it as it moves past the middle, once, and back", () => {
    const jet = sitDown();
    const grip = new ControlGrip();

    putOn("battery", false);
    grip.seek(handAt(jet, endAt(0, 25)), NOWHERE);
    expect(grip.control?.id).toBe("battery");
    expect(grip.take("grip", handAt(jet, endAt(0, 25)))).toBe(true);

    // Gripped alone it does nothing
    expect(grip.follow(handAt(jet, endAt(0, 25)))).toBe(false);
    expect(grip.follow(handAt(jet, endAt(0, 10)))).toBe(false);
    expect(heldAt("battery")).toBeLessThan(20);
    expect(heldAt("battery")).toBeGreaterThan(0);
    expect(isOn("battery")).toBe(false);

    expect(grip.follow(handAt(jet, endAt(0, -20)))).toBe(true);
    expect(grip.follow(handAt(jet, endAt(0, -22)))).toBe(false);
    expect(isOn("battery")).toBe(true);

    expect(grip.follow(handAt(jet, endAt(0, 20)))).toBe(true);
    expect(isOn("battery")).toBe(false);
  });

  it("tries one that falls back by itself only once", () => {
    const jet = sitDown();
    const grip = new ControlGrip();

    putOn("battery", false);
    grip.seek(handAt(jet, endAt(0, 25)), NOWHERE);
    grip.take("grip", handAt(jet, endAt(0, 25)));
    expect(grip.follow(handAt(jet, endAt(0, -20)))).toBe(true);
    putOn("battery", false);
    expect(grip.follow(handAt(jet, endAt(0, -21)))).toBe(false);
    expect(isOn("battery")).toBe(false);
  });

  it("leaves it to what is set as it lets go", () => {
    const jet = sitDown();
    const grip = new ControlGrip();
    const hand = handAt(jet, endAt(0, 25));

    grip.seek(hand, NOWHERE);
    grip.take("grip", hand);
    grip.follow(hand);
    // The trigger did not take it
    grip.letGo("trigger");
    expect(grip.isHolding).toBe(true);
    grip.letGo("grip");
    expect(grip.isHolding).toBe(false);
    expect(heldAt("battery")).toBeNull();
  });

  it("finds the guard first, and the switch once that is up", () => {
    const jet = sitDown();
    const grip = new ControlGrip();
    const hand = handAt(jet, endAt(0.2, 0));

    grip.seek(hand, NOWHERE);
    expect(grip.control?.id).toBe("arm-guard");
    grip.take("grip", hand);
    expect(grip.follow(handAt(jet, endAt(0.2, 30)))).toBe(false);
    expect(grip.follow(handAt(jet, endAt(0.2, 80)))).toBe(true);
    expect(isOn("arm-guard")).toBe(true);
    grip.letGo("grip");

    grip.seek(handAt(jet, endAt(0.2, 25)), NOWHERE);
    expect(["master-arm", "arm-guard"]).toContain(grip.control?.id);
  });
});

describe("a hand that takes a knob", () => {
  it("turns it by the wrist, clockwise for more", () => {
    const jet = sitDown();
    const grip = new ControlGrip();
    const middle = new Vector3(0.4, LEVER_METERS / 2, 0);
    const share = () => useCockpit.getState().knobs["flood-light"]!;

    useCockpit.setState(({ knobs }) => ({
      knobs: { ...knobs, "flood-light": 0.4 },
    }));
    grip.seek(handAt(jet, middle), NOWHERE);
    grip.take("grip", handAt(jet, middle));
    grip.follow(handAt(jet, middle));
    expect(share()).toBeCloseTo(0.4);

    grip.follow(handAt(jet, middle, -45 * DEGREE));
    expect(share()).toBeGreaterThan(0.55);
    grip.follow(handAt(jet, middle, 170 * DEGREE));
    expect(share()).toBe(0);
  });
});

describe("a hand on a lever", () => {
  const STICK = new Vector3(0.05, 0.05, 0.3);

  const createSeat = (): Object3D => {
    const jet = sitDown();
    const stick = new Object3D();

    takeAway();
    stick.name = "VR_Grip_Stick_R";
    stick.position.copy(STICK);
    jet.add(stick);
    jet.updateMatrixWorld(true);
    takeAway = putInReach(
      new CockpitAim({} as HTMLCanvasElement, new PerspectiveCamera(), jet, []),
    );

    return jet;
  };

  it("has the lever, whatever its fingers come by", () => {
    const jet = createSeat();
    const grip = new ControlGrip();
    const fingers = handAt(jet, endAt(0, 25));

    grip.seek(fingers, jet.localToWorld(STICK.clone()));
    expect(grip.lever).toBe("right");
    expect(grip.control).toBeNull();
  });

  it("takes a switch at its fingers when it is only by the lever", () => {
    const jet = createSeat();
    const grip = new ControlGrip();
    const palm = STICK.clone().add(new Vector3(0, 0, -0.075));

    grip.seek(handAt(jet, endAt(0, 25)), jet.localToWorld(palm.clone()));
    expect(grip.control?.id).toBe("battery");
    expect(grip.lever).toBeNull();

    grip.seek(handAt(jet, NOWHERE), jet.localToWorld(palm));
    expect(grip.lever).toBe("right");
  });
});

describe("a hand by something else", () => {
  it("takes no button, nor what is out of its reach", () => {
    const jet = sitDown();
    const grip = new ControlGrip();
    const byButton = handAt(jet, endAt(0.6, 0));

    grip.seek(byButton, NOWHERE);
    expect(grip.control).toBeNull();
    expect(grip.take("grip", byButton)).toBe(false);

    grip.seek(handAt(jet, new Vector3(0, 0.08, 0)), NOWHERE);
    expect(grip.control).toBeNull();
  });
});
