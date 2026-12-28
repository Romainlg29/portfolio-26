import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, useRef } from "react";
import { Vector3 } from "three";
import { useHelmet } from "../hud/useHelmet";
import type { Theatre } from "../replay/Theatre";
import { isClear } from "../sky/airOf";
import { AT_ONCE } from "./frames";
import { MotorGlints } from "./MotorGlints";

/**
 * The point that a jet is in the thermal picture where it is too far off to be
 * seen itself: its heat shows from much further than its shape. No cloud lets it
 * through, and what no sensor has is not known here.
 */
export const HeatGlint: FC<{ theatre: Theatre; who: "own" | "foe" }> = ({
  theatre,
  who,
}) => {
  const glint = useInstance(
    () => new MotorGlints(1),
    [],
    (made) => made.free(),
  );
  const place = useRef(new Vector3());

  useFrame(() => {
    const { shown, sky } = theatre;
    const { own } = shown;
    const jet = shown[who];
    const isShown =
      useHelmet.getState().isThermalView &&
      jet.isSeen &&
      isClear(sky, own.position, jet.position);

    glint.visible = isShown;
    if (!isShown) return;

    glint.light(0, place.current.subVectors(jet.position, own.position));
  }, AT_ONCE);

  return <primitive object={glint} />;
};
