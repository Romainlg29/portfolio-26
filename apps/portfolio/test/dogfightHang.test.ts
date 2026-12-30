import {
  Group,
  Mesh,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Vector3,
} from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Arrangement, type Hung, PLAIN } from "@/deck/arrangement";
import { rereadLook, useLook } from "@/deck/useLook";
import { Arranger } from "@/dogfight/hud/arrange/Arranger";
import {
  changeItem,
  changePage,
  placeNow,
} from "@/dogfight/hud/arrange/changeDisplay";
import {
  startArranging,
  useArranging,
} from "@/dogfight/hud/arrange/useArranging";
import { boxOf } from "@/dogfight/hud/placeItem";
import { Scope } from "@/dogfight/hud/Scope";
import { ArrangeDesk } from "@/dogfight/vr/ArrangeDesk";
import { Carry } from "@/dogfight/vr/loose/Carry";
import { hang } from "@/dogfight/vr/loose/hang";
import { FAR_METERS, STILL_METERS } from "@/dogfight/vr/VrVisor";
import { useVr } from "@/dogfight/vr/useVr";
import { createHand, GRIP } from "./createHand";

const SIDE = 860;
const SIDE_METERS = 88.7;
const FRAME = 1 / 72;

const HUNG: Hung = {
  x: 0,
  y: 0,
  z: -1,
  turn: [0, 0, 0, 1],
  isFixed: false,
};

const createContext = (): CanvasRenderingContext2D =>
  new Proxy(
    {
      canvas: { width: 0, height: 0 },
      measureText: () => ({ width: 9 }),
    } as Record<string, unknown>,
    { get: (target, key: string) => target[key] ?? (() => {}) },
  ) as unknown as CanvasRenderingContext2D;

const kept = new Map<string, string>();
const nowOf = (): Arrangement => useLook.getState().displays.worn ?? PLAIN;

beforeEach(() => {
  kept.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, text: string) => void kept.set(key, text),
  });
  vi.stubGlobal("Path2D", vi.fn());
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: createContext }),
  });
  useLook.setState(useLook.getInitialState());
  useVr.setState({ isOpen: true, isShown: true });
  startArranging();
});

/** Two hands: the right one is the one that works. */
const createHands = () => {
  const { hand, press, tilt } = createHand("right");
  const raycaster = new Raycaster(new Vector3(), new Vector3(0, 0, -1));
  const right = {
    raycaster,
    turn: new Quaternion(),
    item: null as unknown,
    get isSqueezed() {
      return hand.isSqueezed;
    },
    isTracked: true,
    source: hand.source,
  };
  const left = {
    raycaster: new Raycaster(new Vector3(), new Vector3(0, 0, 1)),
    turn: new Quaternion(),
    item: null,
    isSqueezed: false,
    isTracked: true,
    source: null,
  };

  return { left, right, press, tilt };
};

const createDesk = () => {
  const context = createContext();
  const scope = new Scope(context, {
    context,
    side: SIDE,
    pixelRatio: 1,
    degrees: 58,
  });
  const arranger = new Arranger();
  const parts = new Map<string, Mesh>();

  scope.width = SIDE;
  scope.height = SIDE;
  arranger.scope = scope;

  const desk = new ArrangeDesk({
    arranger,
    visor: { face: { side: SIDE }, sideMeters: SIDE_METERS },
    hung: { partOf: (item) => parts.get(item) ?? null },
    pages: { partOf: (page) => parts.get(page) ?? null },
  });
  const { left, right, press, tilt } = createHands();
  const { raycaster } = right;
  /** As the frames of a headset go. */
  const go = (frames = 1): void => {
    for (let i = 0; i < frames; i += 1) {
      scope.arrangement = nowOf();
      for (const [name, mesh] of parts) {
        const { hung } = placeNow(name as "speed");

        if (hung) hang(mesh, hung, 1, null);
        mesh.updateMatrixWorld();
      }
      desk.steer({ left, right } as never, FRAME);
      right.item = desk.meet(raycaster)?.item ?? null;
      desk.light([null, right.item as never]);
      desk.updateMatrixWorld();
    }
  };
  /** Points from a place at one of the display's own. */
  const pointAt = (place: Vector3, x: number, y: number): void => {
    const meters = (SIDE_METERS * STILL_METERS) / FAR_METERS;
    const target = new Vector3(
      (x / SIDE - 0.5) * meters,
      (0.5 - y / SIDE) * meters,
      -STILL_METERS,
    );

    raycaster.ray.origin.copy(place);
    raycaster.ray.direction.copy(target).sub(place).normalize();
    right.turn.setFromUnitVectors(
      new Vector3(0, 0, -1),
      raycaster.ray.direction,
    );
  };

  return { desk, arranger, scope, parts, right, press, tilt, go, pointAt };
};

const HAND = new Vector3(0.2, -0.3, -0.4);
const middleOf = (scope: Scope): [number, number] => {
  const { left, right, top, bottom } = boxOf("speed", scope);

  return [(left + right) / 2, (top + bottom) / 2];
};

