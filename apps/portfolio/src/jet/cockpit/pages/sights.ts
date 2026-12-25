import type { Painter } from "@/consoles";
import { directionTo, lookTo, useSensors } from "../../sensors";
import type { Box, Tile } from "../tile";
import { say } from "../useCockpit";
import { LABEL } from "./lines";

type Sight = {
  id: string;
  name: string;
  at: readonly [number, number, number];
  fieldDegrees: number;
};

/** What of the hangar is warm, or worth a look, in the jet's frame, metres. */
const SIGHTS: readonly Sight[] = [
  { id: "lamp", name: "Desk lamp", at: [-5.1, 2.47, -16.4], fieldDegrees: 10 },
  { id: "screens", name: "Screens", at: [-5.4, -1.3, -17.6], fieldDegrees: 10 },
  { id: "cables", name: "Cables", at: [-4.6, -2.3, -14], fieldDegrees: 30 },
  { id: "wall", name: "Far wall", at: [2, 2, -31], fieldDegrees: 60 },
];

/** Turns the camera to each, as it turns to a track in the air. */
export const sightTiles = (box: Box, gap: number): readonly Tile[] =>
  SIGHTS.map(({ id, name, at, fieldDegrees }, index) => ({
    id: `sight-${id}`,
    spoken: `Look at the ${name.toLowerCase()}`,
    box: { ...box, y: box.y + index * (box.height + gap) },
    text: name.toUpperCase(),
    value: null,
    isOn: false,
    textSize: 11,
    activate: () => {
      const { bearingDegrees, elevationDegrees } = directionTo(at);

      useSensors.setState(({ gaze }) => ({ gaze: { ...gaze, fieldDegrees } }));
      lookTo(bearingDegrees, elevationDegrees);
      say(`Infrared: ${name.toLowerCase()}`);
    },
  }));

export const paintSightsTitle = (painter: Painter, x: number): void =>
  painter.text("LOOK AT", x, 53, LABEL);
