import type { Painter } from "@/consoles";
import { useSensors } from "../../sensors";
import { inThreeFigures } from "../pages/sensorParts";
import { useDataEntry } from "./useDataEntry";

const LINE = { x: 40, y: 120, width: 640, height: 104 } as const;
const WORDS = { size: 34, spacing: 48, top: 292, longest: 31 } as const;

/** Breaks words into lines no longer than the screen is wide. */
export const linesOf = (words: string, longest: number): string[] => {
  const lines: string[] = [];

  for (const word of words.split(" ")) {
    const last = lines.at(-1);

    if (last !== undefined && last.length + word.length < longest) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else lines.push(word);
  }

  return lines;
};

const steerpointWords = (): string => {
  const { steerpoint } = useSensors.getState();

  if (!steerpoint) return "NO STEERPOINT";

  const { bearingDegrees, rangeMeters } = steerpoint;

  return `STPT ${inThreeFigures(bearingDegrees)}° ${(rangeMeters / 1000).toFixed(1)} KM`;
};

/** What is typed on the keypad, and what it was answered. */
export const paintDataEntry = (painter: Painter): void => {
  const { line, answer } = useDataEntry.getState();
  const middle = painter.width / 2;

  painter.text("DATA ENTRY", middle, 60, {
    size: 46,
    isMono: true,
    align: "center",
    shade: "bright",
  });
  painter.outline(LINE, "body");
  painter.text(`${line}_`, LINE.x + 24, LINE.y + LINE.height / 2, {
    size: 64,
    isMono: true,
    shade: "bright",
  });
  for (const [index, words] of linesOf(
    answer.toUpperCase(),
    WORDS.longest,
  ).entries()) {
    painter.text(words, LINE.x, WORDS.top + index * WORDS.spacing, {
      size: WORDS.size,
      isMono: true,
    });
  }
  painter.text(steerpointWords(), middle, painter.height - 44, {
    size: 34,
    isMono: true,
    align: "center",
    shade: "dim",
  });
};
