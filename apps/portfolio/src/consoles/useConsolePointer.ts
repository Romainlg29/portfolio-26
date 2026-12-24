import { type ThreeEvent, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { tapKey } from "@/desk";
import type { Console } from "./Console";
import type { ScreenMaterial } from "./ScreenMaterial";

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

  return useMemo(() => {
    let heldAt: number | null = null;
    let dragged = 0;

    const point = (cursor: string) => {
      canvas.style.cursor = cursor;
    };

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

        material.pointer.value.copy(event.uv);

        const region = isOpen ? screen.hover(event.uv.x, event.uv.y) : null;

        point(region || !isOpen ? "pointer" : isOpen ? "none" : "");
        invalidate();
      },
      onPointerDown: (event: ThreeEvent<PointerEvent>) => {
        heldAt = event.uv?.y ?? null;
        dragged = 0;
      },
      onPointerOut: () => {
        heldAt = null;
        material.pointer.value.set(-1, -1);
        screen.hover(null);
        point("");
        invalidate();
      },
      onWheel: (event: ThreeEvent<WheelEvent>) => {
        if (isOpen) screen.scrollBy(event.deltaY);
      },
      onClick: (event: ThreeEvent<MouseEvent>) => {
        if (!event.uv || dragged > DRAG_UNITS) return;

        event.stopPropagation();

        if (!isOpen) {
          onOpen();

          return;
        }

        const region = screen.regionAt(event.uv.x, event.uv.y);

        if (region === null) return;

        tapKey("Enter");
        region.activate();
      },
    };
  }, [screen, material, isOpen, onOpen, canvas, invalidate]);
};
