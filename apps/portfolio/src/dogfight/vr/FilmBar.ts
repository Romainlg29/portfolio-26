import {
  CircleGeometry,
  Mesh,
  MeshBasicMaterial,
  Plane,
  PlaneGeometry,
  type Raycaster,
  Vector3,
} from "three";
import { GLASS_INK, glassFont, paintGlass } from "@/headset/glass";
import { GlassBoard, type Layout, type Part } from "@/headset/GlassBoard";
import {
  type GlassGroup,
  layRow,
  partOf,
  putRow,
  saidBy,
} from "@/headset/glassKeys";
import { glowAsScreens, OVER_ALL } from "@/headset/overlay";
import type { Item, Met } from "@/headset/panel";
import type { FlightReplay } from "../replay/FlightReplay";
import { isLandmark } from "../replay/flightMoments";
import { TEAM_COLORS } from "../replay/teamColors";
import { useFlightReplay } from "../replay/useFlightReplay";
import { describeLength } from "../menu/flightWords";
import { teamOf } from "../menu/film/filmWords";

/** In millimetres, a metre away. The way out is on a glass of its own. */
const SIZE = { width: 880, height: 134 } as const;
const OUT = { size: 56, gap: 14 } as const;
const BAR = {
  x: OUT.size + OUT.gap,
  width: SIZE.width - (OUT.size + OUT.gap) * 2,
  radius: 38,
  padding: 14,
} as const;
const KEYS_Y = 92;
const RAIL = { y: 34, height: 6, room: 40, beside: 78, away: 22 } as const;
const RAIL_X = BAR.x + RAIL.beside;
const RAIL_WIDTH = BAR.width - RAIL.beside * 2;
const MOMENT = { width: 4, height: 14 } as const;
const KNOB_RADIUS = 8;
/** After the board. */
const DRAWN_AFTER = 1005;

type FilmBarOptions = {
  film: Pick<FlightReplay, "seek" | "endSeconds" | "close">;
  /** At its left, in its middle and at its right */
  groups: () => readonly [GlassGroup, GlassGroup, GlassGroup];
};

const plane = new Plane();
const point = new Vector3();
const facing = new Vector3();

/** From the middle of the board, in metres. */
const across = (x: number): number => (x - SIZE.width / 2) / 1000;
const up = (y: number): number => (SIZE.height / 2 - y) / 1000;

/**
 * Under a flight that is shown again: how far it is, on a rail that a hand drags,
 * and the keys that the page has under its own picture.
 */
export class FilmBar extends GlassBoard {
  protected readonly _options: FilmBarOptions;
  /** What is gone of the flight, and where it is: they move with no new picture */
  protected readonly _gone = new Mesh(
    new PlaneGeometry(1, RAIL.height / 1000).translate(0.5, 0, 0),
    new MeshBasicMaterial(OVER_ALL),
  );
  protected readonly _knob = new Mesh(
    new CircleGeometry(KNOB_RADIUS / 1000, 32),
    this._gone.material,
  );
  /** The hand that has the knob */
  protected _dragging: Raycaster | null = null;
  protected _share = 0;

  constructor(options: FilmBarOptions) {
    super(SIZE);
    this._options = options;
    for (const mesh of [this._gone, this._knob]) {
      mesh.renderOrder = DRAWN_AFTER;
      mesh.frustumCulled = false;
      glowAsScreens(mesh);
      this.add(mesh);
    }
    this._gone.position.set(across(RAIL_X), up(RAIL.y), 0);
    this._knob.position.set(across(RAIL_X), up(RAIL.y), 0);
  }

  /** Has it say what the flight is at now. */
  follow(): void {
    const { film, groups } = this._options;
    const { flight, seconds } = useFlightReplay.getState();
    const end = Math.max(film.endSeconds, 1);

    if (this._dragging) this._drag(this._dragging);

    const now = Math.min(seconds, end);
    const keys = groups();

    this.show(
      [describeLength(now), end, flight?.moments.length, saidBy(keys)].join(
        "|",
      ),
      () => this._lay(keys, now),
    );

    const width = (RAIL_WIDTH / 1000) * (now / end);

    this._gone.scale.x = Math.max(width, 0.0001);
    this._knob.position.x = across(RAIL_X) + width;
  }

  override meet(raycaster: Raycaster): Met | null {
    if (raycaster !== this._dragging) {
      const met = super.meet(raycaster);

      // The other hand has the knob while there is one that drags
      if (met?.item === this.itemOf("rail") && !this._dragging) {
        this._share = this._shareAt(raycaster) ?? this._share;
      }

      return met;
    }

    return {
      item: this.itemOf("rail"),
      distance: this._reach(raycaster)?.distanceTo(raycaster.ray.origin) ?? 0,
    };
  }

