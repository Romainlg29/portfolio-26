import {
  ArrayCamera,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Vector3,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isCameraStill } from "@/camera/isCameraStill";
import type { ViewName } from "@/camera/stations";
import { askOnceWorn } from "@/dogfight/embed/askOnceWorn";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { useVr } from "@/dogfight/vr/useVr";
import {
  FLOOR_METERS,
  REFLECTION_LAYER,
  SCREEN_LAYER,
  WINDOW_LAYER,
} from "@/hangar/layout";
import { eyelids, openEyes, shutEyes } from "@/headset/eyelids";
import { PictureEye } from "@/headset/PictureEye";
import { SceneHand } from "@/headset/SceneHand";
import { keepEyesApart } from "@/headset/session";
import { stanceOf } from "@/headset/stances";
import { useHeadset } from "@/headset/useHeadset";
import { Wearer } from "@/headset/Wearer";

const STANDING: readonly ViewName[] = [
  "desk",
  "console",
  "jet",
  "jet-bay",
  "jet-rear",
  "jet-flames",
  "jet-nozzles",
  "doors",
];

/** A place and the way it faces, as WebXR says it. */
type Transform = {
  position: { x: number; y: number; z: number };
  orientation: Quaternion;
};

const matrixOf = ({ position: { x, y, z }, orientation }: Transform) =>
  new Matrix4().compose(
    new Vector3(x, y, z),
    orientation,
    new Vector3(1, 1, 1),
  );

/** A room that a head is in, and what the headset makes of it. */
const createRoom = (head: Transform) => {
  let space: { toBase: Matrix4 } | null = null;
  const room = {
    toBase: new Matrix4(),
    getOffsetReferenceSpace: (offset: Transform) => ({
      toBase: matrixOf(offset),
    }),
  };
  const renderer = {
    xr: {
      getReferenceSpace: () => space ?? room,
      setReferenceSpace: (next: { toBase: Matrix4 }) => {
        space = next;
      },
    },
  } as unknown as WebGPURenderer;
  const frame = {
    getViewerPose: () => ({ transform: head }),
  } as unknown as XRFrame;
  /** Where the head is in the hangar, and which way it looks */
  const readHead = () => {
    const seen = space!.toBase.clone().invert().multiply(matrixOf(head));

    return {
      place: new Vector3().setFromMatrixPosition(seen),
      ahead: new Vector3(0, 0, -1).transformDirection(seen),
    };
  };

  return { renderer, frame, readHead };
};

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal(
    "XRRigidTransform",
    class {
      readonly position: Transform["position"];
      readonly orientation: Quaternion;

      constructor(position: Transform["position"], orientation: Quaternion) {
        this.position = position;
        this.orientation = orientation;
      }
    },
  );
});

afterEach(() => {
  useHeadset.setState({ isOpen: false, wearer: null });
  eyelids.cutTo(1);
  vi.unstubAllGlobals();
});

describe("where a headset puts its wearer", () => {
  it.each(STANDING)("has their feet on the floor at %s", (view) => {
    const height = stanceOf(view).eye.y - FLOOR_METERS;

    expect(height).toBeGreaterThanOrEqual(1.09);
    expect(height).toBeLessThanOrEqual(1.51);
  });

  it("sits them in the jet where the page's camera sits", () => {
    expect(stanceOf("cockpit").eye.toArray()).toStrictEqual([0, 1.02, -3.62]);
    expect(stanceOf("cockpit").yawRadians).toBeCloseTo(0);
  });

  it.each(["desk", "cockpit"] as const)(
    "has their eyes there and level, however they stood, at %s",
    (view) => {
      const head = {
        position: { x: 0.7, y: 1.3, z: -2 },
        orientation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 2),
      };
      const { renderer, frame, readHead } = createRoom(head);
      const wearer = new Wearer(renderer, view);

      wearer.track(frame);

      const { place, ahead } = readHead();
      const { eye, yawRadians } = wearer.stance;

      expect(place.distanceTo(eye)).toBeCloseTo(0);
      expect(ahead.x).toBeCloseTo(-Math.sin(yawRadians));
      expect(ahead.y).toBeCloseTo(0);
      expect(ahead.z).toBeCloseTo(-Math.cos(yawRadians));
    },
  );
});

describe("the hangar while a headset shows it", () => {
  it("never flies the camera, for only the wearer's head moves it", () => {
    expect(isCameraStill()).toBe(false);

    useHeadset.setState({ isOpen: true });
    expect(isCameraStill()).toBe(true);
  });

  it("goes dark for them as they are taken elsewhere, and not on the page", () => {
    shutEyes();
    eyelids.step(1);
    expect(eyelids.share).toBe(1);

    useHeadset.setState({ isOpen: true });
    shutEyes();
    eyelids.step(1);
    expect(eyelids.share).toBe(0);

    openEyes();
    eyelids.step(1);
    expect(eyelids.share).toBe(1);
  });

  it("keeps its own layers off the two that three gives to the eyes", () => {
    const eyes = [1, 2];

    for (const layer of [REFLECTION_LAYER, SCREEN_LAYER, WINDOW_LAYER]) {
      expect(eyes).not.toContain(layer);
    }
  });
});

