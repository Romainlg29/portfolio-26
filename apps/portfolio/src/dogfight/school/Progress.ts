import * as z from "zod/mini";
import { LESSON_IDS } from "@/deck/lessons";
import { takeDaily } from "@/deck/useDaily";
import { takeRecords } from "@/deck/useRecords";
import type { Flights } from "../flights/Flights";
import type { Caller } from "../net/caller";
import { sendDaily } from "../net/dailyServer";
import { fetchReached, type Judged, sendLesson } from "../net/schoolServer";
import { askAttempt } from "./useAttempt";
import { type DayResult, type LessonResult, useSchool } from "./useSchool";

const STORAGE_KEY = "dogfight-school-unsent";
/** Recordings are only kept for the last flights. */
const MOST_UNSENT = 20;

/** Lessons that were passed while the server could not be asked. */
const unsent = z.array(
  z.object({ lesson: z.enum(LESSON_IDS), flight: z.string() }),
);

type Unsent = z.infer<typeof unsent>[number];

const readUnsent = (): readonly Unsent[] => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");

    return z.safeParse(unsent, kept).data ?? [];
  } catch {
    // Spoilt, or a browser that keeps nothing
    return [];
  }
};

const keepUnsent = (all: readonly Unsent[]): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all.slice(-MOST_UNSENT)));
  } catch {
    // Then it is lost with the page
  }
};

type ProgressOptions = {
  flights: Pick<Flights, "last" | "readKept" | "readAttempt">;
  /** The combat server's, or null for a site without one: then the browser's word counts */
  serverAddress: string | null;
  /** Who the pilot is to the server, or null while it has not said */
  readCaller: () => Caller | null;
};

/**
 * How far the pilot got. The page shows it at once, but the word of the server counts: it
 * gets each recording and flies it again. What the browser keeps is only a copy.
 */
export class Progress {
  protected readonly _flights: ProgressOptions["flights"];
  protected readonly _serverAddress: string | null;
  protected readonly _readCaller: () => Caller | null;
  /** One thing after the other, so that no older word comes last */
  protected _asking: Promise<void> = Promise.resolve();

  constructor({ flights, serverAddress, readCaller }: ProgressOptions) {
    this._flights = flights;
    this._serverAddress = serverAddress;
    this._readCaller = readCaller;
  }

  /**
   * The server is there: it gets what it has missed, says how far the pilot got, and
   * gives what the next lesson begins with.
   */
  meet(): Promise<void> {
    void askAttempt();

    return this._queue(async () => {
      for (const missed of readUnsent()) await this._sendAgain(missed);
      await this._learn();
    });
  }

  /** Has the server judge the lesson or the challenge that was just flown. */
  send(): Promise<void> {
    const { result, day } = useSchool.getState();
    const flight = this._flights.last?.localId ?? null;

    if (this._serverAddress === null || flight === null) {
      return Promise.resolve();
    }
    if (result && result.stars > 0) {
      return this._queue(() => this._sendLesson(result, flight));
    }
    if (day?.isPassed === true) {
      return this._queue(() => this._sendDay(day, flight));
    }

    return Promise.resolve();
  }

  protected _queue(ask: () => Promise<void>): Promise<void> {
    this._asking = this._asking.then(ask).catch(() => {
      // Off the net, the copy in the browser has to do
    });

    return this._asking;
  }

  /** Takes over what the server has. It throws if that cannot be asked. */
  protected async _learn(): Promise<void> {
    const caller = this._readCaller();

    if (this._serverAddress === null || caller === null) return;

    const { lessons, daily } = await fetchReached(this._serverAddress, caller);

    takeRecords(lessons);
    takeDaily(daily);
  }

  protected async _judge({
    lesson,
    flight,
  }: Unsent): Promise<Judged | "uncounted"> {
    const caller = this._readCaller();
    const file = await this._flights.readKept(flight);

    const attempt = await this._flights.readAttempt(flight);

    if (!file) return "refused";
    if (attempt === null) return "uncounted";
    if (this._serverAddress === null || caller === null) return "later";

    return sendLesson(this._serverAddress, {
      lesson,
      caller,
      attempt,
      file,
    });
  }

  protected async _sendAgain(missed: Unsent): Promise<void> {
    if ((await this._judge(missed)) === "later") {
      throw new Error("The server is not there");
    }

    keepUnsent(readUnsent().filter(({ flight }) => flight !== missed.flight));
  }

  protected async _sendLesson(
    flown: LessonResult,
    flight: string,
  ): Promise<void> {
    const { lesson } = flown;
    let told = flown;
    const tell = (server: LessonResult["server"]): void => {
      // Another one may be flown by then
      if (useSchool.getState().result !== told) return;

      told = { ...flown, server };
      useSchool.setState({ result: told });
    };

    tell("asking");

    const judged = await this._judge({ lesson, flight });

    if (judged === "later") {
      keepUnsent([...readUnsent(), { lesson, flight }]);
      tell("later");

      return;
    }

    tell(typeof judged === "string" ? judged : "kept");
    await this._learn();
  }

  protected async _sendDay(flown: DayResult, flight: string): Promise<void> {
    let told = flown;
    const tell = (standing: DayResult["standing"]): void => {
      if (useSchool.getState().day !== told) return;

      told = { ...flown, standing };
      useSchool.setState({ day: told });
    };
    const caller = this._readCaller();
    const file = await this._flights.readKept(flight);

    if (this._serverAddress === null || caller === null || !file) return;

    const attempt = await this._flights.readAttempt(flight);

    if (attempt === null) {
      tell("uncounted");
      await this._learn();

      return;
    }

    tell("asking");
    try {
      tell(
        await sendDaily(this._serverAddress, {
          day: flown.day,
          caller,
          attempt,
          file,
        }),
      );
    } catch {
      tell("failed");
    }
    await this._learn();
  }
}
