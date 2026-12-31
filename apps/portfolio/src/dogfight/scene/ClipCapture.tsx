import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useEffect } from "react";
import { useQuality } from "@/quality";
import { afterFrame } from "@/scene/afterFrame";
import {
  clipSizeFor,
  pixelRatioFor,
  shapeFor,
  windowSize,
} from "../clips/clipPicture";
import { useClip } from "../clips/useClip";
import { useClipStyle } from "../clips/useClipStyle";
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

  const take = useCallback(
    () => clips.take(get().renderer.domElement),
    [clips, get],
  );

  useEffect(() => clips.listenTo(theatre), [clips, theatre]);

  useEffect(() => {
    if (!isRolling) return;

    const { viewport, setDpr } = get();
    const { dpr } = viewport;
    const window = windowSize();
    const shape = useClipStyle.getState().shape ?? shapeFor(window);

    setDpr(pixelRatioFor(window, clipSizeFor(shape, isFine)));

    return () => setDpr(dpr);
  }, [isRolling, isFine, get]);

  useFrame(() => afterFrame(take), { phase: "finish" });

  return null;
};
