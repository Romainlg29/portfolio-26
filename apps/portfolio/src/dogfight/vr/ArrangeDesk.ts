import { Group, type Mesh, Quaternion, type Raycaster, Vector3 } from "three";
import { ITEMS, LOOSE_PAGES } from "@/deck/arrangement";
import { pulse } from "@/headset/gamepad";
import { GlassBar } from "@/headset/GlassBar";
import type { GlassGroup } from "@/headset/glassKeys";
import { type Item, meetObject, type Met, type Panel } from "@/headset/panel";
import type { HandSide } from "@/headset/SeatGrips";
import { SUBJECT_NAMES } from "../hud/arrange/arrangeKeys";
import type { Arranger } from "../hud/arrange/Arranger";
import { toolsOf, wholeTools } from "../hud/arrange/arrangeTools";
import { canTakeOut } from "../hud/arrange/changeDisplay";
import {
  choose,
  isItem,
  pageOfSubject,
  pageSubject,
  type Subject,
  useArranging,
} from "../hud/arrange/useArranging";
import {
  type ArrangingHand,
  GRAB_PULSE,
  type Held,
  type HungVisor,
  Takes,
} from "./loose/Takes";
import { UNIT_METERS } from "./loose/hang";
import type { HungItems } from "./loose/HungItems";
import type { LoosePages } from "./loose/LoosePages";
import { BAR_ROOM, ThingFrame } from "./loose/ThingFrame";
import { meetWideScreen } from "./loose/things";
import { STILL_METERS } from "./VrVisor";

const UPRIGHT = new Quaternion();
/** Under the wide screen, whose pages are taken out by hand, leaning to the eyes. */
const PLACE = { x: 0, y: -0.68, z: -0.86 } as const;
/** Its tools are so far under a thing, a metre off. */
const UNDER = 0.02;
const LONGEST_SECONDS = 0.1;

/** In millimetres, a metre away. */
const DESK_WIDTH = 860;
const TOOLS_WIDTH = 640;
/** Only while something is held, as there is no key for it. */
const HOW_HELD: readonly GlassGroup[] = [
  [{ label: "Thumbstick: nearer, farther, larger, smaller" }],
];

type ArrangingHands = Readonly<Record<HandSide, ArrangingHand>>;

/** What a hand can take: one thing for as long as the hand is on it. */
type Handle = Item & {
  subject: Subject | null;
  grab: (hand: ArrangingHand) => Held | null;
};

type Grab = {
  handle: Handle;
  held: Held;
  hand: ArrangingHand;
  by: "trigger" | "grip";
};

type ArrangeDeskOptions = {
  arranger: Arranger;
  visor: HungVisor;
  hung: Pick<HungItems, "partOf">;
  pages: Pick<LoosePages, "partOf">;
};

const SUBJECTS = Object.keys(SUBJECT_NAMES) as Subject[];
const SIDES: readonly HandSide[] = ["left", "right"];
const NOBODY: Readonly<Record<HandSide, Grab | null>> = {
  left: null,
  right: null,
};

/**
 * Where the display is laid out in a headset, as its own windows are: a hand
 * points at a thing, holds it, and moves it. What is chosen has corners to make it
 * larger by, and its keys under it. All of it hangs still meanwhile.
 */
export class ArrangeDesk extends Group implements Panel {
  protected readonly _arranger: Arranger;
  protected readonly _takes: Takes;
  protected readonly _hung: Pick<HungItems, "partOf">;
  protected readonly _pages: Pick<LoosePages, "partOf">;
  /** Always there, for all of the display */
  protected readonly _desk = new GlassBar(DESK_WIDTH, 0);
  /** Under what is chosen */
  protected readonly _tools = new GlassBar(TOOLS_WIDTH, 0);
  protected readonly _frame = new ThingFrame();
  protected readonly _handles = new Map<string, Handle>();
  protected readonly _grabs: Record<HandSide, Grab | null> = { ...NOBODY };
  protected readonly _wasSqueezed = { left: false, right: false };
  /** The hands as they were last seen, by their rays */
  protected _hands: ArrangingHands | null = null;
  protected readonly _point = new Vector3();
  /** Nothing: a switch behind it is not thrown by mistake */
  protected readonly _nothing: Handle = this._create("nothing", null, () => {
    choose("all");

    return null;
  });

