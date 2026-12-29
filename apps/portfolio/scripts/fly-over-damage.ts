import type { Combat } from "../src/dogfight/combat/Combat";
import type { Place } from "./fly-over-places.ts";

type Flown = Pick<Place, "foe" | "burns" | "lost"> & {
  /** Seconds until the picture is taken */
  waits: number;
  /** Whether it was told of the hit */
  isHit?: boolean;
  isLost?: boolean;
};

type Host = {
  dogfight: { combat: Combat };
  /** Where the jet is held, by `fly-over.ts` */
  flown?: Flown;
};

/** Runs in the page: what burns on a jet, and its end, as the server would tell of them. */
export const takeDamage = (): void => {
  const host = globalThis as unknown as Host;
  const { combat } = host.dogfight;
  const { shown, side } = combat;

  const tell = (event: object): void => {
    const { _listeners: listeners } = combat as unknown as {
      _listeners: Set<(event: object, combat: Combat) => void>;
    };

    for (const listener of listeners) listener(event, combat);
  };

  const advance = combat.advance.bind(combat);

  const hurt = (flown: Flown): void => {
    const { foe, burns, lost, waits } = flown;
    const jet = foe ? shown.foe : shown.own;
    const other = side === "one" ? "two" : "one";

    if (burns) {
      const { fires = [0, 0, 0], leaks = [0, 0, 0], hitAt } = burns;

      if (hitAt && flown.isHit !== true) {
        flown.isHit = true;
        tell({
          type: "hit",
          on: foe ? other : side,
          weapon: "shortRange",
          damage: 1,
          place: hitAt,
        });
      }
      Object.assign(jet, { damage: { ...jet.damage, fires, leaks } });
    }
    if (lost === undefined || waits > lost) return;

    if (flown.isLost !== true) tell({ type: "targetDowned" });
    flown.isLost = true;
    jet.isSeen = false;
  };

  // After `fly-over.ts` has put both jets where they are
  combat.advance = (passed) => {
    advance(passed);
    if (host.flown) hurt(host.flown);
  };
};
