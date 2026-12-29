import { HelmetBoot } from "../boot/HelmetBoot";
import { ClipStudio } from "../clips/ClipStudio";
import { isInPage } from "@/deck/protocol";
import { useLook, wornPaint } from "@/deck/useLook";
import { useRecords } from "@/deck/useRecords";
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
import { tellSent } from "../gallery/useSharing";
import { Flights } from "../flights/Flights";
import { createFlightStorage } from "../flights/FlightStorage";
import { ServerLine } from "../net/ServerLine";
import { readCaller } from "../net/caller";
import { TrainingLine } from "../net/TrainingLine";
import { Progress } from "../school/Progress";
import { takeAttempt } from "../school/useAttempt";
import { School } from "../school/School";
import { readCourse } from "../school/readCourse";
import { FlightReplay } from "../replay/FlightReplay";
import { SettingsSync } from "../settings/SettingsSync";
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
  protected readonly _progress: Progress;
  protected readonly _settings: SettingsSync;
  protected readonly _training: TrainingLine;
  protected readonly _listening = new AbortController();
  protected readonly _stopWatching: () => void;
  protected readonly _stopDressing: readonly (() => void)[];
  protected readonly _roomClock = new RoomClock();
  protected _loadout = readLoadout();
  protected _mouseLostAt = -Infinity;

  /** @param serverAddress The combat server's, or null for training only */
  constructor(rules: Rules, serverAddress: string | null) {
    const act = (action: Action, turn: Turn) => this._act(action, turn);
    const send = (message: PilotMessage) => this._line().send(message);

    this.rules = rules;
    this.film = new FlightReplay(rules);
    this.clips = new ClipStudio(this.film);
    this.flights = new Flights({
      storage: createFlightStorage(),
      serverAddress,
      readCaller,
    });
    this._progress = new Progress({
      flights: this.flights,
      serverAddress,
      readCaller,
    });
    this._settings = new SettingsSync(serverAddress);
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
    this._stopDressing = [useLook, useRecords].map((store) =>
      store.subscribe(() => this._dress()),
    );
    this._training = new TrainingLine(
      rules,
      {
        onMessage: (message) => this._hear(message),
        onLesson: (told) => this.school.follow(told),
      },
      (flight, isLeaving) =>
        void this.flights.keep(flight, isLeaving).then(tellSent),
      takeAttempt,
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
    const loadout = this._loadoutFor(wish);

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
    for (const stop of this._stopDressing) stop();
    this.mouse.dispose();
    this._input.dispose();
    this._server?.close();
    this._roomClock.stop();
    this._training.close();
    this._listening.abort();
    this.film.close();
    this.school.dispose();
    this._settings.dispose();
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
      this._training.send({ type: "lesson", lesson: wish.lesson });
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

    // Somebody was found for one who trained meanwhile, or watched a flight
    if (message.mode !== "training") this._training.close();
    this.film.close();
    this.flights.forgetLast();
    combat.begin(message, this._loadout);

    const { lastWish } = useDogfight.getState();
    const asked = { mode: message.mode, lastWish };

    this.school.begin(
      readCourse(this.rules, flownLesson(asked), flownDay(asked)),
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

  /** Tells the server how others see the visitor. An older one takes no notice. */
  protected _dress(): void {
    this._server?.send({ type: "dress", paint: wornPaint() });
  }

  /** What hangs on the jet. A lesson and a challenge are the same for all. */
  protected _loadoutFor(wish: Wish): Loadout {
    const course = readCourse(
      this.rules,
      wish.type === "lesson" ? wish.lesson : null,
      wish.type === "daily" ? wish.day : null,
    );

    return course?.lesson.loadout ?? readLoadout();
  }

  protected _end(message: Ended): void {
    const { combat } = this;

    // Whoever watched has gone meanwhile
    if (useDogfight.getState().stage !== "fight") return;

    combat.end(fallenOf(message).foe);
    this.school.end(message.ending);
    void this._progress.send();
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
        // Whoever asks from now on is known by it
        useDogfight.setState({ account: message.account });
        this._dress();
        void this.notices.greet(message.pushKey);
        void this.flights.sendPending();
        void this._progress.meet();
        void this._settings.meet(message);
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
