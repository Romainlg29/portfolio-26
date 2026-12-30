import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { isInVr } from "../vr/useVr";
import { isAtRest, isEmbedded, useEmbed } from "./useEmbed";

/** Out of sight in the hangar's frame, a picture that is made draws no more. */
export const Rests: FC = () => {
  const isResting = useEmbed(isAtRest);
  const setFrameloop = useThree((state) => state.setFrameloop);

  useEffect(() => {
    // What a headset shows is drawn by its own frames
    if (isEmbedded && !isInVr()) setFrameloop(isResting ? "never" : "always");
  }, [isResting, setFrameloop]);

  return null;
};
