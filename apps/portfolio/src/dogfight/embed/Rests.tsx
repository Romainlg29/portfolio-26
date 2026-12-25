import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { isEmbedded, useEmbed } from "./useEmbed";

/** Out of sight in the hangar's frame, a picture that is made draws no more. */
export const Rests: FC = () => {
  const isResting = useEmbed(
    ({ view, isReady }) => isReady && view !== "flight",
  );
  const setFrameloop = useThree((state) => state.setFrameloop);

  useEffect(() => {
    if (isEmbedded) setFrameloop(isResting ? "never" : "always");
  }, [isResting, setFrameloop]);

  return null;
};
