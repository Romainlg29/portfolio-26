import type { Mesh, Object3D } from "three";
import { readNumber } from "@/scene/extras";
import { once } from "@/scene/once";
import { bakedModel } from "./bakedModel";
import { showReflected } from "./layers";
import { MAIN_LAYER, SCREEN_LAYER } from "./layout";

type HangarParts = { room: Object3D; floor: Mesh; floorMeters: number };

/** The room, dressed in its baked light, and its floor. */
export const loadHangar = once(async (): Promise<HangarParts> => {
  const room = await bakedModel("/models/hangar.glb");
  const floor = room.getObjectByName("FLOOR_Hangar") as Mesh;
  const floorMeters = readNumber(
    room.getObjectByName("ROOT_Hangar")!,
    "floor_y",
  );

  showReflected(room);
  floor.layers.set(MAIN_LAYER);
  floor.layers.enable(SCREEN_LAYER);

  return { room, floor, floorMeters };
});

/** The cables that hang from the ceiling and lie on the floor. */
export const loadCables = once(async (): Promise<Object3D> => {
  const cables = await bakedModel("/models/cables.glb");

  showReflected(cables);

  return cables;
});
