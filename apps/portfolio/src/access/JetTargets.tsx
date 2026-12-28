import { useAirframe } from "@aeronautic/controls/react";
import type { ThreeEvent } from "@react-three/fiber";
import { type FC, use, useCallback, useEffect, useMemo } from "react";
import type { Box3, Mesh, Object3D, Vector3 } from "three";
import { useJetSide } from "@/camera/jetSide";
import { loadFirstJet } from "@/jet/jetModels";
import { navigate, useRoute } from "@/router";
import { useInstance } from "@aeronautic/core/react";
import { BoxTarget } from "./BoxTarget";
import { type OutlineName, placeOutline } from "./outlined";
import { boxesOf, furthestPoints } from "./partBoxes";
import { TOUCH_DRAG_PIXELS } from "./touches";
import { useHoverOutline } from "./useHoverOutline";

/** A press of a mouse that moved more than this was a drag, round the jet. */
const DRAG_PIXELS = 8;
const JET_CELL_METERS = 2;
const CANOPY_CELL_METERS = 0.5;

const CANOPY = "CTRL_Canopy_C";

/** The jet's skin, as it is named once joined: not its legs, nor its stores. */
const isSkin = (mesh: Mesh): boolean => /^(?:AIRFRAME|CANOPY)/.test(mesh.name);

type PartProps = {
  name: OutlineName;
  /** What it is on the jet that is shown */
  node: Object3D;
  /** The same on the lightest jet, which is read for its size */
  light: Object3D;
  cellMeters: number;
  /** Where a press goes; null where it is only outlined */
  path: string | null;
};

const Target: FC<{ target: BoxTarget; name: OutlineName; path: string }> = ({
  target,
  name,
  path,
}) => {
  const hover = useHoverOutline(name);
  const go = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      const { pointerType } = event.nativeEvent as Partial<PointerEvent>;
      const least = pointerType === "touch" ? TOUCH_DRAG_PIXELS : DRAG_PIXELS;

      event.stopPropagation();
      if (event.delta <= least) navigate(path);
    },
    [path],
  );

  return <primitive object={target} onClick={go} {...hover} />;
};

/** A part of the jet that is outlined, and leads somewhere from some places. */
const JetPart: FC<PartProps> = ({ name, node, light, cellMeters, path }) => {
  const { findBoxes, findPoints } = useMemo(() => {
    let boxes: Box3[] | null = null;
    let points: Vector3[] | null = null;

    // Each is worked out the first time it is asked for
    return {
      findBoxes: () => (boxes ??= boxesOf(light, cellMeters, isSkin)),
      findPoints: () => (points ??= furthestPoints(light, isSkin)),
    };
  }, [light, cellMeters]);
  const target = useInstance(
    () => new BoxTarget(node, findBoxes),
    [node, findBoxes],
  );

  useEffect(
    () =>
      placeOutline(name, () => [{ node, points: findPoints(), look: "solid" }]),
    [name, node, findPoints],
  );

  return path === null ? null : (
    <Target target={target} name={name} path={path} />
  );
};

/** What answers on the jet: all of it from the desk, its canopy beside it. */
export const JetTargets: FC = () => {
  const root = useAirframe().root;
  const canopy = root.getObjectByName(CANOPY);
  const { scene } = use(loadFirstJet());
  const { station } = useRoute();
  const side = useJetSide((state) => state.side);

  return (
    canopy && (
      <>
        <JetPart
          name="jet"
          node={root}
          light={scene}
          cellMeters={JET_CELL_METERS}
          path={station === "desk" ? "/jet" : null}
        />
        <JetPart
          name="canopy"
          node={canopy}
          light={scene.getObjectByName(CANOPY)!}
          cellMeters={CANOPY_CELL_METERS}
          // From under the bay it is behind the whole jet
          path={station === "jet" && side !== "bay" ? "/cockpit" : null}
        />
      </>
    )
  );
};
