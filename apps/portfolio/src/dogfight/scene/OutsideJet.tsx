import type { AfterburnerBatch } from "@aeronautic/afterburner";
import type { WingVapor } from "@aeronautic/wing-vapor";
import {
  AirframeAirbrakes,
  Airframe,
  AirframeElevons,
  AirframeLeadingEdgeFlaps,
  useAirframe,
} from "@aeronautic/controls/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use, useLayoutEffect, useMemo, useRef } from "react";
import type { Group, Object3D } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { type JetModel, loadJet } from "@/jet/jetModels";
import { showParts } from "@/jet/visibleParts";
import { useInstance } from "@aeronautic/core/react";
import type { Combat } from "../combat/Combat";
import type { Theatre } from "../replay/Theatre";
import { createFlight, writeFlight } from "./airspeed";
import { Flares } from "./Flares";
import { AT_ONCE } from "./frames";
import { OtherStores } from "./OtherStores";
import { Reheat } from "./Reheat";
import { WingVapour } from "./WingVapour";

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

/**
 * They are drawn beside the jet, and go by a clock of their own.
 * @hot
 */
const showEffect = (
  effect: AfterburnerBatch | WingVapor | null,
  isSeen: boolean,
  pace: number,
): void => {
  if (!effect) return;

  effect.mesh.visible = isSeen;
  effect.timeScale = pace;
};

type OutsideJetProps = { combat: Combat; theatre: Theatre; who: "own" | "foe" };

/** Bones and all: one model cannot be in two places. */
const createCopy = (model: JetModel): Object3D => clone(model.scene);

/**
 * A jet as others see it: the one that the visitor fights, and in a replay
 * their own.
 */
export const OutsideJet: FC<OutsideJetProps> = ({ combat, theatre, who }) => {
  const model = use(loadJet(LEVEL));
  const object = useMemo(() => createCopy(model), [model]);
  const group = useRef<Group>(null);
  const flames = useRef<AfterburnerBatch>(null);
  const flight = useInstance(() => createFlight(), []);
  const stores = useInstance(() => new OtherStores(), []);
  const vapour = useRef<WingVapor>(null);

  useFrame((_state, seconds) => {
    const { current } = group;
    const { shown, isReplaying, pace } = theatre;
    const jet = shown[who];

    if (!current) return;

    // From the seat, their own jet is another model
    current.visible = jet.isSeen && (who === "foe" || isReplaying);
    showEffect(flames.current, current.visible, pace);
    showEffect(vapour.current, current.visible, pace);
    current.position.subVectors(jet.position, shown.own.position);
    current.quaternion.copy(jet.attitude);
    writeFlight(flight, jet);
    if (!current.visible) return;

    stores.show(jet, seconds);
  }, AT_ONCE);

  return (
    <>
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
        <WingVapour ref={vapour} object={object} flight={flight} />
      </group>
      <Flares theatre={theatre} combat={combat} who={who} flight={flight} />
    </>
  );
};
