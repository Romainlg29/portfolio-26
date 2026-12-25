import { Airframe, FighterControls } from "@aeronautic/controls/react";
import type { FC, ReactNode } from "react";
import { NozzleFollower, SPOOLED } from "./engine/Engines";
import type { JetModel } from "./jetModels";
import { useOpenings } from "./useOpenings";

/** What each engine has on it: no plume, which the finer jet alone has. */
const FOLLOWER = <NozzleFollower />;

/** Opens what the settings open: a part of the airframe, as `<Elevons />` is. */
const Openings: FC = () => {
  useOpenings();

  return null;
};

/** One model of the jet, with every part it has moving. */
export const JetBody: FC<{ model: JetModel; children?: ReactNode }> = ({
  model,
  children,
}) => (
  <Airframe object={model.scene} animations={model.animations}>
    <primitive object={model.scene} />
    <FighterControls engine={SPOOLED} exhaust={FOLLOWER} />
    <Openings />
    {children}
  </Airframe>
);
