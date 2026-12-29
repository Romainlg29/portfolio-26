import * as z from "zod/mini";
import { isLesson, type LessonId } from "@/deck/lessons";
import type { FlownDay } from "@/deck/useDaily";
import { type LessonRecord, record } from "@/deck/useRecords";
import { callAs, type Caller } from "./caller";
import { httpAddress } from "./httpAddress";

const PATIENCE_MILLISECONDS = 60_000;
/** It was not passed, was sent in before, or was flown by other rules, and will not be another time either. */
const REFUSALS: ReadonlySet<number> = new Set([400, 403, 409, 413, 422]);

const reached = z.object({
  lessons: z.record(z.string(), record),
  daily: z.nullable(
    z.object({ day: z.number(), seconds: z.number(), streak: z.number() }),
  ),
});
const flown = z.object({ score: record, best: record });

/** How far a pilot got, as the server has seen it flown. */
export type Reached = {
  lessons: ReadonlyMap<LessonId, LessonRecord>;
  daily: FlownDay | null;
};

/** What became of a lesson that was sent in: `later` is worth another try. */
export type Judged = z.infer<typeof flown> | "refused" | "later";

/** It throws where the server cannot be asked, or is from before it kept any of it. */
export const fetchReached = async (
  serverAddress: string,
  caller: Caller,
): Promise<Reached> => {
  const answer = await fetch(httpAddress(serverAddress, "/school"), {
    ...callAs(caller),
    cache: "no-store",
    signal: AbortSignal.timeout(PATIENCE_MILLISECONDS),
  });

  if (!answer.ok) throw new Error(`The school answers ${answer.status}`);

  const { lessons, daily } = z.parse(reached, await answer.json());
  const known = new Map<LessonId, LessonRecord>();

  // One that only a later page has is left out
  for (const [id, best] of Object.entries(lessons)) {
    if (isLesson(id)) known.set(id, best);
  }

  return { lessons: known, daily };
};

type Sending = {
  lesson: LessonId;
  caller: Caller;
  attempt: string;
  file: Uint8Array<ArrayBuffer>;
};

/** Sends a lesson in, which the server flies again to see what it is worth. */
export const sendLesson = async (
  serverAddress: string,
  { lesson, caller, attempt, file }: Sending,
): Promise<Judged> => {
  const { credentials, headers } = callAs(caller);

  try {
    const answer = await fetch(
      httpAddress(serverAddress, `/school/${lesson}?attempt=${attempt}`),
      {
        method: "POST",
        credentials,
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
        },
        body: file,
        signal: AbortSignal.timeout(PATIENCE_MILLISECONDS),
      },
    );

    if (REFUSALS.has(answer.status)) return "refused";

    return answer.ok ? z.parse(flown, await answer.json()) : "later";
  } catch {
    return "later";
  }
};
