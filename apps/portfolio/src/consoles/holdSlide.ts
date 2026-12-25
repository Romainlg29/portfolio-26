import type { ThreeEvent } from "@react-three/fiber";
import { type Mesh, Plane, type Ray, Vector3 } from "three";
import { placeScreen } from "@/desk";
import { shareAlong, type Slide } from "./regions";

const UP = new Vector3(0, 1, 0);
const met = new Vector3();

/**
 * Finds how far across a screen a ray meets it, 0 to 1 within its edges and
 * further past them: a slider is still held once the pointer is off the glass.
 */
const followAcross = (mesh: Mesh): ((ray: Ray) => number | null) => {
  const { center, normal, widthMeters } = placeScreen(mesh);
  const middle = new Vector3(...center);
  const facing = new Vector3(...normal);
  const glass = new Plane().setFromNormalAndCoplanarPoint(facing, middle);
  const right = UP.clone().cross(facing).normalize();

  return (ray) =>
    ray.intersectPlane(glass, met) === null
      ? null
      : met.sub(middle).dot(right) / widthMeters + 0.5;
};

/** The slider that is held, if one is, and what moves it after the pointer. */
export const createHold = () => {
  let slide: Slide | null = null;
  let acrossAt: ReturnType<typeof followAcross> = () => null;

  const follow = ({ ray }: ThreeEvent<PointerEvent>): void => {
    const across = acrossAt(ray);

    if (slide && across !== null) slide.moveTo(shareAlong(slide, across));
  };

  return {
    isOn: () => slide !== null,
    follow,
    take: (event: ThreeEvent<PointerEvent>, taken: Slide) => {
      slide = taken;
      acrossAt = followAcross(event.eventObject as Mesh);
      (event.target as Element).setPointerCapture(event.pointerId);
      follow(event);
    },
    letGo: () => {
      slide = null;
    },
  };
};
