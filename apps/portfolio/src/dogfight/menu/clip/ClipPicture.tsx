import { type FC, useEffect, useMemo, useRef } from "react";
import { useInstance } from "@aeronautic/core/react";
import { type ClipEdit, elapsedAt } from "../../clips/clipEdit";
import {
  clipSizeFor,
  fitFrame,
  shapeFor,
  windowSize,
} from "../../clips/clipPicture";
import { captionAt, captionsOf } from "../../clips/clipWords";
import { paintWords } from "../../clips/paintWords";
import type { ClipStyle } from "../../clips/useClipStyle";
import { useClipStyle } from "../../clips/useClipStyle";
import type { Overlay } from "../../replay/FlightReplay";
import { type OpenFlight, useFlightReplay } from "../../replay/useFlightReplay";
import { CameraDrag } from "../film/CameraDrag";
import { useOverlay } from "../film/useOverlay";
import { ClipHand } from "./ClipHand";
import { type EditProps, togglePlay } from "./editing";

const NOBODY: Pick<OpenFlight, "moments" | "jets"> = { moments: [], jets: [] };

/** Writes on a canvas over the picture just what will be on the video. */
const wordsOn = (
  canvas: HTMLCanvasElement,
  edit: ClipEdit,
  style: ClipStyle,
): Overlay => {
  const context = canvas.getContext("2d")!;
  const flight = useFlightReplay.getState().flight ?? NOBODY;
  const captions = captionsOf(edit, style, flight);
  let painted = "";

  return {
    show: (_camera, { seconds }) => {
      const caption = captionAt(
        captions,
        elapsedAt(edit, style.motion, seconds),
      );
      const { width, height } = canvas;
      const wanted = `${width} ${height} ${caption?.words} ${caption?.share}`;

      if (wanted === painted) return;

      painted = wanted;
      context.clearRect(0, 0, width, height);
      paintWords(context, canvas, caption, style);
    },
  };
};

/** The room that the controls leave, with the clip's picture in its middle. */
export const ClipPicture: FC<EditProps> = ({ film, clips, edit }) => {
  const room = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const style = useClipStyle();
  const { shape } = style;
  const drag = useInstance(
    () => new CameraDrag(new ClipHand(film, clips), () => togglePlay(film)),
    [film, clips],
  );
  const overlay = useMemo<Overlay>(() => {
    let words: Overlay | null = null;

    return {
      show: (camera, shown) => {
        if (canvas.current) words ??= wordsOn(canvas.current, edit, style);
        words?.show(camera, shown);
      },
    };
  }, [edit, style]);

  useOverlay(film, overlay);
  useEffect(() => drag.connect(room.current!), [drag]);
  useEffect(() => {
    const fit = (): void => {
      if (!room.current || !frame.current || !canvas.current) return;

      const fitted = fitFrame(
        room.current.getBoundingClientRect(),
        clipSizeFor(shape ?? shapeFor(windowSize()), false),
      );
      const { left, top, width, height } = fitted;

      film.frame = fitted;
      Object.assign(frame.current.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
      });
      canvas.current.width = Math.round(width * devicePixelRatio);
      canvas.current.height = Math.round(height * devicePixelRatio);
    };
    const observer = new ResizeObserver(fit);

    observer.observe(room.current!);
    // The room can be moved as well, and stay as large
    addEventListener("resize", fit);

    return () => {
      observer.disconnect();
      removeEventListener("resize", fit);
    };
  }, [film, shape]);

  return (
    <>
      <div ref={room} className="cut-room" aria-hidden />
      <div ref={frame} className="cut-frame" aria-hidden>
        <canvas ref={canvas} />
      </div>
    </>
  );
};
