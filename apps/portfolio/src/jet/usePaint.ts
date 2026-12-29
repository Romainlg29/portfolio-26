import { useThree } from "@react-three/fiber";
import { useEffect } from "react";
import type { Object3D } from "three";
import { useLook, wornPaint } from "@/deck/useLook";
import { useRecords } from "@/deck/useRecords";
import { coatOf } from "./Coat";

/** Paints a model as the visitor has chosen, and again once they choose anew. */
export const usePaint = (root: Object3D): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const paint = (): void => {
      coatOf(root).paint(wornPaint());
      invalidate();
    };
    const stops = [useLook.subscribe(paint), useRecords.subscribe(paint)];

    paint();

    return () => {
      for (const stop of stops) stop();
    };
  }, [root, invalidate]);
};
