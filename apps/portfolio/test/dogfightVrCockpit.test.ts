import {
  Box3,
  CustomBlending,
  Group,
  Mesh,
  PlaneGeometry,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  SrcColorFactor,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { OWN_METERS } from "@/dogfight/clouds/cloudView";
import type { HeadLook } from "@/dogfight/combat/HeadLook";
import { SeatHand } from "@/dogfight/seat/SeatHand";
import { NightSight } from "@/dogfight/vr/NightSight";
import { ORDER } from "@/dogfight/vr/overlay";
import { Pointers, type ReachedPicture } from "@/dogfight/vr/Pointers";
import { CockpitAim, createReached } from "@/jet/cockpit/CockpitAim";
import { controlNamed } from "@/jet/cockpit/controls";

describe("the night view in a headset", () => {
  it("is round the head, however the jet lies, and only when it is on", () => {
    const night = new NightSight();
    const inside = new Group();
    const camera = new PerspectiveCamera();

    inside.position.set(10, 20, 30);
    inside.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), 1);
    inside.add(night);
    camera.position.set(1, 2, 3);
    camera.updateMatrixWorld();

    night.follow(camera, inside, false);
    expect(night.visible).toBe(false);

    night.follow(camera, inside, true);
    inside.updateMatrixWorld();
    expect(night.visible).toBe(true);
    expect(
      night.getWorldPosition(new Vector3()).distanceTo(camera.position),
    ).toBeCloseTo(0);
  });

  it("tints what is past the pilot's jet, under all that is read", () => {
    const { material, geometry, renderOrder } = new NightSight();

    geometry.computeBoundingSphere();
    expect(geometry.boundingSphere!.radius).toBeCloseTo(OWN_METERS);
    expect(material).toMatchObject({
      depthTest: true,
      depthWrite: false,
      blending: CustomBlending,
      blendDst: SrcColorFactor,
    });
    expect(renderOrder).toBeLessThan(ORDER.blackout);
    expect(renderOrder).toBeLessThan(ORDER.visor);
    expect(renderOrder).toBeLessThan(ORDER.ray);
  });
});

/** One hand held out along the nose, by a cockpit with nothing else in it. */
const holdOutHand = (picture: ReachedPicture) => {
  const cockpit = {
    reachAlong: vi.fn<() => boolean>(() => false),
    pointAlong: () => false,
    lightReached: () => {},
    pressReached: () => {},
  };
  const session = {
    addEventListener: () => {},
    inputSources: [
      {
        handedness: "right",
        gamepad: { buttons: [{ value: 0 }, { value: 0 }] },
      },
    ],
  };
  const pointers = new Pointers(session as never, picture);

  pointers.track(
    {
      getPose: () => ({
        transform: { position: new Vector3(), orientation: new Quaternion() },
      }),
    } as never,
    {} as never,
  );
  pointers.reach(cockpit, false);

  return { pointers, cockpit };
};

describe("a hand on the missile's picture", () => {
  it("puts it away, and presses nothing behind it", () => {
    const close = vi.fn<() => void>();
    const { pointers, cockpit } = holdOutHand({
      distanceAlong: () => 0.1,
      close,
    });

    expect(cockpit.reachAlong).not.toHaveBeenCalled();
    expect(pointers.press("left", false)).toBe(false);
    expect(close).not.toHaveBeenCalled();
    expect(pointers.press("right", false)).toBe(true);
    expect(close).toHaveBeenCalledOnce();
  });

  it("is on the cockpit where there is no picture", () => {
    const close = vi.fn<() => void>();
    const { pointers, cockpit } = holdOutHand({
      distanceAlong: () => null,
      close,
    });

    expect(cockpit.reachAlong).toHaveBeenCalled();
    expect(pointers.press("right", false)).toBe(false);
    expect(close).not.toHaveBeenCalled();
  });
});

/** A cockpit of one switch a metre ahead, the throttle beside it. */
const createCockpit = () => {
  const model = new Group();
  const boxed = (name: string, x: number) => {
    const node = new Object3D();

    node.name = name;
    node.position.set(x, 0, -1);
    node.userData.touchBox = new Box3(
      new Vector3(-0.01, -0.01, -0.01),
      new Vector3(0.01, 0.01, 0.01),
    );
    model.add(node);
  };

  boxed(controlNamed("menu").node, 0);
  boxed(controlNamed("throttle").node, 0.5);
  model.updateMatrixWorld();

  const aim = new CockpitAim(
    {} as HTMLCanvasElement,
    new PerspectiveCamera(),
    model,
    [],
  );
  const hand = new SeatHand({} as HeadLook);

  hand.reachInto(aim);

  return hand;
};

const rayFrom = (x: number, far = 0.25): Raycaster => {
  const ray = new Raycaster(new Vector3(x, 0, -0.8), new Vector3(0, 0, -1));

  ray.far = far;

  return ray;
};

describe("a hand held out to the cockpit", () => {
  it("is on a switch that is near, and on nothing farther", () => {
    const hand = createCockpit();
    const found = createReached();

    expect(hand.reachAlong(rayFrom(0), found)).toBe(true);
    expect(found.control?.id).toBe("menu");
    // Its box is a little larger to a hand than it is
    expect(found.distance).toBeCloseTo(0.2 - 0.018);
    expect(hand.reachAlong(rayFrom(0, 0.1), found)).toBe(false);
    expect(hand.reachAlong(rayFrom(0.2), found)).toBe(false);
  });

  it("leaves the lever to whoever holds it", () => {
    expect(createCockpit().reachAlong(rayFrom(0.5), createReached())).toBe(
      false,
    );
  });

  it("points at the menu's screen from anywhere, past the switches", () => {
    const mesh = new Mesh(new PlaneGeometry(1, 0.5));

    mesh.position.z = -3;
    mesh.updateMatrixWorld();

    const aim = new CockpitAim(
      {} as HTMLCanvasElement,
      new PerspectiveCamera(),
      new Group(),
      [{ mesh } as never],
    );
    const found = createReached();

    expect(aim.screenAlong(rayFrom(0, Infinity), found)).toBe(true);
    expect(found.point?.across).toBeCloseTo(0.5);
    expect(found.distance).toBeCloseTo(2.2);
    expect(aim.screenAlong(rayFrom(0.6, Infinity), found)).toBe(false);
    expect(found.point).toBeNull();
  });
});
