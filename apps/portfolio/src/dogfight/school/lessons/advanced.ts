import {
  readHeight,
  readLoad,
  readThreat,
  type TaughtLesson,
} from "../flownLesson";

export const advanced = {
  "break-turn": {
    reading: readLoad,
    goals: [
      {
        title: "Break",
        moves: [
          {
            line: "M25",
            cue: "BREAK",
            how: "It is on your tail. Roll on edge, then all the way: {pull}",
          },
        ],
      },
      {
        title: "Shake it off",
        moves: [
          {
            line: "M26",
            cue: "KEEP IT TURNING",
            how: "Go on pulling. It cannot aim across your turn",
          },
        ],
      },
      {
        title: "Turn the tables",
        moves: [
          {
            line: "M27",
            cue: "NOW GET BEHIND IT",
            how: "Ease off when you tire, and pull again: {pull}",
          },
        ],
      },
    ],
  },
  "yo-yos": {
    reading: readHeight,
    goals: [
      {
        title: "Close in",
        moves: [
          {
            line: "M19",
            cue: "CATCH THE DRONE",
            how: "Follow the box or its arrow. {faster}",
          },
        ],
      },
      {
        title: "High yo-yo",
        moves: [
          {
            line: "M28",
            cue: "TOO FAST? GO UP",
            how: "Pull up over its turn, rather than past it: {pull}",
          },
          {
            line: "M29",
            cue: "ROLL, AND COME DOWN BEHIND",
            how: "{roll} until it is over your head, then {pull}",
          },
        ],
      },
      {
        title: "Low yo-yo",
        moves: [
          {
            line: "M30",
            cue: "TOO SLOW? GO DOWN",
            how: "Dive inside its turn. Height becomes speed",
          },
          {
            line: "M31",
            cue: "COME UP BEHIND IT",
            how: "{pull}. You cut the corner, and it is ahead of you",
          },
        ],
      },
      {
        title: "Take the shot",
        moves: [
          {
            line: "M32",
            cue: "NOSE ON THE RING, FIRE",
            how: "You have time now. Aim where it will be: {gun}",
          },
        ],
      },
    ],
  },
  "two-circle": {
    reading: readLoad,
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
        title: "Two circles",
        moves: [
          {
            line: "M34",
            cue: "TURN LEFT, ACROSS ITS TAIL",
            how: "Both turn left, each on a circle of its own. Fast wins: {faster}",
          },
        ],
      },
      {
        title: "Gain on it",
        moves: [
          {
            line: "M35",
            cue: "HOLD SIX G",
            how: "You come round sooner than it does. Get your nose on it",
          },
        ],
      },
      {
        title: "Take the shot",
        moves: [
          {
            line: "M36",
            cue: "NOSE ON THE RING, FIRE",
            how: "It keeps turning. Lead it, and {gun}",
          },
        ],
      },
    ],
  },
  "one-circle": {
    reading: readHeight,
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
        title: "One circle",
        moves: [
          {
            line: "M37",
            cue: "TURN RIGHT, ACROSS ITS NOSE",
            how: "Both are on one circle now. Tight wins, so go slow: {slower}",
          },
        ],
      },
      {
        title: "Nose on first",
        moves: [
          {
            line: "M38",
            cue: "POINT AT IT FIRST",
            how: "All you have: {pull}. Whoever turns tighter shoots first",
          },
        ],
      },
      {
        title: "Take the shot",
        moves: [
          {
            line: "M39",
            cue: "NOSE ON THE RING, FIRE",
            how: "Get behind it while it turns, and {gun}",
          },
        ],
      },
    ],
  },
  flares: {
    reading: readThreat,
    goals: [
      {
        title: "First missile",
        moves: [
          {
            line: "M40",
            cue: "WAIT FOR THE LAUNCH",
            how: "It is behind you. Hold your speed, and listen",
          },
          {
            line: "M41",
            cue: "BREAK, AND FLARES",
            how: "Out of the afterburner: {slower}. Within two miles, {flares} again and again",
          },
        ],
      },
      {
        title: "Second missile",
        moves: [
          {
            line: "M42",
            cue: "ONCE MORE",
            how: "Across its way, and {flares} once it is within two miles",
          },
        ],
      },
      {
        title: "Your turn",
        moves: [
          {
            line: "M43",
            cue: "LOCK IT",
            how: "Turn round to it. The lock takes a moment",
          },
          {
            line: "M44",
            cue: "LAUNCH",
            how: "{missile}. It finds its own way",
          },
        ],
      },
    ],
  },
  "second-checkride": {
    goals: [
      {
        title: "Checkride",
        moves: [
          {
            line: "M45",
            cue: "BRING IT DOWN",
            how: "It breaks and dives, and looks over its shoulder. So can you",
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, TaughtLesson>>;
