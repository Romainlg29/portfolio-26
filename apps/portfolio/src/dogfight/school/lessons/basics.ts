import { type TaughtLesson, readHeight, readLoad } from "../flownLesson";

export const basics = {
  gates: {
    goals: [
      {
        title: "Full power",
        moves: [
          {
            line: "M01",
            cue: "LIGHT THE AFTERBURNER",
            how: "{faster}, as far as it goes",
          },
        ],
      },
      {
        title: "Easy gates",
        moves: [
          {
            line: "M02",
            cue: "FLY THROUGH THE RINGS",
            how: "Roll towards the ring: {roll}. Then pull: {pull}",
          },
        ],
      },
      {
        title: "Tight gates",
        moves: [
          {
            line: "M03",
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
            line: "M04",
            cue: "ROLL ON EDGE",
            how: "{roll}, until the horizon stands upright",
          },
          {
            line: "M05",
            cue: "PULL",
            how: "{pull}, and keep four g on until you face back",
          },
        ],
      },
      {
        title: "Seven g",
        moves: [
          {
            line: "M06",
            cue: "PULL HARDER",
            how: "Full power, stick all the way: {pull}",
          },
        ],
      },
      {
        title: "Breathe",
        moves: [
          {
            line: "M07",
            cue: "EASE OFF",
            how: "Let go of the stick. A tired pilot pulls less and less",
          },
        ],
      },
      {
        title: "Full circle",
        moves: [
          {
            line: "M08",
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
            line: "M09",
            cue: "FULL POWER, PULL UP",
            how: "{faster}, wings level, then {pull}",
          },
          {
            line: "M10",
            cue: "OVER THE TOP",
            how: "Keep pulling: {pull}. The sky comes round to the ground",
          },
          {
            line: "M11",
            cue: "LET IT FALL THROUGH",
            how: "Go on pulling. Height turns into speed",
          },
          {
            line: "M12",
            cue: "LEVEL OUT",
            how: "Pull until the horizon is back, then let go",
          },
        ],
      },
      {
        title: "Immelmann",
        moves: [
          {
            line: "M13",
            cue: "PULL UP AGAIN",
            how: "Half a loop this time: {pull}",
          },
          {
            line: "M14",
            cue: "TO THE TOP",
            how: "Pull until you hang on your back, then stop",
          },
          {
            line: "M15",
            cue: "ROLL UPRIGHT",
            how: "{roll}. You turned round, and you are higher",
          },
        ],
      },
      {
        title: "Split S",
        moves: [
          {
            line: "M16",
            cue: "ROLL ON YOUR BACK",
            how: "{roll}, half way round",
          },
          {
            line: "M17",
            cue: "PULL DOWN",
            how: "{pull}, through the vertical. Ease the throttle",
          },
          {
            line: "M18",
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
            line: "M19",
            cue: "CATCH THE DRONE",
            how: "Follow the box or its arrow. {faster}",
          },
          {
            line: "M20",
            cue: "GET BEHIND IT",
            how: "Nose on the box. Match its speed: {slower}",
          },
        ],
      },
      {
        title: "First hits",
        moves: [
          {
            line: "M21",
            cue: "NOSE ON THE RING, FIRE",
            how: "The ring is where it will be. {gun}, in short bursts",
          },
        ],
      },
      {
        title: "Splash one",
        moves: [
          {
            line: "M22",
            cue: "FINISH IT",
            how: "Stay behind it, keep the ring on it: {gun}",
          },
        ],
      },
      {
        title: "Splash two",
        moves: [
          {
            line: "M23",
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
            line: "M24",
            cue: "BRING IT DOWN",
            how: "Hold fire until you pass each other. Then anything goes",
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, TaughtLesson>>;
