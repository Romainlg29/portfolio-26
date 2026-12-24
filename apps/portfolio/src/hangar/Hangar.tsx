import { useThree } from "@react-three/fiber";
import { type FC, type ReactNode, use, useLayoutEffect, useMemo } from "react";
import type { Mesh, Object3D } from "three";
import type { Scene } from "three/webgpu";
import { useQuality } from "@/quality";
import { readNumber } from "@/scene/extras";
import { once } from "@/scene/once";
import { useInstance } from "@/scene/useInstance";
import { bakedModel } from "./bakedModel";
import { Doors } from "./Doors";
import { Floor } from "./Floor";
import { HangarContext, useHangar } from "./hangarContext";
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

/** Gives the hangar's light to what is lit as it is drawn: the jet. */
const Environment: FC = () => {
  const { lighting } = useHangar();
  const scene = useThree((state) => state.scene) as unknown as Scene;

  useLayoutEffect(() => {
    scene.environmentNode = lighting
      .shineFrom()
      .mul(lighting.shareOfShine("jet"));

    return () => {
      scene.environmentNode = null;
    };
  }, [scene, lighting]);

  return null;
};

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
