import {
  Airframe,
  AirframeCockpit,
  useAirframe,
} from "@aeronautic/controls/react";
import { useFrame } from "@react-three/fiber";
import {
  type FC,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type Group, type Mesh, type Object3D, Vector3 } from "three";
import type { CockpitAim } from "@/jet/cockpit/CockpitAim";
import { followSetup } from "@/jet/cockpit/screenSetup";
import { FlyingCockpit } from "@/jet/cockpit/Cockpit";
import { openScreens, takeOff } from "@/jet/cockpit/takeOff";
import { turnEngines } from "@/jet/engines";
import { flight } from "@/jet/settings";
import { showParts } from "@/jet/visibleParts";
import { useQuality } from "@/quality";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { Theatre } from "../replay/Theatre";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { CombatSeat } from "../seat/CombatSeat";
import { loadBreakableJet } from "./breakableJet";
import { AT_ONCE } from "./frames";
import { PILOT_JET } from "./ghost";
import { SeeThrough } from "./SeeThrough";
import { SeatSurfaces } from "./SeatSurfaces";
import { ShownWings } from "./ShownWings";

const SEEN_FROM_THE_SEAT = {
  isInCockpit: true,
  isCanopyOpen: false,
  isBayOpen: false,
};

/** Shows what there is to see from the seat, and nothing else of the jet. */
const SeatView: FC = () => {
  const rig = useAirframe();

  useLayoutEffect(() => {
    showParts(rig.root, SEEN_FROM_THE_SEAT);
  }, [rig]);

  return null;
};

const SCREENS = ["CKPT_Screen_Main_C", "CKPT_Screen_Standby_C"];

/** The corners of the box round each screen, in the frame of the jet. */
const screenCorners = (model: Object3D): Vector3[][] => {
  model.updateWorldMatrix(true, true);

  return SCREENS.flatMap((name) => {
    const screen = model.getObjectByName(name) as Mesh | undefined;

    if (!screen?.geometry) return [];

    screen.geometry.computeBoundingBox();

    const { min, max } = screen.geometry.boundingBox!;

    return [
      Array.from({ length: 8 }, (_none, i) =>
        model
          .worldToLocal(
            new Vector3(
              i % 2 === 0 ? min.x : max.x,
              i % 4 < 2 ? min.y : max.y,
              i < 4 ? min.z : max.z,
            ).applyMatrix4(screen.matrixWorld),
          )
          .applyMatrix4(model.matrix),
      ),
    ];
  });
};

/** The visitor's jet, round their seat: its stick and lever go with theirs. */
export const PilotJet: FC<{
  dogfight: Dogfight;
  theatre: Theatre;
  display: HeadUpDisplay;
}> = ({ dogfight, theatre, display }) => {
  const { combat, hand } = dogfight;
  const { finestJetLevel } = useQuality();
  const model = use(loadBreakableJet(finestJetLevel));
  const group = useRef<Group>(null);
  const [values] = useState(() => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0 }));

  useLayoutEffect(
    () => takeOff(new CombatSeat(combat), combat.battle),
    [combat],
  );

  useEffect(followSetup, []);
  useEffect(
    () => display.keepClear(screenCorners(model.scene)),
    [display, model],
  );
  useEffect(
    () =>
      useDogfight.subscribe(({ stage }, before) => {
        if (stage === "fight" && before.stage !== "fight") {
          openScreens(combat.battle);
        }
      }),
    [combat],
  );
  const reach = useCallback((aim: CockpitAim) => hand.reachInto(aim), [hand]);

  useFrame((_state, seconds) => {
    const { controls } = combat.input;

    values.pitch = controls.pitch;
    values.roll = controls.roll;
    values.yaw = controls.yaw;
    values.throttle = controls.throttle;
    flight.set(values);
    turnEngines(seconds);
    if (!group.current) return;

    group.current.visible = !theatre.isReplaying;
    group.current.quaternion.copy(combat.own.attitude);
  }, AT_ONCE);

  return (
    <group ref={group} name={PILOT_JET}>
      <Airframe
        object={model.scene}
        animations={model.animations}
        flight={flight}
      >
        <primitive object={model.scene} />
        <AirframeCockpit />
        <SeatSurfaces own={combat.own} />
        <SeatView />
        <ShownWings fight={combat} who="own" />
        <FlyingCockpit onReach={reach} />
      </Airframe>
      <SeeThrough jet={group} />
    </group>
  );
};
