import type { Painter } from "@/consoles";
import { area, bust, line, type Place } from "./marks";

type Draw = (painter: Painter) => void;

/*
 * The signs of the account's page. They stand side by side, so all of them are
 * about 60 high and 70 wide, and none is only a few thin lines.
 */

const plus = (painter: Painter, { x, y }: Place): void =>
  line(painter, { shade: "bright", thickness: 6 }, (path) => {
    path.moveTo(x - 9, y);
    path.lineTo(x + 9, y);
    path.moveTo(x, y - 9);
    path.lineTo(x, y + 9);
  });

/** Aslant, its bow at the top left. */
const key = (painter: Painter): void => {
  line(painter, { shade: "body", thickness: 9 }, (path) =>
    path.arc(-14, -14, 14, 0, Math.PI * 2),
  );
  line(painter, { shade: "body", thickness: 8 }, (path) => {
    path.moveTo(-3, -3);
    path.lineTo(28, 28);
    path.moveTo(26, 26);
    path.lineTo(34, 18);
    path.moveTo(12, 12);
    path.lineTo(20, 4);
  });
};

export const passkey: Draw = key;

export const morePasskeys: Draw = (painter) => {
  key(painter);
  plus(painter, { x: 26, y: -18 });
};

export const newPilot: Draw = (painter) => {
  bust(painter, -8);
  plus(painter, { x: 27, y: -14 });
};

/** A sheet with one code to a line. */
export const codes: Draw = (painter) => {
  area(painter, "body", (path) => path.roundRect(-25, -30, 50, 60, 6));
  for (const y of [-18, -5, 8]) {
    painter.fillBox({ x: -16, y, width: 32, height: 6 }, "screen");
  }
  painter.fillBox({ x: -16, y: 21, width: 18, height: 3 }, "screen");
};

/** What is worn on the chest, with its clip. */
export const nameTag: Draw = (painter) => {
  area(painter, "body", (path) => path.roundRect(-36, -19, 72, 48, 7));
  area(painter, "bright", (path) => path.roundRect(-10, -30, 20, 16, 4));
  area(painter, "screen", (path) => path.arc(-19, 1, 7, 0, Math.PI * 2));
  area(painter, "screen", (path) => {
    path.moveTo(-31, 21);
    path.quadraticCurveTo(-19, 4, -7, 21);
  });
  painter.fillBox({ x: 1, y: -3, width: 27, height: 6 }, "screen");
  painter.fillBox({ x: 1, y: 10, width: 18, height: 6 }, "screen");
};

const door = (painter: Painter): void =>
  line(painter, { shade: "body", thickness: 6 }, (path) => {
    path.moveTo(0, -28);
    path.lineTo(-32, -28);
    path.lineTo(-32, 28);
    path.lineTo(0, 28);
  });

const wayOut = (painter: Painter, y: number): void =>
  line(painter, { shade: "bright", thickness: 6 }, (path) => {
    path.moveTo(-12, y);
    path.lineTo(34, y);
    path.moveTo(24, y - 10);
    path.lineTo(34, y);
    path.lineTo(24, y + 10);
  });

export const signOut: Draw = (painter) => {
  door(painter);
  wayOut(painter, 0);
};

export const signOutAll: Draw = (painter) => {
  door(painter);
  wayOut(painter, -14);
  wayOut(painter, 14);
};

export const visor: Draw = (painter) => {
  line(painter, { shade: "body", thickness: 6 }, (path) => {
    path.moveTo(-31, -6);
    path.quadraticCurveTo(0, -52, 31, -6);
  });
  area(painter, "body", (path) => path.roundRect(-37, -10, 74, 40, 11));
  area(painter, "screen", (path) => path.roundRect(-28, -2, 25, 23, 6));
  area(painter, "screen", (path) => path.roundRect(3, -2, 25, 23, 6));
};
