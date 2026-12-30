import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use, useEffect } from "react";
import type { Object3D } from "three";
import { loadJetGear } from "@/jet/jetModels";
import { useQuality } from "@/quality";
import type { InFull, Theatre } from "../replay/Theatre";
import { AT_ONCE } from "./frames";
import { LandingGear } from "./LandingGear";

type ShownGearProps = {
  theatre: Theatre;
  who: InFull;
  /** The model that it goes under */
  jet: Object3D;
};

/** A jet's landing gear, for as long as any of it is out. */
export const ShownGear: FC<ShownGearProps> = ({ theatre, who, jet }) => {
  const { finestJetLevel } = useQuality();
  const model = use(loadJetGear(finestJetLevel));
  const gear = useInstance(
    () => new LandingGear(model, jet),
    [model, jet],
    (made) => made.free(),
  );

  useEffect(() => {
    const settle = (): void => gear.settle();

    return theatre.listen({
      onCut: settle,
      ...(who === "nearest" && { onNearest: settle }),
    });
  }, [theatre, who, gear]);

  // After the jet, which shows all that its bay does not hide
  useFrame(() => {
    const shown = theatre.jetOf(who);

    if (!shown.isSeen) return;

    gear.follow(shown, theatre.groundHeight, theatre.passedSeconds);
    gear.paint(theatre.paintOf(theatre.seatOf(who)));
  }, AT_ONCE);

  return <primitive object={gear} />;
};
