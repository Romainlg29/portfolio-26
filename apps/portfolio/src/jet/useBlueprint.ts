import { useEffect, useState } from "react";
import { firstPicture } from "@/loading";
import { once } from "@/scene/once";
import { type Blueprint, traceBlueprint } from "./blueprint";
import { loadJetToTrace } from "./jetModels";

export const loadBlueprint = once(async () => {
  await firstPicture;

  return traceBlueprint((await loadJetToTrace()).scene);
});

/** The jet's plan, traced off a light model once the hangar is on screen. */
export const useBlueprint = (): Blueprint | null => {
  const [blueprint, setBlueprint] = useState<Blueprint | null>(null);

  useEffect(() => {
    let isWanted = true;

    void loadBlueprint().then((plan) => {
      if (isWanted) setBlueprint(plan);
    });

    return () => {
      isWanted = false;
    };
  }, []);

  return blueprint;
};
