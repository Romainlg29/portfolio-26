import type { SeenAirfield } from "../seat";
import type { Painter } from "@/consoles";
import { shades } from "@/consoles/theme";
import type { Area, Point, Track } from "../../sensors";

export type TrackLook = {
  isSelected: boolean;
  isLocked: boolean;
  isActive: boolean;
  /** Which way it goes on this picture, clockwise from up, null for none */
  headingDegrees: number | null;
};

/** As much of a track as its frame tells. */
export type Framed = Pick<Track, "kind" | "allegiance" | "ageSeconds">;

const SIZE = 5;
const LEADER = 13;
const LINE = 1.3;

const isHarmful = ({ kind, allegiance }: Framed): boolean =>
  kind === "missile" && allegiance === "hostile";

/** NATO's frames: a peak over a foe, a dome over a friend, a box for neither. */
const traceFrame = (
  { context }: Painter,
  { allegiance }: Framed,
  { x, y }: Point,
  size: number,
): void => {
  context.beginPath();
  if (allegiance === "hostile") {
    context.moveTo(x - size, y);
    context.lineTo(x, y - size);
    context.lineTo(x + size, y);
  } else if (allegiance === "friendly") {
    context.arc(x, y, size * 0.95, Math.PI, 0);
  } else {
    context.moveTo(x - size * 0.8, y);
    context.lineTo(x - size * 0.8, y - size * 0.9);
    context.lineTo(x + size * 0.8, y - size * 0.9);
    context.lineTo(x + size * 0.8, y);
  }
};

/** What is no longer seen is dim: it need not be there. */
const shadeOf = (track: Framed) => {
  if ((track.ageSeconds ?? 0) > 0) return "dim";

  return isHarmful(track) ? "threat" : "bright";
};

/** A track's frame, with a dot where it is. */
export const paintFrame = (
  painter: Painter,
  track: Framed,
  at: Point,
  size = SIZE,
): void => {
  const { context } = painter;

  context.strokeStyle = shades[shadeOf(track)];
  context.fillStyle = context.strokeStyle;
  context.lineWidth = LINE;
  context.lineCap = "butt";
  traceFrame(painter, track, at, size);
  context.stroke();
  context.fillRect(at.x - 0.9, at.y - 0.9, 1.8, 1.8);
};

/** Four corners round a point, as a picked track has. */
export const paintCorners = (
  painter: Painter,
  { x, y }: Point,
  reach: number,
): void => {
  for (const across of [-1, 1]) {
    for (const down of [-1, 1]) {
      const cornerX = x + across * reach;
      const cornerY = y + down * reach;

      painter.stroke(
        [
          cornerX - across * reach * 0.45,
          cornerY,
          cornerX,
          cornerY,
          cornerX,
          cornerY - down * reach * 0.45,
        ],
        "bright",
        1.2,
      );
    }
  }
};

/** Left clear between a track's name and the picture's edge. */
const NAME_MARGIN = 3;

type NameLook = {
  /** What it must stay in */
  picture: Area;
  /** How far from the track it starts */
  reach: number;
  size: number;
  shade: "bright" | "body";
};

/**
 * What a track is called, to its right, or to its left where the picture ends
 * too soon for it.
 */
export const paintName = (
  painter: Painter,
  words: string,
  at: Point,
  { picture, reach, size, shade }: NameLook,
): void => {
  const width = painter.measure(words, { size, isMono: true });
  const right = picture.x + picture.width - NAME_MARGIN;
  const isLeft = at.x + reach + width > right;
  const top = picture.y + size / 2 + NAME_MARGIN;
  const bottom = picture.y + picture.height - size / 2 - NAME_MARGIN;

  painter.text(
    words,
    isLeft ? at.x - reach : at.x + reach,
    Math.min(Math.max(at.y, top), bottom),
    { size, shade, isMono: true, align: isLeft ? "right" : "left" },
  );
};

/** A track where it is on a picture, and which way it goes. */
export const paintTrack = (
  painter: Painter,
  track: Track,
  at: Point,
  { isSelected, isLocked, isActive, headingDegrees }: TrackLook,
): void => {
  if (headingDegrees !== null && track.metersPerSecond > 0) {
    const heading = (headingDegrees * Math.PI) / 180;
    const from = isLocked ? 9 : 2;

    painter.stroke(
      [
        at.x + Math.sin(heading) * from,
        at.y - Math.cos(heading) * from,
        at.x + Math.sin(heading) * LEADER,
        at.y - Math.cos(heading) * LEADER,
      ],
      isHarmful(track) ? "threat" : "body",
    );
  }

  paintFrame(painter, track, at);
  if (isSelected || isActive) paintCorners(painter, at, 9);
  if (isLocked) painter.ring(at, 9, "bright");
};

const RUNWAY_REACH = 8;

/** An airfield: its runway, as it lies, and its name under it. */
export const paintAirfield = (
  painter: Painter,
  { name, runwayDegrees }: SeenAirfield,
  { x, y }: Point,
): void => {
  const angle = (runwayDegrees * Math.PI) / 180;
  const across = Math.sin(angle) * RUNWAY_REACH;
  const up = Math.cos(angle) * RUNWAY_REACH;

  painter.stroke([x - across, y + up, x + across, y - up], "body", 3);
  painter.text(name.toUpperCase(), x, y + RUNWAY_REACH + 6, {
    size: 8,
    align: "center",
    shade: "dim",
  });
};

/** The steerpoint: a dot in a square on its corner, as no track is. */
export const paintSteerpoint = (painter: Painter, { x, y }: Point): void => {
  const reach = 6;

  painter.stroke(
    [x, y - reach, x + reach, y, x, y + reach, x - reach, y, x, y - reach],
    "bright",
    1.3,
  );
  painter.ring({ x, y }, 1, "bright");
};
