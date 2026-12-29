import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use, useRef } from "react";
import type { Group, PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { mistOn } from "@/jet/cockpit/environment/environmentModel";
import { useEnvironment } from "@/jet/cockpit/environment/useEnvironment";
import { useQuality } from "@/quality";
import { isCalm } from "@/scene/isCalm";
import { isClearViewAsked } from "@/scene/isClearViewAsked";
import type { CloudView } from "../clouds/cloudView";
import type { Combat } from "../combat/Combat";
import type { Theatre } from "../replay/Theatre";
import { amountsOf } from "../scene/amounts";
import { loadBreakableJet } from "../scene/breakableJet";
import { AFTER_JETS } from "../scene/frames";
import { canHaveExtra, hasExtra } from "../scene/useExtras";
import { depthInDeck, rainAt, stormOver } from "../sky/airOf";
import { isInVr } from "../vr/useVr";
import { CanopyWater } from "./CanopyWater";
import { copyGlass } from "./canopyGlass";
import { Drops } from "./Drops";
import { Glare } from "./Glare";

/** How long they take to come and go when there is no more room for them. */
const FADES_SECONDS = 0.4;
/** A cloud before the sun dims the glare in about so long. */
const DIMS_SECONDS = 0.25;
/** The rain wets the glass as a cloud would that takes this of the light. */
const RAINS = 0.35;

type CockpitGlassProps = { combat: Combat; theatre: Theatre; sky: CloudView };

const GlassEffects: FC<CockpitGlassProps> = ({ combat, theatre, sky }) => {
  const { finestJetLevel } = useQuality();
  const { scene: jet } = use(loadBreakableJet(finestJetLevel));
  const group = useRef<Group>(null);
  const glass = useInstance(() => copyGlass(jet), [jet]);
  const water = useInstance(() => new CanopyWater(isCalm()), []);
  const glare = useInstance(() => new Glare(glass, sky.depth), [glass, sky]);
  const drops = useInstance(
    () => new Drops(glass, sky.depth, isCalm()),
    [glass, sky],
  );
  const now = useRef({ strength: 0, sun: 1, taken: 0, mist: 0 });

  useFrame(({ camera, renderer }, delta) => {
    const { current: shown } = now;
    const { probe } = sky;
    const { attitude, position, velocity } = combat.own;
    const isWanted =
      hasExtra("glass") &&
      !isClearViewAsked() &&
      !theatre.isOutside &&
      !isInVr();
    const step = delta / FADES_SECONDS;

    shown.strength = Math.min(
      Math.max(shown.strength + (isWanted ? step : -step), 0),
      1,
    );
    // Its shader is made while the page still loads
    if (isWanted || !probe.isReady) {
      probe.follow(position.y, delta, renderer as WebGPURenderer);
    }
    if (shown.strength === 0 || theatre.isOutside || isInVr()) {
      water.dry();
      glare.visible = false;
      drops.visible = false;

      return;
    }

    const { sky: weather } = theatre;
    const taken = Math.max(1 - probe.ahead, depthInDeck(weather, position.y));
    const sun = probe.sun * (1 - stormOver(weather, position.y));

    group.current?.quaternion.copy(attitude);
    shown.sun += (sun - shown.sun) * Math.min(delta / DIMS_SECONDS, 1);
    water.advance(
      Math.max(taken, rainAt(weather, position.y) * RAINS),
      velocity.length(),
      delta * theatre.pace,
    );
    glare.follow(camera as PerspectiveCamera, shown.strength * shown.sun);
    shown.taken = taken;
    shown.mist = mistOn(useEnvironment.getState().glassCelsius);
    drops.follow(water, shown.strength, shown);
  }, AFTER_JETS);

  return (
    <group ref={group}>
      <primitive object={glare} />
      <primitive object={drops} />
    </group>
  );
};

/**
 * What the canopy's glass shows of the sun and of the clouds, while `Extras` has
 * room for it, and nobody asked for more contrast. Without it nothing here is drawn,
 * nor are the clouds asked.
 */
export const CockpitGlass: FC<CockpitGlassProps> = (props) =>
  canHaveExtra("glass", amountsOf(useQuality().tier)) && (
    <GlassEffects {...props} />
  );
