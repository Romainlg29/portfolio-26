import { useFrame } from "@react-three/fiber";
import { useInstance } from "@aeronautic/core/react";
import { type FC, useEffect } from "react";
import type { PerspectiveCamera } from "three";
import type { FlightReplay } from "../replay/FlightReplay";
import { useFilmOptions } from "../replay/useFilmOptions";
import { useFlightReplay } from "../replay/useFlightReplay";
import { AFTER_JETS } from "./frames";
import { PathRibbons } from "./PathRibbons";

/** The ways that jets and missiles came, as ribbons in a replay's air. */
export const FlightPaths: FC<{ film: FlightReplay }> = ({ film }) => {
  const ribbons = useInstance(
    () => new PathRibbons(),
    [],
    (made) => made.free(),
  );

  useEffect(() => () => void (ribbons.visible = false), [ribbons]);
  useFrame(({ camera, size, viewport }) => {
    const isShown =
      film.isOpen &&
      useFlightReplay.getState().isSurveyed &&
      useFilmOptions.getState().hasPaths;

    ribbons.visible = isShown;
    if (!isShown) return;

    const rows = size.height * viewport.dpr;

    ribbons.follow(film, camera as PerspectiveCamera, rows);
  }, AFTER_JETS);

  return <primitive object={ribbons} />;
};
