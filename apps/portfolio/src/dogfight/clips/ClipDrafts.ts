import { readQuality } from "@/quality";
import { jetOf } from "../combat/ShownFight";
import type { FlightReplay } from "../replay/FlightReplay";
import { type Shot, useFlightReplay } from "../replay/useFlightReplay";
import type {
  ClipEdit,
  ClipFormat,
  ClipPart,
  ClipShot,
  ClipView,
} from "./clipEdit";
import { shapeFor, windowSize } from "./clipPicture";
import { type ClipText, killTexts, titleText } from "./clipTexts";
import type { ClipPlan } from "./planClip";
import { likedLook, useClipStyle } from "./useClipStyle";

/** The last picture before a kill that is sure to have its missile. */
const JUST_BEFORE_SECONDS = 0.15;
/** As far as the fastest missile comes in that time, and a little more. */
const KILLS_WITHIN_METERS = 400;
/** What is as good as no choice of the visitor's own. */
const DIRECTED: ReadonlySet<Shot> = new Set(["auto", "chase", "cinematic"]);

export const isDirected = (shot: Shot): boolean => DIRECTED.has(shot);

const likedFormat = (): ClipFormat => {
  const { shape, isFine, hasAddress, hasSound } = useClipStyle.getState();

  return {
    shape: shape ?? shapeFor(windowSize()),
    isFine: isFine ?? readQuality().tier === "high",
    hasAddress,
    hasSound,
  };
};

/** Makes what a clip is at first, for the visitor to go on from. */
export class ClipDrafts {
  protected readonly _film: FlightReplay;

  constructor(film: FlightReplay) {
    this._film = film;
  }

  /** What a clip is at first: one part, and what there is to say of it. */
  make(plan: ClipPlan, view: ClipView, title: string): ClipEdit {
    const { _film: film } = this;
    const { fromSeconds, untilSeconds, killSeconds } = plan;
    const { hasTitle, hasKills } = useClipStyle.getState();
    const { flight } = useFlightReplay.getState();
    const told = film.ownKills.length > 0 ? film.ownKills : film.kills;
    const isTold = killSeconds === null || told.includes(killSeconds);
    const part: ClipPart = {
      ...view,
      id: 1,
      fromSeconds,
      untilSeconds: Math.min(untilSeconds, film.lastSeconds),
      speed: "kills",
    };
    const edit: ClipEdit = {
      parts: [part],
      texts: [],
      format: likedFormat(),
      kills: isTold ? told : [...told, killSeconds],
    };
    const texts: ClipText[] = [];

    if (hasTitle && title !== "") {
      texts.push(titleText(part, title, likedLook()));
    }
    if (hasKills && flight) {
      texts.push(...killTexts(edit, part, flight, likedLook()));
    }

    return { ...edit, texts };
  }

  /** The view that is best for a moment, or that of the visitor's own choice. */
  viewFor({ killSeconds }: ClipPlan, isOurs: boolean): ClipView {
    const { _film: film } = this;
    const { shot, missile } = useFlightReplay.getState();

    if (killSeconds !== null && isOurs) {
      const killer = this._findKiller(killSeconds);

      return {
        shot: killer === null ? "cinematic" : "chase",
        jet: film.leadAt(killSeconds),
        missile: killer,
        pose: null,
      };
    }

    // One that is flown about stands still in no clip, but goes round
    const kept: ClipShot = shot === "free" ? "orbit" : shot;

    return {
      shot: kept,
      jet: film.jet,
      missile,
      pose: kept === "orbit" ? film.orbit.wanted : null,
    };
  }

  /** The missile that is about to end somebody's flight, if one is. */
  protected _findKiller(killSeconds: number): number | null {
    const { _film: film } = this;

    film.seek(killSeconds - JUST_BEFORE_SECONDS);

    const victim = jetOf(film, film.victimAt(killSeconds));
    let nearest: number | null = null;
    let meters = KILLS_WITHIN_METERS;

    for (const [id, { follower }] of film.missiles) {
      const apart = follower.position.distanceTo(victim.position);

      if (apart >= meters) continue;

      nearest = id;
      meters = apart;
    }

    return nearest;
  }
}
