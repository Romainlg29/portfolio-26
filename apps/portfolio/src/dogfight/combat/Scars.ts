import type { Texture } from "three";
import { createRandom } from "@/sound/synthesis/random";
import type { FightEvent } from "../net/messages";
import { FIRES, type Part, PARTS, wholenessOf } from "./parts";
import { ScarMap } from "./ScarMap";
import { SEATS, type Who } from "./seats";
import { jetOf, type ShownFight, type ShownJet } from "./ShownFight";

type Hit = Pick<
  Extract<FightEvent, { type: "hit" }>,
  "weapon" | "damage" | "place"
>;

/** A shell bursts as it goes in: larger than itself, with soot round it. */
const SHELL_METERS = { least: 0.05, most: 0.085 };
const SHELL_SOOT = { meters: 0.55, strength: 0.85 };
/** A warhead throws many little pieces, and a few larger ones. */
const FRAGMENTS = { least: 40, most: 110, aDamage: 1 };
const FRAGMENT_METERS = { least: 0.02, most: 0.045 };
const GASH_METERS = { least: 0.07, most: 0.13 };
const GASHES = 4;
/** How far from the middle of the cloud most of them go in. */
const SPREAD_METERS = 1.5;
const BLAST_SOOT = { meters: 1.9, strength: 0.6 };

/** Of a jet that comes into sight already hurt: holes for a part that is gone. */
const HOLES_A_PART = 14;
const FIRE_SOOT = { meters: 0.75, strength: 0.16 };
/** How often a fire blackens the skin behind it some more. */
const FIRE_SECONDS = 0.7;
/** Health that comes back is a repair, and not a rounding. */
const REPAIRED_HEALTH = 1;

type Spot = readonly [x: number, z: number];
type Range = Readonly<{ least: number; most: number }>;
type Random = () => number;

const within = ({ least, most }: Range, share: number): number =>
  least + (most - least) * share;

/** Somewhere on a wing: it is swept, and gets narrower. */
const onWing = (side: number, random: Random): Spot => {
  const out = 2 + random() * 3.8;
  const front = -4.2 + out * 1.51;

  return [out * side, front + random() * (5.6 - front)];
};

const onEngine = (side: number, random: Random): Spot => [
  side * (0.35 + random() * 0.8),
  3 + random() * 3.5,
];

const spotOn: Readonly<Record<Part, (random: Random) => Spot>> = {
  leftWing: (random) => onWing(-1, random),
  rightWing: (random) => onWing(1, random),
  leftEngine: (random) => onEngine(-1, random),
  rightEngine: (random) => onEngine(1, random),
  nose: (random) => [(random() - 0.5) * 0.7, -8 + random() * 3],
};

const FIRE_SPOTS: Readonly<Record<(typeof FIRES)[number], Spot>> = {
  leftEngine: [-0.75, 4.2],
  rightEngine: [0.75, 4.2],
  bodyTank: [0, 1.2],
};

/** What struck one jet, on its skin. */
class JetScars {
  protected readonly _seed: number;
  /** Made with the first of them: most jets of most fights have none */
  protected _map: ScarMap | null = null;
  protected _count = 0;
  protected _health: number | null = null;
  protected _burntSeconds = 0;

  constructor(seed: number) {
    this._seed = seed;
  }

  get texture(): Texture | null {
    return this._map?.isMarked === true ? this._map.texture : null;
  }

  strike({ weapon, damage, place = [0, 0, 0] }: Hit): void {
    const [x, , z] = place;

    if (weapon === "gun") this._pierceByShell(x, z);
    else this._pierceByWarhead(x, z, damage);
  }

  /**
   * Goes on with how the jet is.
   * @hot
   */
  settle(jet: Readonly<ShownJet>, seconds: number): void {
    if (!jet.isSeen) return;

    const { _health: before } = this;

    if (before !== null && jet.health > before + REPAIRED_HEALTH) {
      this._map?.clear();
      this._sprinkle(jet);
    } else if (before === null) {
      this._sprinkle(jet);
    }
    this._health = jet.health;
    this._burn(jet, seconds);
  }

