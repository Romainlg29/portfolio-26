import type { LessonId } from "@/deck/lessons";
import type { Paint } from "@/deck/useLook";
import type { Battle, Drill, Format, Frequency, Skill, Sky } from "./messages";

/** What hangs on the jet, as the site keeps it. */
export type Loadout = {
  assignment: Readonly<Record<string, string>>;
  arePylonsFitted: boolean;
};

/** What whoever opens a room chooses. */
export type RoomTerms = {
  isPublic: boolean;
  format: Format;
  battle: Battle;
  sky: Sky;
  jets: number;
  skill: Skill;
};

/** What a page asks for, and what its pilot does. */
export type PilotMessage =
  | { type: "hello"; token: string | null }
  /** How others see the pilot, from the next fight on */
  | { type: "dress"; paint: Paint }
  | { type: "queue"; battle?: Battle; loadout: Loadout }
  | {
      type: "train";
      skill: Skill;
      battle?: Battle;
      sky?: Sky;
      loadout: Loadout;
    }
  | { type: "playground"; drill: Drill; sky?: Sky; loadout: Loadout }
  /** The challenge of a day, counted since 1970. Only the page itself flies it */
  | { type: "daily"; day: number }
  /** So is a lesson */
  | { type: "lesson"; lesson: LessonId }
  | { type: "host"; battle?: Battle; sky?: Sky; loadout: Loadout }
  | { type: "join"; code: string; loadout: Loadout }
  | ({ type: "openRoom"; loadout: Loadout } & RoomTerms)
  | { type: "enterRoom"; code: string; loadout: Loadout }
  | { type: "watchRoom"; code: string }
  | { type: "chooseTeam"; team: number }
  | { type: "subscribe"; endpoint: string; frequency?: Frequency }
  | { type: "unsubscribe"; endpoint: string }
  | {
      type: "controls";
      number: number;
      pitch: number;
      roll: number;
      yaw: number;
      throttle: number;
      airbrake: number;
      isFiring: boolean;
      isLimiterOff: boolean;
      switches: number;
    }
  /** The helmet lock is pressed. `look` is the head's direction in the world */
  | { type: "lock"; look?: [number, number, number] }
  /** Goes for another jet, by the `id` of its track */
  | { type: "select"; id: number }
  | {
      type:
        | "cancel"
        | "beginRoom"
        | "listRooms"
        | "ready"
        | "switchWeapon"
        | "launch"
        | "releaseDecoy"
        | "releaseChaff"
        | "putOutFire"
        | "switchRadar"
        | "leave"
        | "rename"
        | "here";
    };
