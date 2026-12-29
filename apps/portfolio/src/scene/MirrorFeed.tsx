import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { copyPicture, feedStrips } from "@/shell/mirror/mirrors";

/** Gives each picture to the glass over it, where the browser cannot see through it. */
export const MirrorFeed: FC = () => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => feedStrips(invalidate), [invalidate]);
  useFrame(({ renderer }) => copyPicture(renderer.domElement), {
    phase: "finish",
  });

  return null;
};
