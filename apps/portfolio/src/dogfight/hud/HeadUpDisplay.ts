import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import { PLAIN } from "@/deck/arrangement";
import { useLook } from "@/deck/useLook";
import { usePower } from "@/jet/power";
import { isCalm as askIsCalm } from "@/scene/isCalm";
import type { HelmetBoot } from "../boot/HelmetBoot";
import type { Combat } from "../combat/Combat";
import { systemOf } from "../combat/parts";
import { useDogfight } from "../combat/useDogfight";
import type { View } from "../net/messages";
import { Flicker } from "./Flicker";
import { HoldSign } from "./HoldSign";
import { COLUMN_ROWS, columnEdge } from "./layout";
import { Arranger } from "./arrange/Arranger";
import { paintArranging } from "./arrange/paintArranging";
import { useArranging } from "./arrange/useArranging";
import { paintBoot } from "./paintBoot";
import { paintCautions } from "./paintCautions";
import { paintCoach } from "./paintCoach";
import { paintCondition } from "./paintCondition";
import { paintFight } from "./paintFight";
import { paintFlight } from "./paintFlight";
import { paintLesson, type Taught } from "./paintLesson";
import { paintModes } from "./paintModes";
import { paintMissileView } from "./paintMissileView";
import { paintSpectator } from "./paintSpectator";
import { readSituation } from "./readSituation";
import { Scope, type Visor } from "./Scope";
import { Strain } from "./Strain";
import { resetHelmet, setCameras, useHelmet } from "./useHelmet";

/** Thin lines are as sharp at this, and a phone has three times as many. */
const MOST_PIXEL_RATIO = 2;
/** Turned farther from the nose than this, the pilot looks aside. */
const ASIDE_RADIANS = MathUtils.degToRad(30);
/** And looks ahead again only here, or a head held still would flicker. */
const AHEAD_RADIANS = MathUtils.degToRad(26);
const SMOOTHS_SECONDS = 0.5;
/** How long the mark of a new target takes to close in on its jet. */
const MARKS_SECONDS = 0.7;

const always = (): boolean => true;
const nose = new Vector3();

/**
 * What the helmet shows, drawn over the picture. The horizon and the marks are
 * where they are in the world, and the numbers go with the head. How much there
 * is depends on where the pilot looks, and no word lies on a cockpit screen.
 */
export class HeadUpDisplay {
  /** What a hand moves on it, while the pilot arranges it */
  readonly arranger = new Arranger();
  protected readonly _combat: Combat;
  protected readonly _boot: HelmetBoot;
  protected readonly _school: Taught | null;
  protected readonly _isCalm: boolean;
  protected readonly _strain = new Strain();
  protected readonly _flicker = new Flicker();
  protected readonly _holdSign = new HoldSign();
  protected _scope: Scope | null = null;
  protected _worn: Scope | null = null;
  protected _isDue: () => boolean = always;
  /** What went by since a visor was painted last */
  protected _unpaintedSeconds = 0;
  /** The corners of each screen of the cockpit, in the jet's frame */
  protected _screens: readonly (readonly Vector3[])[] = [];
  protected _isAside = false;
  /** The speed when last looked, or null at the start of a fight */
  protected _speed: number | null = null;
  protected _acceleration = 0;
  /** Whom the pilot goes for, and since when */
  protected _markedId: number | null = null;
  protected _markedSeconds = 0;

  /**
   * @param school What a lesson is told by, if there is any
   * @param isCalm Whether the visitor asked for less movement
   */
  constructor(
    combat: Combat,
    boot: HelmetBoot,
    school: Taught | null = null,
    isCalm = askIsCalm(),
  ) {
    this._combat = combat;
    this._boot = boot;
    this._school = school;
    this._isCalm = isCalm;
  }

  /** Listens for what strikes the visitor's jet. Returns how to stop. */
  connect(): () => void {
    return this._combat.onEvent((event, { side }) => {
      if (event.type === "hit" && event.on === side) this._flicker.strike();
    });
  }

  /** Draws on a canvas from now on, or on none. */
  show(canvas: HTMLCanvasElement | null): void {
    const context = canvas?.getContext("2d");

    this._scope = context ? new Scope(context) : null;
  }

  /** Takes in where the cockpit's screens are, for no word to lie on them. */
  keepClear(screens: readonly (readonly Vector3[])[]): void {
    this._screens = screens;
  }

  /** What the load takes of the sight, from -1, all red, to 1, all dark. */
  get loss(): number {
    return this._strain.loss;
  }

  /**
   * Draws on a visor in the scene in place of the page's canvas, or no more.
   * @param isDue Whether to draw in this frame
   */
  wear(visor: Visor | null, isDue = always): void {
    this._isDue = isDue;
    this._worn = visor ? new Scope(visor.context, visor) : null;
  }

  /** @hot */
  draw(camera: PerspectiveCamera, seconds: number): void {
    this._unpaintedSeconds += seconds;
    if (!this._isDue()) return;

    const passed = this._unpaintedSeconds;

    this._unpaintedSeconds = 0;
    this._draw(camera, passed);
  }

