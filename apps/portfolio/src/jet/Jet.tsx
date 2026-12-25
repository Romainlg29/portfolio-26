import { FlightProvider } from "@aeronautic/core/react";
import { useThree } from "@react-three/fiber";
import { type FC, useEffect, useState } from "react";
import { JetTargets } from "@/access";
import { distanceToJet } from "@/camera";
import { chooseJetLevel, type JetLevel, useQuality } from "@/quality";
import { useRoute } from "@/router";
import { Cockpit } from "./cockpit/Cockpit";
import { ControlCheck } from "./ControlCheck";
import { EnginePlumes, EngineRunner } from "./engine/Engines";
import { HardpointAnchors } from "./HardpointAnchors";
import { JetBody } from "./JetBody";
import { JetLights } from "./JetLights";
import { Loadout } from "./Loadout";
import { ReflectedJet } from "./ReflectedJet";
import { flight } from "./settings";
import { useJetModel } from "./useJetModel";

/** The finest level this device should show from where the camera stands. */
const useLevel = (): JetLevel => {
  const { station } = useRoute();
  const { finestJetLevel } = useQuality();
  const [level, setLevel] = useState<JetLevel>(finestJetLevel);

  useEffect(() => {
    setLevel((current) =>
      chooseJetLevel(distanceToJet(station), finestJetLevel, current),
    );
  }, [station, finestJetLevel]);

  return level;
};

/**
 * The jet, parked. aeronautic's controls move every part of it from its
 * flight, as they would in the air; its settings are what the pilot sets.
 */
export const Jet: FC = () => {
  const model = useJetModel(useLevel());
  const { station } = useRoute();
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => flight.subscribe(() => invalidate()), [invalidate]);

  return (
    <FlightProvider flight={flight}>
      <ControlCheck />
      <EngineRunner />
      <JetBody model={model}>
        <Loadout />
        <JetLights />
        <Cockpit />
        <EnginePlumes />
        <JetTargets />
        {station === "jet" && <HardpointAnchors />}
      </JetBody>
      <ReflectedJet />
    </FlightProvider>
  );
};
