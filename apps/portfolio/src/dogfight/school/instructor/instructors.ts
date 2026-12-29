import { Vector3 } from "three";
import type { LessonId } from "@/deck/lessons";
import type { JetAction } from "../../input/PilotInput";
import { bankTo, type Cockpit, type Flier, steerTo } from "./steering";

const ahead = new Vector3();
const UP = new Vector3(0, 1, 0);

export const level: Flier = (cockpit) => {
  const { velocity } = cockpit.combat.own;

  bankTo(cockpit, 0);
  cockpit.demand.pitch -= velocity.y / 150;
};

const flyGates: Flier = (cockpit) => {
  const { combat, run, demand } = cockpit;
  const gate = run.course?.next;

  demand.lever =
    run.id === "canyon" && combat.own.velocity.length() > 230 ? -0.5 : 1;
  if (gate) steerTo(cockpit, ahead.subVectors(gate.place, combat.own.position));
  else level(cockpit);
};

/** Turns level at so many g, to the right or with less than nothing to the left. */
const turnAt = (cockpit: Cockpit, load: number): void => {
  const { own } = cockpit.combat;
  const wanted = Math.abs(load);
  // A little less bank as it sinks, and more as it climbs
  const bank = Math.acos(1 / Math.max(wanted, 1.2)) + own.velocity.y / 250;

  bankTo(cockpit, Math.sign(load) * Math.min(bank, 1.6));
  cockpit.demand.pitch += wanted / 9 + (wanted - own.loadFactor) * 0.1;
};

const turnHard: Flier = (cockpit) => {
  const { cue } = cockpit.run.move ?? { cue: "" };

  cockpit.demand.lever = 1;
  if (cue === "EASE OFF" || cue === "") level(cockpit);
  else if (cue === "ROLL ON EDGE") bankTo(cockpit, Math.acos(1 / 5.6));
  else turnAt(cockpit, cue === "PULL HARDER" ? 8.5 : 5.6);
};

const flyFigures: Flier = (cockpit) => {
  const { demand, run, combat } = cockpit;
  const cue = run.move?.cue ?? "";

  demand.lever = 1;
  if (cue === "ROLL UPRIGHT" || cue === "") level(cockpit);
  else if (cue === "ROLL ON YOUR BACK") bankTo(cockpit, Math.PI);
  else if (cue === "LEVEL OUT" && combat.own.velocity.y > -40) level(cockpit);
  else demand.pitch = 0.75;
};

/** Flies at the other jet and shoots at where it will be. */
const shoot: Flier = (cockpit) => {
  const { combat, demand } = cockpit;
  const { foe, own, view } = combat;

  const { toThreat } = cockpit.moment;

  // One that falls is left to it, rather than followed into the ground
  if (own.position.y < 1500 && combat.toFoe.y < 0) {
    level(cockpit);

    return;
  }
  if (!view?.foe) {
    if (toThreat) steerTo(cockpit, ahead.copy(toThreat).setY(0));
    else level(cockpit);

    return;
  }

  const meters = combat.toFoe.length();
  const drift = foe.velocity.clone().sub(own.velocity);

  ahead.copy(combat.toFoe).addScaledVector(drift, meters / 1050);
  ahead.y += (9.8 * (meters / 1050) ** 2) / 2;
  steerTo(cockpit, ahead, 14);
  // Whoever is tired pulls no harder than they can rest at
  if (own.stamina < 0.3) demand.pitch = Math.min(demand.pitch, 0.5);
  demand.lever = Math.min(
    Math.max((meters - 500) / 400 - own.velocity.length() / 60 + 4, -1),
    1,
  );
  const nose = new Vector3(0, 0, -1).applyQuaternion(own.attitude);
  const off = nose.angleTo(ahead);

  // Too fast it only flies wide
  if (off > 0.6 && own.velocity.length() > 230) demand.lever = -0.5;
  demand.isFiring = meters < 1000 && off < 0.05;
};

/** Presses something, at most twice a second. */
const press = ({ combat }: Cockpit, action: JetAction): void => {
  if ((combat.view?.step ?? 0) % 26 < 2) combat.act(action);
};

/** Flies so far off the way to the other jet, on the side that is nearer. */
const holdOff = (cockpit: Cockpit, degrees: number): void => {
  const to = cockpit.moment.toThreat ?? cockpit.combat.toFoe;
  const { velocity } = cockpit.combat.own;
  const way = to.clone().setY(0).normalize();
  const side = Math.sign(way.clone().cross(velocity).y) || 1;

  way.applyAxisAngle(UP, (side * degrees * Math.PI) / 180);
  way.y = -velocity.y / 400;
  steerTo(cockpit, way, 3);
};

/** Turns one way and then the other, and keeps to about a speed. */
const weave =
  (load: number, speed: number): Flier =>
  (cockpit) => {
    const { combat, demand, run } = cockpit;

    demand.lever = combat.own.velocity.length() > speed ? -1 : 1;
    turnAt(cockpit, run.seconds % 6 < 3 ? load : -load);
  };

const chase: Flier = (cockpit) => steerTo(cockpit, cockpit.combat.toFoe, 6);

/** Flies towards the other jet, but so much higher or lower. */
const chaseBeside =
  (climb: number): Flier =>
  (cockpit) =>
    steerTo(
      cockpit,
      ahead.copy(cockpit.combat.toFoe).setLength(1).setY(climb),
      5,
    );

const dodgeHeat: Flier = (cockpit) => {
  const { combat, demand, moment } = cockpit;

  // No flare shines beside a reheat
  demand.lever = combat.own.velocity.length() > 200 ? -0.5 : 0.6;
  if (moment.missileMeters < 6000) holdOff(cockpit, 90);
  else turnAt(cockpit, 1.2);
  if (moment.missileMeters < 3500) press(cockpit, "releaseDecoy");
};

