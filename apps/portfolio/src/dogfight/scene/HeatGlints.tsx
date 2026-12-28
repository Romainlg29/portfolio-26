import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, useRef } from "react";
import { Vector3 } from "three";
import { SEATS } from "../combat/seats";
import { jetOf } from "../combat/ShownFight";
import { useHelmet } from "../hud/useHelmet";
import type { Theatre } from "../replay/Theatre";
import { isClear } from "../sky/airOf";
import { AT_ONCE } from "./frames";
import { MotorGlints } from "./MotorGlints";

/**
 * The points that jets are in the thermal picture where they are too far off to
 * be seen themselves: their heat shows from much further than their shape. No
 * cloud lets it through, and what no sensor has is not known here.
 */
export const HeatGlints: FC<{ theatre: Theatre }> = ({ theatre }) => {
  const glints = useInstance(
    () => new MotorGlints(SEATS.length),
    [],
    (made) => made.free(),
  );
  const place = useRef(new Vector3());

  useFrame(() => {
    const { shown, sky } = theatre;
    const { own } = shown;

    glints.visible = useHelmet.getState().isThermalView;
    if (!glints.visible) return;

    let count = 0;

    for (const who of SEATS) {
      const { isSeen, position } = jetOf(shown, who);

      if (!isSeen || !isClear(sky, own.position, position)) continue;

      glints.light(count, place.current.subVectors(position, own.position));
      count += 1;
    }
    glints.putOut(count);
  }, AT_ONCE);

  return <primitive object={glints} />;
};
