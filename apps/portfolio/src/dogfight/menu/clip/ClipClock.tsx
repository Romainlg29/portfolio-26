import { type FC, useMemo, useRef } from "react";
import { useOverlay } from "../film/useOverlay";
import type { Overlay } from "../../replay/FlightReplay";
import type { EditProps } from "./editing";

const MINUTE = 60;

/** With tenths, rounded down as a clock's: 0:04.2. */
const tell = (seconds: number): string => {
  const tenths = Math.floor(seconds * 10 + 1e-6) / 10;
  const rest = (tenths % MINUTE).toFixed(1).padStart(4, "0");

  return `${Math.floor(tenths / MINUTE)}:${rest}`;
};

/** Where in the clip it is, at the head of the playhead. */
export const ClipClock: FC<Pick<EditProps, "film" | "clips">> = ({
  film,
  clips,
}) => {
  const clock = useRef<HTMLTimeElement>(null);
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

  useOverlay(film, overlay);

  return <time ref={clock} className="line-clock" />;
};
