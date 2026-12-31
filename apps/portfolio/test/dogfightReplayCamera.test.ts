import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { CameraDrag } from "@/dogfight/menu/film/CameraDrag";
import { FilmLabels } from "@/dogfight/replay/FilmLabels";
import { Orbit } from "@/dogfight/replay/Orbit";
import { type Filmed, ReplayCamera } from "@/dogfight/replay/ReplayCamera";
import { TrackedMissile } from "@/dogfight/replay/TrackedMissile";

const FRAME = 1 / 60;

const createJet = (x: number, y: number, z: number): ShownJet => {
  const jet = new ShownJet();

  jet.isSeen = true;
  jet.position.set(x, y, z);
  jet.velocity.set(0, 0, -250);

  return jet;
};

const watch = (groundMeters = 0) => {
  const own = createJet(0, 2000, 0);
  const foe = createJet(3000, 2500, -4000);
  const camera = new PerspectiveCamera(40, 16 / 9, 0.1, 1e5);
  const watcher = new ReplayCamera(() => groundMeters);
  const orbit = new Orbit();
  const filmed: Filmed = {
    own,
    victim: foe,
    shooter: own,
    secondsFromEnd: -Infinity,
    chased: foe,
    orbit,
  };
  /** The replay waits, and only the hand goes on. */
  const settle = (changed: Partial<Filmed>): void => {
    for (let frame = 0; frame < 120; frame += 1) {
      watcher.place(camera, { ...filmed, ...changed }, 0, FRAME);
    }
  };
  const directionOf = () => camera.getWorldDirection(new Vector3());
  const metersTo = ({ position }: ShownJet) =>
    camera.position.clone().add(own.position).distanceTo(position);
  const placeOf = ({ position }: ShownJet) =>
    position.clone().sub(own.position).project(camera);

  return {
    own,
    foe,
    camera,
    watcher,
    orbit,
    filmed,
    settle,
    directionOf,
    metersTo,
    placeOf,
  };
};

describe("a replay's camera in the visitor's hand", () => {
  it("is taken from where it was, without a jolt", () => {
    const { camera, watcher, filmed, directionOf } = watch();

    watcher.place(camera, filmed, FRAME);

    const place = camera.position.clone();
    const direction = directionOf();

    watcher.place(camera, { ...filmed, isOrbiting: true }, 0, 0);

    expect(camera.position.distanceTo(place)).toBeLessThan(0.01);
    expect(directionOf().angleTo(direction)).toBeLessThan(0.001);
  });

  it("goes round and nearer while the replay waits, its jet in the middle", () => {
    const { foe, orbit, settle, metersTo, placeOf, directionOf } = watch();

    settle({});

    const meters = metersTo(foe);
    const before = directionOf();

    orbit.turn(300, 40);
    orbit.zoom(0.5);
    settle({ isOrbiting: true });

    expect(metersTo(foe)).toBeCloseTo(meters / 2, 1);
    expect(directionOf().angleTo(before)).toBeGreaterThan(1);
    expect(placeOf(foe).x).toBeCloseTo(0, 3);
    expect(placeOf(foe).y).toBeCloseTo(0, 3);
  });

  it("goes neither over the top, nor into the jet, nor under the ground", () => {
    const { own, foe, camera, orbit, settle, metersTo } = watch(2495);

    settle({});
    orbit.turn(0, 1e5);
    orbit.zoom(1e-6);
    settle({ isOrbiting: true });
    expect(metersTo(foe)).toBeGreaterThan(10);
    expect(
      Math.hypot(
        camera.position.x + own.position.x - foe.position.x,
        camera.position.z + own.position.z - foe.position.z,
      ),
    ).toBeGreaterThan(1);

    orbit.zoom(20);
    orbit.turn(0, -1e5);
    settle({ isOrbiting: true });
    expect(camera.position.y + own.position.y).toBeGreaterThan(2495);
  });
});

