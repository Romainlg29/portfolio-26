import { HelmetBoot } from "../boot/HelmetBoot";
import { ClipStudio } from "../clips/ClipStudio";
import { isInPage } from "@/deck/protocol";
import { useLoadout } from "@/jet/hardpoints";
import type { Rules } from "../flight/Rules";
import { Controller } from "../input/Controller";
import { Keyboard } from "../input/Keyboard";
import { isInVr } from "../vr/useVr";
import { MouseLook } from "../input/MouseLook";
import { type Action, PilotInput, type Turn } from "../input/PilotInput";
import { isHoldAction } from "../input/ways";
import { TouchPad } from "../input/TouchPad";
import type { Line } from "../net/Line";
import type {
  Ended,
  Loadout,
  Matched,
  PilotMessage,
  ServerMessage,
} from "../net/messages";
import { Notices } from "../notices/Notices";
import { Flights } from "../flights/Flights";
import { createFlightStorage } from "../flights/FlightStorage";
import { readToken, ServerLine } from "../net/ServerLine";
import { TrainingLine } from "../net/TrainingLine";
import { sendDaily } from "../net/dailyServer";
import { lessonOfDay, readDaily } from "../school/daily";
import { CLEAN, type DayCourse } from "../school/flownLesson";
import { School } from "../school/School";
import { syllabus } from "../school/syllabus";
import { useSchool } from "../school/useSchool";
import { FlightReplay } from "../replay/FlightReplay";
import { SeatHand } from "../seat/SeatHand";
import { holdSeatKey, isSeatKey, pressSeatKey } from "../seat/seatKeys";
import { Combat } from "./Combat";
import { fallenOf } from "./fallenOf";
import { RoomClock } from "./RoomClock";
import {
  flownDay,
  flownLesson,
  isFlying,
  useDogfight,
  type Wish,
} from "./useDogfight";

/** The Escape that frees the mouse can still arrive after that. */
const SAME_PRESS_MILLISECONDS = 300;

/** What the visitor hung on the jet in the hangar. */
const readLoadout = (): Loadout => {
  const { assignment, arePylonsFitted } = useLoadout.getState();

  return {
    assignment: assignment as Loadout["assignment"],
    arePylonsFitted,
  };
};

/** What hangs on the jet. A lesson and a challenge are the same for all. */
const loadoutFor = (wish: Wish): Loadout => {
  if (wish.type === "lesson") return syllabus[wish.lesson].loadout;

  return wish.type === "daily" ? CLEAN : readLoadout();
};

/**
 * All that is between the visitor and a fight: their hands, the line to the
 * server, if the site has one, and the fight that is on. Training is flown in
 * the page itself, with no server.
 */
export class Dogfight {
  readonly combat: Combat;
  /** What is seen between the hangar and a fight, or a menu */
  readonly boot: HelmetBoot;
  readonly touch = new TouchPad();
  readonly rules: Rules;
  readonly keyboard = new Keyboard(
    (action, turn) => this._act(action, turn),
    () => this.hand.isBusy,
  );
  readonly mouse = new MouseLook((isTaken) => this._takeMouse(isTaken));
  /** What presses the cockpit's controls */
  readonly hand: SeatHand;
  readonly notices = new Notices((message) => this._server?.send(message));

  /** The training flights that are kept, and whole flights shown again */
  readonly flights: Flights;
  readonly film: FlightReplay;
  readonly clips: ClipStudio;
  /** What flying is taught by */
  readonly school: School;

  protected readonly _input: PilotInput;
  protected readonly _server: Line | null;
  protected readonly _serverAddress: string | null;
  protected readonly _training: TrainingLine;
  protected readonly _listening = new AbortController();
  protected readonly _stopWatching: () => void;
  protected readonly _roomClock = new RoomClock();
  protected _loadout = readLoadout();
  protected _mouseLostAt = -Infinity;

