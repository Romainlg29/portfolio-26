import {
  canFullscreen,
  isFullscreen,
  toggleFullscreen,
} from "@/shell/fullscreen";
import { canSound, useSound } from "@/sound/useSound";
import { moveSeat, type SeatMove } from "@/headset/seatPlace";
import type { Dogfight } from "../../combat/Dogfight";
import { useDogfight } from "../../combat/useDogfight";
import { MOUSE_SPEED, useControls } from "../../input/useControls";
import type { Frequency } from "../../net/messages";
import { type NoticeStatus, useNotices } from "../../notices/useNotices";
import { useVr } from "../../vr/useVr";
import type {
  BoardContext,
  LiveGroup,
  LiveKey,
  LivePage,
  ReadPage,
} from "../liveBoard";
import { openPage } from "../useBoard";

const ACCOUNT = "/account/";

const FREQUENCIES: readonly { frequency: Frequency; name: string }[] = [
  { frequency: "eachTime", name: "Every time" },
  { frequency: "hourly", name: "Hourly at most" },
  { frequency: "daily", name: "Daily at most" },
];

const NOTICE_LINES: Readonly<Partial<Record<NoticeStatus, string>>> = {
  needsHomeScreen:
    "To be told of fights, add this page to your Home Screen: Share, Add to Home Screen.",
  blocked: "Your browser blocks notifications.",
  failed: "Notifications did not turn on. Try again in a while.",
};

/** On an upright phone, where a card is as large as two fingers. */
const NARROW_COLUMNS = 2;

const changeSpeed = (steps: 1 | -1) => (): void => {
  const { least, most, step } = MOUSE_SPEED;
  const speed = useControls.getState().mouseSpeed + steps * step;

  useControls.setState({
    // By tenths, which numbers do not add up to
    mouseSpeed: Math.min(Math.max(Math.round(speed * 10) / 10, least), most),
  });
};

const speedKey = (picture: "slower" | "faster", steps: 1 | -1): LiveKey => {
  const { mouseSpeed } = useControls.getState();
  const { least, most } = MOUSE_SPEED;
  const name = picture === "slower" ? "Slower" : "Faster";

  return {
    id: picture,
    name,
    picture,
    level: (mouseSpeed - least) / (most - least),
    spoken: `Mouse ${picture}, now ${mouseSpeed.toFixed(1)}`,
    press: changeSpeed(steps),
  };
};

const lookKeys = (): readonly LiveKey[] => {
  const { isLookUpInverted, isLookAsideInverted } = useControls.getState();

  return [
    speedKey("slower", -1),
    speedKey("faster", 1),
    {
      id: "isLookUpInverted",
      name: "Up, down",
      picture: isLookUpInverted ? "lookUpInverted" : "lookUpNormal",
      note: isLookUpInverted ? "Inverted" : "Normal",
      press: () =>
        useControls.setState({ isLookUpInverted: !isLookUpInverted }),
    },
    {
      id: "isLookAsideInverted",
      name: "Left, right",
      picture: isLookAsideInverted ? "lookAsideInverted" : "lookAsideNormal",
      note: isLookAsideInverted ? "Inverted" : "Normal",
      press: () =>
        useControls.setState({ isLookAsideInverted: !isLookAsideInverted }),
    },
  ];
};

const pageKeys = (dogfight: Dogfight): readonly LiveKey[] => {
  const { isOn, toggle } = useSound.getState();
  const isFull = isFullscreen();
  const { pilot, stage, account } = useDogfight.getState();
  const { isGunAidOn } = useControls.getState();

  return [
    {
      id: "gunAid",
      name: isGunAidOn ? "Gun aid on" : "Gun aid off",
      spoken: `Aiming help for the gun, ${isGunAidOn ? "on" : "off"}`,
      isOn: isGunAidOn,
      press: () => useControls.setState({ isGunAidOn: !isGunAidOn }),
    },
    ...(canSound()
      ? [
          {
            id: "sound",
            name: isOn ? "Sound on" : "Sound off",
            picture: isOn ? ("soundOn" as const) : ("soundOff" as const),
            press: toggle,
          },
        ]
      : []),
    ...(canFullscreen()
      ? [
          {
            id: "fullscreen",
            name: "Fullscreen",
            picture: "fullscreen" as const,
            isOn: isFull,
            press: () => void toggleFullscreen(),
          },
        ]
      : []),
    // A username is chosen, and changed where the account is
    ...(pilot && stage === "lobby" && account !== "signedIn"
      ? [
          {
            id: "rename",
            name: pilot.callsign,
            picture: "callsign" as const,
            spoken: `You fly as ${pilot.callsign}: draw another callsign`,
            press: () => dogfight.rename(),
          },
        ]
      : []),
  ];
};

