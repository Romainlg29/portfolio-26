import {
  canFullscreen,
  isFullscreen,
  toggleFullscreen,
} from "@/shell/fullscreen";
import { canSound, useSound } from "@/sound/useSound";
import type { Dogfight } from "../../combat/Dogfight";
import { useDogfight } from "../../combat/useDogfight";
import { MOUSE_SPEED, useControls } from "../../input/useControls";
import type { Frequency } from "../../net/messages";
import { type NoticeStatus, useNotices } from "../../notices/useNotices";
import { useVr } from "../../vr/useVr";
import type { LiveGroup, LiveKey, LivePage, ReadPage } from "../liveBoard";

const FREQUENCIES: readonly { frequency: Frequency; name: string }[] = [
  { frequency: "eachTime", name: "Every time" },
  { frequency: "hourly", name: "Hourly at most" },
  { frequency: "daily", name: "Daily at most" },
];

const NOTICE_LINES: Readonly<Partial<Record<NoticeStatus, string>>> = {
  needsHomeScreen:
    "To be told when somebody looks for a fight, put this page on your Home Screen: press Share, then Add to Home Screen, and open it from there.",
  blocked:
    "Your browser blocks notifications from this site. Allow them in its settings to be told when somebody looks for a fight.",
  failed: "Notifications did not turn on. Try again in a while.",
};

const changeSpeed = (steps: 1 | -1) => (): void => {
  const { least, most, step } = MOUSE_SPEED;
  const speed = useControls.getState().mouseSpeed + steps * step;

  useControls.setState({
    // By tenths, which numbers do not add up to
    mouseSpeed: Math.min(Math.max(Math.round(speed * 10) / 10, least), most),
  });
};

const inversionKey = (
  setting: "isLookUpInverted" | "isLookAsideInverted",
  name: string,
): LiveKey => {
  const isOn = useControls.getState()[setting];

  return {
    id: setting,
    name,
    value: isOn ? "Inverted" : "Normal",
    press: () => useControls.setState({ [setting]: !isOn }),
  };
};

const lookGroup = (): LiveGroup => ({
  label: `Mouse speed ${useControls.getState().mouseSpeed.toFixed(1)}, and looking round`,
  columns: 4,
  keys: [
    {
      id: "slower",
      name: "Slower",
      spoken: "Mouse slower",
      press: changeSpeed(-1),
    },
    {
      id: "faster",
      name: "Faster",
      spoken: "Mouse faster",
      press: changeSpeed(1),
    },
    inversionKey("isLookUpInverted", "Up, down"),
    inversionKey("isLookAsideInverted", "Left, right"),
  ],
});

const pageKeys = (dogfight: Dogfight): readonly LiveKey[] => {
  const { isOn, toggle } = useSound.getState();
  const isFull = isFullscreen();
  const { pilot, stage } = useDogfight.getState();

  return [
    ...(canSound()
      ? [
          {
            id: "sound",
            name: "Sound",
            value: isOn ? "On" : "Off",
            press: toggle,
          },
        ]
      : []),
    ...(canFullscreen()
      ? [
          {
            id: "fullscreen",
            name: "Fullscreen",
            value: isFull ? "On" : "Off",
            press: () => void toggleFullscreen(),
          },
        ]
      : []),
    ...(pilot && stage === "lobby"
      ? [
          {
            id: "rename",
            name: "New callsign",
            value: pilot.callsign,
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

    return [
      {
        id: "notices",
        name: "Notify me",
        value: "On",
        spoken: "Notify me when somebody looks for a fight, on",
        press: () => void notices.turnOff(),
      },
      {
        id: "frequency",
        name: "How often",
        value: FREQUENCIES[index]?.name ?? "",
        press: () => void notices.choose(next.frequency),
      },
    ];
  }
  if (status !== "off" && status !== "asking" && status !== "failed") return [];

  return [
    {
      id: "notices",
      name: "Notify me",
      value: status === "asking" ? "Asking" : "Off",
      spoken: "Notify me when somebody looks for a fight, off",
      press: () => {
        if (status !== "asking") void notices.turnOn();
      },
    },
  ];
};

/** What can be set in a headset, where there is no mouse and no page. */
const readWornSetup = (dogfight: Dogfight): LivePage => {
  const { framesPerSecond, center } = useVr.getState();

  return {
    title: "Setup",
    lines: [`${framesPerSecond} frames a second.`],
    groups: [
      {
        columns: 3,
        keys: [
          { id: "center", name: "Centre the view", press: center },
          ...pageKeys(dogfight).filter(({ id }) => id !== "fullscreen"),
        ],
      },
    ],
  };
};

/** How the page is seen and heard, and how the head is turned. */
export const readSetup: ReadPage = (context) => {
  const { dogfight, isCompact } = context;

  if (context.isWorn) return readWornSetup(dogfight);

  const { stage } = useDogfight.getState();
  const isLobby = stage === "lobby";
  const line = NOTICE_LINES[useNotices.getState().status];

  return {
    title: "Setup",
    lines: isLobby && line !== undefined ? [line] : [],
    groups: [
      isCompact ? { ...lookGroup(), columns: 2 } : lookGroup(),
      {
        columns: isCompact ? 2 : 5,
        keys: [...pageKeys(dogfight), ...(isLobby ? noticeKeys(dogfight) : [])],
      },
    ],
  };
};
