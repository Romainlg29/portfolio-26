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
import type { Combat } from "../combat/Combat";
import {
  type Airframe as Parts,
  ENGINES,
  isLost,
  wholenessOf,
} from "../combat/parts";
import type { ShownJet } from "../combat/ShownFight";
import type { Theatre } from "../replay/Theatre";
import { createFlight, writeFlight } from "./airspeed";
import { loadBreakableJet, OUTSIDE_LEVEL } from "./breakableJet";
import { Flares } from "./Flares";
import { AT_ONCE } from "./frames";
import { OtherStores } from "./OtherStores";
import { Reheat } from "./Reheat";
import { ShownWings } from "./ShownWings";
import { WingVapour } from "./WingVapour";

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

/** @hot */
const writeThrottles = (
  throttles: number[],
  { throttle, airframe }: ShownJet,
): void => {
  for (let index = 0; index < ENGINES.length; index += 1) {
    throttles[index] = throttleOf(
      throttle,
      wholenessOf(airframe, ENGINES[index]!),
    );
  }
};

/** The vapour is that of both wings, and would hang where one is gone. */
const hasWings = (airframe: Parts): boolean =>
  !isLost(airframe, "leftWing") && !isLost(airframe, "rightWing");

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
  const model = use(loadBreakableJet(OUTSIDE_LEVEL));
  const object = useMemo(() => createCopy(model), [model]);
  const group = useRef<Group>(null);
  const flames = useRef<AfterburnerBatch>(null);
  const vapour = useRef<WingVapor>(null);
  const flight = useInstance(() => createFlight(), []);
  const stores = useInstance(() => new OtherStores(), []);
  const [throttles] = useState(() => ENGINES.map(() => 0));

  useFrame((_state, seconds) => {
    const { current } = group;
    const { shown, isReplaying, pace } = theatre;
    const jet = shown[who];

    if (!current) return;

    // From the seat, their own jet is another model
    const isShown = jet.isSeen && (who === "foe" || isReplaying);

    current.visible = isShown;
    showEffect(flames.current, isShown, pace);
    showEffect(vapour.current, isShown && hasWings(jet.airframe), pace);
    current.position.subVectors(jet.position, shown.own.position);
    current.quaternion.copy(jet.attitude);
    writeFlight(flight, jet);
    if (!isShown) return;

    writeThrottles(throttles, jet);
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
          <ShownWings fight={theatre} who={who} />
          <Reheat ref={flames} flight={flight} throttles={throttles} />
        </Airframe>
        <primitive object={stores} />
        <WingVapour ref={vapour} object={object} flight={flight} />
      </group>
      <Flares theatre={theatre} combat={combat} who={who} flight={flight} />
    </>
  );
};
