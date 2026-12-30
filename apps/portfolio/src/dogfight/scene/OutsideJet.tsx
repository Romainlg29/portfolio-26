import type { AfterburnerBatch } from "@aeronautic/afterburner";
import type { WingVapor } from "@aeronautic/wing-vapor";
import {
  AirframeAirbrakes,
  Airframe,
  AirframeDragRudders,
  AirframeElevons,
  AirframeEngine,
  AirframeLeadingEdgeFlaps,
  useAirframe,
} from "@aeronautic/controls/react";
import { useFrame } from "@react-three/fiber";
import {
  type FC,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Group, Object3D } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { coatOf } from "@/jet/Coat";
import { bayOpening } from "@/jet/JetMaterial";
import { BAY_CLIP, type JetModel, loadJetGear } from "@/jet/jetModels";
import { SHUT, showParts } from "@/jet/visibleParts";
import { useQuality } from "@/quality";
import { useInstance } from "@aeronautic/core/react";
import {
  type Airframe as Parts,
  ENGINES,
  isLost,
  wholenessOf,
} from "../combat/parts";
import type { ShownJet } from "../combat/ShownFight";
import type { InFull, Theatre } from "../replay/Theatre";
import { OUTSIDE_JET } from "./compileHelmet";
import { createFlight, writeFlight } from "./airspeed";
import { loadOutsideJet } from "./breakableJet";
import { Flares } from "./Flares";
import { HighTrails } from "./HighTrails";
import { LandingGear } from "./LandingGear";
import { AT_ONCE } from "./frames";
import { useNearness } from "./NearVolumesScope";
import { NOZZLES } from "./nozzles";
import { OtherStores } from "./OtherStores";
import { Reheat } from "./Reheat";
import { loadStoreShapes } from "./storeShapes";
import { ShownWings } from "./ShownWings";
import { testDepth } from "./testDepth";
import { useHeat } from "./useHeat";
import { hasExtra } from "./useExtras";
import { WingVapour } from "./WingVapour";

const OPEN = { ...SHUT, isBayOpen: true };

/** Shares of their travel a second: quicker than on the ground, to launch. */
const BAY_RATE = 3;
/** How far the doors turn before their paint is out of the light. */
const OUT_OF_LIGHT = 0.2;

/** Shows the jet as it flies, and opens its bay as it launches. */
const Outside: FC<{ theatre: Theatre; who: InFull }> = ({ theatre, who }) => {
  const rig = useAirframe();
  const wasOpen = useRef(false);

  useLayoutEffect(() => {
    wasOpen.current = false;
    showParts(rig.root, SHUT);
  }, [rig]);

  useFrame(() => {
    const { isBayOpen, isSeen } = theatre.jetOf(who);

    if (isSeen) coatOf(rig.root).paint(theatre.paintOf(theatre.seatOf(who)));

    rig.setClip(BAY_CLIP, isSeen && isBayOpen ? 1 : 0, BAY_RATE);

    const share = rig.clips.get(BAY_CLIP)?.position ?? 0;
    const isOpen = share > 0;

    // The hangar's light on a shut bay is the same for every jet drawn
    if (isOpen) bayOpening.value = Math.min(share / OUT_OF_LIGHT, 1);
    if (isOpen === wasOpen.current) return;
    if (!isOpen) bayOpening.value = 0;

    wasOpen.current = isOpen;
    showParts(rig.root, isOpen ? OPEN : SHUT);
  }, AT_ONCE);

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
  { throttle, engines, airframe }: ShownJet,
): void => {
  for (let index = 0; index < ENGINES.length; index += 1) {
    throttles[index] =
      engines[index]! *
      throttleOf(throttle, wholenessOf(airframe, ENGINES[index]!));
  }
};

type Throttles = { throttles: readonly number[] };

/**
 * An engine's nozzle, which opens by what is left of its thrust and swings as
 * the flight computer has it. Its flame hangs from it, and swings along.
 */
const Nozzle: FC<Throttles & { engine: (typeof ENGINES)[number] }> = ({
  engine,
  throttles,
}) => {
  const throttle = useCallback(
    () => throttles[ENGINES.indexOf(engine)]!,
    [engine, throttles],
  );

  return <AirframeEngine {...NOZZLES[engine]} throttle={throttle} />;
};

