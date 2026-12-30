import {
  type Airframe,
  type Damage,
  isLost,
  type Part,
  type System,
  systemOf,
  wholenessOf,
} from "./parts";

/**
 * How whole a wing is when it loses its tip, and then a piece of its leading
 * edge: it comes apart bit by bit, and what is left of it goes at 0.
 */
const TIP_GOES_AT = 0.65;
const EDGE_GOES_AT = 0.35;
/** An elevon loses its outer panel first, and steers with the other. */
const OUTER_PANEL_GOES_AT = 0.35;

/** What can come off a jet that flies on. */
type Loss = Readonly<
  ({ part: Part } | { system: System }) & {
    /** How whole that is when the piece goes */
    at: number;
    /** What it hangs from: if that goes, it goes along */
    from?: LoosePieceName;
  }
>;

export type LoosePieceName =
  | "leftWing"
  | "rightWing"
  | "leftTip"
  | "rightTip"
  | "leftEdge"
  | "rightEdge"
  | "leftElevon"
  | "rightElevon"
  | "leftInnerElevon"
  | "rightInnerElevon"
  | "leftRudder"
  | "rightRudder"
  | "radome";

const losses: Readonly<Record<LoosePieceName, Loss>> = {
  leftWing: { part: "leftWing", at: 0 },
  rightWing: { part: "rightWing", at: 0 },
  leftTip: { part: "leftWing", at: TIP_GOES_AT, from: "leftWing" },
  rightTip: { part: "rightWing", at: TIP_GOES_AT, from: "rightWing" },
  leftEdge: { part: "leftWing", at: EDGE_GOES_AT, from: "leftWing" },
  rightEdge: { part: "rightWing", at: EDGE_GOES_AT, from: "rightWing" },
  leftElevon: {
    system: "leftElevon",
    at: OUTER_PANEL_GOES_AT,
    from: "leftWing",
  },
  rightElevon: {
    system: "rightElevon",
    at: OUTER_PANEL_GOES_AT,
    from: "rightWing",
  },
  leftInnerElevon: { system: "leftElevon", at: 0 },
  rightInnerElevon: { system: "rightElevon", at: 0 },
  leftRudder: { system: "rudders", at: 0, from: "leftTip" },
  rightRudder: { system: "rudders", at: 0, from: "rightTip" },
  radome: { part: "nose", at: 0 },
};

/** Each after what it hangs from. */
export const LOOSE_PIECES = Object.keys(losses) as readonly LoosePieceName[];

/** What a jet has suffered. */
export type Suffered = Readonly<{ airframe: Airframe; damage: Damage }>;

/** What a piece hangs from, if not from the body. */
export const holderOf = (name: LoosePieceName): LoosePieceName | undefined =>
  losses[name].from;

/**
 * Whether a jet flies without a piece.
 * @hot
 */
export const isPieceGone = (
  name: LoosePieceName,
  suffered: Suffered,
): boolean => {
  const loss = losses[name];

  if (loss.from && isPieceGone(loss.from, suffered)) return true;
  if ("system" in loss) {
    return systemOf(suffered.damage, loss.system) <= loss.at;
  }
  if (loss.at === 0) return isLost(suffered.airframe, loss.part);

  return wholenessOf(suffered.airframe, loss.part) <= loss.at;
};
