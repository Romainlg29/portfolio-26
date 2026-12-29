import {
  Matrix4,
  type Mesh,
  type Object3D,
  type Quaternion,
  Ray,
  type Raycaster,
  Vector3,
} from "three";
import type { Item as Shown, LoosePage } from "@/deck/arrangement";
import { pulse, thumbOf } from "@/headset/gamepad";
import type { Item } from "@/headset/panel";
import type { Arranger } from "../../hud/arrange/Arranger";
import { changeItem, changePage } from "../../hud/arrange/changeDisplay";
import {
  hangSubject,
  hungOf,
  resizeSubject,
  sizeOf,
} from "../../hud/arrange/changeSubject";
import {
  choose,
  isItem,
  pageOfSubject,
  pageSubject,
  type Subject,
  useArranging,
} from "../../hud/arrange/useArranging";
import type { Visor } from "../../hud/Scope";
import { FAR_METERS, STILL_METERS } from "../VrVisor";
import {
  Carry,
  createHolding,
  type Holding,
  holdingIn,
  pushedBy,
  reachOf,
  stretchOf,
} from "./Carry";
import {
  liftedFrom,
  meetWideScreen,
  pointOnDisplay,
  reachOver,
} from "./things";

/** An item goes along the display until it is drawn this much nearer, or farther. */
const LIFTS = 1.4;
/** How much larger a thumb makes something in a second, pushed all the way. */
const GROWS = 0.8;
/** Let go of so near to the wide screen, a page is back in it. */
const BACK_METERS = 0.14;
/** A page comes out so far towards the eyes. */
const OUT_SHARE = 0.92;
export const GRAB_PULSE = { strength: 0.5, milliseconds: 25 } as const;

/** Of a hand, what it lays things out by. */
export type ArrangingHand = {
  source: XRInputSource | null;
  isTracked: boolean;
  isSqueezed: boolean;
  raycaster: Raycaster;
  /** How it is turned, in the world */
  turn: Quaternion;
  item: Item | null;
};
/** What a hand has. It goes with the hand once a frame. */
export type Held = {
  go: (hand: ArrangingHand, seconds: number) => void;
  drop: () => void;
};

/** The display as it hangs before the eyes. */
export type HungVisor = {
  readonly face: Pick<Visor, "side">;
  readonly sideMeters: number;
};

type TakesOptions = {
  /** All of it hangs in this, which is in the cockpit */
  desk: Object3D;
  arranger: Arranger;
  visor: HungVisor;
  /** What a ray can meet of something that hangs by itself */
  partOf: (subject: Subject) => Mesh | null;
};

/** What a hand does with a thing that it takes, from then until it lets go. */
export class Takes {
  protected readonly _desk: Object3D;
  protected readonly _arranger: Arranger;
  protected readonly _visor: HungVisor;
  protected readonly _partOf: (subject: Subject) => Mesh | null;
  protected readonly _ray = new Ray();
  protected readonly _inverse = new Matrix4();
  protected readonly _holding: Holding = createHolding();
  protected readonly _point = new Vector3();

  constructor({ desk, arranger, visor, partOf }: TakesOptions) {
    this._desk = desk;
    this._arranger = arranger;
    this._visor = visor;
    this._partOf = partOf;
  }

  /** Something that hangs already: it goes wherever the hand has it. */
  loose(subject: Subject, hand: ArrangingHand): Held | null {
    const hung = hungOf(subject);

    if (!hung) return null;

    choose(subject);

    const carry = new Carry();

    carry.take(this._read(hand), hung);

    return {
      go: (now, seconds) => {
        const { source } = now;
        const push = thumbOf(source, "down");

        hangSubject(subject, carry.move(this._read(now), push, seconds));
        this._grow(subject, thumbOf(source, "across") * seconds);
      },
      drop: () => this._keep(subject, hand),
    };
  }

