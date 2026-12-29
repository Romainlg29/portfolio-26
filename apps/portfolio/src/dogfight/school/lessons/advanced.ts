import {
  count,
  hasPassed,
  hitsOf,
  holdFor,
  isOnFoe,
  isOverFoe,
  isPulling,
  isShaken,
  once,
  turnBy,
  turnTo,
  untilWon,
} from "../judges";
import {
  ARMED,
  CLEAN,
  HEAT,
  readHeight,
  readLoad,
  readThreat,
  type FlownLesson,
} from "../flownLesson";

export const advanced = {
  "break-turn": {
    setting: { type: "playground", drill: "chaser" },
    loadout: CLEAN,
    reading: readLoad,
    goals: [
      {
        title: "Break",
        parSeconds: 14,
        moves: [
          {
            cue: "BREAK",
            how: "It is on your tail. Roll on edge, then all the way: {pull}",
            judge: turnBy(100, isPulling(6)),
          },
        ],
      },
      {
        title: "Shake it off",
        parSeconds: 16,
        moves: [
          {
            cue: "KEEP IT TURNING",
            how: "Go on pulling. It cannot aim across your turn",
            judge: holdFor(5, isShaken),
          },
        ],
      },
      {
        title: "Turn the tables",
        parSeconds: 60,
        moves: [
          {
            cue: "NOW GET BEHIND IT",
            how: "Ease off when you tire, and pull again: {pull}",
            judge: once(isOnFoe(1800, 15)),
          },
        ],
      },
    ],
  },
  "yo-yos": {
    setting: { type: "playground", drill: "drones" },
    loadout: CLEAN,
    reading: readHeight,
    goals: [
      {
        title: "Close in",
        parSeconds: 32,
        moves: [
          {
            cue: "CATCH THE DRONE",
            how: "Follow the box or its arrow. {faster}",
            judge: once(({ hasFoe, toFoe }) => hasFoe && toFoe.length() < 1500),
          },
        ],
      },
      {
        title: "High yo-yo",
        parSeconds: 40,
        moves: [
          {
            cue: "TOO FAST? GO UP",
            how: "Pull up over its turn, rather than past it: {pull}",
            judge: once(isOverFoe(300, 4000)),
          },
          {
            cue: "ROLL, AND COME DOWN BEHIND",
            how: "{roll} until it is over your head, then {pull}",
            judge: holdFor(1, isOnFoe(2500, 14)),
          },
        ],
      },
      {
        title: "Low yo-yo",
        parSeconds: 45,
        moves: [
          {
            cue: "TOO SLOW? GO DOWN",
            how: "Dive inside its turn. Height becomes speed",
            judge: once(isOverFoe(-300, 4000)),
          },
          {
            cue: "COME UP BEHIND IT",
            how: "{pull}. You cut the corner, and it is ahead of you",
            judge: holdFor(1, isOnFoe(2500, 14)),
          },
        ],
      },
      {
        title: "Take the shot",
        parSeconds: 35,
        moves: [
          {
            cue: "NOSE ON THE RING, FIRE",
            how: "You have time now. Aim where it will be: {gun}",
            judge: count(3, hitsOf),
          },
        ],
      },
    ],
  },
  "two-circle": {
    setting: { type: "playground", drill: "rival" },
    loadout: CLEAN,
    reading: readLoad,
    goals: [
      {
        title: "The merge",
        parSeconds: 24,
        moves: [
          {
            cue: "MEET IT HEAD-ON",
            how: "Fly straight at it. It turns left once you have passed",
            judge: once(hasPassed(1500)),
          },
        ],
      },
      {
        title: "Two circles",
        parSeconds: 24,
        moves: [
          {
            cue: "TURN LEFT, ACROSS ITS TAIL",
            how: "Both turn left, each on a circle of its own. Fast wins: {faster}",
            judge: turnTo("left", 180, isPulling(4)),
          },
        ],
      },
      {
        title: "Gain on it",
        parSeconds: 45,
        moves: [
          {
            cue: "HOLD SIX G",
            how: "You come round sooner than it does. Get your nose on it",
            judge: holdFor(1, isOnFoe(3000, 15)),
          },
        ],
      },
      {
        title: "Take the shot",
        parSeconds: 45,
        moves: [
          {
            cue: "NOSE ON THE RING, FIRE",
            how: "It keeps turning. Lead it, and {gun}",
            judge: count(3, hitsOf),
          },
        ],
      },
    ],
  },
  "one-circle": {
    setting: { type: "playground", drill: "rival" },
    loadout: CLEAN,
    reading: readHeight,
    goals: [
      {
        title: "The merge",
        parSeconds: 24,
        moves: [
          {
            cue: "MEET IT HEAD-ON",
            how: "Fly straight at it. It turns left once you have passed",
            judge: once(hasPassed(1500)),
          },
        ],
      },
      {
        title: "One circle",
        parSeconds: 24,
        moves: [
          {
            cue: "TURN RIGHT, ACROSS ITS NOSE",
            how: "Both are on one circle now. Tight wins, so go slow: {slower}",
            judge: turnTo("right", 150, isPulling(3)),
          },
        ],
      },
      {
        title: "Nose on first",
        parSeconds: 30,
        moves: [
          {
            cue: "POINT AT IT FIRST",
            how: "All you have: {pull}. Whoever turns tighter shoots first",
            judge: once(isOnFoe(3500, 12)),
          },
        ],
      },
      {
        title: "Take the shot",
        parSeconds: 45,
        moves: [
          {
            cue: "NOSE ON THE RING, FIRE",
            how: "Get behind it while it turns, and {gun}",
            judge: count(3, hitsOf),
          },
        ],
      },
    ],
  },
  flares: {
    setting: { type: "playground", drill: "heat" },
    loadout: HEAT,
    reading: readThreat,
    goals: [
      {
        title: "First missile",
        parSeconds: 45,
        moves: [
          {
            cue: "WAIT FOR THE LAUNCH",
            how: "It is behind you. Hold your speed, and listen",
            judge: once(({ coming }) => coming > 0),
          },
          {
            cue: "BREAK, AND FLARES",
            how: "Out of the afterburner: {slower}. Within two miles, {flares} again and again",
            judge: count(1, ({ tally }) => tally.evaded),
          },
        ],
      },
      {
        title: "Second missile",
        parSeconds: 40,
        moves: [
          {
            cue: "ONCE MORE",
            how: "Across its way, and {flares} once it is within two miles",
            judge: count(1, ({ tally }) => tally.evaded),
          },
        ],
      },
      {
        title: "Your turn",
        parSeconds: 60,
        moves: [
          {
            cue: "LOCK IT",
            how: "Turn round to it. The lock takes a moment",
            judge: once(
              ({ lock, weapon }) => lock >= 1 && weapon === "aam_short_range",
            ),
          },
          {
            cue: "LAUNCH",
            how: "{missile}. It finds its own way",
            judge: count(1, hitsOf),
          },
        ],
      },
    ],
  },
  "second-checkride": {
    setting: { type: "train", skill: "veteran" },
    loadout: ARMED,
    goals: [
      {
        title: "Checkride",
        parSeconds: 180,
        moves: [
          {
            cue: "BRING IT DOWN",
            how: "It breaks and dives, and looks over its shoulder. So can you",
            judge: untilWon,
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, FlownLesson>>;
