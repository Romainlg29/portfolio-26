import { useInstance } from "@aeronautic/core/react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  createContext,
  type FC,
  type ReactNode,
  type RefObject,
  useContext,
} from "react";
import type { Object3D } from "three";
import { isHeadset } from "@/quality/isHeadset";
import { AFTER_JETS } from "./frames";
import { NearVolumes } from "./NearVolumes";

const NearVolumesContext = createContext<NearVolumes | null>(null);

/** What draws the volumes that are near, or null where each is in the scene itself. */
export const useNearVolumes = (): NearVolumes | null =>
  useContext(NearVolumesContext);

type Effect = RefObject<{ readonly mesh: Object3D } | null>;

/** Has a jet's flames and vapour be drawn by how near the jet is. */
export const useNearness = (
  jet: RefObject<Object3D | null>,
  flames: Effect,
  vapour: Effect,
): void => {
  const volumes = useNearVolumes();

  useFrame(({ camera }) => {
    if (!volumes || !jet.current) return;

    const meters = jet.current.position.distanceTo(camera.position);

    if (flames.current) volumes.take(flames.current.mesh, meters);
    if (vapour.current) volumes.take(vapour.current.mesh, meters);
  }, AFTER_JETS);
};

/** Has the jets inside share one picture for their flames and their vapour. */
export const NearVolumesScope: FC<{ children: ReactNode }> = ({ children }) => {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const volumes = useInstance(
    () => (isHeadset() ? null : new NearVolumes(scene, camera)),
    [scene, camera],
    (made) => made?.dispose(),
  );

  // Once each effect is in its place
  useFrame(() => volumes?.follow());

  return (
    <NearVolumesContext value={volumes}>
      {volumes && <primitive object={volumes} />}
      {children}
    </NearVolumesContext>
  );
};
