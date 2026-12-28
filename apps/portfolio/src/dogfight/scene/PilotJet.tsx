import { Flight } from "@aeronautic/core";
import {
  Airframe,
  AirframeCockpit,
  useAirframe,
} from "@aeronautic/controls/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use, useLayoutEffect, useRef, useState } from "react";
import type { Group, Mesh } from "three";
import { showParts } from "@/jet/visibleParts";
import { useQuality } from "@/quality";
import { useInstance } from "@aeronautic/core/react";
import type { Combat } from "../combat/Combat";
import type { Theatre } from "../replay/Theatre";
import { loadBreakableJet } from "./breakableJet";
import { AT_ONCE } from "./frames";
import { SeatSurfaces } from "./SeatSurfaces";
import { ShownWings } from "./ShownWings";
import { TacticalScreen } from "./TacticalScreen";

const SEEN_FROM_THE_SEAT = {
  isInCockpit: true,
  isCanopyOpen: false,
  isBayOpen: false,
};

const SCREEN = "CKPT_Screen_Main_C";
const SCREEN_PIXELS = { high: 1024, medium: 768, low: 512 } as const;

const Screen: FC<{ mesh: Mesh; combat: Combat }> = ({ mesh, combat }) => {
  const { tier } = useQuality();
  const screen = useInstance(
    () => new TacticalScreen(mesh, SCREEN_PIXELS[tier]),
    [mesh, tier],
  );

  useFrame((_state, delta) => screen.advance(combat, delta), AT_ONCE);

  return null;
};

/** The main screen, once the jet it is in is there. */
const MainScreen: FC<{ combat: Combat }> = ({ combat }) => {
  const mesh = useAirframe().root.getObjectByName(SCREEN) as Mesh | undefined;

  return mesh ? <Screen mesh={mesh} combat={combat} /> : null;
};

/** Shows what there is to see from the seat, and nothing else of the jet. */
const SeatView: FC = () => {
  const rig = useAirframe();

  useLayoutEffect(() => {
    showParts(rig.root, SEEN_FROM_THE_SEAT);
  }, [rig]);

  return null;
};

/** The visitor's jet, round their seat: its stick and lever go with theirs. */
export const PilotJet: FC<{ combat: Combat; theatre: Theatre }> = ({
  combat,
  theatre,
}) => {
  const { finestJetLevel } = useQuality();
  const model = use(loadBreakableJet(finestJetLevel));
  const group = useRef<Group>(null);
  const flight = useInstance(() => new Flight({ gear: 0, throttle: 0 }), []);
  const [values] = useState(() => ({ pitch: 0, roll: 0, yaw: 0, throttle: 0 }));

  useFrame(() => {
    const { controls } = combat.input;

    values.pitch = controls.pitch;
    values.roll = controls.roll;
    values.yaw = controls.yaw;
    values.throttle = controls.throttle;
    flight.set(values);
    if (!group.current) return;

    group.current.visible = !theatre.isReplaying;
    group.current.quaternion.copy(combat.own.attitude);
  }, AT_ONCE);

  return (
    <group ref={group}>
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
        <MainScreen combat={combat} />
      </Airframe>
    </group>
  );
};