/** All that the flight computer moves. */
const FlightControls: FC<Throttles> = ({ throttles }) => (
  <>
    <AirframeElevons />
    <AirframeLeadingEdgeFlaps />
    <AirframeAirbrakes />
    <AirframeDragRudders />
    {ENGINES.map((engine) => (
      <Nozzle key={engine} engine={engine} throttles={throttles} />
    ))}
  </>
);

/** Its landing gear, for as long as any of it is out. */
const Gear: FC<{ theatre: Theatre; who: InFull; jet: Object3D }> = ({
  theatre,
  who,
  jet,
}) => {
  const { finestJetLevel } = useQuality();
  const model = use(loadJetGear(finestJetLevel));
  const gear = useInstance(
    () => new LandingGear(model, jet),
    [model, jet],
    (made) => made.free(),
  );

  useEffect(() => {
    const settle = (): void => gear.settle();

    return theatre.listen({
      onCut: settle,
      ...(who === "nearest" && { onNearest: settle }),
    });
  }, [theatre, who, gear]);

  // After `Outside`, which shows all that its bay does not hide
  useFrame(() => {
    const shown = theatre.jetOf(who);

    if (!shown.isSeen) return;

    gear.follow(shown, theatre.groundHeight, theatre.passedSeconds);
    gear.paint(theatre.paintOf(theatre.seatOf(who)));
  }, AT_ONCE);

  return <primitive object={gear} />;
};

/** The vapour is that of both wings, and would hang where one is gone. @hot */
const hasVapour = (airframe: Parts): boolean =>
  hasExtra("wingVapour") &&
  !isLost(airframe, "leftWing") &&
  !isLost(airframe, "rightWing");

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

type OutsideJetProps = { theatre: Theatre; who: InFull };

/** Bones and all: one model cannot be in two places. */
const createCopy = (model: JetModel): Object3D => clone(model.scene);

/**
 * A jet as others see it: the nearest of those that the visitor fights, and in
 * a replay their own. The rest are `FarJets`.
 */
export const OutsideJet: FC<OutsideJetProps> = ({ theatre, who }) => {
  const { finestJetLevel } = useQuality();
  const model = use(loadOutsideJet(finestJetLevel));
  const shapes = use(loadStoreShapes());
  const object = useMemo(() => createCopy(model), [model]);
  const group = useRef<Group>(null);
  const flames = useRef<AfterburnerBatch>(null);
  const vapour = useRef<WingVapor>(null);
  const flight = useInstance(() => createFlight(), []);
  const stores = useInstance(() => new OtherStores(shapes), [shapes]);
  const [throttles] = useState(() => ENGINES.map(() => 0));

  useFrame(() => {
    const { current } = group;
    const { shown, isOutside, pace } = theatre;
    const jet = theatre.jetOf(who);

    if (!current) return;

    // From the seat, their own jet is another model
    const isShown = jet.isSeen && (who === "nearest" || isOutside);

    current.visible = isShown;
    if (flames.current) testDepth(flames.current.mesh);
    showEffect(flames.current, isShown, pace);
    showEffect(vapour.current, isShown && hasVapour(jet.airframe), pace);
    current.position.subVectors(jet.position, shown.own.position);
    current.quaternion.copy(jet.attitude);
    writeFlight(flight, jet);
    if (!isShown) return;

    writeThrottles(throttles, jet);
    stores.show(jet);
  }, AT_ONCE);

  useNearness(group, flames, vapour);
  useHeat(
    group,
    useCallback(() => theatre.jetOf(who).throttle, [theatre, who]),
  );
  const readAirframe = useCallback(
    () => theatre.jetOf(who).airframe,
    [theatre, who],
  );

  return (
    <>
      <group ref={group} name={OUTSIDE_JET} visible={false}>
        <Airframe object={object} animations={model.animations} flight={flight}>
          <primitive object={object} />
          <FlightControls throttles={throttles} />
          <Outside theatre={theatre} who={who} />
          <ShownWings readAirframe={readAirframe} />
          <Reheat ref={flames} flight={flight} throttles={throttles} />
        </Airframe>
        <Gear theatre={theatre} who={who} jet={object} />
        <primitive object={stores} />
        <WingVapour ref={vapour} object={object} flight={flight} />
        <HighTrails
          theatre={theatre}
          who={who}
          flight={flight}
          object={object}
        />
      </group>
      <Flares theatre={theatre} who={who} flight={flight} />
    </>
  );
};
