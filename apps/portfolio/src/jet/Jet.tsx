import { FlightProvider } from "@aeronautic/core/react";
import { useThree } from "@react-three/fiber";
import { type FC, useEffect, useState } from "react";
import { JetTargets } from "@/access";
import { hasRoomToSpare, useIsWarm } from "@/loading";
import {
  chooseJetLevel,
  FIRST_LEVEL,
  type JetLevel,
  useQuality,
} from "@/quality";
import { useJetSide } from "@/camera";
import { useRoute } from "@/router";
import { MovingParts } from "@/sound/Ears";
import { Blasts } from "@/stage/Blasts";
import { useAct } from "@/stage/useAct";
import { CanopyRunner } from "./CanopyRunner";
import { Cockpit } from "./cockpit/Cockpit";
import { ControlCheck } from "./ControlCheck";
import { EngineTremor } from "./engine/EngineTremor";
import { EnginePlumes, EngineRunner } from "./engine/Engines";
import { engineReadings } from "./engines";
import { FormationLights } from "./FormationLights";
import { HardpointAnchors } from "./HardpointAnchors";
import { JetBody } from "./JetBody";
import { JetLights } from "./JetLights";
import { JetToCome } from "./JetToCome";
import { Loadout } from "./Loadout";
import { ReflectedJet } from "./ReflectedJet";
import { flight, lookUnderJet } from "./settings";
import { useJetModel } from "./useJetModel";
import { usePaint } from "./usePaint";

/** What the two engines are spooled to. */
const throttleNow = (): number => engineReadings.throttle;

/**
 * The level this device should show from where the visitor goes: it is asked
 * for as they leave, for it to be there as they arrive.
 */
const useLevel = (): JetLevel => {
  const { station, page } = useRoute();
  const quality = useQuality();
  const isWarm = useIsWarm();
  // At the test bench a camera is on its nozzles
  const isClose =
    station === "jet" || station === "cockpit" || page === "aircraft";
  const [level, setLevel] = useState<JetLevel>(FIRST_LEVEL);

  useEffect(() => {
    const view = { isClose, hasRoom: isWarm && hasRoomToSpare() };

    setLevel((current) => chooseJetLevel(view, quality, current));
  }, [isClose, isWarm, quality]);

  return level;
};

const useBayUnderJet = (): void => {
  const isAtJet = useRoute().station === "jet";
  const isAtBay = useJetSide((state) => state.side === "bay");

  useEffect(() => lookUnderJet(isAtJet && isAtBay), [isAtJet, isAtBay]);
};

/**
 * The jet, parked. aeronautic's controls move every part of it from its
 * flight, as they would in the air; its settings are what the pilot sets.
 */
export const Jet: FC = () => {
  const model = useJetModel(useLevel());
  const isAtJet = useRoute().station === "jet";
  const isActing = useAct(({ act }) => act !== null);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => flight.subscribe(() => invalidate()), [invalidate]);
  useBayUnderJet();
  usePaint(model.scene);

  return (
    <FlightProvider flight={flight}>
      <ControlCheck />
      <EngineRunner />
      <CanopyRunner />
      <JetBody model={model}>
        <MovingParts />
        <Loadout />
        <JetLights />
        <FormationLights />
        <Cockpit />
        <EngineTremor />
        <EnginePlumes />
        <Blasts readThrottle={throttleNow} />
        <JetTargets />
        {isAtJet && !isActing && <HardpointAnchors />}
      </JetBody>
      <ReflectedJet />
      <JetToCome />
    </FlightProvider>
  );
};