describe("the hand itself", () => {
  const createHand = () => {
    const film = { turn: vi.fn(), zoom: vi.fn() };

    return { film, drag: new CameraDrag(film) };
  };

  it("does not take the camera by a mere press", () => {
    const { film, drag } = createHand();

    drag.take(1, { x: 10, y: 10 });
    drag.move(1, { x: 12, y: 10 });
    drag.letGo(1);
    drag.move(1, { x: 90, y: 10 });

    expect(film.turn).not.toHaveBeenCalled();
  });

  it("comes nearer as two fingers part, and as a wheel turns away", () => {
    const { film, drag } = createHand();

    drag.take(1, { x: 100, y: 100 });
    drag.take(2, { x: 200, y: 100 });
    drag.move(2, { x: 300, y: 100 });
    expect(film.zoom).toHaveBeenLastCalledWith(0.5);

    drag.wheel({ deltaY: -100, deltaMode: 0, ctrlKey: false });
    expect(film.zoom.mock.lastCall![0]).toBeLessThan(1);
  });
});

describe("a missile that is watched", () => {
  const flown = {
    follower: {
      position: new Vector3(0, 0, 0),
      velocity: new Vector3(900, 0, 0),
    },
    kind: "aam_long_range" as const,
    isBurning: false,
  };

  it("is looked at for a moment where it ended", () => {
    const missile = new TrackedMissile();

    missile.choose(3);
    missile.follow(flown, FRAME);
    expect(missile.isOver).toBe(false);
    missile.follow(undefined, 1);
    expect(missile.isOver).toBe(true);
    expect(missile.isDone).toBe(false);
    missile.follow(undefined, 2);
    expect(missile.isDone).toBe(true);
    expect(missile.position.length()).toBeLessThan(900);
  });

  it("has the camera stay on the jet that it hit", () => {
    const missile = new TrackedMissile();
    const jet = createJet(50, 0, 0);

    missile.choose(3);
    missile.follow(flown, FRAME);
    missile.strike(jet);
    jet.position.set(300, 0, 0);
    missile.follow(undefined, 1);

    expect(missile.position).toEqual(jet.position);
    expect(missile.size).toBeGreaterThan(0.9);
  });
});

describe("the names in the picture", () => {
  it("are on what they name, and gone for what is behind the camera", () => {
    vi.stubGlobal("innerWidth", 1600);
    vi.stubGlobal("innerHeight", 900);

    const { own, foe, camera } = watch();
    const labels = new FilmLabels();
    const label = { hidden: true, style: {}, dataset: {} } as HTMLElement;
    const shown = {
      own,
      foe,
      missiles: new Map(),
      subject: own,
      trackedMissile: null,
      rigAngle: null,
    };

    labels.keep("foe", label);
    camera.lookAt(foe.position.clone().sub(own.position));
    camera.updateMatrixWorld();
    labels.show(camera, shown);
    expect(label.hidden).toBe(false);
    expect(label.style.translate).toBe("800.0px 450.0px");
    expect(label.dataset.range).toBe("5.0 km");

    // As many missiles as there are, but for the one that the camera is on
    const marks = Array.from({ length: 9 }, () => ({
      ...label,
      hidden: true,
      style: {},
      dataset: {},
    })) as unknown as HTMLElement[];
    const position = foe.position.clone();
    const missiles = new Map(
      marks.map((_mark, id) => [id, { follower: { position } } as never]),
    );

    for (const [id, mark] of marks.entries()) labels.keep(id, mark);
    labels.show(camera, { ...shown, missiles, trackedMissile: 4 });
    expect(marks.map(({ hidden }) => hidden)).toEqual(
      marks.map((_mark, id) => id === 4),
    );

    camera.rotateY(Math.PI);
    camera.updateMatrixWorld();
    labels.show(camera, shown);
    expect(label.hidden).toBe(true);
    vi.unstubAllGlobals();
  });
});
