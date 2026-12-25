import { useAirframe } from "@aeronautic/controls/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useMemo, useRef } from "react";
import { type Camera, MathUtils, type Object3D, Vector3 } from "three";
import { useIsFlying, useJetSide } from "@/camera";
import { type HardpointId, hardpoints } from "./hardpoints";
import { isBehindBody } from "./hardpoints/behindBody";
import {
  type Anchor,
  type Area,
  type LabelPlace,
  type LabelSize,
  placeLabels,
} from "./hardpoints/labelLayout";
import {
  type LabelId,
  labelSizeFor,
  lineId,
  markId,
  useLabels,
} from "./hardpoints/useLabels";

/** The window's edges and the way back stay clear. */
const MARGIN = 16;
const CLEAR_TOP = 72;
const CLEAR_BOTTOM = 64;
/** Past this many pixels the lines are too far off for the labels to stay. */
const FAR_OFF_PIXELS = 130;

const BAY_DOORS = new Vector3(0, -1, -0.8);

type TrackedAnchor = Anchor & {
  id: LabelId;
  at: Vector3;
  /** Whether the jet's body is before it: it is on the far wing */
  isHidden: boolean;
  /** Where it was in the window when the labels were placed */
  placedX: number;
  placedY: number;
};

const track = (id: LabelId, at: Vector3): TrackedAnchor => ({
  id,
  at,
  isHidden: false,
  x: 0,
  y: 0,
  placedX: Infinity,
  placedY: Infinity,
});

const findAt = (jet: Object3D, id: HardpointId): Vector3 => {
  const { node: name, at } = hardpoints.find((point) => point.id === id)!;
  const node = jet.getObjectByName(name);

  return node ? node.getWorldPosition(new Vector3()) : new Vector3(...at);
};

/** What is named: each hardpoint, or the bay as one where it is not seen. */
const trackAll = (jet: Object3D, isAtBay: boolean): TrackedAnchor[] => [
  ...(isAtBay ? [] : [track("bay", BAY_DOORS)]),
  ...hardpoints
    .filter(({ place }) => isAtBay || place === "wing")
    .map(({ id }) => track(id, findAt(jet, id))),
];

const projected = new Vector3();

/** @hot */
const projectAll = (
  anchors: readonly TrackedAnchor[],
  camera: Camera,
  width: number,
  height: number,
): void => {
  for (const anchor of anchors) {
    projected.copy(anchor.at).project(camera);

    const isAhead = projected.z < 1;

    anchor.isHidden = isBehindBody(camera.position, anchor.at);

    anchor.x = isAhead ? ((projected.x + 1) / 2) * width : -1;
    anchor.y = isAhead ? ((1 - projected.y) / 2) * height : -1;
  }
};

/** @hot */
const isFarOff = (anchors: readonly TrackedAnchor[]): boolean => {
  for (const { x, y, placedX, placedY } of anchors) {
    if (Math.abs(x - placedX) > FAR_OFF_PIXELS) return true;
    if (Math.abs(y - placedY) > FAR_OFF_PIXELS) return true;
  }

  return false;
};

/** What the way back and the jet's own sides leave of the window. */
const freeArea = (width: number, height: number): Area => ({
  left: MARGIN,
  top: CLEAR_TOP,
  right: width - MARGIN,
  bottom: height - CLEAR_BOTTOM,
});

const layOut = (
  anchors: readonly TrackedAnchor[],
  width: number,
  height: number,
): void => {
  for (const anchor of anchors) {
    anchor.placedX = anchor.x;
    anchor.placedY = anchor.y;
  }

  useLabels
    .getState()
    .place(placeLabels(anchors, freeArea(width, height), labelSizeFor(width)));
};

/** Takes the labels away, to be placed again however short the flight was. */
const clear = (anchors: readonly TrackedAnchor[]): void => {
  for (const anchor of anchors) anchor.placedX = Infinity;
  useLabels.getState().place([]);
};

/** Runs a line from the nearest point of its label's edge to what it names. */
const moveLine = (
  { id, left, top }: LabelPlace,
  { x, y, isHidden }: TrackedAnchor,
  { width, height }: LabelSize,
): void => {
  const line = document.querySelector(`#${lineId(id)}`);
  const mark = document.querySelector(`#${markId(id)}`);

  line?.setAttribute("x1", `${MathUtils.clamp(x, left, left + width)}`);
  line?.setAttribute("y1", `${MathUtils.clamp(y, top, top + height)}`);
  line?.setAttribute("x2", `${x}`);
  line?.setAttribute("y2", `${y}`);
  mark?.setAttribute("transform", `translate(${x} ${y})`);
  line?.parentElement?.toggleAttribute("data-behind", isHidden);
};

/** Keeps the lines on what they name, in every frame that is drawn. */
const moveLines = (anchors: readonly TrackedAnchor[]): void => {
  const size = labelSizeFor(innerWidth);

  for (const place of useLabels.getState().places) {
    const anchor = anchors.find(({ id }) => id === place.id);

    if (anchor) moveLine(place, anchor, size);
  }
};

/**
 * Ties the hardpoints' names to the jet: the names are placed once the camera
 * is there and stay, and only their lines follow as it sways.
 */
export const HardpointAnchors: FC = () => {
  const root = useAirframe()?.root;
  const isAtBay = useJetSide((state) => state.side === "bay");
  const isFlying = useIsFlying((state) => state.isFlying);
  const places = useLabels((state) => state.places);
  const areLabelsThere = useLabels((state) => state.areLabelsThere);
  const invalidate = useThree((state) => state.invalidate);
  const size = useRef({ width: 0, height: 0 });
  const anchors = useMemo(
    () => (root ? trackAll(root, isAtBay) : []),
    [root, isAtBay],
  );

  useEffect(
    () => invalidate(),
    [anchors, isFlying, areLabelsThere, invalidate],
  );
  useEffect(() => {
    if (isFlying) clear(anchors);
  }, [isFlying, anchors]);
  // The lines are new when the labels are: they have no end until told
  useEffect(() => moveLines(anchors), [anchors, places]);
  useEffect(() => () => useLabels.getState().place([]), []);

  useFrame(({ camera, size: { width, height } }) => {
    const isResized =
      width !== size.current.width || height !== size.current.height;

    projectAll(anchors, camera, width, height);
    if (isFlying || !areLabelsThere) return;

    if (isResized || isFarOff(anchors)) {
      size.current.width = width;
      size.current.height = height;
      layOut(anchors, width, height);
    }
    moveLines(anchors);
  });

  return null;
};
