import type { FC } from "react";
import { HardpointLabels } from "./HardpointLabels";
import "./jet.css";
import { StoreChoice } from "./StoreChoice";

/** Over the jet, stood by: each hardpoint's name, and what to hang on it. */
export const HardpointPanel: FC = () => (
  <>
    <HardpointLabels />
    <StoreChoice />
  </>
);
