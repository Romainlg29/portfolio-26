import {
  readHeight,
  readRange,
  readThreat,
  type TaughtLesson,
} from "../flownLesson";

export const expert = {
  scissors: {
    reading: readHeight,
    goals: [
      {
        title: "Flat scissors",
        moves: [
          {
            line: "M46",
            cue: "TURN, AND TURN BACK",
            how: "{slower}, but stay over 250 knots. Pull left, then right, then left",
          },
        ],
      },
      {
        title: "It flies past",
        moves: [
          {
            line: "M47",
            cue: "LET IT OVERSHOOT",
            how: "Slower than it is: {slower}. It cannot stay behind you",
          },
        ],
      },
      {
        title: "Rolling scissors",
        moves: [
          {
            line: "M48",
            cue: "ROLL ROUND ITS WAY",
            how: "Pull and roll at once, twice round: {roll} with {pull}",
          },
        ],
      },
      {
        title: "Take the shot",
        moves: [
          {
            line: "M49",
            cue: "NOSE ON THE RING, FIRE",
            how: "Now you are the one behind: {gun}",
          },
        ],
      },
    ],
  },
  "over-the-shoulder": {
    reading: readRange,
    goals: [
      {
        title: "The merge",
        moves: [
          {
            line: "M33",
            cue: "MEET IT HEAD-ON",
            how: "Fly straight at it. It turns left once you have passed",
          },
        ],
      },
      {
        title: "Look back",
        moves: [
          {
            line: "M50",
            cue: "LOCK IT BEHIND YOU",
            how: "Turn towards it until you can see it past the seat. {look}, then {lock}",
          },
        ],
      },
      {
        title: "Over the shoulder",
        moves: [
          {
            line: "M51",
            cue: "LAUNCH",
            how: "{missile}. It turns round by itself",
          },
        ],
      },
      {
        title: "Splash one",
        moves: [
          {
            line: "M52",
            cue: "LEAD IT IN",
            how: "Keep your distance. Launch again if it misses: {missile}",
          },
        ],
      },
    ],
  },
  notch: {
    reading: readThreat,
    goals: [
      {
        title: "The notch",
        moves: [
          {
            line: "M53",
            cue: "PUT IT ON YOUR WING",
            how: "Turn until it is square to your left or right, and hold that",
          },
        ],
      },
      {
        title: "Chaff",
        moves: [
          {
            line: "M54",
            cue: "WAIT FOR THE LAUNCH",
            how: "Stay beside its beam, and listen",
          },
          {
            line: "M55",
            cue: "CHAFF",
            how: "{chaff}, three times, and stay in the notch",
          },
        ],
      },
      {
        title: "Make it miss",
        moves: [
          {
            line: "M56",
            cue: "HOLD THE NOTCH",
            how: "Square to the missile now. Within two miles, {chaff} again and again",
          },
        ],
      },
    ],
  },
  "long-shot": {
    reading: readRange,
    goals: [
      {
        title: "Radar missile",
        moves: [
          {
            line: "M57",
            cue: "LOCK IT",
            how: "Keep the nose near it. {weapon}, if the display does not say RADAR",
          },
        ],
      },
      {
        title: "Fire",
        moves: [
          {
            line: "M58",
            cue: "LAUNCH",
            how: "{missile}. High and fast sends it farther",
          },
        ],
      },
      {
        title: "Crank",
        moves: [
          {
            line: "M59",
            cue: "CRANK",
            how: "Turn away until it is at the edge of your radar, and hold that",
          },
        ],
      },
      {
        title: "Splash one",
        moves: [
          {
            line: "M60",
            cue: "KEEP IT IN YOUR RADAR",
            how: "Your radar leads the missile. Launch again if it misses: {missile}",
          },
        ],
      },
    ],
  },
  "third-checkride": {
    goals: [
      {
        title: "Checkride",
        moves: [
          {
            line: "M61",
            cue: "BRING IT DOWN",
            how: "It knows all that you know. Be faster",
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, TaughtLesson>>;
