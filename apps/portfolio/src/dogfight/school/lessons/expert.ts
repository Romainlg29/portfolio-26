import {
  count,
  hasPassed,
  hitsOf,
  holdFor,
  isFoeAhead,
  isFoeBehind,
  isOffPath,
  once,
  reverse,
  rollBy,
  untilWon,
} from "../judges";
import {
  ARMED,
  CLEAN,
  HEAT,
  readHeight,
  readRange,
  readThreat,
  type FlownLesson,
} from "../flownLesson";

export const expert = {
  scissors: {
    setting: { type: "playground", drill: "chaser" },
    loadout: CLEAN,
    reading: readHeight,
    goals: [
      {
        title: "Flat scissors",
        parSeconds: 26,
        moves: [
          {
            cue: "TURN, AND TURN BACK",
            how: "{slower}, but stay over 250 knots. Pull left, then right, then left",
            judge: reverse(3, 2.5),
          },
        ],
      },
      {
        title: "It flies past",
        parSeconds: 25,
        moves: [
          {
            cue: "LET IT OVERSHOOT",
            how: "Slower than it is: {slower}. It cannot stay behind you",
            judge: holdFor(0.5, isFoeAhead(2500)),
          },
        ],
      },
      {
        title: "Rolling scissors",
        parSeconds: 24,
        moves: [
          {
            cue: "ROLL ROUND ITS WAY",
            how: "Pull and roll at once, twice round: {roll} with {pull}",
            judge: rollBy(720, ({ loadFactor }) => loadFactor > 1.4),
          },
        ],
      },
      {
        title: "Take the shot",
        parSeconds: 50,
        moves: [
          {
            cue: "NOSE ON THE RING, FIRE",
            how: "Now you are the one behind: {gun}",
            judge: count(3, hitsOf),
          },
        ],
      },
    ],
  },
  "over-the-shoulder": {
    setting: { type: "playground", drill: "rival" },
    loadout: HEAT,
    reading: readRange,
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
        title: "Look back",
        parSeconds: 12,
        moves: [
          {
            cue: "LOCK IT BEHIND YOU",
            how: "Turn towards it until you can see it past the seat. {look}, then {lock}",
            judge: once(
              (moment) =>
                moment.lock >= 1 &&
                moment.weapon === "aam_short_range" &&
                isFoeBehind(moment),
            ),
          },
        ],
      },
      {
        title: "Over the shoulder",
        parSeconds: 8,
        moves: [
          {
            cue: "LAUNCH",
            how: "{missile}. It turns round by itself",
            judge: count(1, ({ tally }) => tally.launched),
          },
        ],
      },
      {
        title: "Splash one",
        parSeconds: 30,
        moves: [
          {
            cue: "LEAD IT IN",
            how: "Keep your distance. Launch again if it misses: {missile}",
            judge: count(1, ({ tally }) => tally.downed),
          },
        ],
      },
    ],
  },
  notch: {
    setting: { type: "playground", drill: "radar" },
    loadout: CLEAN,
    reading: readThreat,
    goals: [
      {
        title: "The notch",
        parSeconds: 50,
        moves: [
          {
            cue: "PUT IT ON YOUR WING",
            how: "Turn until it is square to your left or right, and hold that",
            judge: holdFor(6, isOffPath(70, 110)),
          },
        ],
      },
      {
        title: "Chaff",
        parSeconds: 40,
        moves: [
          {
            cue: "WAIT FOR THE LAUNCH",
            how: "Stay beside its beam, and listen",
            judge: once(({ coming }) => coming > 0),
          },
          {
            cue: "CHAFF",
            how: "{chaff}, three times, and stay in the notch",
            judge: count(3, ({ tally }) => tally.chaff),
          },
        ],
      },
      {
        title: "Make it miss",
        parSeconds: 50,
        moves: [
          {
            cue: "HOLD THE NOTCH",
            how: "Square to the missile now. Within two miles, {chaff} again and again",
            judge: count(1, ({ tally }) => tally.evaded),
          },
        ],
      },
    ],
  },
  "long-shot": {
    setting: { type: "playground", drill: "far" },
    loadout: ARMED,
    reading: readRange,
    goals: [
      {
        title: "Radar missile",
        parSeconds: 25,
        moves: [
          {
            cue: "LOCK IT",
            how: "Keep the nose near it. {weapon}, if the display does not say RADAR",
            judge: once(
              ({ lock, weapon }) => lock >= 1 && weapon === "aam_long_range",
            ),
          },
        ],
      },
      {
        title: "Fire",
        parSeconds: 8,
        moves: [
          {
            cue: "LAUNCH",
            how: "{missile}. High and fast sends it farther",
            judge: count(1, ({ tally }) => tally.launched),
          },
        ],
      },
      {
        title: "Crank",
        parSeconds: 20,
        moves: [
          {
            cue: "CRANK",
            how: "Turn away until it is at the edge of your radar, and hold that",
            judge: holdFor(6, isOffPath(25, 62)),
          },
        ],
      },
      {
        title: "Splash one",
        parSeconds: 40,
        moves: [
          {
            cue: "KEEP IT IN YOUR RADAR",
            how: "Your radar leads the missile. Launch again if it misses: {missile}",
            judge: count(1, ({ tally }) => tally.downed),
          },
        ],
      },
    ],
  },
  "third-checkride": {
    setting: { type: "train", skill: "ace" },
    loadout: ARMED,
    goals: [
      {
        title: "Checkride",
        parSeconds: 180,
        moves: [
          {
            cue: "BRING IT DOWN",
            how: "It knows all that you know. Be faster",
            judge: untilWon,
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, FlownLesson>>;
