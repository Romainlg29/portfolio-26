import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { Object3D, Texture } from "three";
import { whenIdle } from "@/loading";
import { useRoute } from "@/router";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import { DoorRig } from "./DoorRig";
import { useHangar } from "./hangarContext";

/** The hangar's doors: they open on the day at the doors' station. */
export const Doors: FC<{ hangar: Object3D }> = ({ hangar }) => {
  const { lighting, reflection } = useHangar();
  const isOpen = useRoute().station === "doors";
  const get = useThree((state) => state.get);
  const invalidate = useThree((state) => state.invalidate);
  const rig = useInstance(
    () => new DoorRig(hangar, lighting),
    [hangar, lighting],
  );

  useEffect(() => {
    let isWanted = true;
    // One at a time, for none to make a frame long
    const upload = async (texture: Texture): Promise<void> => {
      await whenIdle();
      get().renderer.initTexture(texture);
    };
    const move = () => {
      if (!isWanted) return;

      rig.setOpen(isOpen, isCalm());
      invalidate();
    };

    // Opened on light that is not there yet, the hangar would go dark
    if (isOpen) void lighting.loadDaylight(upload).finally(move);
    else move();

    return () => {
      isWanted = false;
    };
  }, [rig, isOpen, lighting, get, invalidate]);

  useFrame((_state, deltaSeconds) => {
    if (!rig.update(deltaSeconds)) return;

    reflection.touch();
    invalidate();
  });

  return null;
};
