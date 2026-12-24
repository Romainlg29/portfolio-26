import { FlightProvider } from "@aeronautic/core/react";
import { useThree } from "@react-three/fiber";
import { type FC, useEffect, useState } from "react";
import { distanceToJet } from "@/camera";
import { chooseJetLevel, type JetLevel, useQuality } from "@/quality";
import { useRoute } from "@/router";
import { CalloutAnchors } from "./CalloutAnchors";
import { CockpitScreens } from "./CockpitScreens";
import { ControlCheck } from "./ControlCheck";
import { JetBody } from "./JetBody";
import { JetLights } from "./JetLights";
import { Loadout } from "./Loadout";
import { ReflectedJet } from "./ReflectedJet";
import { flight, useJetSettings } from "./settings";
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
  const isCanopyOpen = useJetSettings((state) => state.isCanopyOpen);
  const { station } = useRoute();
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => flight.subscribe(() => invalidate()), [invalidate]);

  if (model === null) return null;

  return (
    <FlightProvider flight={flight}>
      <ControlCheck />
      <JetBody model={model}>
        <Loadout />
        <JetLights />
        {(isCanopyOpen || station === "cockpit") && <CockpitScreens />}
      </JetBody>
      <ReflectedJet />
      {station === "jet" && <CalloutAnchors />}
    </FlightProvider>
  );
};
