import { Flight } from "@aeronautic/core";
import {
  AirframeAirbrakes,
  Airframe,
  AirframeElevons,
  AirframeLeadingEdgeFlaps,
  useAirframe,
} from "@aeronautic/controls/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use, useLayoutEffect, useRef, useState } from "react";
import type { Group } from "three";
import { loadJet } from "@/jet/jetModels";
import { showParts } from "@/jet/visibleParts";
import { useInstance } from "@aeronautic/core/react";
import type { Combat } from "../combat/Combat";
import { useDogfight } from "../combat/useDogfight";
import { AT_ONCE } from "./frames";
import { OtherStores } from "./OtherStores";
import { Reheat } from "./Reheat";

/** The first of those without a landing gear, which are made to fly. */
const LEVEL = 3;

const SHUT = { isInCockpit: false, isCanopyOpen: false, isBayOpen: false };

const Outside: FC = () => {
  const rig = useAirframe();

  useLayoutEffect(() => {
    showParts(rig.root, SHUT);
  }, [rig]);

  return null;
};

/** Whether there is another jet to be seen now. */
const isThere = ({ view }: Combat): boolean => {
  const { stage, result } = useDogfight.getState();

  if (!view?.foe || stage === "lobby") return false;

  return !(stage === "debrief" && result?.score === "won");
};

/** The jet that the visitor fights, where the last word of it says it is. */
export const OtherJet: FC<{ combat: Combat }> = ({ combat }) => {
  const model = use(loadJet(LEVEL));
  const group = useRef<Group>(null);
  const flight = useInstance(() => new Flight({ gear: 0, throttle: 0 }), []);
  const stores = useInstance(() => new OtherStores(), []);
  const [values] = useState(() => ({
    throttle: 0,
    airspeedMetersPerSecond: 0,
  }));

  useFrame((_state, seconds) => {
    const { current } = group;
    const { foe, view, toFoe } = combat;

    if (!current) return;

    current.visible = isThere(combat);
    if (!current.visible || !view?.foe) return;

    current.position.copy(toFoe);
    current.quaternion.copy(foe.attitude);
    values.throttle = view.foe.throttle;
    values.airspeedMetersPerSecond = foe.velocity.length();
    flight.set(values);
    stores.show(view.foe, seconds);
  }, AT_ONCE);

  return (
    <group ref={group} visible={false}>
      <Airframe
        object={model.scene}
        animations={model.animations}
        flight={flight}
      >
        <primitive object={model.scene} />
        <AirframeElevons />
        <AirframeLeadingEdgeFlaps />
        <AirframeAirbrakes />
        <Outside />
        <Reheat flight={flight} />
      </Airframe>
      <primitive object={stores} />
    </group>
  );
};
