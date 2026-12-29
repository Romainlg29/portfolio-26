import type { PictureName } from "@/deck/board";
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
import {
  type InstructorVoice,
  nextInstructorVoice,
  nextPlaneVoice,
  type PlaneVoice,
  useAids,
} from "../../school/useAids";
import { useEmbed } from "../../embed/useEmbed";
import { isPlain, putBack } from "../../hud/arrange/changeDisplay";
import { startArranging } from "../../hud/arrange/useArranging";
import { canPoint } from "../../input/canPoint";
import { useVr } from "../../vr/useVr";
import type { BoardContext, LiveKey, ReadPage } from "../liveBoard";
import { settingCards } from "../settingCards";
import { openPage, type SetupPart, useBoard } from "../useBoard";

const FREQUENCIES: readonly { frequency: Frequency; name: string }[] = [
  { frequency: "eachTime", name: "Every time" },
  { frequency: "hourly", name: "Hourly at most" },
  { frequency: "daily", name: "Daily at most" },
];

const NOTICE_LINES: Readonly<Partial<Record<NoticeStatus, string>>> = {
  needsHomeScreen:
    "To be told of fights, add this page to your Home Screen: Share, Add to Home Screen.",
  blocked: "Your browser blocks notifications.",
  failed: "Notifications did not turn on.",
};

const describe = (isOn: boolean): string => (isOn ? "On" : "Off");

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
    ...(canPoint() ? [speedKey("slower", -1), speedKey("faster", 1)] : []),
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

const gunAidKey = (): LiveKey => {
  const { isGunAidOn } = useControls.getState();

  return {
    id: "gunAid",
    name: "Gun aid",
    note: describe(isGunAidOn),
    picture: "gunAid",
    spoken: `Aiming help for the gun, ${isGunAidOn ? "on" : "off"}`,
    isOn: isGunAidOn,
    press: () => useControls.setState({ isGunAidOn: !isGunAidOn }),
  };
};

const fullscreenKeys = (): readonly LiveKey[] => {
  const isFull = isFullscreen();

  if (!canFullscreen()) return [];

  return [
    {
      id: "fullscreen",
      name: "Fullscreen",
      note: describe(isFull),
      picture: "fullscreen",
      isOn: isFull,
      press: () => void toggleFullscreen(),
    },
  ];
};

/** A username is chosen, and changed where the account is. */
const callsignKeys = (dogfight: Dogfight): readonly LiveKey[] => {
  const { pilot, stage, account } = useDogfight.getState();

  if (!pilot || stage !== "lobby" || account === "signedIn") return [];

  return [
    {
      id: "rename",
      name: "Callsign",
      note: pilot.callsign,
      picture: "nameTag",
      spoken: `You fly as ${pilot.callsign}: draw another callsign`,
      press: () => dogfight.rename(),
    },
  ];
};

const PLANE_NAMES: Readonly<Record<PlaneVoice, string>> = {
  "plane-9": "Woman",
  "plane-8": "Man",
  off: "Silent",
};

const INSTRUCTOR_NAMES: Readonly<Record<InstructorVoice, string>> = {
  "instructor-1": "Veteran",
  "instructor-4": "Squadron leader",
  off: "Silent",
};

/**
 * What is heard, and who speaks in the seat. A press on a voice goes on to the
 * next one, who says something.
 */
const soundKeys = (): readonly LiveKey[] => {
  const { isOn, toggle } = useSound.getState();
  const { planeVoice, instructorVoice } = useAids.getState();
  const plane = PLANE_NAMES[planeVoice];
  const instructor = INSTRUCTOR_NAMES[instructorVoice];

  return [
    {
      id: "sound",
      name: "Sound",
      note: describe(isOn),
      picture: isOn ? "soundOn" : "soundOff",
      isOn,
      press: toggle,
    },
    {
      id: "plane-voice",
      name: "Plane voice",
      note: plane,
      picture: "planeVoice",
      spoken: `Voice of the plane: ${plane}`,
      isOn: planeVoice !== "off",
      press: nextPlaneVoice,
    },
    {
      id: "instructor-voice",
      name: "Instructor",
      note: instructor,
      picture: "instructorVoice",
      spoken: `Voice of the instructor: ${instructor}`,
      isOn: instructorVoice !== "off",
      press: nextInstructorVoice,
    },
  ];
};

/**
 * Has the visitor told when somebody looks for a fight, or no more. While it is
 * on, each press has it told less often, and the last one never.
 */