const dodgeRadar: Flier = (cockpit) => {
  holdOff(cockpit, 90);
  if (cockpit.moment.missileMeters < 3500) press(cockpit, "releaseChaff");
};

const lockBehind: Flier = (cockpit) => {
  const { combat, demand } = cockpit;

  demand.lever = combat.own.velocity.length() > 200 ? -0.5 : 0.6;
  turnAt(cockpit, 5);
  if (!combat.head.isOnFoe) combat.act("lookAtFoe");
  else if (combat.view?.you.lockOn?.by !== "helmet") press(cockpit, "lock");
};

const launch: Flier = (cockpit) => {
  if (cockpit.run.id === "flares") chase(cockpit);
  else level(cockpit);
  press(cockpit, "launch");
};

const waitForLaunch: Flier = (cockpit) => {
  if (cockpit.run.id === "notch") {
    holdOff(cockpit, 90);

    return;
  }

  cockpit.demand.lever = 0;
  level(cockpit);
};

const pullUpright: Flier = ({ demand }) => {
  demand.lever = 0;
  demand.pitch = 1;
};

/** Only the air can bring it back, until it is fast enough. */
const waitForAir: Flier = (cockpit) => {
  if (cockpit.combat.own.velocity.length() > 100) level(cockpit);
};

const goLow: Flier = (cockpit) => {
  const { own } = cockpit.combat;

  cockpit.demand.lever = own.velocity.length() > 230 ? -0.5 : 0.6;
  bankTo(cockpit, 0);
  cockpit.demand.pitch = own.velocity.y > -70 ? -0.35 : 0.2;
};

const turnTight: Flier = (cockpit) => {
  const { own } = cockpit.combat;

  cockpit.demand.lever = own.velocity.length() > 170 ? -1 : 0.6;
  turnAt(cockpit, 6);
};

/** What the instructor does at each cue. */
const ANSWERS: ReadonlyMap<string, Flier> = new Map<string, Flier>([
  ["MEET IT HEAD-ON", (cockpit) => steerTo(cockpit, cockpit.combat.toFoe, 3)],
  ["BREAK", (cockpit) => turnAt(cockpit, 7.5)],
  ["KEEP IT TURNING", (cockpit) => turnAt(cockpit, 7.5)],
  ["TURN LEFT, ACROSS ITS TAIL", (cockpit) => turnAt(cockpit, -6.5)],
  ["HOLD SIX G", chase],
  ["TURN RIGHT, ACROSS ITS NOSE", turnTight],
  ["CATCH THE DRONE", chase],
  ["NOW GET BEHIND IT", chase],
  ["POINT AT IT FIRST", chase],
  ["ROLL, AND COME DOWN BEHIND", chase],
  ["COME UP BEHIND IT", chase],
  ["LOCK IT", chase],
  ["TOO FAST? GO UP", chaseBeside(0.7)],
  ["TOO SLOW? GO DOWN", chaseBeside(-0.5)],
  ["WAIT FOR THE LAUNCH", waitForLaunch],
  ["BREAK, AND FLARES", dodgeHeat],
  ["ONCE MORE", dodgeHeat],
  ["LAUNCH", launch],
  ["LEAD IT IN", launch],
  ["TURN, AND TURN BACK", weave(3.5, 150)],
  ["LET IT OVERSHOOT", weave(3, 140)],
  [
    "ROLL ROUND ITS WAY",
    ({ demand }) =>
      Object.assign(demand, { lever: 0.5, pitch: 0.4, roll: 0.8 }),
  ],
  ["LOCK IT BEHIND YOU", lockBehind],
  ["PUT IT ON YOUR WING", (cockpit) => holdOff(cockpit, 90)],
  [
    "CHAFF",
    (cockpit) => {
      holdOff(cockpit, 90);
      press(cockpit, "releaseChaff");
    },
  ],
  ["HOLD THE NOTCH", dodgeRadar],
  ["CRANK", (cockpit) => holdOff(cockpit, 45)],
  [
    "KEEP IT IN YOUR RADAR",
    (cockpit) => {
      holdOff(cockpit, 45);
      if (cockpit.run.seconds > 25) press(cockpit, "launch");
    },
  ],
  [
    "LIMITER OFF",
    (cockpit) => {
      level(cockpit);
      if (!cockpit.combat.input.controls.isLimiterOff) {
        press(cockpit, "toggleLimiter");
      }
    },
  ],
  ["STAND IT ON ITS TAIL", pullUpright],
  ["ONCE MORE, HARDER", pullUpright],
  ["NOSE DOWN", waitForAir],
  ["SAVE IT", waitForAir],
  ["GET DOWN LOW", goLow],
]);

/** Does what the cue says, for every lesson of the later chapters. */
const obey: Flier = (cockpit) => {
  const { run, demand } = cockpit;

  demand.lever = 1;
  if (run.move === null) level(cockpit);
  else if (run.course) flyGates(cockpit);
  else (ANSWERS.get(run.move.cue) ?? shoot)(cockpit);
};

/**
 * How the instructor flies each lesson that is more than a fight. The fights at the end
 * of the chapters, and the one with the gun alone, are for the visitor to win.
 */
export const instructors: Readonly<Partial<Record<LessonId, Flier>>> = {
  gates: flyGates,
  "hard-turn": turnHard,
  "over-the-top": flyFigures,
  "gun-pass": shoot,
  "break-turn": obey,
  "yo-yos": obey,
  "two-circle": obey,
  "one-circle": obey,
  flares: obey,
  scissors: obey,
  "over-the-shoulder": obey,
  notch: obey,
  "long-shot": obey,
  cobra: obey,
  canyon: obey,
};
