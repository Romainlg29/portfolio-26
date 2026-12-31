import { type FC, useCallback, useMemo, useRef } from "react";
import { lengthOf } from "../../clips/clipEdit";
import { useClip } from "../../clips/useClip";
import type { Overlay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { FilmKey } from "../film/FilmKey";
import { useOverlay } from "../film/useOverlay";
import type { EditProps } from "./editing";

const MINUTE = 60;

/** With tenths, rounded down as a clock's: 0:04.2. */
const tell = (seconds: number): string => {
  const tenths = Math.floor(seconds * 10 + 1e-6) / 10;
  const rest = (tenths % MINUTE).toFixed(1).padStart(4, "0");

  return `${Math.floor(tenths / MINUTE)}:${rest}`;
};

/** Where in the clip it is, play and wait, and what can be taken back. */
export const ClipTransport: FC<EditProps> = ({ film, clips, edit }) => {
  const isPlaying = useFlightReplay((state) => state.isPlaying);
  const canUndo = useClip((state) => state.past.length > 0);
  const canRedo = useClip((state) => state.future.length > 0);
  const clock = useRef<HTMLElement>(null);
  const overlay = useMemo<Overlay>(
    () => ({
      show: () => {
        const words = tell(clips.preview.elapsed);

        if (clock.current && clock.current.textContent !== words) {
          clock.current.textContent = words;
        }
      },
    }),
    [clips],
  );
  const toggle = useCallback(() => clips.preview.togglePlay(), [clips]);
  const undo = useCallback(() => clips.undo(), [clips]);
  const redo = useCallback(() => clips.redo(), [clips]);

  useOverlay(film, overlay);

  return (
    <div className="cut-transport">
      <p>
        <b ref={clock} />
        <span> / {tell(lengthOf(edit))}</span>
      </p>
      <FilmKey
        icon={isPlaying ? "pause" : "play"}
        title={isPlaying ? "Pause" : "Play"}
        shortcut="Space"
        onPress={toggle}
      />
      <div>
        <FilmKey
          icon="undo"
          title="Undo"
          isDisabled={!canUndo}
          onPress={undo}
        />
        <FilmKey
          icon="redo"
          title="Redo"
          isDisabled={!canRedo}
          onPress={redo}
        />
      </div>
    </div>
  );
};
