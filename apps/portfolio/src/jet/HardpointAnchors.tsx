import { useAirframe } from "@aeronautic/controls/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useMemo } from "react";
import { type Camera, type Object3D, Vector3 } from "three";
import { type JetSide, useJetSide } from "@/camera";
import { type HardpointId, hardpoints } from "./hardpoints";
import { isBehindBody } from "./hardpoints/behindBody";
import { markedAt } from "./hardpoints/markers";
import { type LabelId, markerId, useLabels } from "./hardpoints/useLabels";

/** Past this share of the window's width a name goes to its marker's left. */
const NAME_LEFT_PAST = 0.6;

const BAY_DOORS = new Vector3(0, -1, -0.8);

type TrackedAnchor = { id: LabelId; at: Vector3 };

const findAt = (jet: Object3D, id: HardpointId): Vector3 => {
  const { node: name, at } = hardpoints.find((point) => point.id === id)!;
  const node = jet.getObjectByName(name);

  return node ? node.getWorldPosition(new Vector3()) : new Vector3(...at);
};

const trackAll = (jet: Object3D, side: JetSide): TrackedAnchor[] =>
  markedAt(side).map((id) => ({
    id,
    at: id === "bay" ? BAY_DOORS : findAt(jet, id),
  }));

const projected = new Vector3();

/** Puts each marker on what it marks. */
const moveMarkers = (
  anchors: readonly TrackedAnchor[],
  camera: Camera,
  width: number,
  height: number,
): void => {
  for (const { id, at } of anchors) {
    const marker = document.querySelector<HTMLElement>(`#${markerId(id)}`);

    if (marker === null) continue;

    projected.copy(at).project(camera);

    const x = ((projected.x + 1) / 2) * width;
    const y = ((1 - projected.y) / 2) * height;

    marker.style.transform = `translate(${x}px, ${y}px)`;
    marker.toggleAttribute("data-placed", projected.z < 1);
    marker.toggleAttribute("data-behind", isBehindBody(camera.position, at));
    marker.toggleAttribute("data-left", x > width * NAME_LEFT_PAST);
  }
};

/** Ties the hardpoints' markers to the jet, in every frame that is drawn. */
export const HardpointAnchors: FC = () => {
  const root = useAirframe().root;
  const side = useJetSide((state) => state.side);
  const areLabelsThere = useLabels((state) => state.areLabelsThere);
  const invalidate = useThree((state) => state.invalidate);
  const anchors = useMemo(() => trackAll(root, side), [root, side]);

  // The markers are new: they have no place until a frame gives them one
  useEffect(() => invalidate(), [anchors, areLabelsThere, invalidate]);

  useFrame(({ camera, size: { width, height } }) => {
    if (areLabelsThere) moveMarkers(anchors, camera, width, height);
  });

  return null;
};
