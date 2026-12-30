import { MathUtils, Vector3 } from "three";
import type { Airfield, RunwayEnd } from "../airfields/airfields";
import type { Approach } from "../airfields/Approach";
import { type Landing, landingWords } from "../airfields/Landing";
import { GEAR_LOCKED } from "../airfields/wheels";
import { countLeft } from "@/jet/hardpoints";
import type { Combat } from "../combat/Combat";
import type { View } from "../net/messages";
import { tapeY } from "./layout";
import type { Scope, Segment, Spot } from "./Scope";

const NAUTICAL_MILES = 1 / 1852;
const FULL_HEALTH = 100;
/** With less than this left, a pilot looks for somewhere to land. */
const LOW_FUEL_KILOGRAMS = 900;
/** Nearer than this the runway itself is what to go by. */
const OUTLINED_FROM_METERS = 900;
const OUTLINED_TO_METERS = 40_000;
const GLIDE_WITHIN_METERS = 15_000;
/** How long a landing is told of. */
const LANDED_FOR_SECONDS = 10;
/** As in `crates/combat/src/fight/service.rs`: it stands. */
const STANDS_AT = 1;

/** Under what the page says there now and then, such as how to look round. */
const ROWS_BELOW_TAPE = 80;

const corner = new Vector3();
const from: Spot = { x: 0, y: 0, isAhead: false };
const to: Spot = { x: 0, y: 0, isAhead: false };

type Seen = {
  combat: Pick<Combat, "own" | "approach" | "landing" | "isGunsOnly">;
  view: View;
};

/** Whether the jet lacks what a crew on the ground has for it. */
export const lacksCrew = (
  { you }: { you: View["you"] },
  isGunsOnly: boolean,
): boolean => {
  const missiles =
    countLeft(you.stores, "aam_long_range") +
    countLeft(you.stores, "aam_short_range");

  return (
    you.fuelKilograms < LOW_FUEL_KILOGRAMS ||
    you.health < FULL_HEALTH / 2 ||
    (you.rounds === 0 && (isGunsOnly || missiles === 0))
  );
};

/** Where a side of a runway's end is on the visor. */
const spotOfCorner = (
  scope: Scope,
  { east, south, heightMeters }: RunwayEnd,
  aside: Vector3,
  spot: Spot,
): Spot => scope.spotOf(corner.set(east, heightMeters, south).add(aside), spot);

/** The runway's edges, where it is in the world: it is a hair from afar. */
const paintRunway = (
  scope: Scope,
  { ends, widthMeters }: Airfield,
  eye: Vector3,
): void => {
  const [one, other] = ends;
  const across = new Vector3(one.south - other.south, 0, other.east - one.east)
    .normalize()
    .multiplyScalar(widthMeters / 2);
  // From the eye's own place
  const left = across.clone().negate().sub(eye);
  const right = across.clone().sub(eye);
  const segments: Segment[] = [];

  for (const [start, startAside, stop, stopAside] of [
    [one, right, other, right],
    [one, left, other, left],
    [one, right, one, left],
    [other, right, other, left],
  ] as const) {
    spotOfCorner(scope, start, startAside, from);
    spotOfCorner(scope, stop, stopAside, to);
    if (from.isAhead && to.isAhead) {
      segments.push([from.x, from.y, to.x, to.y]);
    }
  }
  scope.strokes(segments, "green", 1.4);
};

const gearWords = (gear: number): string => {
  if (gear >= GEAR_LOCKED) return "GEAR DOWN";

  return gear > 0 ? "GEAR ..." : "GEAR UP";
};

const compassOf = ({ x, z }: Vector3): string => {
  const degrees = (MathUtils.radToDeg(Math.atan2(x, -z)) + 360) % 360;

  return String(Math.round(degrees) % 360).padStart(3, "0");
};

/** What a jet that stands or rolls is told. */
const groundWords = (speed: number, serviceSeconds: number | null): string => {
  if (serviceSeconds === null) {
    return speed < STANDS_AT
      ? "THROTTLE IDLE TO REARM"
      : "STOP TO REARM AND REPAIR";
  }

  return serviceSeconds > 0
    ? `REARM AND REPAIR ${Math.ceil(serviceSeconds)} S`
    : "READY FOR TAKE-OFF";
};

/** Each row that there is to say, the first one over the other. */
export const approachRows = (
  { airfield, end, meters, towards, glideDegrees, isOnGround }: Approach,
  { speed, gear }: { speed: number; gear: number },
  serviceSeconds: number | null,
): readonly string[] => {
  if (!airfield || !end) return [];

  const name = airfield.name.toUpperCase();

  if (isOnGround) return [name, groundWords(speed, serviceSeconds)];

  const way = `${name} ${end.runway}  ${(meters * NAUTICAL_MILES).toFixed(1)} NM  ${compassOf(towards)}`;

  if (gear <= 0) return [way];

  const glide =
    meters < GLIDE_WITHIN_METERS && glideDegrees > 0
      ? `  GLIDE ${glideDegrees.toFixed(1)}`
      : "";

  return [way, `${gearWords(gear)}${glide}`];
};

/** How the jet came down, for a while. */
const landingRows = (landing: Landing): readonly string[] =>
  landing.sinceSeconds < LANDED_FOR_SECONDS ? [landingWords(landing)] : [];

/**
 * The way to the nearest airfield, once the gear is out or the jet needs one, and
 * what the crew does there.
 */
export const paintApproach = (scope: Scope, { combat, view }: Seen): void => {
  const { approach, own, landing, isGunsOnly } = combat;
  const { gear } = own.systems;
  const isWanted =
    gear > 0 || approach.isOnGround || lacksCrew(view, isGunsOnly);

  if (!isWanted || !approach.airfield) return;

  const { meters, isOnGround, airfield } = approach;

  if (
    !isOnGround &&
    meters > OUTLINED_FROM_METERS &&
    meters < OUTLINED_TO_METERS
  ) {
    paintRunway(scope, airfield, own.position);
  }

  const rows = [
    ...approachRows(
      approach,
      { speed: own.velocity.length(), gear },
      view.you.serviceSeconds,
    ),
    ...landingRows(landing),
  ];

  scope.placed("heading", () => {
    for (const [index, row] of rows.entries()) {
      scope.text(
        row,
        {
          x: scope.middleX,
          y: tapeY(scope) + (ROWS_BELOW_TAPE + index * 17) * scope.scale,
        },
        { size: index === 0 ? 11 : 13, align: "center" },
      );
    }
  });
};