const noticeKeys = ({ notices }: Dogfight): readonly LiveKey[] => {
  const { status, frequency } = useNotices.getState();

  if (status === "on") {
    const index = FREQUENCIES.findIndex((one) => one.frequency === frequency);
    const next = FREQUENCIES[index + 1];
    const name = FREQUENCIES[index]?.name ?? "On";

    return [
      {
        id: "notices",
        name: "Notices",
        note: name,
        picture: "bellOn",
        isOn: true,
        spoken: `Notify me when somebody looks for a fight: ${name}`,
        press: () =>
          void (next ? notices.choose(next.frequency) : notices.turnOff()),
      },
    ];
  }
  if (status !== "off" && status !== "asking" && status !== "failed") return [];

  return [
    {
      id: "notices",
      name: "Notices",
      note: status === "asking" ? "Asking" : "Off",
      picture: "bellOff",
      spoken: "Notify me when somebody looks for a fight, off",
      press: () => {
        if (status !== "asking") void notices.turnOn();
      },
    },
  ];
};

const seatKey = (
  move: SeatMove,
  name: string,
  picture: PictureName,
): LiveKey => ({
  id: `seat-${move}`,
  name,
  picture,
  spoken: `Seat ${move}`,
  press: () => moveSeat(move),
});

/** In a headset the head is turned by itself, and it is the seat that moves. */
const seatKeys = (): readonly LiveKey[] => [
  {
    id: "center",
    name: "Centre",
    picture: "center",
    spoken: "Centre view",
    press: useVr.getState().center,
  },
  seatKey("closer", "Closer", "seatCloser"),
  seatKey("farther", "Farther", "seatFarther"),
  seatKey("higher", "Higher", "seatHigher"),
  seatKey("lower", "Lower", "seatLower"),
];

/** It is laid out on the picture of a flight, which the hangar has none of. */
const helmetKeys = (): readonly LiveKey[] => {
  if (useEmbed.getState().view !== "flight") return [];

  return [
    {
      id: "arrange-helmet",
      name: "Arrange display",
      note: isPlain() ? "Standard" : "Your own",
      picture: "arrange",
      spoken: "Arrange the helmet's display",
      press: startArranging,
    },
    {
      id: "reset-helmet",
      name: "Reset display",
      note: "Where it all was",
      picture: "reset",
      spoken: "Put the helmet's display back as it was made",
      press: () => putBack(null),
    },
  ];
};

const IN_FLIGHT =
  "Start a flight and pause it: the helmet's display is arranged there.";

type Part = { name: string; keys: readonly LiveKey[]; lines?: string[] };

const readParts = ({
  dogfight,
  isWorn,
}: BoardContext): Readonly<Record<SetupPart, Part>> => {
  const isLobby = useDogfight.getState().stage === "lobby";
  const hasNotices = isLobby && !isWorn;
  const helmet = helmetKeys();
  const line = NOTICE_LINES[useNotices.getState().status];

  return {
    general: {
      name: "General",
      keys: [
        gunAidKey(),
        ...(isWorn ? [] : fullscreenKeys()),
        ...callsignKeys(dogfight),
        ...(hasNotices ? noticeKeys(dogfight) : []),
      ],
      lines: hasNotices && line !== undefined ? [line] : [],
    },
    sound: { name: "Sound", keys: canSound() ? soundKeys() : [] },
    view: isWorn
      ? { name: "Seat", keys: seatKeys() }
      : { name: "Look", keys: lookKeys() },
    helmet: {
      name: "Helmet",
      keys: helmet,
      lines: helmet.length === 0 ? [IN_FLIGHT] : [],
    },
  };
};

const PARTS = [
  "general",
  "sound",
  "view",
  "helmet",
] as const satisfies readonly SetupPart[];

/** The notice that the ground's pictures come with. */
const CREDITS: LiveKey = {
  id: "credits",
  name: "Map credits",
  press: () => openPage("credits"),
};

const titleOf = (part: SetupPart, { isWorn }: BoardContext): string => {
  if (isWorn) {
    return `Setup, ${useVr.getState().framesPerSecond} frames a second`;
  }
  if (part !== "view" || !canPoint()) return "Setup";

  return `Mouse speed ${useControls.getState().mouseSpeed.toFixed(1)}`;
};

/** One kind of thing at a time, each a card that says how it stands. */
export const readSetup: ReadPage = (context) => {
  const parts = readParts(context);
  const open = useBoard.getState().setup;
  const { keys, lines = [] } = parts[open];
  const isLobby = useDogfight.getState().stage === "lobby";

  return {
    title: titleOf(open, context),
    lines,
    tabs: [
      ...PARTS.filter(
        (part) => part === "helmet" || parts[part].keys.length > 0,
      ).map((part) => ({
        id: `setup-${part}`,
        name: parts[part].name,
        isOn: part === open,
        press: () => useBoard.setState({ setup: part }),
      })),
      ...(isLobby ? [CREDITS] : []),
    ],
    groups: [settingCards(keys, context)],
  };
};
