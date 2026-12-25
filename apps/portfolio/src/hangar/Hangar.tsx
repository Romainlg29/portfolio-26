import { type FC, type ReactNode, use, useMemo } from "react";
import { useQuality } from "@/quality";
import { useInstance } from "@aeronautic/core/react";
import { Doors } from "./Doors";
import { Environment } from "./Environment";
import { Floor } from "./Floor";
import { HangarContext } from "./hangarContext";
import { loadLighting } from "./Lighting";
import { loadCables, loadHangar } from "./loadParts";
import { PlanarReflection } from "./PlanarReflection";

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
