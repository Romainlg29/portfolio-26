import { type ThreeEvent, useThree } from "@react-three/fiber";
import { useCallback, useMemo } from "react";
import { hoverOutline, leaveOutline } from "@/access";
import { isTouchDown, TOUCH_DRAG_PIXELS } from "@/access/touches";
import { tapKey } from "@/desk";
import type { PageName } from "@/router";
import type { Console } from "./Console";
import { createHold } from "./holdSlide";
import type { ScreenMaterial } from "./ScreenMaterial";
import { useConsoleCursor } from "./useConsoleCursor";

type PointerOptions = {
  screen: Console;
  material: ScreenMaterial;
  /** The page it shows, which is outlined under the pointer from afar */
  page: PageName;
  /** Whether the console is being read; from afar, a press comes closer */
  isOpen: boolean;
  onOpen: () => void;
};

/** What a finger or a held button does: it scrolls, or moves a slider. */
export const createDrag = (screen: Console) => {
  const slider = createHold();
  let heldAt: number | null = null;
  let startedAt = { x: 0, y: 0 };
  /** The furthest it went from where it began */
  let draggedPixels = 0;

  return {
    /** Whether the press was one, and not the end of a drag */
    isPress: () => draggedPixels <= TOUCH_DRAG_PIXELS,
    start: (event: ThreeEvent<PointerEvent>, isOpen: boolean): void => {
      heldAt = event.uv?.y ?? null;
      startedAt = { x: event.clientX, y: event.clientY };
      draggedPixels = 0;

      if (!isOpen || !event.uv || event.button !== 0) return;

      const region = screen.regionAt(event.uv.x, event.uv.y);

      if (!region?.slide) return;

      // The arrow keys go on from where the hand left it
      screen.focus(region.id);
      slider.take(event, region.slide);
      // Let go of over a button, it does not press it
      draggedPixels = Infinity;
    },
    /** @returns Whether the move was the drag's */
    move: (event: ThreeEvent<PointerEvent>): boolean => {
      if (slider.isOn()) {
        slider.follow(event);

        return true;
      }
      if (!isTouchDown(event)) return false;
      if (heldAt === null || !event.uv) return true;

      const moved = (heldAt - event.uv.y) * screen.height;

      draggedPixels = Math.max(
        draggedPixels,
        Math.hypot(event.clientX - startedAt.x, event.clientY - startedAt.y),
      );
      heldAt = event.uv.y;
      screen.scrollBy(moved);

      return true;
    },
    letGo: slider.letGo,
    leave: () => {
      heldAt = null;
      slider.letGo();
    },
  };
};

/** Presses what is under a click, with a key of the desk's going down for it. */
const usePress = ({ screen, isOpen, onOpen }: PointerOptions) =>
  useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation();

      if (!isOpen) {
        onOpen();

        return;
      }

      const { x, y } = event.uv!;
      const region = screen.regionAt(x, y);

      if (region === null || region.slide) return;

      tapKey("Enter");
      region.activate();
    },
    [screen, isOpen, onOpen],
  );

/**
 * Pointer and touch on a console, through its mesh's coordinates: it hovers,
 * presses, slides what slides, and scrolls by the wheel or a drag.
 */
export const useConsolePointer = (options: PointerOptions) => {
  const { screen, material, page, isOpen } = options;
  const canvas = useThree((state) => state.renderer.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const point = useConsoleCursor(screen, material, isOpen);
  const press = usePress(options);
  const drag = useMemo(() => createDrag(screen), [screen]);

  return useMemo(
    () => ({
      onPointerMove: (event: ThreeEvent<PointerEvent>) => {
        if (!event.uv) return;

        event.stopPropagation();
        if (drag.move(event)) return;

        if (!isOpen) {
          canvas.style.cursor = "pointer";
          hoverOutline(page);

          return;
        }

        point(screen.hover(event.uv.x, event.uv.y));
        material.pointer.value.copy(event.uv);
        invalidate();
      },
      onPointerDown: (event: ThreeEvent<PointerEvent>) =>
        drag.start(event, isOpen),
      onPointerUp: drag.letGo,
      onPointerCancel: drag.letGo,
      onLostPointerCapture: drag.letGo,
      onPointerOut: () => {
        drag.leave();
        leaveOutline(page);
        screen.hover(null);
        material.hidePointer();
        canvas.style.cursor = "";
        invalidate();
      },
      onWheel: (event: ThreeEvent<WheelEvent>) => {
        if (isOpen) screen.scrollBy(event.deltaY);
      },
      onClick: (event: ThreeEvent<MouseEvent>) => {
        if (event.uv && drag.isPress()) press(event);
      },
    }),
    [screen, material, page, isOpen, point, press, drag, canvas, invalidate],
  );
};