  /** @param serverAddress The combat server's, or null for training only */
  constructor(rules: Rules, serverAddress: string | null) {
    const act = (action: Action, turn: Turn) => this._act(action, turn);
    const send = (message: PilotMessage) => this._line().send(message);

    this.rules = rules;
    this._serverAddress = serverAddress;
    this.film = new FlightReplay(rules);
    this.clips = new ClipStudio(this.film);
    this.flights = new Flights({
      storage: createFlightStorage(),
      serverAddress,
      readToken,
    });
    this._input = new PilotInput([
      this.keyboard,
      new Controller(act),
      this.touch,
    ]);
    this.combat = new Combat(rules, { send, close: () => {} }, this._input);
    this.boot = new HelmetBoot(this.combat);
    this.school = new School(this.combat, rules, () => this.leaveFight());
    this.hand = new SeatHand(this.combat.head);
    // A menu is pressed with the pointer
    this._stopWatching = useDogfight.subscribe((state) => {
      if (!isFlying(state)) this.mouse.letGo();
    });
    this._training = new TrainingLine(
      rules,
      { onMessage: (message) => this._hear(message) },
      (flight, isLeaving) => void this.flights.keep(flight, isLeaving),
    );
    addEventListener("pagehide", () => this._training.save(), {
      signal: this._listening.signal,
    });
    this._server =
      serverAddress === null
        ? null
        : new ServerLine(serverAddress, {
            onMessage: (message) => this._hear(message),
            onOpen: (isOnline) => useDogfight.setState({ isOnline }),
          });
    if (this._server) useDogfight.setState({ isOnline: false });
  }

  /** Asks for a fight. */
  ask(wish: Wish): void {
    const loadout = loadoutFor(wish);

    this._loadout = loadout;
    useDogfight.setState({
      lastWish: wish,
      refusal: null,
      queue: wish.type === "queue" ? { seconds: 0, pilotsWaiting: 0 } : null,
      inviteCode: null,
      room: null,
      mode: isInPage(wish) ? "training" : null,
    });
    this._send(wish, loadout);
    // Training is on at once, so the press that asked for it gives the mouse
    if (isFlying()) this._giveMouse();
  }

  /** Goes on from the menu over a fight. */
  goOn(): void {
    useDogfight.setState({ isPaused: false });
    this._giveMouse();
  }

  /** Looks for nobody any more. */
  cancel(): void {
    this._server?.send({ type: "cancel" });
    useDogfight.setState({ queue: null, inviteCode: null, room: null });
  }

  /** Asks which public rooms there are. */
  listRooms(): void {
    this._server?.send({ type: "listRooms" });
  }

  /** Goes over to the first or the second team of the room. */
  chooseTeam(team: number): void {
    this._server?.send({ type: "chooseTeam", team });
  }

  /** Has the fight of the room begin, for whoever opened it. */
  beginRoom(): void {
    this._server?.send({ type: "beginRoom" });
  }

  /** Has another name drawn for the pilot. */
  rename(): void {
    this._server?.send({ type: "rename" });
  }

  /** Gives up the fight that is on, or watches it no longer. */
  leaveFight(): void {
    if (useDogfight.getState().watching === null) {
      this._line().send({ type: "leave" });
    } else this.boot.leave(() => this._stopWatchingFight());
  }

  returnToLobby(): void {
    this.combat.loseOthers();
    useDogfight.setState({ stage: "lobby", result: null, watching: null });
  }

  dispose(): void {
    this.boot.stay();
    this._stopWatching();
    this.mouse.dispose();
    this._input.dispose();
    this._server?.close();
    this._roomClock.stop();
    this._training.close();
    this._listening.abort();
    this.film.close();
    this.school.dispose();
  }

  /** In a headset there is nothing to look round for with it. */
  protected _giveMouse(): void {
    if (!isInVr() && !this.combat.isOut) this.mouse.take();
  }

