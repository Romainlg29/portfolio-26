import { Vector3, type Vector3Like } from "three";
import { type ParticleKind, Particles } from "@/dogfight/scene/Particles";

export type Puff = { kind: ParticleKind; position: Vector3; velocity: Vector3 };

/** Keeps what is set off, as it was: the looks are written over for the next. */
export class SeenParticles extends Particles {
  readonly puffs: Puff[] = [];

  override emit(
    kind: ParticleKind,
    position: Vector3Like,
    velocity: Vector3Like,
  ): void {
    this.puffs.push({
      kind: structuredClone(kind),
      position: new Vector3().copy(position),
      velocity: new Vector3().copy(velocity),
    });
  }
}
