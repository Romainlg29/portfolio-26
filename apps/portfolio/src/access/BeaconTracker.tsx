import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { type Camera, Vector3 } from "three";
import { useIsFlying } from "@/camera/flight";
import { useJetSide } from "@/camera/jetSide";
import { useRoute } from "@/router";
import { beaconId, beaconsAt, type Spot, spotOf } from "./beaconSpots";
import { finderOf, type OutlineName } from "./outlined";

const projected = new Vector3();
const spots = new Map<
  OutlineName,
  { find: ReturnType<typeof finderOf>; spot: Spot | null }
>();

/** Where a light goes: worked out again when its thing is another, as the finer jet is. */
const findSpot = (name: OutlineName): Spot | null => {
  const find = finderOf(name);
  const known = spots.get(name);

  if (known?.find === find) return known?.spot ?? null;

  const shape = find?.()[0];
  const spot = shape ? spotOf(name, shape) : null;

  spots.set(name, { find, spot });

  return spot;
};

const place = (
  name: OutlineName,
  camera: Camera,
  { width, height }: { width: number; height: number },
): void => {
  const light = document.querySelector<HTMLElement>(`#${beaconId(name)}`);
  const spot = findSpot(name);

  if (!light || !spot) return;

  const { node, point } = spot;

  projected.copy(point);
  if (node) projected.applyMatrix4(node.matrixWorld);
  projected.project(camera);

  const x = ((projected.x + 1) / 2) * width;
  const y = ((1 - projected.y) / 2) * height;

  light.toggleAttribute("data-placed", projected.z < 1);
  light.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
};

/** Keeps each light of `Beacons` on its thing, in every frame that is drawn. */
export const BeaconTracker: FC = () => {
  const { station } = useRoute();
  const side = useJetSide((state) => state.side);
  const isFlying = useIsFlying((state) => state.isFlying);
  const invalidate = useThree((state) => state.invalidate);
  const names = isFlying ? null : beaconsAt(station, side);

  useEffect(() => invalidate(), [names, invalidate]);

  useFrame(({ camera, size }) => {
    if (names === null || names.length === 0) return;

    camera.updateMatrixWorld();
    for (const name of names) place(name, camera, size);
  });

  return null;
};
