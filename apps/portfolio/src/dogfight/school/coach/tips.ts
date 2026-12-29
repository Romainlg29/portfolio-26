import { MathUtils } from "three";
import type { Moment } from "../Moment";
import type { InstructorLine } from "../../voices/lines";
import type { Duel } from "./Duel";

/** What a coach says of a moment, in the words of the lessons. */
export type Tip = {
  id: string;
  /** Its recording */
  line: InstructorLine;
  cue: string;
  /** Names a control as `{pull}`, as the lessons do */
  how: string;
  /** Whether it is told at once, over another one */
  isUrgent?: boolean;
  isTime: (moment: Moment, duel: Duel) => boolean;
};

const { degToRad: toRadians } = MathUtils;

/** A jet turns if it comes round by so much in a second. */
const TURNS = toRadians(4);
/** Slower than this it hardly turns. The lessons say 250 knots. */
const SLOW = 130;
/** There is room to dive under the other one, and to come up again. */
const DIVE_METERS = 1500;

const isTurning = (rate: number): boolean => Math.abs(rate) > TURNS;

/** The other one turns ahead, and this jet is after it. */
const isChase = ({ hasFoe }: Moment, duel: Duel): boolean =>
  hasFoe &&
  duel.offTailRadians < toRadians(80) &&
  duel.offNoseRadians < toRadians(75) &&
  isTurning(duel.foe.rate);

/** The other one is behind, with its nose on this jet. */
const isHunted = ({ hasFoe }: Moment, duel: Duel): boolean =>
  hasFoe &&
  duel.offNoseRadians > toRadians(100) &&
  duel.foeAimRadians < toRadians(35);

/** The gravest first: of two that fit, the first one is told. */
export const TIPS: readonly Tip[] = [
  {
    id: "missile",
    line: "C01",
    cue: "TURN ACROSS ITS WAY",
    how: "Pull hard, a missile comes. Flares: {flares}. Chaff: {chaff}",
    isUrgent: true,
    isTime: ({ coming, missileMeters }) => coming > 0 && missileMeters < 5000,
  },
  {
    id: "overshoot",
    line: "C02",
    cue: "MAKE IT FLY PAST: SCISSORS",
    how: "It comes in too fast. {slower}, and turn, and turn back",
    isUrgent: true,
    isTime: (moment, duel) =>
      isHunted(moment, duel) && duel.meters < 900 && duel.closing > 25,
  },
  {
    id: "break",
    line: "C03",
    cue: "BREAK TURN",
    how: "It is on your tail. Roll on edge, then all the way: {pull}",
    isUrgent: true,
    isTime: (moment, duel) =>
      isHunted(moment, duel) && duel.meters < 2500 && moment.loadFactor < 5,
  },
  {
    id: "slow",
    line: "C04",
    cue: "YOU ARE SLOW",
    how: "Nose down, and {faster}. A slow jet cannot turn",
    isTime: ({ speed, metersOverGround }) =>
      speed < SLOW && metersOverGround > 400,
  },
  {
    id: "tired",
    line: "C05",
    cue: "EASE OFF",
    how: "The load tires you. Let go of the stick for a breath",
    isTime: ({ stamina, loadFactor }) => stamina < 0.3 && loadFactor > 4,
  },
  {
    id: "gun",
    line: "C06",
    cue: "GUN RANGE",
    how: "Aim where it will be, and {gun}",
    isTime: ({ hasFoe }, duel) =>
      hasFoe &&
      duel.meters < 900 &&
      duel.offNoseRadians < toRadians(12) &&
      duel.offTailRadians < toRadians(70),
  },
  {
    id: "high-yo-yo",
    line: "C07",
    cue: "GOOD MOMENT FOR A HIGH YO-YO",
    how: "Too fast for its turn. Pull up, roll, and come down behind it",
    isTime: (moment, duel) =>
      isChase(moment, duel) &&
      duel.meters < 2800 &&
      duel.closing > 60 &&
      duel.offTailRadians > toRadians(30),
  },
  {
    id: "low-yo-yo",
    line: "C08",
    cue: "GOOD MOMENT FOR A LOW YO-YO",
    how: "You do not gain on it. Dive inside its turn, then come up behind",
    isTime: (moment, duel) =>
      isChase(moment, duel) &&
      duel.meters > 900 &&
      duel.meters < 4000 &&
      duel.closing < 35 &&
      duel.offTailRadians > toRadians(15) &&
      moment.metersOverGround > DIVE_METERS,
  },
  {
    id: "two-circle",
    line: "C09",
    cue: "TWO CIRCLES: FAST WINS",
    how: "Both turn the same way. Keep your speed and pull: {faster}",
    isTime: ({ hasFoe }, { isMerged, own, foe }) =>
      hasFoe &&
      isMerged &&
      isTurning(own.rate) &&
      isTurning(foe.rate) &&
      own.rate * foe.rate > 0,
  },
  {
    id: "one-circle",
    line: "C10",
    cue: "ONE CIRCLE: TIGHT WINS",
    how: "Go slow, and pull all you have: {slower}",
    isTime: ({ hasFoe, speed }, { isMerged, own, foe }) =>
      hasFoe &&
      isMerged &&
      speed > SLOW * 1.3 &&
      isTurning(own.rate) &&
      isTurning(foe.rate) &&
      own.rate * foe.rate < 0,
  },
];
