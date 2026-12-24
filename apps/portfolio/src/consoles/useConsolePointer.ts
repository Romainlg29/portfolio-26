import { type ThreeEvent, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { tapKey } from "@/desk";
import type { Console } from "./Console";
import type { ScreenMaterial } from "./ScreenMaterial";
import { useConsoleCursor } from "./useConsoleCursor";

/** Past this many units a press is a drag, and scrolls rather than presses. */
const DRAG_UNITS = 14;

type PointerOptions = {
  screen: Console;
  material: ScreenMaterial;
  /** Whether the console is being read; from afar, a press comes closer */
  isOpen: boolean;
  onOpen: () => void;
};

/**
 * Pointer and touch on a console, through its mesh's coordinates: it hovers,
 * presses, and scrolls by the wheel or a drag.
 */
export const useConsolePointer = ({
  screen,
  material,
  isOpen,
  onOpen,
}: PointerOptions) => {
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);

  const point = useConsoleCursor(screen, material, isOpen);

  return useMemo(() => {
    let heldAt: number | null = null;
    let dragged = 0;

    return {
      onPointerMove: (event: ThreeEvent<PointerEvent>) => {
        if (!event.uv) return;

        event.stopPropagation();
        if (event.pointerType === "touch") {
          if (heldAt === null) return;

          const moved = (heldAt - event.uv.y) * screen.height;

          dragged += Math.abs(moved);
          heldAt = event.uv.y;
          screen.scrollBy(moved);

          return;
        }

        if (!isOpen) {
          canvas.style.cursor = "pointer";

          return;
        }

        point(screen.hover(event.uv.x, event.uv.y));
        material.pointer.value.copy(event.uv);
        invalidate();
      },
      onPointerDown: (event: ThreeEvent<PointerEvent>) => {
        heldAt = event.uv?.y ?? null;
        dragged = 0;
      },
      onPointerOut: () => {
        heldAt = null;
        screen.hover(null);
        material.hidePointer();
        canvas.style.cursor = "";
        invalidate();
      },
      onWheel: (event: ThreeEvent<WheelEvent>) => {
        if (isOpen) screen.scrollBy(event.deltaY);
      },
      onClick: (event: ThreeEvent<MouseEvent>) => {
        if (!event.uv || dragged > DRAG_UNITS) return;

        event.stopPropagation();

        if (!isOpen) onOpen();

        const { x, y } = event.uv;
        const region = isOpen ? screen.regionAt(x, y) : null;

        if (region === null) return;

        tapKey("Enter");
        region.activate();
      },
    };
  }, [screen, material, isOpen, onOpen, point, canvas, invalidate]);
};
