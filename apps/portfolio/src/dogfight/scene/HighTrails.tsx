import type { Contrails as Trails } from "@aeronautic/contrails";
import { ContrailEngine, Contrails } from "@aeronautic/contrails/react";
import type { Flight, VolumeTarget } from "@aeronautic/core";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useMemo, useRef } from "react";
import type { Object3D, Scene } from "three";
import { useQuality } from "@/quality";
import { backdropForEyes } from "../clouds/solidScene";
import type { InFull, Theatre } from "../replay/Theatre";
import { drawsSmoke } from "../vr/wornDetail";
import { useAirLight } from "./AirLight";
import { amountsOf } from "./amounts";
import { AT_ONCE } from "./frames";
import { testDepth } from "./testDepth";
import { hasExtra } from "./useExtras";

const EXHAUSTS = ["FX_Exhaust_L", "FX_Exhaust_R"] as const;
const SPAN_METERS = 13.6;
/** A fight goes round in less: longer ones only tangle, and cost more. */
const LENGTH_SECONDS = 40;
/** It is never cold enough for one lower down, so nothing is worked out. */
const COLD_FROM_METERS = 9000;

type HighTrailsProps = {
  theatre: Theatre;
  who: InFull;
  flight: Flight;
  /** The jet, with its exhausts in it */
  object: Object3D;
};

/**
 * The scene, with what is solid in it told from the outside. Without that
 * aeronautic would copy the depth of the frame, which is a picture more to keep.
 */
const passOf = (scene: Scene): VolumeTarget | null => {
  const backdrop = backdropForEyes();

  // Only these two are read of one
  return backdrop ? ({ scene, backdrop } as VolumeTarget) : null;
};

/** What a jet's exhaust freezes to where it is cold enough, by aeronautic. */
export const HighTrails: FC<HighTrailsProps> = ({
  theatre,
  who,
  flight,
  object,
}) => {
  const { tier } = useQuality();
  const airLight = useAirLight();
  const scene = useThree((state) => state.scene);
  const pass = useMemo(() => passOf(scene), [scene]);
  const { contrails: quality } = amountsOf(tier);
  const trails = useRef<Trails>(null);

  // What was flown before a cut is another flight
  useEffect(
    () =>
      theatre.listen({
        onCut: () => trails.current?.reset(),
        onNearest: () => {
          if (who === "nearest") trails.current?.reset();
        },
      }),
    [theatre, who],
  );

  useFrame(() => {
    const { current } = trails;

    if (!current) return;

    const { isSeen, position } = theatre.jetOf(who);
    const isShown =
      isSeen &&
      position.y > COLD_FROM_METERS &&
      hasExtra("highTrails") &&
      drawsSmoke();

    // While it is out of sight it does not fly on
    if (isShown && !current.mesh.visible) current.reset();
    current.mesh.visible = isShown;
    testDepth(current.mesh);
    current.timeScale = theatre.pace;
  }, AT_ONCE);

  return (
    <Contrails
      ref={trails}
      flight={flight}
      pass={pass}
      quality={quality}
      spanMeters={SPAN_METERS}
      lengthSeconds={LENGTH_SECONDS}
      {...airLight}
    >
      {EXHAUSTS.map((name) => (
        <ContrailEngine
          key={name}
          target={object.getObjectByName(name) ?? null}
        />
      ))}
    </Contrails>
  );
};