describe("the camera that the floor's picture is drawn for", () => {
  const lookFrom = (x: number): PerspectiveCamera => {
    const camera = new PerspectiveCamera(90, 1, 0.05, 120);

    camera.position.set(x, 0, 0);
    camera.updateMatrixWorld();

    return camera;
  };

  it("is the window's own on the page", () => {
    const eye = new PictureEye();
    const camera = lookFrom(0);

    expect(eye.of(camera)).toBe(camera);
    expect(eye.isDue).toBe(true);
  });

  it("follows the head in every other frame, and finds points by itself", () => {
    const eye = new PictureEye();

    eye.wear();
    eye.follow(lookFrom(1));
    expect(eye.isDue).toBe(false);
    eye.follow(lookFrom(2));
    expect(eye.isDue).toBe(true);

    // Straight ahead of it is the middle of its picture
    const ahead = new Vector3(2, 0, -5).applyMatrix4(eye.through.value);

    expect(ahead.x).toBeCloseTo(0);
    expect(ahead.y).toBeCloseTo(0);
  });

  it("stays while the head is as good as still", () => {
    const eye = new PictureEye();
    const settle = (x: number): Matrix4 => {
      eye.follow(lookFrom(x));
      eye.follow(lookFrom(x));

      return eye.of(lookFrom(9)).matrixWorld.clone();
    };

    eye.wear();
    expect(settle(1).equals(settle(1.001))).toBe(true);
    expect(settle(1).equals(settle(1.1))).toBe(false);
  });
});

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

describe("what three keeps of a target", () => {
  it("is another thing for the eyes than for a picture of the same format", () => {
    const kept = new Map<number, object>();
    const contexts = {
      get: (_target: null, _outputs: null, depth: number): object => {
        if (!kept.has(depth)) kept.set(depth, {});

        return kept.get(depth)!;
      },
    };
    const xr = { enabled: false, isPresenting: false };
    const renderer = {
      _renderContexts: contexts,
      xr,
    } as unknown as WebGPURenderer;
    const camera = new PerspectiveCamera();
    const get = contexts.get as (...all: unknown[]) => object;
    const picture = get(null, null, 0, new PerspectiveCamera());

    keepEyesApart(renderer, camera);
    keepEyesApart(renderer, camera);

    const read = contexts.get as (...all: unknown[]) => object;
    const eyes = read(null, null, 0, new ArrayCamera());

    expect(eyes).not.toBe(picture);
    expect(read(null, null, 0, new ArrayCamera())).toBe(eyes);
    expect(read(null, null, 0, camera)).toBe(picture);

    // During a session the eyes are put in the place of the page's camera
    Object.assign(xr, { enabled: true, isPresenting: true });
    expect(read(null, null, 0, camera)).toBe(eyes);
    expect(read(null, null, 0, new PerspectiveCamera())).toBe(picture);
  });
});

describe("a hand on what answers a mouse in the hangar", () => {
  it("presses it as a mouse does, down, up and then a click", () => {
    const { store, told } = createEvents();
    const hand = new SceneHand(store);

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
    const hand = new SceneHand(store);

    holdSlider();
    hand.take();
    hand.letGo(false);

    expect(told.at(-1)).toBe("onPointerCancel");
  });

  it("gives the page's mouse its own aim back", () => {
    const { store, events } = createEvents();
    const { compute } = events;
    const hand = new SceneHand(store);

    expect(events.compute).not.toBe(compute);
    hand.dispose();
    expect(events.compute).toBe(compute);
  });
});

describe("a fight that was asked for in the hangar, in VR", () => {
  const wish = { type: "train", skill: "rookie" } as const;
  const createDogfight = () => {
    const ask = vi.fn<(asked: unknown) => void>();

    return {
      ask,
      dogfight: { ask, boot: { leave: (then: () => void) => then() } } as never,
    };
  };

  afterEach(() => {
    useVr.setState({ isShown: false });
    useDogfight.setState({ lastWish: null });
  });

  it("does not begin on the flat page, but once the headset shows it", () => {
    const { ask, dogfight } = createDogfight();

    askOnceWorn(dogfight, wish);
    expect(ask).not.toHaveBeenCalled();

    useVr.setState({ isShown: true });
    expect(ask).toHaveBeenCalledExactlyOnceWith(wish);
  });

  it("is forgotten when something else was flown meanwhile", () => {
    const { ask, dogfight } = createDogfight();

    askOnceWorn(dogfight, wish);
    useDogfight.setState({ lastWish: { type: "playground", drill: "free" } });
    useVr.setState({ isShown: true });

    expect(ask).not.toHaveBeenCalled();
  });
});
