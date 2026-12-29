import type { PerspectiveCamera, Vector3 } from "three";
import type { Combat } from "../src/dogfight/combat/Combat";
import type { Place } from "./fly-over-places.ts";

export type Launched = { position: Vector3; velocity: Vector3 };

type Flown = {
  missile?: Place["missile"];
  flares?: Place["flares"];
  /** Seconds until the picture is taken */
  waits: number;
};

type Host = {
  dogfight: { combat: Combat };
  /** The first of them, for the camera */
  missile?: Launched;
  /** Metres a second that a missile gains each second, by its age */
  pushAt?: (kind: Kind, age: number) => number;
  launch?: (flown: Flown, passed: number) => void;
  flareUp?: () => void;
  strike?: () => void;
  lookBeside?: (
    camera: PerspectiveCamera,
    beside: NonNullable<Place["beside"]>,
  ) => void;
  lookFrom?: (
    camera: PerspectiveCamera,
    eye: NonNullable<Place["eye"]>,
  ) => void;
  /** Where the jet is held, by `fly-over.ts` */
  flown?: Place;
};

type Kind = NonNullable<Place["missile"]>["kind"];

/** Runs in the page: how hard each kind pushes, and for how long. */
export const takeMotors = (): void => {
  const host = globalThis as unknown as Host;
  // Hard, and then a little
  const burns = { aam_long_range: [4, 5], aam_short_range: [2.8, 0] } as const;

  host.pushAt = (kind, age) => {
    const [boost, sustain] = burns[kind];
    const burning = age - 0.35;

    if (burning < 0) return 0;
    if (burning < boost) return 170;

    return burning < boost + sustain ? 60 : -45;
  };
};

/** Runs in the page: cameras out of the seat, by the first missile or the jet. */
export const takeCamera = (): void => {
  const host = globalThis as unknown as Host;

  host.lookBeside = (camera, [right, up, ahead]) => {
    const { position, velocity } = host.missile!;
    const { own } = host.dogfight.combat;
    const middle = position.clone().sub(own.position);

    camera.position.copy(middle).add(velocity);
    camera.up.set(0, 1, 0);
    camera.lookAt(middle);
    // Its back is along the missile's way now
    camera.position
      .set(-right, up, ahead)
      .applyQuaternion(camera.quaternion)
      .add(middle);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
  };
  host.lookFrom = (camera, [right, up, ahead]) => {
    const { own, shown } = host.dogfight.combat;

    camera.position.set(right, up, -ahead);
    camera.position.applyQuaternion(own.attitude);
    const { foe, looks } = host.flown!;
    const target = own.position.clone().setScalar(0);

    if (looks) target.set(looks[0], looks[1], -looks[2]);
    target.applyQuaternion(own.attitude);
    camera.lookAt(
      foe && !looks ? shown.foe.position.clone().sub(own.position) : target,
    );
    camera.updateMatrixWorld();
  };
};

/** Runs in the page: salvos of flares and hits, as the server would tell of them. */
export const takeFlares = (): void => {
  const host = globalThis as unknown as Host;
  const { combat } = host.dogfight;

  const tell = (event: object): void => {
    const { _listeners: listeners } = combat as unknown as {
      _listeners: Set<(event: object, combat: Combat) => void>;
    };

    for (const listener of listeners) listener(event, combat);
  };
  const HITS_APART_MILLISECONDS = 90;
  let lastHit = 0;

  host.flareUp = () => tell({ type: "decoyReleased", by: combat.side });
  host.strike = () => {
    const now = performance.now();

    if (now - lastHit < HITS_APART_MILLISECONDS) return;

    lastHit = now;
    tell({
      type: "hit",
      on: combat.side === "one" ? "two" : "one",
      weapon: "gun",
      damage: 1,
      place: [Math.random() * 8 - 4, 0.6, Math.random() * 10 - 3],
    });
  };
};

/** Runs in the page: how the missiles of a place fly, which no server knows. */
export const takeMissiles = (): void => {
  const host = globalThis as unknown as Host;
  const { combat } = host.dogfight;
  const FIRST_ID = 9000;
  const SECONDS_APART = 1;
  const inAir = new Map<number, Launched>();

  const leave = (): Launched => {
    const { position, velocity, attitude } = combat.own;
    const down = velocity.clone().set(0, -1, 0).applyQuaternion(attitude);

    return {
      position: position.clone().addScaledVector(down, 1.2),
      velocity: velocity.clone().addScaledVector(down, 8),
    };
  };

  /** @param index Which of the salvo: they part to either side */
  const flyOne = (
    kind: Kind,
    index: number,
    age: number,
    passed: number,
  ): void => {
    const push = host.pushAt!(kind, age);
    const id = FIRST_ID + index;
    const missile = inAir.get(id) ?? leave();
    const { position, velocity } = missile;
    const along = velocity.clone().normalize();
    const side = index % 2 === 0 ? 1 : -1;

    inAir.set(id, missile);
    velocity.addScaledVector(along, push * passed);
    if (age > 0.75) {
      velocity.x += side * (45 - 8 * index) * passed;
      velocity.y += (22 - 5 * index) * passed;
    }
    position.addScaledVector(velocity, passed);
    combat.missiles.set(id, {
      follower: missile as never,
      kind,
      isYours: true,
      isGuided: true,
      target: null,
      isBurning: push > 0,
    });
  };

  host.launch = (flown, passed) => {
    // Another place has begun
    if (host.missile === undefined) inAir.clear();
    flown.waits -= passed;
    if (flown.waits <= (flown.flares ?? -Infinity)) {
      flown.flares = undefined;
      host.flareUp?.();
    }
    if (!flown.missile) return;

    const { kind, age, count = 1 } = flown.missile;

    for (let index = 0; index < count; index += 1) {
      const seconds = age - flown.waits - index * SECONDS_APART;

      if (seconds >= 0) flyOne(kind, index, seconds, passed);
    }
    host.missile = inAir.get(FIRST_ID);
  };
};
