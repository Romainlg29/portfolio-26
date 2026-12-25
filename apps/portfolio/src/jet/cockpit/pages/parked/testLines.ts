import type { Painter } from "@/consoles";
import { isTesting, readTest, runTest, type TestName } from "../../builtInTest";
import type { Box, Tile } from "../../tile";
import { type Column, LABEL, paintLines } from "../lines";

/** Runs a sensor's own test again. */
export const testTile = (name: TestName, box: Box): Tile => ({
  id: `test-${name}`,
  spoken: `Run the built-in test, ${isTesting(name) ? "running" : "passed"}: it radiates nothing`,
  box,
  text: isTesting(name) ? "TESTING" : "RUN TEST",
  value: null,
  isOn: isTesting(name),
  textSize: 11,
  activate: () => runTest(name),
});

export const paintTest = (
  painter: Painter,
  name: TestName,
  column: Column,
  top: number,
): void => {
  painter.text("BUILT-IN TEST", column.x, top, { ...LABEL, shade: "body" });
  paintLines(painter, column, readTest(name), top + 16);
};
