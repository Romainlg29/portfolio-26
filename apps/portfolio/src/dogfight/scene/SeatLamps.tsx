import { useAirframe } from "@aeronautic/controls/react";
import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, useRef } from "react";
import {
  AdditiveBlending,
  Color,
  Group,
  type Object3D,
  Sprite,
  Vector3,
} from "three";
import { smoothstep, uniform, uv, vec2, vec3 } from "three/tsl";
import { SpriteNodeMaterial } from "three/webgpu";
import { USUAL_SHARE } from "@/jet/cockpit/lightSwitches";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { usePower } from "@/jet/power";
import { useJetSettings } from "@/jet/settings";

/** What of the lamps a pilot sees who looks back along the wings. */
const LAMPS = [
  { name: "Nav_L", color: 0xff2414, isFlashing: false },
  { name: "Nav_R", color: 0x14ff5a, isFlashing: false },
  { name: "Strobe_Top_C", color: 0xf2f6ff, isFlashing: true },
] as const;
const GLOW_METERS = 0.55;
/** A beacon's flash, and from one to the next. */
const FLASH_SECONDS = 0.09;
const FLASHES_EVERY_SECONDS = 1.2;

class Lamp extends Sprite {
  readonly isFlashing: boolean;
  protected readonly _strength = uniform(0);

  constructor(anchor: Object3D, root: Object3D, look: (typeof LAMPS)[number]) {
    const material = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: AdditiveBlending,
    });
    const color = new Color(look.color);
    const off = uv().sub(vec2(0.5)).length().mul(2);
    const glow = smoothstep(1, 0, off)
      .pow(3)
      .add(smoothstep(0.16, 0.05, off));

    super(material);
    material.colorNode = vec3(color.r, color.g, color.b)
      .mul(glow)
      .mul(this._strength);
    this.isFlashing = look.isFlashing;
    this.scale.setScalar(GLOW_METERS);
    this.position.copy(
      root.worldToLocal(anchor.getWorldPosition(new Vector3())),
    );
  }

  /** @hot */
  shine(strength: number): void {
    this._strength.value = strength;
    this.visible = strength > 0;
  }

  override dispose(): void {
    this.material.dispose();
  }
}

/** The lamps on the wingtips and the back, for who looks round from the seat. */
class Lamps extends Group {
  protected readonly _lamps: readonly Lamp[];

  constructor(root: Object3D) {
    super();
    root.updateWorldMatrix(true, true);
    this._lamps = LAMPS.flatMap((look) => {
      const anchor = root.getObjectByName(`LIGHT_${look.name}_Anchor`);

      return anchor ? [new Lamp(anchor, root, look)] : [];
    });
    this.add(...this._lamps);
  }

  /** @hot */
  show(steady: number, flash: number): void {
    for (const lamp of this._lamps) {
      lamp.shine(lamp.isFlashing ? flash : steady);
    }
  }

  override dispose(): void {
    for (const lamp of this._lamps) lamp.dispose();
  }
}

/** The outside lights of the pilot's own jet, by their knob and switches. */
export const SeatLamps: FC = () => {
  const rig = useAirframe();
  const lamps = useInstance(() => new Lamps(rig.root), [rig]);

  const seconds = useRef(0);

  useFrame((_state, delta) => {
    seconds.current += delta;

    const { lights } = useJetSettings.getState();
    const { isPowered } = usePower.getState();
    const knob = useCockpit.getState().knobs["navigation-light"] ?? 0;
    const isFlash = seconds.current % FLASHES_EVERY_SECONDS < FLASH_SECONDS;

    lamps.show(
      isPowered && lights.navigation ? knob / USUAL_SHARE : 0,
      isPowered && lights.anticollision && isFlash ? 1.6 : 0,
    );
  });

  return <primitive object={lamps} />;
};