  override light(items: readonly (Item | null)[]): void {
    super.light(items);
    this._knob.scale.setScalar(items.includes(this.itemOf("rail")) ? 1.4 : 1);
  }

  override dispose(): void {
    super.dispose();
    this._gone.geometry.dispose();
    this._gone.material.dispose();
    this._knob.geometry.dispose();
  }

  protected _lay(
    [left, middle, right]: readonly [GlassGroup, GlassGroup, GlassGroup],
    seconds: number,
  ): Layout {
    const { film } = this._options;
    const out = {
      x: 0,
      y: (SIZE.height - OUT.size) / 2,
      width: OUT.size,
      height: OUT.size,
    };
    const rows = [
      { row: layRow(this._context, [left]), side: 0 },
      { row: layRow(this._context, [middle]), side: 0.5 },
      { row: layRow(this._context, [right]), side: 1 },
    ].map(({ row: { width, placed }, side }) =>
      putRow(
        placed,
        BAR.x + BAR.padding + (BAR.width - BAR.padding * 2 - width) * side,
        KEYS_Y,
      ),
    );

    return {
      panes: [
        { ...out, radius: OUT.size / 2 },
        {
          x: BAR.x,
          y: 0,
          width: BAR.width,
          height: SIZE.height,
          radius: BAR.radius,
        },
      ],
      parts: [
        partOf(
          {
            id: "close",
            name: "Close",
            icon: "close",
            size: OUT.size,
            press: () => film.close(),
          },
          out,
        ),
        this._railPart(),
        ...rows.flatMap(({ parts }) => parts),
      ],
      paint: (context) => {
        this._paintRail(context, seconds);
        for (const { paint } of rows) paint(context);
      },
    };
  }

  protected _railPart(): Part {
    return {
      id: "rail",
      says: null,
      x: RAIL_X - RAIL.away,
      y: RAIL.y - RAIL.room / 2,
      width: RAIL_WIDTH + RAIL.away * 2,
      height: RAIL.room,
      paint: () => {},
      press: () => this._goThere(),
      take: (raycaster) => {
        this._dragging = raycaster;
        this._goThere();
      },
      letGo: () => {
        this._dragging = null;
      },
    };
  }

  protected _paintRail(
    context: CanvasRenderingContext2D,
    seconds: number,
  ): void {
    const { film } = this._options;
    const end = Math.max(film.endSeconds, 1);
    const flight = useFlightReplay.getState().flight;

    paintGlass(
      context,
      {
        x: RAIL_X - RAIL.height / 2,
        y: RAIL.y - RAIL.height / 2,
        width: RAIL_WIDTH + RAIL.height,
        height: RAIL.height,
      },
      RAIL.height,
      "lit",
    );
    for (const moment of flight?.moments ?? []) {
      if (!isLandmark(moment)) continue;

      context.fillStyle = TEAM_COLORS[teamOf(moment, flight?.jets ?? [])];
      context.beginPath();
      context.roundRect(
        RAIL_X +
          RAIL_WIDTH * Math.min(moment.seconds / end, 1) -
          MOMENT.width / 2,
        RAIL.y - MOMENT.height / 2,
        MOMENT.width,
        MOMENT.height,
        MOMENT.width / 2,
      );
      context.fill();
    }
    context.fillStyle = GLASS_INK.dim;
    context.font = glassFont(15);
    context.textBaseline = "middle";
    context.textAlign = "right";
    context.fillText(describeLength(seconds), RAIL_X - RAIL.away, RAIL.y + 1);
    context.textAlign = "left";
    context.fillText(
      describeLength(film.endSeconds),
      RAIL_X + RAIL_WIDTH + RAIL.away,
      RAIL.y + 1,
    );
  }

  /** Where a ray meets the board, however far beside it. */
  protected _reach({ ray }: Raycaster): Vector3 | null {
    this.getWorldDirection(facing);
    plane.setFromNormalAndCoplanarPoint(facing, this.getWorldPosition(point));

    return ray.intersectPlane(plane, point);
  }

  protected _shareAt(raycaster: Raycaster): number | null {
    const at = this._reach(raycaster);

    if (!at) return null;

    const x = this.worldToLocal(at).x * 1000 + SIZE.width / 2;

    return Math.min(Math.max((x - RAIL_X) / RAIL_WIDTH, 0), 1);
  }

  /** Goes there only as the hand moves by what can be seen. @hot */
  protected _drag(raycaster: Raycaster): void {
    const share = this._shareAt(raycaster);

    if (share === null || Math.abs(share - this._share) * RAIL_WIDTH < 1) {
      return;
    }

    this._share = share;
    this._goThere();
  }

  protected _goThere(): void {
    const { film } = this._options;

    film.seek(this._share * film.endSeconds);
  }
}