  protected _send(wish: Wish, loadout: Loadout): void {
    if (wish.type === "train") {
      this._training.send({ ...wish, loadout });
    } else if (wish.type === "playground") {
      this._training.send({ ...wish, loadout });
    } else if (wish.type === "lesson") {
      const { setting, sky = "day" } = syllabus[wish.lesson];

      this._training.send({ ...setting, sky, loadout });
    } else if (wish.type === "daily") {
      this._training.send(wish);
    } else if (wish.type === "room") {
      this._server?.send({ type: "openRoom", ...wish.terms, loadout });
    } else if (wish.type === "watch") {
      this._server?.send({ type: "watchRoom", code: wish.code });
    } else {
      this._server?.send({ ...wish, loadout });
    }
  }

  protected _line(): Line {
    const { mode } = useDogfight.getState();

    return mode === "training" || !this._server ? this._training : this._server;
  }

  protected _act(action: Action, turn: Turn): void {
    const { stage, isPaused } = useDogfight.getState();

    if (stage !== "fight") return;
    if (action !== "openMenu") {
      // What was held is let go of behind a menu too
      if (isPaused && turn !== "end") return;
      if (turn !== "press" && isHoldAction(action)) {
        if (isSeatKey(action)) holdSeatKey(action, turn === "begin");
        else this.combat.hold(action, turn === "begin");
      } else if (isSeatKey(action)) pressSeatKey(action);
      else this.combat.act(action);
    } else if (
      performance.now() - this._mouseLostAt >
      SAME_PRESS_MILLISECONDS
    ) {
      useDogfight.setState({ isPaused: !isPaused });
    }
  }

  /** The browser frees the mouse with Escape, and says nothing of the key. */
  protected _takeMouse(isMouseTaken: boolean): void {
    useDogfight.setState({ isMouseTaken });
    // Whoever only watches has keys on the picture to press with it
    if (!isFlying() || this.combat.isOut) this.mouse.letGo();
    else if (!isMouseTaken) {
      this._mouseLostAt = performance.now();
      useDogfight.setState({ isPaused: true });
    }
  }

  /** Once there is nothing to fly, the mouse is there for the keys. */
  protected _mindIsOut(): void {
    const { isOut } = this.combat;

    if (isOut === useDogfight.getState().isOut) return;

    useDogfight.setState({ isOut });
    if (isOut) this.mouse.letGo();
  }

  protected _stopWatchingFight(): void {
    this._server?.send({ type: "leave" });
    this.combat.end(false);
    this.returnToLobby();
    useDogfight.setState({ isOut: false, isPaused: false });
  }

  /** The server forgets who watches as their line is cut. */
  protected _mindWatching({ type }: ServerMessage): void {
    const { stage, watching } = useDogfight.getState();

    if (stage !== "fight" || watching === null) return;
    if (type === "welcome") {
      this._server?.send({ type: "watchRoom", code: watching });
    }
    // It is over by then
    if (type === "refused") this._stopWatchingFight();
  }

  protected _begin(message: Matched): void {
    const { combat } = this;

    // Such a camera would make the wearer of a headset sick
    if (message.watching !== undefined && isInVr()) {
      this._server?.send({ type: "leave" });

      return;
    }
    // Somebody was found for one who trained meanwhile, or watched a flight
    if (message.mode !== "training") this._training.close();
    this.film.close();
    this.flights.forgetLast();
    combat.begin(message, this._loadout);

    const { lastWish } = useDogfight.getState();
    const asked = { mode: message.mode, lastWish };

    this.school.begin(
      flownLesson(asked) ?? this._courseOf(flownDay(asked)),
      lastWish?.type === "lesson" && lastWish.isShown === true,
    );
    // Nobody waits for the helmet of one who only watches
    this.boot.start(message.isResumed || message.watching !== undefined);
    useDogfight.setState({
      stage: "fight",
      mode: message.mode,
      opponent: message.opponent,
      players: message.players ?? [],
      room: null,
      queue: null,
      inviteCode: null,
      result: null,
      isOpponentAway: false,
      watching: message.watching ?? null,
      isOut: false,
      isPaused: false,
    });
  }

