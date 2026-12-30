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
  useMemo,
  useRef,
  useState,
} from "react";
import type { Group } from "three";
import type { CockpitAim } from "@/jet/cockpit/CockpitAim";
import { followSetup } from "@/jet/cockpit/screenSetup";
import { FlyingCockpit } from "@/jet/cockpit/Cockpit";
import { openScreens, takeOff } from "@/jet/cockpit/takeOff";
import { flyEnvironment } from "@/jet/cockpit/environment/useEnvironment";
import { flyEngines } from "@/jet/engines";
import { FormationLights } from "@/jet/FormationLights";
import { flyPower } from "@/jet/power";
import { flight } from "@/jet/settings";
import { showParts } from "@/jet/visibleParts";
import { wornPaint } from "@/deck/useLook";
import { coatOf } from "@/jet/Coat";
import { useQuality } from "@/quality";
import type { Combat } from "../combat/Combat";
import type { Dogfight } from "../combat/Dogfight";
import { BoardReading } from "../board/BoardReading";
import { useDogfight } from "../combat/useDogfight";
import type { Theatre } from "../replay/Theatre";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { CombatSeat } from "../seat/CombatSeat";
import { loadBreakableJet } from "./breakableJet";
import { AT_ONCE } from "./frames";
import { PILOT_JET } from "./ghost";
import { SeeThrough } from "./SeeThrough";
import { screenCorners } from "./screenCorners";
import { SeatLamps } from "./SeatLamps";
import { SeatSurfaces } from "./SeatSurfaces";
import { ShownWings } from "./ShownWings";

/** How often the cabin's air is worked out. */
const AIR_SECONDS = 0.5;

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

/** Has the engines, the current and the cabin's air go with the flight. */
const useCockpitSystems = (combat: Combat): void => {
  const airSeconds = useRef(0);

  useFrame((_state, seconds) => {
    flyEngines(combat.own.systems.engines, seconds);
    flyPower(seconds);
    airSeconds.current += seconds;
    if (airSeconds.current < AIR_SECONDS) return;

    flyEnvironment(airSeconds.current);
    airSeconds.current = 0;
  }, AT_ONCE);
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
  const corners = useMemo(() => screenCorners(model.scene), [model]);

  useEffect(() => display.keepClear(corners), [display, corners]);
  useEffect(
    () =>
      useDogfight.subscribe(({ stage }, before) => {
        if (stage === "fight" && before.stage !== "fight") {
          openScreens(combat.battle);
        }
      }),
    [combat],
  );
  const readSuffered = useCallback(() => combat.shown.own, [combat]);
  const reach = useCallback((aim: CockpitAim) => hand.reachInto(aim), [hand]);

  useFrame(() => {
    const { controls } = combat.input;

    values.pitch = controls.pitch;
    values.roll = controls.roll;
    values.yaw = controls.yaw;
    values.throttle = controls.throttle;
    flight.set(values);
    if (!group.current) return;

    group.current.visible = !theatre.isOutside;
    coatOf(model.scene).paint(wornPaint());
    coatOf(model.scene).scar(theatre.scars.of("own"));
    group.current.quaternion.copy(combat.own.attitude);
  }, AT_ONCE);
  useCockpitSystems(combat);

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
        <FormationLights />
        <SeatLamps />
        <ShownWings readSuffered={readSuffered} />
        <FlyingCockpit onReach={reach} />
        <BoardReading head={combat.head} corners={corners[0]} />
      </Airframe>
      <SeeThrough jet={group} />
    </group>
  );
};