  constructor({ arranger, visor, hung, pages }: ArrangeDeskOptions) {
    super();
    this._arranger = arranger;
    this._hung = hung;
    this._pages = pages;
    this._takes = new Takes({
      desk: this,
      arranger,
      visor,
      partOf: (subject) => this._partOf(subject),
    });
    this._desk.position.set(PLACE.x, PLACE.y, PLACE.z);
    this._desk.lookAt(0, 0, 0);
    this.add(this._desk, this._tools, this._frame);
  }

  meet(raycaster: Raycaster): Met | null {
    if (!this._isOn) return null;

    const grab = this._grabOf(raycaster);

    if (grab) {
      return { item: grab.handle, distance: this._takes.reachTo(grab.hand) };
    }

    return (
      this._tools.meet(raycaster) ??
      this._desk.meet(raycaster) ??
      this._meetCorner(raycaster) ??
      this._meetBar(raycaster) ??
      this._meetLoose(raycaster) ??
      this._meetFlat(raycaster)
    );
  }

  light(items: readonly (Item | null)[]): void {
    const { subject } = useArranging.getState();
    this._arranger.pointed = items.map((item) =>
      item && "subject" in item ? (item as Handle).subject : null,
    );

    const isHeld = SIDES.some((side) => this._grabs[side] !== null);

    this._desk.say(this._isOn ? (isHeld ? HOW_HELD : wholeTools()) : []);
    this._tools.say(this._isOn && !isHeld ? toolsOf(subject) : []);
    this._desk.light(items);
    this._tools.light(items);
    this._frameChosen(subject);
  }

  /** Has what the hands hold go with them. */
  steer(hands: ArrangingHands, seconds: number): void {
    const passed = Math.min(seconds, LONGEST_SECONDS);

    this._hands = hands;
    if (!this._isOn) this._dropAll();
    for (const side of SIDES) {
      const hand = hands[side];
      const wasSqueezed = this._wasSqueezed[side];

      this._wasSqueezed[side] = hand.isSqueezed;
      if (!this._isOn) continue;
      if (hand.isSqueezed && !wasSqueezed) this._close(side, hand);
      if (!hand.isSqueezed && this._grabs[side]?.by === "grip") {
        this._drop(side);
      }

      // One that is out of sight for a moment keeps what it has where it is
      if (hand.isTracked) this._grabs[side]?.held.go(hand, passed);
    }
  }

  override dispose(): void {
    this._dropAll();
    this._desk.dispose();
    this._tools.dispose();
    this._frame.dispose();
  }

  protected get _isOn(): boolean {
    return useArranging.getState().isOn;
  }

  // What a hand is on

  /** One for each thing, so that a hand knows that it still is on the same. */
  protected _create(
    id: string,
    name: string | null,
    grab: Handle["grab"],
  ): Handle {
    const known = this._handles.get(id);

    if (known) return known;

    const handle: Handle = {
      // What is chosen has its name on it, and a plate would cover it
      get name() {
        const { subject } = useArranging.getState();

        return name === SUBJECT_NAMES[subject] ? null : name;
      },
      subject:
        SUBJECTS.find((subject) => SUBJECT_NAMES[subject] === name) ?? null,
      grab,
      press: () => {},
      take: (raycaster) => {
        const side = SIDES.find(
          (one) => this._hands?.[one].raycaster === raycaster,
        );

        if (side) this._grab(side, handle, "trigger");
      },
      letGo: () => {
        for (const side of SIDES) {
          const grab = this._grabs[side];

          if (grab?.by === "trigger" && grab.handle === handle) {
            this._drop(side);
          }
        }
      },
    };

    this._handles.set(id, handle);

    return handle;
  }

  protected _meetCorner(raycaster: Raycaster): Met | null {
    const distance = this._frame.meet(raycaster);

    return distance === null
      ? null
      : {
          distance,
          item: this._create("corner", null, (hand) =>
            this._takes.corner(hand),
          ),
        };
  }

  /** What is chosen is taken by the bar under it as well. */
  protected _meetBar(raycaster: Raycaster): Met | null {
    const distance = this._frame.meetBar(raycaster);

    return distance === null
      ? null
      : { distance, item: this._looseOf(useArranging.getState().subject) };
  }

  protected _looseOf(subject: Subject): Handle {
    return this._create(subject, SUBJECT_NAMES[subject], (hand) =>
      this._takes.loose(subject, hand),
    );
  }

