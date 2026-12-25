import {
  AirframeAirbrakes,
  Airframe,
  AirframeCockpit,
  AirframeDragRudders,
  AirframeElevons,
  AirframeEngine,
  AirframeGear,
  AirframeLeadingEdgeFlaps,
} from "@aeronautic/controls/react";
import type { FC, ReactNode } from "react";
import { NozzleFollower, SPOOLED } from "./engine/Engines";
import { ENGINE_SIDES } from "./engines";
import type { JetModel } from "./jetModels";
import { useOpenings } from "./useOpenings";

/**
 * All that moves with the flight. The engines are named one by one, as each has
 * its own throttle.
 */
const FlightControls: FC = () => (
  <>
    <AirframeElevons />
    <AirframeLeadingEdgeFlaps />
    <AirframeAirbrakes />
    <AirframeDragRudders />
    <AirframeGear />
    <AirframeCockpit />
    {ENGINE_SIDES.map((side) => (
      <AirframeEngine key={side} side={side} throttle={SPOOLED[side]}>
        <NozzleFollower side={side} />
      </AirframeEngine>
    ))}
  </>
);

/** Opens what the settings open: a part of the airframe, as `<AirframeElevons />` is. */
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
    <FlightControls />
    <Openings />
    {children}
  </Airframe>
);
