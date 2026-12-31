import { useEffect } from "react";
import type { ClipStudio } from "../../clips/ClipStudio";
import type { FlightReplay } from "../../replay/FlightReplay";
import { pause, removeSelected, splitHere } from "./editing";
import { openPanel, select, useEditor } from "./useEditor";

const FRAME_SECONDS = 1 / 30;
const LONG_SECONDS = 1;

/** One step back at a time: from a panel, from what is selected, from the clip. */
const goBack = (clips: ClipStudio): void => {
  const { panel, selected } = useEditor.getState();

  if (panel) openPanel(null);
  else if (selected) select(null);
  else clips.close();
};

const press = (
  event: KeyboardEvent,
  film: FlightReplay,
  clips: ClipStudio,
): boolean => {
  const { key, shiftKey, metaKey, ctrlKey } = event;
  const { preview } = clips;
  const step = shiftKey ? LONG_SECONDS : FRAME_SECONDS;

  if ((metaKey || ctrlKey) && key.toLowerCase() === "z") {
    if (shiftKey) clips.redo();
    else clips.undo();

    return true;
  }
  if (metaKey || ctrlKey) return false;

  switch (key) {
    case "ArrowLeft":
    case "ArrowRight": {
      pause();
      preview.goTo(preview.elapsed + (key === "ArrowLeft" ? -step : step));

      return true;
    }
    case "s": {
      splitHere(clips, film);

      return true;
    }
    case "Backspace":
    case "Delete": {
      removeSelected(clips);

      return true;
    }
    case " ": {
      preview.togglePlay();

      return true;
    }
    default: {
      return false;
    }
  }
};

/** The keys of the editor, wherever the focus is. */
export const useEditorKeys = (film: FlightReplay, clips: ClipStudio): void => {
  useEffect(() => {
    const listening = new AbortController();

    addEventListener(
      "keydown",
      (event) => {
        const { key, target } = event;
        const isWriting = target instanceof HTMLInputElement;
        // A button that has the focus is pressed by it
        const isButton = target instanceof HTMLButtonElement && key === " ";

        if (isWriting && key === "Enter") target.blur();
        if (key === "Escape") {
          event.preventDefault();
          goBack(clips);
        } else if (!isWriting && !isButton && press(event, film, clips)) {
          event.preventDefault();
        }
      },
      { signal: listening.signal },
    );

    return () => listening.abort();
  }, [film, clips]);
};
