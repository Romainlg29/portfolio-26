import { Vector3 } from "three";
import type { LessonProgress } from "../net/messages";

type ToldCourse = NonNullable<LessonProgress["course"]>;

export type Gate = {
  readonly place: Vector3;
  /** The way through it, a unit vector */
  readonly way: Vector3;
};

/** Rings in the sky, to be flown through one after the other, as the rules have laid them. */
export class GateCourse {
  readonly gates: readonly Gate[];
  readonly radiusMeters: number;
  passed = 0;

  constructor(told: ToldCourse) {
    this.radiusMeters = told.radiusMeters;
    this.gates = told.gates.map(() => ({
      place: new Vector3(),
      way: new Vector3(),
    }));
    this.follow(told);
  }

  /** The one to fly through now, or null once all are behind. */
  get next(): Gate | null {
    return this.gates[this.passed] ?? null;
  }

  /** One that is missed comes back somewhere else. */
  follow({ gates, passed }: ToldCourse): void {
    this.passed = passed;
    for (const [index, { place, way }] of gates.entries()) {
      this.gates[index]?.place.fromArray(place);
      this.gates[index]?.way.fromArray(way);
    }
  }
}
