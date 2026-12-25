import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useMemo } from "react";
import type { PerspectiveCamera } from "three";
import { useJetSide } from "@/camera/jetSide";
import { mains } from "@/consoles/ScreenMaterial";
import { isCalm } from "@/scene/isCalm";
import { ejection } from "@/stage/ejection";
import { ejectionShake } from "@/stage/ejectionCurves";
import { shake } from "@/stage/shake";
import {
  engineShake,
  feltAt,
  KICK_SECONDS,
  mainsLeft,
} from "@/stage/tremorCurves";
import { usePlace } from "@/stage/useAct";
import { engineReadings, useEngines } from "../engines";

/** How much harder than an engine at its hardest a seat's rocket shakes. */
const EJECTION_STRENGTH = 7;
/** Longer than a kick lasts, for one to be over. */
const LONG_AGO = KICK_SECONDS * 10;
/** Weaker than this it moves nothing by a pixel. */
const LEAST = 0.01;

/**
 * Shakes the picture with what shakes the hangar: the engines, as they are
 * felt from where the visitor is, or the seat's rocket. It goes after the
 * floor's reflection, which a camera that moves would draw again, and before
 * the flames, which are drawn from the shaken eye.
 */
export const EngineTremor: FC = () => {
  const place = usePlace();
  const isBehind = useJetSide(({ side }) => side === "rear");
  const invalidate = useThree((state) => state.invalidate);
  const isStill = useMemo(isCalm, []);
  const lit = useMemo(() => ({ seconds: LONG_AGO }), []);

  useFrame(({ camera, clock }, deltaSeconds) => {
    const isOff = useEngines.getState().phase === "off";

    // The desk's screens are read from the console, and are steady there
    mains.value = 1;
    if (isStill || (isOff && !ejection.isOn)) return;

    const { throttle, reheatShare } = engineReadings;

    lit.seconds = reheatShare > 0 ? lit.seconds + deltaSeconds : 0;

    const engines = isOff
      ? 0
      : engineShake(throttle, reheatShare, lit.seconds) *
        feltAt(place, isBehind);
    const seat = ejection.isOn
      ? ejectionShake(ejection.seconds) * EJECTION_STRENGTH
      : 0;
    const strength = Math.max(engines, seat);

    if (strength < LEAST) return;

    if (place === "desk") mains.value = mainsLeft(engines, clock.elapsedTime);
    shake(camera as PerspectiveCamera, strength, clock.elapsedTime);
    invalidate();
  });

  return null;
};