/** Has the visitor told when somebody looks for a fight, or no more. */
const noticeKeys = ({ notices }: Dogfight): readonly LiveKey[] => {
  const { status, frequency } = useNotices.getState();

  if (status === "on") {
    const index = FREQUENCIES.findIndex((one) => one.frequency === frequency);
    const next = FREQUENCIES[(index + 1) % FREQUENCIES.length]!;
    const name = FREQUENCIES[index]?.name ?? "";

    return [
      {
        id: "notices",
        name: "Notices on",
        picture: "bellOn",
        spoken: "Notify me when somebody looks for a fight, on",
        press: () => void notices.turnOff(),
      },
      {
        id: "frequency",
        name,
        picture: "clock",
        spoken: `How often: ${name}`,
        press: () => void notices.choose(next.frequency),
      },
    ];
  }
  if (status !== "off" && status !== "asking" && status !== "failed") return [];

  return [
    {
      id: "notices",
      name: status === "asking" ? "Asking" : "Notices off",
      picture: "bellOff",
      spoken: "Notify me when somebody looks for a fight, off",
      press: () => {
        if (status !== "asking") void notices.turnOn();
      },
    },
  ];
};

const seatKey = (move: SeatMove, name: string): LiveKey => ({
  id: `seat-${move}`,
  name,
  spoken: `Seat ${move}`,
  press: () => moveSeat(move),
});

/** What can be set in a headset, where there is no mouse and no page. */
const readWornSetup = (dogfight: Dogfight): LivePage => {
  const { framesPerSecond, center } = useVr.getState();
  const keys: readonly LiveKey[] = [
    { id: "center", name: "Centre view", picture: "center", press: center },
    ...pageKeys(dogfight).filter(({ id }) => id !== "fullscreen"),
  ];

  return {
    title: `Setup, ${framesPerSecond} frames a second`,
    groups: [
      { columns: keys.length, keys },
      {
        label: "Seat",
        columns: 4,
        isSmall: true,
        keys: [
          seatKey("closer", "Closer"),
          seatKey("farther", "Farther"),
          seatKey("higher", "Higher"),
          seatKey("lower", "Lower"),
        ],
      },
    ],
  };
};

/** The notice that the ground's pictures come with. */
const creditKeys = (): readonly LiveKey[] => [
  { id: "credits", name: "Map credits", press: () => openPage("credits") },
];

/** It is a page of its own, and not one for a frame or a headset. */
const accountKeys = ({ dogfight, isWorn }: BoardContext): readonly LiveKey[] =>
  isWorn || useDogfight.getState().account === "none"
    ? []
    : [
        {
          id: "account",
          name: "Account",
          press: () =>
            dogfight.boot.leave(() => window.top?.location.assign(ACCOUNT)),
        },
      ];

/** How the page is seen and heard, and how the head is turned. */
export const readSetup: ReadPage = (context) => {
  const { dogfight, isCompact, isSideways, isWorn } = context;
  const isLobby = useDogfight.getState().stage === "lobby";
  const tabs = isLobby ? [...accountKeys(context), ...creditKeys()] : [];

  if (isWorn) return { ...readWornSetup(dogfight), tabs };

  const line = NOTICE_LINES[useNotices.getState().status];
  const isNarrow = isCompact && !isSideways;
  const cards = (keys: readonly LiveKey[]): LiveGroup => ({
    columns: isNarrow ? NARROW_COLUMNS : keys.length,
    isSmall: true,
    keys,
  });

  return {
    title: "Setup",
    lines: isLobby && line !== undefined ? [line] : [],
    tabs,
    groups: [
      cards([...pageKeys(dogfight), ...(isLobby ? noticeKeys(dogfight) : [])]),
      {
        ...cards(lookKeys()),
        // It would take a row's height from the cards of an upright phone
        ...(isNarrow
          ? {}
          : {
              label: `Mouse, speed ${useControls.getState().mouseSpeed.toFixed(1)}`,
            }),
      },
    ],
  };
};
