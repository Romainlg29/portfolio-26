import { type Camera, Vector3 } from "three";
import { engineReadings } from "@/jet/engines";
import { usePower } from "@/jet/power";
import { currentRoute } from "@/router";
import { canopy } from "@/stage/Canopy";
import { OPEN_DEGREES } from "@/stage/canopyCurves";
import { ejection } from "@/stage/ejection";
import { useAct } from "@/stage/useAct";
import { hearCockpit } from "./cockpitCues";
import { onCue } from "./cues";
import { makeLibrary } from "./graph/library";
import { type Hearing, Soundscape } from "./graph/Soundscape";
import type { MovingPart } from "./movingParts";

const forward = new Vector3();
const up = new Vector3();

/** The soundscape of the hangar that is drawn. */
export class LiveSoundscape {
  protected readonly _soundscape: Soundscape;
  protected readonly _hearing: Hearing;
  protected readonly _stops: readonly (() => void)[];
  protected _camera: Camera | null = null;

  constructor(
    context: AudioContext,
    library: Awaited<ReturnType<typeof makeLibrary>>,
  ) {
    this._hearing = {
      listener: { position: [0, 0, 0], forward: [0, 0, -1], up: [0, 1, 0] },
      isInCockpit: false,
      canopyShare: 0,
      isPowered: true,
      auxiliaryShare: 0,
      left: engineReadings.left,
      right: engineReadings.right,
    };
    this._soundscape = new Soundscape(context, library, this._hearing);
    this._stops = [
      onCue(({ name, position }) => {
        // One asked for while nothing is heard would come late
        if (context.state === "running") {
          this._soundscape.strike(name, position);
        }
      }),
      hearCockpit(),
    ];
  }

  hearFrom(camera: Camera): void {
    this._camera = camera;
    this.update();
  }

  /** Follows the hangar by a frame. */
  update(): void {
    this._read();
    this._soundscape.update();
  }

  move(part: MovingPart, speedShare: number, isAtEnd: boolean): void {
    this._soundscape.move(part, speedShare, isAtEnd);
  }

  fade(isUp: boolean, seconds: number): void {
    this._soundscape.fade(isUp, seconds);
  }

  dispose(): void {
    for (const stop of this._stops) stop();
  }

  /** @hot */
  protected _read(): void {
    const { _hearing: hearing, _camera: camera } = this;
    const { isPowered, auxiliaryShare } = usePower.getState();
    const { act } = useAct.getState();

    // The address says ahead where one who climbs in, or out, will be
    hearing.isInCockpit =
      act === "climbOut" ||
      (currentRoute().station === "cockpit" && act !== "climbIn");
    // Out of the seat there is no canopy left over the pilot
    hearing.canopyShare = ejection.isOn ? 1 : canopy.degrees / OPEN_DEGREES;
    hearing.isPowered = isPowered;
    hearing.auxiliaryShare = auxiliaryShare;

    if (!camera) return;

    // Not the world's matrix, which is only worked out as the frame is drawn
    camera.position.toArray(hearing.listener.position);
    forward
      .set(0, 0, -1)
      .applyQuaternion(camera.quaternion)
      .toArray(hearing.listener.forward);
    up.set(0, 1, 0)
      .applyQuaternion(camera.quaternion)
      .toArray(hearing.listener.up);
  }
}

/** Makes all the sounds, a few milliseconds at a time, and the soundscape. */
export const createLiveSoundscape = async (
  context: AudioContext,
): Promise<LiveSoundscape> =>
  new LiveSoundscape(context, await makeLibrary(context));
