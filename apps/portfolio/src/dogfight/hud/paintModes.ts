import { tapeY } from "./layout";
import type { Scope } from "./Scope";
import { useHelmet } from "./useHelmet";

/** Says what the helmet adds to the eyes: the world is not as it seems. */
export const paintModes = (scope: Scope): void => {
  const { isSeeThrough, isNightView, isThermalView } = useHelmet.getState();
  const modes = [
    isSeeThrough && "DAS",
    isNightView && "NVC",
    isThermalView && "THERMAL",
  ]
    .filter(Boolean)
    .join("  ");

  if (modes === "") return;

  scope.placed("heading", () =>
    scope.text(
      modes,
      { x: scope.middleX, y: tapeY(scope) + 32 * scope.scale },
      { size: 12, align: "center" },
    ),
  );
};
