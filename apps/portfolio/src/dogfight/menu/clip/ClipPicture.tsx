import { type FC, type RefObject, useEffect, useMemo, useRef } from "react";
import { useInstance } from "@aeronautic/core/react";
import { type ClipShape, clipSizeFor, fitFrame } from "../../clips/clipPicture";
import type { ClipPreview } from "../../clips/ClipPreview";
import { type ShownText, textsAt } from "../../clips/clipTexts";
import { type Box, paintWords } from "../../clips/paintWords";
import { useClip } from "../../clips/useClip";
import type { FlightReplay, Overlay } from "../../replay/FlightReplay";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { CameraDrag } from "../film/CameraDrag";
import { useOverlay } from "../film/useOverlay";
import { ClipHand } from "./ClipHand";
import type { EditProps } from "./editing";
import { TextHand } from "./TextHand";
import { openPanel, select, useEditor } from "./useEditor";

/** By then all has come in, and nothing goes yet. */
const WHOLE = 60;

/** Round what is selected, with a corner to size it by. */
const frameBox = (
  context: CanvasRenderingContext2D,
  { x, y, width, height }: Box,
): void => {
  const line = devicePixelRatio;

  context.save();
  context.strokeStyle = "#fff";
  context.lineWidth = 1.5 * line;
  context.shadowColor = "rgb(0 0 0 / 0.6)";
  context.shadowBlur = 3 * line;
  context.strokeRect(x - width / 2, y - height / 2, width, height);
  context.fillStyle = "#fff";
  context.beginPath();
  context.arc(x + width / 2, y + height / 2, 6 * line, 0, 2 * Math.PI);
  context.fill();
  context.restore();
};

/** What is written in while it waits is seen whole, however it comes in. */
const shownWhole = (shown: readonly ShownText[]): readonly ShownText[] => {
  const { selected } = useEditor.getState();

  if (selected?.type !== "text" || useFlightReplay.getState().isPlaying) {
    return shown;
  }

  return shown.map((one) =>
    one.text.id === selected.id ? { ...one, since: WHOLE, left: WHOLE } : one,
  );
};

/** Writes on a canvas over the picture just what will be on the video. */
const wordsOn = (
  canvas: HTMLCanvasElement,
  hand: TextHand,
  preview: ClipPreview,
): Overlay => {
  const context = canvas.getContext("2d")!;

  return {
    show: () => {
      const { edit } = useClip.getState();
      const { width, height } = canvas;

      if (!edit) return;

      const { hasAddress } = edit.format;
      const box = hand.selectedBox();

      context.clearRect(0, 0, width, height);
      paintWords(
        context,
        canvas,
        shownWhole(textsAt(edit, preview.elapsed)),
        hasAddress,
      );
      if (box) frameBox(context, box);
      if (hand.isCentered) {
        context.fillStyle = "#ffd60a";
        context.fillRect(width / 2 - 1, 0, 2, height);
      }
    },
  };
};

/** A press beside all words lets go of what is selected, or plays and waits. */
const press = (preview: ClipPreview): void => {
  const { selected, panel } = useEditor.getState();

  if (selected?.type === "text") {
    select(null);
    if (panel === "words") openPanel(null);
  } else preview.togglePlay();
};

type Pieces = {
  room: RefObject<HTMLDivElement | null>;
  frame: RefObject<HTMLDivElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
};

/** Has the video's frame be as large as the room for it is. */
const useFrame = (
  { room, frame, canvas }: Pieces,
  film: FlightReplay,
  shape: ClipShape,
): void => {
  useEffect(() => {
    const fit = (): void => {
      if (!room.current || !frame.current || !canvas.current) return;

      const fitted = fitFrame(
        room.current.getBoundingClientRect(),
        clipSizeFor({ shape, isFine: false }),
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
  }, [room, frame, canvas, film, shape]);
};

/** The room that the controls leave, with the clip's picture in its middle. */
export const ClipPicture: FC<EditProps> = ({ film, clips, edit }) => {
  const room = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const { shape } = edit.format;
  const drag = useInstance(
    () => new CameraDrag(new ClipHand(film, clips), () => press(clips.preview)),
    [film, clips],
  );
  const words = useRef<Overlay>(null);
  const overlay = useMemo<Overlay>(
    () => ({ show: (camera, shown) => words.current?.show(camera, shown) }),
    [],
  );

  useOverlay(film, overlay);
  useEffect(() => {
    const hand = new TextHand(clips, canvas.current!);
    const letGo = hand.connect(room.current!);
    const stop = drag.connect(room.current!);
    const { preview } = clips;

    words.current = wordsOn(canvas.current!, hand, preview);
    preview.screen = screen.current;

    return () => {
      letGo();
      stop();
      words.current = null;
      preview.screen = null;
    };
  }, [clips, drag]);
  useFrame({ room, frame, canvas }, film, shape);

  return (
    <>
      <div ref={room} className="cut-room" aria-hidden />
      <div ref={frame} className="cut-frame" aria-hidden>
        <canvas ref={screen} hidden />
        <canvas ref={canvas} />
      </div>
    </>
  );
};