describe("laying the display out by hand", () => {
  it("has an item go along the display while the hand only points", () => {
    const { scope, press, go, pointAt } = createDesk();
    const [x, y] = middleOf(scope);

    pointAt(HAND, x, y);
    go();
    press(GRIP);
    go();
    pointAt(HAND, x + 60, y - 40);
    go();
    press(GRIP, 0);
    go();

    expect(placeNow("speed")).toMatchObject({ hung: null });
    expect(placeNow("speed").right).toBeCloseTo(60 / SIDE, 1);
    expect(kept.size).toBe(1);
  });

  it("takes it off the display once the hand draws it nearer", () => {
    const { scope, press, go, pointAt } = createDesk();
    const [x, y] = middleOf(scope);

    pointAt(HAND, x, y);
    go();
    press(GRIP);
    go();
    pointAt(HAND.clone().multiplyScalar(0.7), x, y);
    go(60);
    press(GRIP, 0);
    go();

    const { hung } = placeNow("speed");

    expect(Math.hypot(hung!.x, hung!.y, hung!.z)).toBeLessThan(1.4);
    expect(useArranging.getState().subject).toBe("speed");
    // The next visit finds it there
    useLook.setState(useLook.getInitialState());
    rereadLook();
    expect(placeNow("speed").hung).toEqual(hung);
  });

  it("hangs what is taken again wherever the hand goes, and a thumb brings it nearer", () => {
    const { parts, press, tilt, go, right } = createDesk();

    parts.set("speed", new Mesh(new PlaneGeometry(100, 100)));
    changeItem("speed", { hung: HUNG });
    right.raycaster.ray.origin.set(0, 0, -0.3);
    go(2);
    press(GRIP);
    go();
    tilt(0, 1);
    go(30);
    tilt(0, 0);
    go(20);
    press(GRIP, 0);
    go();

    const { hung } = placeNow("speed");

    expect(hung!.z).toBeGreaterThan(-0.9);
    expect(hung!.z).toBeLessThan(-0.3);
  });
});

describe("what a hand is on", () => {
  it("is all that has an outline", () => {
    const { scope, arranger, go, pointAt } = createDesk();

    pointAt(HAND, ...middleOf(scope));
    go(2);
    expect(arranger.pointed).toEqual([null, "speed"]);
    pointAt(HAND, 5, 5);
    go(2);
    expect(arranger.pointed).toEqual([null, null]);
  });
});

describe("what a hand holds", () => {
  const holding = { place: new Vector3(0, 0, -0.4), turn: new Quaternion() };

  it("faces the eyes, however the hand is turned", () => {
    const carry = new Carry();
    const seen = new Vector3();
    const facingOf = ({ turn }: Hung): Vector3 =>
      seen.set(0, 0, 1).applyQuaternion(new Quaternion(...turn));

    carry.take(holding, HUNG);
    holding.turn.setFromAxisAngle(new Vector3(0, 1, 0), 0.2);

    let hung = HUNG;

    for (let i = 0; i < 60; i += 1) hung = carry.move(holding, 0, FRAME);

    const place = new Vector3(hung.x, hung.y, hung.z);

    expect(facingOf(hung).angleTo(place.negate())).toBeCloseTo(0, 2);
    holding.turn.setFromAxisAngle(new Vector3(0, 0, 1), 1);
    for (let i = 0; i < 60; i += 1) hung = carry.move(holding, 0, FRAME);
    place.set(hung.x, hung.y, hung.z);
    expect(facingOf(hung).angleTo(place.negate())).toBeCloseTo(0, 2);
    holding.turn.identity();
  });
});

describe("what hangs in the cockpit", () => {
  const head = {
    place: new Vector3(0.1, 0, 0),
    turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2),
  };

  it("goes with the head, or stays, and is as large at any distance", () => {
    const thing = new Group();

    hang(thing, HUNG, 1, head);
    expect(thing.position.x).toBeCloseTo(-0.9);
    expect(thing.position.z).toBeCloseTo(0);

    const { x: size } = thing.scale;

    hang(thing, { ...HUNG, z: -2, isFixed: true }, 1, head);
    expect(thing.position.toArray()).toEqual([0, 0, -2]);
    expect(thing.scale.x).toBeCloseTo(size * 2);
  });

  it("keeps a page where it was hung, and takes nothing it cannot read", () => {
    changePage("radar", { size: 1.2, hung: { ...HUNG, isFixed: true } });
    rereadLook();
    expect(nowOf().pages.radar).toMatchObject({
      size: 1.2,
      hung: { z: -1, isFixed: true },
    });
    kept.set(
      "dogfight-look",
      `{"displays":{"worn":{"items":{"speed":{"hung":{"x":"far","z":900}}},"pages":{"home":{}}}}}`,
    );
    rereadLook();
    expect(nowOf().items.speed?.hung ?? null).toMatchObject({ x: 0, z: -1 });
    expect(nowOf().pages).toEqual({});
  });
});