  protected _courseOf(day: number | null): DayCourse | null {
    if (day === null) return null;

    return { day, lesson: lessonOfDay(readDaily(this.rules.daily(day))) };
  }

  /** Has the server time the challenge that was just flown, and say who was faster. */
  protected async _sendDay(): Promise<void> {
    const { day: flown } = useSchool.getState();
    const { _serverAddress: address, flights } = this;
    const token = readToken();
    const { last } = flights;

    if (flown?.isPassed !== true) return;
    if (address === null || token === null || !last) return;

    const tell = (standing: typeof flown.standing): void => {
      // Another one may be flown by then
      if (useSchool.getState().day?.seconds !== flown.seconds) return;

      useSchool.setState({ day: { ...flown, standing } });
    };

    tell("asking");
    try {
      const file = new Uint8Array(await flights.read(last));

      tell(await sendDaily(address, { day: flown.day, token, file }));
    } catch {
      tell("failed");
    }
  }

  protected _end(message: Ended): void {
    const { combat } = this;

    // Whoever watched has gone meanwhile
    if (useDogfight.getState().stage !== "fight") return;

    combat.end(fallenOf(message).foe);
    this.school.end(message);
    void this._sendDay();
    useDogfight.setState({
      isOut: false,
      stage: "debrief",
      result: message,
      isPaused: false,
      isEndSeen: false,
    });
  }

  protected _hear(message: ServerMessage): void {
    const { combat } = this;

    if (isOfLobby(message)) {
      if (message.type === "welcome") {
        void this.notices.greet(message.pushKey);
        void this.flights.sendPending();
      }
      if (message.type === "room") this._roomClock.follow(message);
      this._mindWatching(message);
      hearLobby(message);

      return;
    }

    switch (message.type) {
      case "matched":
        this._begin(message);
        break;
      case "view":
        combat.take(message);
        this._mindIsOut();
        break;
      case "events":
        combat.tell(message.events);
        break;
      case "ended":
        this._end(message);
        break;
      case "subscribed":
        this.notices.hear(message.isSubscribed, message.frequency);
    }
  }
}

/** Those of a fight, and of the notices. */
const APART = ["matched", "view", "events", "ended", "subscribed"] as const;

type LobbyMessage = Exclude<ServerMessage, { type: (typeof APART)[number] }>;

const isOfLobby = (message: ServerMessage): message is LobbyMessage =>
  !APART.some((type) => type === message.type);

/** What the server says of the pilot and of who waits, and not of a fight. */
const hearLobby = (message: LobbyMessage): void => {
  const { pilot } = useDogfight.getState();

  switch (message.type) {
    case "welcome":
      useDogfight.setState({ pilot: message.pilot });
      break;
    case "renamed":
      if (pilot) {
        useDogfight.setState({
          pilot: { ...pilot, callsign: message.callsign },
        });
      }
      break;
    case "queued":
      useDogfight.setState({ queue: message });
      break;
    case "hosting":
      useDogfight.setState({ inviteCode: message.code });
      break;
    case "room":
      useDogfight.setState({
        room: message,
        queue: null,
        inviteCode: null,
        refusal: null,
      });
      break;
    case "rooms":
      useDogfight.setState({ rooms: message.rooms, fights: message.fights });
      break;
    case "opponentAway":
      useDogfight.setState({ isOpponentAway: message.isAway });
      break;
    case "refused":
      useDogfight.setState({
        refusal: message.reason,
        queue: null,
        inviteCode: null,
        room: null,
      });
      break;
    case "cancelled":
    case "closing":
      useDogfight.setState({ queue: null, inviteCode: null, room: null });
  }
};