  /** What is on the display goes along it, and comes off it once it is drawn away. */
  flat(hand: ArrangingHand): Held | null {
    const { _arranger: arranger } = this;
    const point = this.pointOf(hand.raycaster);

    // The display has one thing dragged at a time
    if (!point || arranger.isHolding) return null;

    arranger.take(point);

    const { held: item } = arranger;
    const reach = reachOf(this._read(hand));
    let pushed = 1;
    let loose: Held | null = null;

    return {
      go: (now, seconds) => {
        if (loose) {
          loose.go(now, seconds);

          return;
        }

        const push = thumbOf(now.source, "down");
        const at = this.pointOf(now.raycaster);

        pushed *= pushedBy(push, seconds);
        if (at) arranger.move(at);
        if (!item || !isItem(item)) return;

        this._grow(item, thumbOf(now.source, "across") * seconds);

        const far = stretchOf(this._read(now), reach) * pushed;

        if (far < LIFTS && far > 1 / LIFTS) return;

        loose = this._lift(item, now, { reach, pushed });
      },
      drop: () => {
        if (loose) loose.drop();
        else arranger.letGo();
      },
    };
  }

  protected _lift(
    item: Shown,
    hand: ArrangingHand,
    from: { reach: number; pushed: number },
  ): Held {
    const { _arranger: arranger } = this;
    const hung = liftedFrom(item, arranger.scope!, this.size);
    const carry = new Carry();

    arranger.letGo();
    // Back on the display it is where it was made for
    changeItem(item, { hung, right: 0, down: 0 }, false);
    carry.take(this._read(hand), hung, from);
    pulse(hand.source, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);

    return {
      go: (now, seconds) => {
        const push = thumbOf(now.source, "down");

        hangSubject(item, carry.move(this._read(now), push, seconds));
        this._grow(item, thumbOf(now.source, "across") * seconds);
      },
      drop: () => this._keep(item, hand),
    };
  }

  /** A page of the wide screen comes out of it, where the hand points. */
  out(page: LoosePage, hand: ArrangingHand): Held | null {
    const hit = meetWideScreen(hand.raycaster);

    if (!hit) return null;

    const { x, y, z } = this._desk
      .worldToLocal(this._point.copy(hit.point))
      .multiplyScalar(OUT_SHARE);
    const subject = pageSubject(page);

    changePage(
      page,
      {
        size: sizeOf(subject),
        hung: { x, y, z, turn: [0, 0, 0, 1], isFixed: true },
      },
      false,
    );

    return this.loose(subject, hand);
  }

  /** The farther a corner is from the middle, the larger the thing. */
  corner(hand: ArrangingHand): Held | null {
    const { subject } = useArranging.getState();
    const part = this._partOf(subject);
    const from = part && reachOver(hand.raycaster, part);

    if (!part || from === null || from === 0) return null;

    const size = sizeOf(subject);

    return {
      go: ({ raycaster }) => {
        const now = reachOver(raycaster, part);

        if (now !== null) resizeSubject(subject, (size * now) / from);
      },
      drop: () => resizeSubject(subject, sizeOf(subject), true),
    };
  }

  /** Has it stay where it was let go of. A page by the wide screen is back in that. */
  protected _keep(subject: Subject, { raycaster }: ArrangingHand): void {
    const page = pageOfSubject(subject);
    const hung = hungOf(subject);

    if (!hung) return;

    const screen = page && meetWideScreen(raycaster);

    if (
      page &&
      screen &&
      this._desk.worldToLocal(this._point.copy(screen.point)).distanceTo(hung) <
        BACK_METERS
    ) {
      changePage(page, null);
      choose("all");
    } else hangSubject(subject, hung, true);
  }

  protected _read({ raycaster, turn }: ArrangingHand): Holding {
    return holdingIn(
      this._desk.matrixWorld,
      { raycaster, turn },
      this._holding,
    );
  }

  pointOf({ ray }: Raycaster): { x: number; y: number } | null {
    this._ray
      .copy(ray)
      .applyMatrix4(this._inverse.copy(this._desk.matrixWorld).invert());

    return pointOnDisplay(this._ray, this.size);
  }

  /** How long the ray of a hand is that holds something. */
  reachTo(hand: ArrangingHand): number {
    const { subject } = useArranging.getState();
    const hung = hungOf(subject);

    if (!hung) return STILL_METERS;

    return this._read(hand).place.distanceTo(hung);
  }

  get size(): { side: number; meters: number } {
    const { face, sideMeters } = this._visor;

    // As the display hangs while it is still
    return {
      side: face.side,
      meters: (sideMeters * STILL_METERS) / FAR_METERS,
    };
  }

  /** @param share Of all that a thumb does in a second */
  protected _grow(subject: Subject, share: number): void {
    if (share !== 0) {
      resizeSubject(subject, sizeOf(subject) + share * GROWS);
    }
  }
}
