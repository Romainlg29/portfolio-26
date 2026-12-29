import { type TaughtLesson, readHeight, readLoad } from "../flownLesson";

export const basics = {
  gates: {
    goals: [
      {
        title: "Full power",
        moves: [
          {
            cue: "LIGHT THE AFTERBURNER",
            how: "{faster}, as far as it goes",
          },
        ],
      },
      {
        title: "Easy gates",
        moves: [
          {
            cue: "FLY THROUGH THE RINGS",
            how: "Roll towards the ring: {roll}. Then pull: {pull}",
          },
        ],
      },
      {
        title: "Tight gates",
        moves: [
          {
            cue: "NOW THE SMALL ONES",
            how: "Pull early. The jet follows its nose a moment later",
          },
        ],
      },
    ],
  },
  "hard-turn": {
    reading: readLoad,
    goals: [
      {
        title: "Half a turn",
        moves: [
          {
            cue: "ROLL ON EDGE",
            how: "{roll}, until the horizon stands upright",
          },
          {
            cue: "PULL",
            how: "{pull}, and keep four g on until you face back",
          },
        ],
      },
      {
        title: "Seven g",
        moves: [
          {
            cue: "PULL HARDER",
            how: "Full power, stick all the way: {pull}",
          },
        ],
      },
      {
        title: "Breathe",
        moves: [
          {
            cue: "EASE OFF",
            how: "Let go of the stick. A tired pilot pulls less and less",
          },
        ],
      },
      {
        title: "Full circle",
        moves: [
          {
            cue: "ALL THE WAY ROUND",
            how: "Hold five to six g: fast, and you do not tire",
          },
        ],
      },
    ],
  },
  "over-the-top": {
    reading: readHeight,
    goals: [
      {
        title: "Loop",
        moves: [
          {
            cue: "FULL POWER, PULL UP",
            how: "{faster}, wings level, then {pull}",
          },
          {
            cue: "OVER THE TOP",
            how: "Keep pulling: {pull}. The sky comes round to the ground",
          },
          {
            cue: "LET IT FALL THROUGH",
            how: "Go on pulling. Height turns into speed",
          },
          {
            cue: "LEVEL OUT",
            how: "Pull until the horizon is back, then let go",
          },
        ],
      },
      {
        title: "Immelmann",
        moves: [
          {
            cue: "PULL UP AGAIN",
            how: "Half a loop this time: {pull}",
          },
          {
            cue: "TO THE TOP",
            how: "Pull until you hang on your back, then stop",
          },
          {
            cue: "ROLL UPRIGHT",
            how: "{roll}. You turned round, and you are higher",
          },
        ],
      },
      {
        title: "Split S",
        moves: [
          {
            cue: "ROLL ON YOUR BACK",
            how: "{roll}, half way round",
          },
          {
            cue: "PULL DOWN",
            how: "{pull}, through the vertical. Ease the throttle",
          },
          {
            cue: "LEVEL OUT",
            how: "Pull until the horizon is back. You gave height for speed",
          },
        ],
      },
    ],
  },
  "gun-pass": {
    goals: [
      {
        title: "Close in",
        moves: [
          {
            cue: "CATCH THE DRONE",
            how: "Follow the box or its arrow. {faster}",
          },
          {
            cue: "GET BEHIND IT",
            how: "Nose on the box. Match its speed: {slower}",
          },
        ],
      },
      {
        title: "First hits",
        moves: [
          {
            cue: "NOSE ON THE RING, FIRE",
            how: "The ring is where it will be. {gun}, in short bursts",
          },
        ],
      },
      {
        title: "Splash one",
        moves: [
          {
            cue: "FINISH IT",
            how: "Stay behind it, keep the ring on it: {gun}",
          },
        ],
      },
      {
        title: "Splash two",
        moves: [
          {
            cue: "ANOTHER ONE",
            how: "The next drone comes in ahead of you",
          },
        ],
      },
    ],
  },
  "first-checkride": {
    goals: [
      {
        title: "Checkride",
        moves: [
          {
            cue: "BRING IT DOWN",
            how: "Hold fire until you pass each other. Then anything goes",
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, TaughtLesson>>;
