import { useAirframe } from "@aeronautic/controls/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useMemo } from "react";
import { type Camera, type Object3D, Vector3 } from "three";
import { type JetSide, useJetSide } from "@/camera";
import { type HardpointId, hardpoints } from "./hardpoints";
import { isBehindBody } from "./hardpoints/behindBody";
import { markedAt } from "./hardpoints/markers";
import { type Anchor, markerId, useLabels } from "./hardpoints/useLabels";

/** Nearer a side of the window than this, a name opens away from it. */
const NAME_ROOM_PIXELS = 90;
/** A marker this much above another, and no farther aside, is under its name. */
const NAME_HEIGHT_PIXELS = 70;
const NAME_HALF_WIDTH_PIXELS = 90;

const BAY_DOORS = new Vector3(0, -1, -0.8);

const findAt = (jet: Object3D, id: HardpointId): Vector3 => {
  const { node: name, at } = hardpoints.find((point) => point.id === id)!;
  const node = jet.getObjectByName(name);

  return node ? node.getWorldPosition(new Vector3()) : new Vector3(...at);
};

const trackAll = (jet: Object3D, side: JetSide): readonly Anchor[] =>
  markedAt(side).map((id) => ({
    id,
    at: id === "bay" ? BAY_DOORS : findAt(jet, id),
  }));

const projected = new Vector3();

type Spot = { marker: HTMLElement; x: number; y: number };

/** Where a marker goes in the window, if it is there and not behind the jet. */
const spotOf = (
  { id, at }: Anchor,
  camera: Camera,
  width: number,
  height: number,
): Spot | null => {
  const marker = document.querySelector<HTMLElement>(`#${markerId(id)}`);

  if (marker === null) return null;

  projected.copy(at).project(camera);

  const isSeen = projected.z < 1 && !isBehindBody(camera.position, at);

  marker.toggleAttribute("data-placed", isSeen);

  return isSeen
    ? {
        marker,
        x: ((projected.x + 1) / 2) * width,
        y: ((1 - projected.y) / 2) * height,
      }
    : null;
};

/** Whether a name opened over a marker would cover another. */
const hasOneAbove = (spot: Spot, spots: readonly Spot[]): boolean =>
  spots.some(
    ({ x, y }) =>
      y < spot.y &&
      spot.y - y < NAME_HEIGHT_PIXELS &&
      Math.abs(x - spot.x) < NAME_HALF_WIDTH_PIXELS,
  );

/** Puts each marker on what it marks, and says which way its name opens. */
const moveMarkers = (
  anchors: readonly Anchor[],
  camera: Camera,
  width: number,
  height: number,
): void => {
  const spots = anchors
    .map((anchor) => spotOf(anchor, camera, width, height))
    .filter((spot) => spot !== null);

  for (const spot of spots) {
    const { marker, x, y } = spot;

    marker.style.transform = `translate(${x}px, ${y}px)`;
    marker.toggleAttribute("data-under", hasOneAbove(spot, spots));
    marker.toggleAttribute("data-at-left", x < NAME_ROOM_PIXELS);
    marker.toggleAttribute("data-at-right", x > width - NAME_ROOM_PIXELS);
  }
};

/** Ties the hardpoints' markers to the jet, in every frame that is drawn. */
export const HardpointAnchors: FC = () => {
  const root = useAirframe().root;
  const side = useJetSide((state) => state.side);
  const areLabelsThere = useLabels((state) => state.areLabelsThere);
  const invalidate = useThree((state) => state.invalidate);
  const anchors = useMemo(() => trackAll(root, side), [root, side]);

  // A headset marks them in the scene, where the page's own are not seen
  useEffect(() => {
    useLabels.setState({ anchors });

    return () => useLabels.setState({ anchors: [] });
  }, [anchors]);

  // The markers are new: they have no place until a frame gives them one
  useEffect(() => invalidate(), [anchors, areLabelsThere, invalidate]);

  useFrame(({ camera, size: { width, height } }) => {
    if (areLabelsThere) moveMarkers(anchors, camera, width, height);
  });

  return null;
};