  protected _draw(camera: PerspectiveCamera, seconds: number): void {
    const { _combat: combat, _strain: strain } = this;
    const { own, view } = combat;
    const scope = this._worn ?? this._scope;

    if (!scope) return;

    scope.begin(camera, Math.min(devicePixelRatio, MOST_PIXEL_RATIO));
    this._arrange(scope);
    if (useArranging.getState().isOn) {
      paintArranging(scope);

      return;
    }
    if (useDogfight.getState().stage !== "fight" || !view) {
      this._reset();

      return;
    }

    if (combat.isOut) {
      // Behind a menu there is only the dark cockpit
      if (!useDogfight.getState().isPaused) {
        paintSpectator(scope, combat, view, camera.position);
      }

      return;
    }

    if (this._boot.isTesting) {
      for (const corners of this._screens) {
        scope.keepClear(corners, own.attitude);
      }
      paintBoot(scope, this._boot.seconds, this._isCalm);

      return;
    }

    strain.advance(own, seconds);

    const { ridden } = combat;

    if (ridden) {
      paintMissileView(scope, combat, view, {
        watched: ridden,
        eye: camera.position,
        isCalm: this._isCalm,
      });

      return;
    }

    // Before a head it is round, and wider than the visor
    if (!this._worn) strain.paint(scope);
    // The helmet hangs on the jet's own current
    if (strain.isBlind || !usePower.getState().isPowered) return;
    this._flicker.advance(seconds);
    this._feed(scope, systemOf(view.you.damage, "avionics"));
    for (const corners of this._screens) {
      scope.keepClear(corners, own.attitude);
    }
    scope.fit(COLUMN_ROWS, columnEdge(scope));
    this._follow(scope, seconds);
    this._paint(scope, view, seconds);
    this._teach(scope);
    this._holdSign.advance(view, seconds);
    this._holdSign.paint(scope, view);
    scope.context.globalAlpha = 1;
  }

  /** Lays it out as the pilot likes it: the lock goes by the circle that is seen. */
  protected _arrange(scope: Scope): void {
    const { display } = scope;
    const arrangement = useLook.getState().displays[display] ?? PLAIN;

    scope.arrangement = arrangement;
    this.arranger.scope = scope;
    this._combat.head.aimDownRadians = MathUtils.degToRad(
      arrangement.aimDegrees,
    );
  }

  /** What the avionics and their current leave of the cameras and the light. */
  protected _feed(scope: Scope, avionics: number): void {
    setCameras(avionics > 0 && usePower.getState().isMainPowered);
    if (!this._isCalm) {
      scope.context.globalAlpha = this._flicker.strengthOf(avionics);
    }
  }

  /** Says what there is to do in a lesson, and what would do in a fight. */
  protected _teach(scope: Scope): void {
    const { _school: school, _isCalm: isCalm } = this;

    if (!school) return;

    paintLesson(scope, school, isCalm);
    paintCoach(scope, school.coach, isCalm);
  }

  protected _paint(scope: Scope, view: View, seconds: number): void {
    const { _combat: combat, _isCalm: isCalm, _isAside: isAside } = this;
    const situation = readSituation(combat, view);
    const { isMarking } = useHelmet.getState();

    if (situation.target) this._mark(situation.target.id, seconds);

    paintFlight(
      scope,
      combat,
      { acceleration: this._acceleration, isAside },
      situation.target?.towards ?? null,
    );
    paintFight(scope, {
      combat,
      view,
      situation,
      isAside,
      isMarking,
      markShare: isCalm ? 1 : Math.min(this._markedSeconds / MARKS_SECONDS, 1),
      isCalm,
    });
    paintCautions(scope, view, isCalm);
    paintCondition(scope, view, isCalm);
    paintModes(scope);
  }

  protected _mark(id: number | null, seconds: number): void {
    if (id !== this._markedId) {
      this._markedId = id;
      this._markedSeconds = 0;
    }
    this._markedSeconds += seconds;
  }

  protected _reset(): void {
    this._strain.reset();
    this._flicker.reset();
    this._holdSign.reset();
    this._isAside = false;
    this._speed = null;
    this._acceleration = 0;
    this._markedId = null;
    this._markedSeconds = 0;
    resetHelmet();
  }

  /** Takes in where the pilot looks, and what the speed does. */
  protected _follow(scope: Scope, seconds: number): void {
    const { own, shown } = this._combat;
    const { attitude } = own;
    const speed = own.velocity.distanceTo(shown.own.wind);
    const away = scope.radiansFromSight(
      nose.set(0, 0, -1).applyQuaternion(attitude),
    );

    this._isAside = away > (this._isAside ? AHEAD_RADIANS : ASIDE_RADIANS);
    if (seconds > 0) {
      const now = (speed - (this._speed ?? speed)) / seconds;

      this._acceleration +=
        (now - this._acceleration) * (1 - Math.exp(-seconds / SMOOTHS_SECONDS));
    }
    this._speed = speed;
  }
}