  /** What is shown next is another moment, or another fight. */
  clear(): void {
    this._map?.clear();
    this._count = 0;
    this._health = null;
    this._burntSeconds = 0;
  }

  free(): void {
    this._map?.free();
    this._map = null;
  }

  protected _pierceByShell(x: number, z: number): void {
    const random = this._nextRandom();
    const { meters, strength } = SHELL_SOOT;

    this._open().scorch(x, z, meters, strength);
    this._pierce(x, z, within(SHELL_METERS, random()));
  }

  protected _pierceByWarhead(x: number, z: number, damage: number): void {
    const random = this._nextRandom();
    const { meters, strength } = BLAST_SOOT;
    const count = Math.min(
      FRAGMENTS.least + damage * FRAGMENTS.aDamage,
      FRAGMENTS.most,
    );

    this._open().scorch(x, z, meters, strength);
    for (let i = 0; i < count; i += 1) {
      // The more of them, the nearer to the middle
      const away =
        SPREAD_METERS * Math.sqrt(-2 * Math.log(1 - random() * 0.98));
      const angle = random() * Math.PI * 2;
      const size = i < GASHES ? GASH_METERS : FRAGMENT_METERS;

      this._pierce(
        x + Math.cos(angle) * away,
        z + Math.sin(angle) * away,
        within(size, random()),
      );
    }
  }

  protected _pierce(x: number, z: number, meters: number): void {
    this._count += 1;
    this._open().pierce(x, z, meters, this._seed + this._count);
  }

  /** What it had been struck by before anyone looked, about. */
  protected _sprinkle({ airframe }: Readonly<ShownJet>): void {
    for (const part of PARTS) {
      const holes = Math.round(
        (1 - wholenessOf(airframe, part)) * HOLES_A_PART,
      );

      for (let i = 0; i < holes; i += 1) {
        this._pierceByShell(...spotOn[part](this._nextRandom()));
      }
    }
  }

  /** @hot */
  protected _burn({ damage }: Readonly<ShownJet>, seconds: number): void {
    this._burntSeconds += seconds;
    if (this._burntSeconds < FIRE_SECONDS) return;

    this._burntSeconds = 0;
    for (let index = 0; index < FIRES.length; index += 1) {
      const fire = damage.fires[index]!;

      if (fire > 0) this._blacken(FIRES[index]!, fire);
    }
  }

  protected _blacken(fire: (typeof FIRES)[number], share: number): void {
    const { meters, strength } = FIRE_SOOT;
    const spot = FIRE_SPOTS[fire];

    this._open().scorch(spot[0], spot[1], meters, strength * share);
  }

  protected _nextRandom(): Random {
    this._count += 1;

    return createRandom(this._seed + this._count);
  }

  protected _open(): ScarMap {
    this._map ??= new ScarMap();

    return this._map;
  }
}

/** How far apart the seeds of two jets are: more marks than any of them gets. */
const SEEDS_A_JET = 100_000;

/** The holes and the soot on every jet, for all the models that it is drawn as. */
export class Scars {
  protected readonly _jets: ReadonlyMap<Who, JetScars> = new Map(
    SEATS.map((who, index) => [who, new JetScars((index + 1) * SEEDS_A_JET)]),
  );

  /** What a jet's skin shows. Null: nothing struck it */
  of(who: Who): Texture | null {
    return this._jets.get(who)!.texture;
  }

  strike(who: Who, hit: Hit): void {
    this._jets.get(who)!.strike(hit);
  }

  /** @hot */
  advance(shown: ShownFight, seconds: number): void {
    for (const who of SEATS) {
      this._jets.get(who)!.settle(jetOf(shown, who), seconds);
    }
  }

  clear(): void {
    for (const scars of this._jets.values()) scars.clear();
  }

  free(): void {
    for (const scars of this._jets.values()) scars.free();
  }
}
