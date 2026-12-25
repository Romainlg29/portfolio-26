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
import { type JetModel, loadJet } from "@/jet/jetModels";
import { showParts } from "@/jet/visibleParts";
import { useInstance } from "@aeronautic/core/react";
import type { Theatre } from "../replay/Theatre";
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

type OutsideJetProps = { theatre: Theatre; who: "own" | "foe" };

/** Bones and all: one model cannot be in two places. */
const createCopy = (model: JetModel): Object3D => clone(model.scene);

/**
 * A jet as others see it: the one that the visitor fights, and in a replay
 * their own.
 */
export const OutsideJet: FC<OutsideJetProps> = ({ theatre, who }) => {
  const model = use(loadJet(LEVEL));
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
        <Reheat ref={flames} flight={flight} />
      </Airframe>
      <primitive object={stores} />
    </group>
  );
};
