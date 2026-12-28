import { type PerspectiveCamera, Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import type { ShownFight, ShownJet } from "../combat/ShownFight";
import type { Who } from "../combat/seats";
import { type LiveAngle, useSpectator } from "../combat/useSpectator";
import type { GroundHeight } from "../combat/wreckOf";
import { AboveRig } from "../replay/cameras/AboveRig";
import { FlybyRig } from "../replay/cameras/FlybyRig";
import { MountedRig, NOSE, TAIL } from "../replay/cameras/MountedRig";
import type { Rig } from "../replay/cameras/Rig";
import { BEHIND_JET, MissileCamera } from "./MissileCamera";

/** Sees a fight that is on from outside, by the cameras of a replay. */
export class SpectatorCamera {
  protected readonly _combat: Combat;
  protected readonly _behind: MissileCamera;
  protected readonly _rigs: Readonly<Record<Exclude<LiveAngle, "chase">, Rig>>;
  protected readonly _staged: ShownFight & {
    rigAngle: null;
    subject: ShownJet;
  };
  protected readonly _followed = {
    position: new Vector3(),
    velocity: new Vector3(),
    isOver: false,
  };
  protected _watched: Who | null = null;
  protected _angle: LiveAngle = "chase";

  constructor(combat: Combat, groundHeight: GroundHeight) {
    this._combat = combat;
    this._behind = new MissileCamera(groundHeight, BEHIND_JET);
    this._rigs = {
      tail: new MountedRig(TAIL),
      nose: new MountedRig(NOSE),
      flyby: new FlybyRig(groundHeight),
      above: new AboveRig(),
    };
    this._staged = {
      ...combat.shown,
      rigAngle: null,
      subject: combat.shown.own,
    };
  }

  /**
   * Films the jet that is watched. Where one was lost it is looked at from behind,
   * whatever the angle: nothing is left to be bolted to.
   * @hot
   */
  place(camera: PerspectiveCamera, seconds: number): void {
    const { spectator, shown } = this._combat;
    const { angle } = useSpectator.getState();
    const { own } = shown;
    const { _followed: followed } = this;

    if (spectator.watched !== this._watched || angle !== this._angle) {
      this._cut();
    }
    this._watched = spectator.watched;
    this._angle = angle;
    if (angle !== "chase" && (own.isSeen || angle === "above")) {
      this._rigs[angle].place(camera, this._staged, seconds, seconds);
      camera.updateMatrixWorld();

      return;
    }

    followed.position.copy(own.position);
    followed.velocity.copy(own.velocity);
    followed.isOver = !own.isSeen;
    this._behind.place(camera, followed, own.position, seconds);
  }

  protected _cut(): void {
    this._behind.cut();
    for (const rig of Object.values(this._rigs)) rig.cut();
  }
}