  /** What hangs by itself, the nearest first. */
  protected _meetLoose(raycaster: Raycaster): Met | null {
    let first: Met | null = null;

    for (const subject of [
      ...ITEMS,
      ...LOOSE_PAGES.map((page) => pageSubject(page)),
    ]) {
      const part = this._partOf(subject);
      const hit = part && meetObject(raycaster, part);

      if (!hit || (first && first.distance <= hit.distance)) continue;

      first = {
        distance: hit.distance,
        item: this._looseOf(subject),
      };
    }

    return first;
  }

  /** What is on the display itself, or on the wide screen behind it. */
  protected _meetFlat(raycaster: Raycaster): Met | null {
    const point = this._takes.pointOf(raycaster);
    const at = point && this._arranger.at(point);
    const onDisplay = (): Met => ({
      distance: STILL_METERS,
      item:
        at === null
          ? this._nothing
          : this._create(`flat-${at}`, SUBJECT_NAMES[at], (hand) =>
              this._takes.flat(hand),
            ),
    });

    if (at !== null && at !== "circle") return onDisplay();

    const hit = meetWideScreen(raycaster);

    if (!hit) return onDisplay();

    const { page, distance } = hit;

    // The tabs answer as ever, for another page to be shown
    if (page === null) return null;

    return {
      distance,
      item: canTakeOut(page)
        ? this._create(
            `out-${page}`,
            `Take out: ${SUBJECT_NAMES[pageSubject(page)]}`,
            (hand) => this._takes.out(page, hand),
          )
        : this._create("full", "Put a page away first", () => null),
    };
  }

  // What a hand takes

  protected _close(side: HandSide, hand: ArrangingHand): void {
    const { item } = hand;

    if (item && "grab" in item) this._grab(side, item as Handle, "grip");
  }

  protected _grab(side: HandSide, handle: Handle, by: Grab["by"]): void {
    const hand = this._hands![side];

    if (this._grabs[side]) return;

    // The other hand gives it over
    for (const other of SIDES) {
      if (this._grabs[other]?.handle === handle) this._drop(other);
    }

    const held = handle.grab(hand);

    if (!held) return;

    this._grabs[side] = { handle, held, hand, by };
    pulse(hand.source, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);
  }

  protected _drop(side: HandSide): void {
    const grab = this._grabs[side];

    this._grabs[side] = null;
    grab?.held.drop();
  }

  protected _dropAll(): void {
    for (const side of SIDES) this._drop(side);
  }

  // Where things are

  protected _partOf(subject: Subject): Mesh | null {
    const page = pageOfSubject(subject);

    if (page) return this._pages.partOf(page);

    return isItem(subject) ? this._hung.partOf(subject) : null;
  }

  protected _grabOf(raycaster: Raycaster): Grab | null {
    for (const side of SIDES) {
      const grab = this._grabs[side];

      if (grab?.hand.raycaster === raycaster) return grab;
    }

    return null;
  }

  protected _frameChosen(subject: Subject): void {
    const part = this._isOn ? this._partOf(subject) : null;

    if (part) {
      const { height } = (
        part.geometry as Mesh["geometry"] & {
          parameters: { height: number };
        }
      ).parameters;

      this._frame.surround(part);
      this._hangTools(
        part.position,
        part.quaternion,
        (height / 2) * part.scale.y +
          (BAR_ROOM * UNIT_METERS + UNDER) * part.position.length(),
      );

      return;
    }

    this._frame.visible = false;
    this._toolsUnderFlat(subject);
  }

  /** Hangs them under something, as large to the eyes as they are elsewhere. */
  protected _hangTools(place: Vector3, turn: Quaternion, meters: number): void {
    const { _tools: tools } = this;

    tools.scale.setScalar(place.length());
    tools.quaternion.copy(turn);
    tools.position.set(0, -meters, 0).applyQuaternion(turn).add(place);
  }

  /** The same for what is on the display itself. */
  protected _toolsUnderFlat(subject: Subject): void {
    const box = this._arranger.boxOf(subject);

    if (!box) return;

    const { side, meters } = this._takes.size;

    this._point.set(
      ((box.left + box.right) / 2 / side - 0.5) * meters,
      (0.5 - box.bottom / side) * meters,
      -STILL_METERS,
    );
    this._hangTools(this._point, UPRIGHT, UNDER * STILL_METERS);
  }
}
