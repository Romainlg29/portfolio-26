import type { PerspectiveCamera } from "three";
import { isCalm as askIsCalm } from "@/scene/isCalm";
import type { Combat } from "../combat/Combat";
import { systemOf } from "../combat/parts";
import { useDogfight } from "../combat/useDogfight";
import { Flicker } from "./Flicker";
import { HoldSign } from "./HoldSign";
import { paintFight } from "./paintFight";
import { paintFlight } from "./paintFlight";
import { Scope, type Visor } from "./Scope";
import { Strain } from "./Strain";

/** Thin lines are as sharp at this, and a phone has three times as many. */
const MOST_PIXEL_RATIO = 2;

/**
 * What the pilot reads on the visor, drawn over the picture. The horizon and
 * the boxes are where they are in the world, so they go with the camera.
 */
export class HeadUpDisplay {
  protected readonly _combat: Combat;
  protected readonly _isCalm: boolean;
  protected readonly _strain = new Strain();
  protected readonly _flicker = new Flicker();
  protected readonly _holdSign = new HoldSign();
  protected _scope: Scope | null = null;
  protected _worn: Scope | null = null;

  /** @param isCalm Whether the visitor asked for less movement */
  constructor(combat: Combat, isCalm = askIsCalm()) {
    this._combat = combat;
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

  /** What the load takes of the sight, from -1, all red, to 1, all dark. */
  get loss(): number {
    return this._strain.loss;
  }

  /** Draws on a visor in the scene in place of the page's canvas, or no more. */
  wear(visor: Visor | null): void {
    this._worn = visor ? new Scope(visor.context, visor) : null;
  }

  draw(camera: PerspectiveCamera, seconds: number): void {
    const { _combat: combat, _strain: strain } = this;
    const scope = this._worn ?? this._scope;
    const { stage } = useDogfight.getState();

    if (!scope) return;

    scope.begin(camera, Math.min(devicePixelRatio, MOST_PIXEL_RATIO));
    if (stage !== "fight" || !combat.view) {
      strain.reset();
      this._flicker.reset();
      this._holdSign.reset();

      return;
    }

    strain.advance(combat.own.loadFactor, seconds);
    // Before a head it is round, and wider than the visor
    if (!this._worn) strain.paint(scope);
    this._flicker.advance(seconds);
    if (!this._isCalm) {
      scope.context.globalAlpha = this._flicker.strengthOf(
        systemOf(combat.view.you.damage, "avionics"),
      );
    }
    paintFlight(scope, combat);
    paintFight(scope, combat, this._isCalm);
    this._holdSign.advance(combat.view, seconds);
    this._holdSign.paint(scope, combat.view);
    scope.context.globalAlpha = 1;
  }
}
