import type { AfterburnerBatch } from "@aeronautic/afterburner";
import { Flight } from "@aeronautic/core";
import {
  AirframeAirbrakes,
  Airframe,
  AirframeElevons,
  AirframeLeadingEdgeFlaps,
  useAirframe,
} from "@aeronautic/controls/react";
import { useFrame } from "@react-three/fiber";
import {
  type FC,
  use,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Group, Object3D } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { JetModel } from "@/jet/jetModels";
import { showParts } from "@/jet/visibleParts";
import { useInstance } from "@aeronautic/core/react";
import { ENGINES, wholenessOf } from "../combat/parts";
import type { Theatre } from "../replay/Theatre";
import { loadBreakableJet, OUTSIDE_LEVEL } from "./breakableJet";
import { AT_ONCE } from "./frames";
import { OtherStores } from "./OtherStores";
import { Reheat } from "./Reheat";
import { ShownWings } from "./ShownWings";

const SHUT = { isInCockpit: false, isCanopyOpen: false, isBayOpen: false };

const Outside: FC = () => {
  const rig = useAirframe();

  useLayoutEffect(() => {
    showParts(rig.root, SHUT);
  }, [rig]);

  return null;
};

/** Under this an engine lights no reheat, as in `crates/combat/src/airframe.rs`. */
const REHEAT_WHOLENESS = 0.5;

/** What one engine makes of the lever. */
const throttleOf = (throttle: number, wholeness: number): number => {
  if (wholeness <= 0) return 0;

  return wholeness > REHEAT_WHOLENESS ? throttle : Math.min(throttle, 1);
};

type OutsideJetProps = { theatre: Theatre; who: "own" | "foe" };

/** Bones and all: one model cannot be in two places. */
const createCopy = (model: JetModel): Object3D => clone(model.scene);

/**
 * A jet as others see it: the one that the visitor fights, and in a replay
 * their own.
 */
export const OutsideJet: FC<OutsideJetProps> = ({ theatre, who }) => {
  const model = use(loadBreakableJet(OUTSIDE_LEVEL));
  const object = useMemo(() => createCopy(model), [model]);
  const group = useRef<Group>(null);
  // They are drawn beside the group, not in it
  const flames = useRef<AfterburnerBatch>(null);
  const flight = useInstance(() => new Flight({ gear: 0, throttle: 0 }), []);
  const stores = useInstance(() => new OtherStores(), []);
  const [values] = useState(() => ({
    throttle: 0,
    airspeedMetersPerSecond: 0,
  }));

  const [throttles] = useState(() => ENGINES.map(() => 0));

  useFrame((_state, seconds) => {
    const { current } = group;
    const { shown, isReplaying } = theatre;
    const jet = shown[who];

    if (!current) return;

    // From the seat, their own jet is another model
    current.visible = jet.isSeen && (who === "foe" || isReplaying);
    if (flames.current) flames.current.mesh.visible = current.visible;
    if (!current.visible) return;

    current.position.subVectors(jet.position, shown.own.position);
    current.quaternion.copy(jet.attitude);
    values.throttle = jet.throttle;
    values.airspeedMetersPerSecond = jet.velocity.length();
    for (let index = 0; index < ENGINES.length; index += 1) {
      throttles[index] = throttleOf(
        jet.throttle,
        wholenessOf(jet.airframe, ENGINES[index]!),
      );
    }
    flight.set(values);
    stores.show(jet, seconds);
  }, AT_ONCE);

  return (
    <group ref={group} visible={false}>
      <Airframe object={object} animations={model.animations} flight={flight}>
        <primitive object={object} />
        <AirframeElevons />
        <AirframeLeadingEdgeFlaps />
        <AirframeAirbrakes />
        <Outside />
        <ShownWings fight={theatre} who={who} />
        <Reheat ref={flames} flight={flight} throttles={throttles} />
      </Airframe>
      <primitive object={stores} />
    </group>
  );
};
