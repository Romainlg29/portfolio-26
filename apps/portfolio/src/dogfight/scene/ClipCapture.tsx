import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { useQuality } from "@/quality";
import { clipSizeFor, pixelRatioFor } from "../clips/clipPicture";
import { useClip } from "../clips/useClip";
import type { Dogfight } from "../combat/Dogfight";
import type { Theatre } from "../replay/Theatre";

/** Films what is drawn, while a clip is made, as fine as the clip is. */
export const ClipCapture: FC<{ dogfight: Dogfight; theatre: Theatre }> = ({
  dogfight: { clips },
  theatre,
}) => {
  const isRolling = useClip((state) => state.stage === "filming");
  const isFine = useQuality().tier === "high";
  const get = useThree((state) => state.get);

  useEffect(() => theatre.listen(clips.listener), [clips, theatre]);

  useEffect(() => {
    if (!isRolling) return;

    const { viewport, setDpr } = get();
    const { dpr } = viewport;
    const window = { width: innerWidth, height: innerHeight };

    setDpr(pixelRatioFor(window, clipSizeFor(window, isFine)));

    return () => setDpr(dpr);
  }, [isRolling, isFine, get]);

  useFrame(({ renderer }) => clips.take(renderer.domElement), {
    phase: "finish",
  });

  return null;
};
