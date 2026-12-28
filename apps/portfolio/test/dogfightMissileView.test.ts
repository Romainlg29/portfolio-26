import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { FlyingMissile } from "@/dogfight/combat/Combat";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { LaunchReach } from "@/dogfight/combat/LaunchReach";
import { MissileWatch } from "@/dogfight/combat/MissileWatch";
import { useMissileWatch } from "@/dogfight/combat/useMissileWatch";
import { Rules } from "@/dogfight/flight/Rules";
import type { View } from "@/dogfight/net/messages";
import { MissileCamera } from "@/dogfight/scene/MissileCamera";

const FRAME = 1 / 60;

const missile = (isYours = true) => ({ isYours }) as unknown as FlyingMissile;

describe("watching a missile", () => {
  it("follows the visitor's own last one, and no other", () => {
    const missiles = new Map([
      [1, missile()],
      [2, missile()],
      [3, missile(false)],
    ]);
    const watch = new MissileWatch(missiles);

    watch.toggle();
    expect(watch.watched?.id).toBe(2);
    expect(useMissileWatch.getState().isWatching).toBe(true);
    watch.toggle();
    expect(watch.watched).toBeNull();
    expect(useMissileWatch.getState().isWatching).toBe(false);
  });

  it("stays in the seat while there is none to follow", () => {
    const watch = new MissileWatch(new Map([[3, missile(false)]]));

    watch.toggle();
    watch.advance(FRAME);
    expect(watch.watched).toBeNull();
    expect(useMissileWatch.getState().canWatch).toBe(false);
  });

  it("looks at the end for a moment, says how it went, and goes back", () => {
    const missiles = new Map([[1, missile()]]);
    const watch = new MissileWatch(missiles);

    watch.toggle();
    watch.hear({ type: "missileEnded", missile: 9, hasHit: false });
    expect(watch.watched?.hasHit).toBeNull();
    watch.hear({ type: "missileEnded", missile: 1, hasHit: true });
    missiles.clear();
    watch.advance(1);
    expect(watch.watched).toMatchObject({ hasHit: true, endedSeconds: 1 });
    watch.advance(1);
    expect(watch.watched).toBeNull();
  });

  it("leaves the head where it was, for the way back", () => {
    const head = new HeadLook();
    const demand = { lookRight: 1, lookUp: 1, isZooming: true } as never;

    head.isHeld = true;
    head.drag(300, 100);
    head.turn(demand, new Quaternion(), null, 1);
    expect(head.attitude.angleTo(new Quaternion())).toBeCloseTo(0);
    expect(head.closeness).toBe(1);
  });
});

describe("holding the key of the missile's view", () => {
  it("takes one that is launched meanwhile, and goes back when let go of", () => {
    const missiles = new Map<number, FlyingMissile>();
    const watch = new MissileWatch(missiles);

    watch.hold(true);
    watch.advance(5);
    expect(watch.watched).toBeNull();
    missiles.set(1, missile());
    watch.advance(FRAME);
    expect(watch.watched?.id).toBe(1);

    watch.hold(false);
    watch.advance(FRAME);
    expect(watch.watched).toBeNull();
  });
});

describe("asking for the missile just launched", () => {
  it("goes on to one that is only just being launched", () => {
    const missiles = new Map([[1, missile()]]);
    const watch = new MissileWatch(missiles);

    watch.follow();
    expect(watch.watched?.id).toBe(1);
    missiles.set(2, missile());
    watch.advance(FRAME);
    expect(watch.watched?.id).toBe(2);
    // Later ones are to be asked for again
    watch.advance(2);
    missiles.set(3, missile());
    watch.advance(FRAME);
    expect(watch.watched?.id).toBe(2);

    watch.follow();
    watch.stop();
    watch.advance(FRAME);
    expect(watch.watched).toBeNull();
  });
});

describe("the camera behind a missile", () => {
  const position = new Vector3(0, 5000, -30_000);
  const velocity = new Vector3(0, 0, -900);
  const middle = new Vector3(0, 5000, 0);

  it("is close behind it, looks where it flies, and backs off at its end", () => {
    const eye = new PerspectiveCamera();
    const camera = new MissileCamera(() => 0);

    camera.place(eye, { position, velocity, isOver: false }, middle, FRAME);

    const away = eye.position.clone().add(middle).sub(position);

    expect(away.z).toBeGreaterThan(5);
    expect(away.length()).toBeLessThan(12);
    expect(eye.getWorldDirection(new Vector3()).z).toBeLessThan(-0.99);

    camera.place(eye, { position, velocity, isOver: true }, middle, FRAME);
    expect(
      eye.position.clone().add(middle).distanceTo(position),
    ).toBeGreaterThan(40);
  });

  it.each([16 / 9, 1, 9 / 19.5])(
    "has the missile in a picture of %f to 1",
    (aspect) => {
      const eye = new PerspectiveCamera(50, aspect);

      new MissileCamera(() => 0).place(
        eye,
        { position, velocity, isOver: false },
        middle,
        FRAME,
      );

      for (const along of [-2, 0]) {
        const { x, y } = position
          .clone()
          .sub(middle)
          .add(new Vector3(0, 0, along))
          .project(eye);

        expect(Math.abs(x)).toBeLessThan(0.95);
        expect(Math.abs(y)).toBeLessThan(0.95);
      }
    },
  );

  it("stays over the ground", () => {
    const eye = new PerspectiveCamera();

    new MissileCamera(() => 5100).place(
      eye,
      { position, velocity, isOver: false },
      middle,
      FRAME,
    );
    expect(eye.position.y + middle.y).toBeGreaterThan(5100);
  });
});

describe("the reach of the chosen missile", () => {
  const rules = new Rules(
    new WebAssembly.Instance(
      new WebAssembly.Module(
        readFileSync(
          new URL("../src/dogfight/flight/rules.wasm", import.meta.url),
        ),
      ),
    ),
  );
  const own = {
    position: new Vector3(0, 9000, 0),
    velocity: new Vector3(0, 0, -300),
  };
  const viewOf = (southward: number | null, weapon = "aam_long_range") =>
    ({
      you: { weapon },
      sensors: {
        selectedTrackId: 1,
        tracks: [
          {
            id: 1,
            direction: [0, 0, -1],
            rangeMeters: southward === null ? null : 30_000,
            velocity: southward === null ? null : [0, 0, southward],
          },
        ],
      },
    }) as unknown as View;
  const reachAfter = (view: View, reach = new LaunchReach(rules)) => {
    for (let i = 0; i < 240; i += 1) reach.advance(view, own, FRAME);

    return reach.current;
  };

  it("is that of the fight: far for one that comes, short for one that goes", () => {
    const comes = reachAfter(viewOf(300))!;
    const goes = reachAfter(viewOf(-300))!;

    expect(comes.mostMeters).toBeGreaterThan(65_000);
    expect(comes.noEscapeMeters / 1000).toBeCloseTo(28, -0.5);
    expect(goes.mostMeters / 1000).toBeCloseTo(25, -0.5);
  });

  it("is not known without a range, and forgotten with the weapon", () => {
    const reach = new LaunchReach(rules);

    expect(reachAfter(viewOf(300), reach)).not.toBeNull();
    reach.advance(viewOf(300, "aam_short_range"), own, FRAME);
    expect(reach.current).toBeNull();
    expect(reachAfter(viewOf(null), reach)).toBeNull();
  });
});
