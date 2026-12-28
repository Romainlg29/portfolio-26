import type { Painter } from "@/consoles";
import type { BoardPilot } from "@/deck/board";
import type { Box } from "../tile";
import { jet } from "./pictures/marks";

/** The podium has the first three, the first of them in the middle. */
const STEPS = [
  { place: 2, height: 0.36 },
  { place: 1, height: 0.5 },
  { place: 3, height: 0.24 },
] as const;
const PODIUM = { share: 0.5, gap: 5, name: 15, jet: 0.3 } as const;
const ROW = { most: 24, name: 12.5, bar: 6 } as const;
const GAP = 20;
/** Narrower than this, there is a list alone. */
const LEAST_WIDTH = 500;

const sizeFor = (
  painter: Painter,
  text: string,
  size: number,
  width: number,
): number => Math.min(size, (size * width) / painter.measure(text, { size }));

const shadeOf = ({ isOwn }: BoardPilot): "bright" | "body" =>
  isOwn === true ? "bright" : "body";

const paintStep = (
  painter: Painter,
  pilot: BoardPilot,
  { x, y, width, height }: Box,
  share: number,
): void => {
  const middle = x + width / 2;
  const block = height * share;
  const top = y + height - block;
  const length = height * PODIUM.jet;
  const isFirst = pilot.place === 1;

  painter.fillBox(
    { x, y: top, width, height: block },
    isFirst ? "line" : "faint",
  );
  painter.fillBox({ x, y: top, width, height: 2 }, shadeOf(pilot));
  painter.text(`${pilot.place}`, middle, top + block * 0.36, {
    size: block * 0.5,
    shade: isFirst ? "bright" : "dim",
    align: "center",
  });
  painter.text(`${Math.round(pilot.rating)}`, middle, y + height - 9, {
    size: 11,
    isMono: true,
    align: "center",
  });
  painter.text(pilot.name, middle, top - 11, {
    size: sizeFor(painter, pilot.name, PODIUM.name, width),
    shade: "bright",
    align: "center",
  });
  jet(painter, {
    x: middle,
    y: top - 21 - length / 2,
    length,
    degrees: 0,
    shade: isFirst ? "bright" : "body",
  });
};

const paintPodium = (
  painter: Painter,
  pilots: readonly BoardPilot[],
  { x, y, width, height }: Box,
): void => {
  const wide = (width - PODIUM.gap * 2) / STEPS.length;

  for (const [index, step] of STEPS.entries()) {
    const pilot = pilots.find(({ place }) => place === step.place);

    if (pilot) {
      const left = x + index * (wide + PODIUM.gap);

      paintStep(
        painter,
        pilot,
        { x: left, y, width: wide, height },
        step.height,
      );
    }
  }
};

/** Won against lost, as shares of a bar. */
const paintRecord = (
  painter: Painter,
  { wins, losses }: BoardPilot,
  box: Box,
): void => {
  const share = wins / Math.max(wins + losses, 1);

  painter.fillBox(box, "line");
  painter.fillBox({ ...box, width: box.width * share }, "body");
};

const paintRow = (
  painter: Painter,
  pilot: BoardPilot,
  { x, y, width, height }: Box,
): void => {
  const middle = y + height / 2;
  const size = Math.min(ROW.name, height * 0.72);
  const shade = shadeOf(pilot);
  const wide = width * 0.5;

  if (pilot.isOwn === true) {
    painter.fillBox({ x, y: y + 1, width, height: height - 2 }, "faint");
  }
  painter.text(pilot.place === null ? "–" : `${pilot.place}`, x + 18, middle, {
    size,
    isMono: true,
    shade: "dim",
    align: "right",
  });
  painter.text(pilot.name, x + 28, middle, {
    size: sizeFor(painter, pilot.name, size, wide - 34),
    shade,
  });
  paintRecord(painter, pilot, {
    x: x + wide,
    y: middle - ROW.bar / 2,
    width: width * 0.32,
    height: ROW.bar,
  });
  painter.text(`${Math.round(pilot.rating)}`, x + width - 4, middle, {
    size,
    isMono: true,
    shade,
    align: "right",
  });
};

/** Who flies best: a podium, and the others under each other beside it. */
export const paintPilots = (
  painter: Painter,
  pilots: readonly BoardPilot[],
  box: Box,
): void => {
  const hasPodium = box.width >= LEAST_WIDTH;
  const listed = hasPodium
    ? pilots.filter(({ place }) => place === null || place > STEPS.length)
    : pilots;
  const width = box.width * PODIUM.share - GAP / 2;
  const list = hasPodium ? { ...box, x: box.x + width + GAP, width } : box;
  const height = Math.min(box.height / listed.length, ROW.most);

  if (hasPodium) {
    // Alone, it stands in the middle
    const x = listed.length > 0 ? box.x : box.x + (box.width - width) / 2;

    paintPodium(painter, pilots, { ...box, x, width });
  }
  for (const [index, pilot] of listed.entries()) {
    paintRow(painter, pilot, { ...list, y: list.y + index * height, height });
  }
};
