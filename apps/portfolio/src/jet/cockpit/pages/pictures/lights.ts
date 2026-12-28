import type { Painter } from "@/consoles";
import type { Shade } from "@/consoles/theme";
import { area, jet, line } from "./marks";

type Draw = (painter: Painter) => void;
type Lamp = { x: number; y: number; shade: Shade };

const lamp = (painter: Painter, { x, y, shade }: Lamp): void => {
  area(painter, "screen", (path) => path.arc(x, y, 9, 0, Math.PI * 2));
  area(painter, shade, (path) => path.arc(x, y, 6.5, 0, Math.PI * 2));
  painter.ring({ x, y }, 11, shade);
};

const body = (painter: Painter, y = 0): void =>
  jet(painter, { x: 0, y, length: 80, degrees: 0, shade: "dim" });

/** At the tips of the wings, and on the tail. */
export const positionLights: Draw = (painter) => {
  body(painter);
  lamp(painter, { x: -30, y: 18, shade: "threat" });
  lamp(painter, { x: 30, y: 18, shade: "bright" });
  lamp(painter, { x: 0, y: 36, shade: "bright" });
};

/** The one that flashes, on the back. */
export const beacons: Draw = (painter) => {
  body(painter);
  lamp(painter, { x: 0, y: 4, shade: "threat" });
  for (const middle of [0, Math.PI]) {
    line(painter, { shade: "threat", thickness: 3 }, (path) =>
      path.arc(0, 4, 24, middle - 0.5, middle + 0.5),
    );
  }
};

/** What they throw before the nose. */
export const landingLights: Draw = (painter) => {
  area(painter, "body", (path) => {
    path.moveTo(-5, -4);
    path.lineTo(-34, -44);
    path.lineTo(34, -44);
    path.lineTo(5, -4);
  });
  jet(painter, { x: 0, y: 24, length: 60, degrees: 0, shade: "dim" });
};

const RAYS = 8;

/** A sun: the longer its rays, the brighter. */
const sun =
  (radius: number, reach: number): Draw =>
  (painter) => {
    area(painter, "bright", (path) => path.arc(0, 0, radius, 0, Math.PI * 2));
    for (let i = 0; i < RAYS; i += 1) {
      const angle = (i * Math.PI * 2) / RAYS;
      const from = radius + 7;

      line(painter, { shade: "body", thickness: 4 }, (path) => {
        path.moveTo(Math.cos(angle) * from, Math.sin(angle) * from);
        path.lineTo(
          Math.cos(angle) * (from + reach),
          Math.sin(angle) * (from + reach),
        );
      });
    }
  };

export const dimmer = sun(9, 3);
export const brighter = sun(15, 14);
