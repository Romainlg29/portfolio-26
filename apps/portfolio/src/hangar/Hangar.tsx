import { type FC, type ReactNode, use, useMemo } from "react";
import type { Mesh, Object3D } from "three";
import { useQuality } from "@/quality";
import { readNumber } from "@/scene/extras";
import { once } from "@/scene/once";
import { useInstance } from "@/scene/useInstance";
import { bakedModel } from "./bakedModel";
import { Doors } from "./Doors";
import { Environment } from "./Environment";
import { Floor } from "./Floor";
import { HangarContext } from "./hangarContext";
import { showReflected } from "./layers";
import { loadLighting } from "./Lighting";
import { PlanarReflection } from "./PlanarReflection";

type HangarParts = { room: Object3D; floor: Mesh; floorMeters: number };

const loadHangar = once(async (): Promise<HangarParts> => {
  const room = await bakedModel("/models/hangar.glb");
  const floor = room.getObjectByName("FLOOR_Hangar") as Mesh;
  const floorMeters = readNumber(
    room.getObjectByName("ROOT_Hangar")!,
    "floor_y",
  );

  showReflected(room);
  floor.layers.set(0);

  return { room, floor, floorMeters };
});

const loadCables = once(async (): Promise<Object3D> => {
  const cables = await bakedModel("/models/cables.glb");

  showReflected(cables);

  return cables;
});

const Cables: FC = () => <primitive object={use(loadCables())} />;

/**
 * The hangar: its walls, its lights, its doors and its wet floor, all lit
 * ahead of time. What stands in it is its children.
 */
export const Hangar: FC<{ children?: ReactNode }> = ({ children }) => {
  const lighting = use(loadLighting());
  const { room, floor, floorMeters } = use(loadHangar());
  const { reflectionScale } = useQuality();
  const reflection = useInstance(
    () => new PlanarReflection(floorMeters, reflectionScale),
    [floorMeters, reflectionScale],
  );
  const context = useMemo(
    () => ({ lighting, reflection }),
    [lighting, reflection],
  );

  return (
    <HangarContext value={context}>
      <primitive object={room} />
      <Environment />
      <Doors hangar={room} />
      <Cables />
      <Floor mesh={floor} />
      {children}
    </HangarContext>
  );
};
