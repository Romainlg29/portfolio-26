import { useEffect, useState } from "react";
import { once } from "@/scene/once";
import { type Blueprint, traceBlueprint } from "./blueprint";
import { loadJet } from "./jetModels";

const loadBlueprint = once(async () =>
  traceBlueprint((await loadJet(3)).scene),
);

/** The jet's plan, traced off the light model the hangar opens with. */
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
