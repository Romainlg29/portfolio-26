import { useFrame } from "@react-three/fiber";
import type { FC } from "react";
import { type Camera, Vector3 } from "three";
import { useJetSide } from "@/camera";
import { type Callout, calloutElementId, callouts } from "./calloutPlaces";

const projected = new Vector3();

/** Moves a name over its part, in the picture. */
const place = (
  { id, at }: Callout,
  camera: Camera,
  width: number,
  height: number,
): void => {
  const element = document.querySelector(`#${calloutElementId(id)}`);

  if (!element) return;

  projected.copy(at).project(camera);

  const x = ((projected.x + 1) / 2) * width;
  const y = ((1 - projected.y) / 2) * height;

  element.setAttribute("transform", `translate(${x} ${y})`);
  element.setAttribute("visibility", "visible");
};

/** Keeps the names on the parts they name, in every frame that is drawn. */
export const CalloutAnchors: FC = () => {
  const named = callouts[useJetSide((state) => state.side)];

  useFrame(({ camera, size }) => {
    for (const callout of named) {
      place(callout, camera, size.width, size.height);
    }
  });

  return null;
};
