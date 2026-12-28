import { useInstance } from "@aeronautic/core/react";
import { useQuality } from "@/quality";
import { useFrame } from "@react-three/fiber";
import { type FC, use, useEffect } from "react";
import { Group, type Object3D } from "three";
import type { ShownFight, ShownJet } from "../combat/ShownFight";
import { isLost } from "../combat/parts";
import type { Theatre } from "../replay/Theatre";
import { copyWing, loadOutsideJet, WINGS, type Wing } from "./breakableJet";
import { AT_ONCE } from "./frames";
import { LooseWing } from "./LooseWing";

const JETS = ["own", "foe"] as const;

type Watched = {
  who: (typeof JETS)[number];
  wing: Wing;
  loose: LooseWing;
  /** Whether the jet was last seen with it. Null: it has not been seen */
  wasThere: boolean | null;
};

/** The wings that broke off the two jets, and fall. */
class Loose extends Group {
  protected readonly _watched: readonly Watched[];

  constructor(jet: Object3D) {
    super();
    this._watched = JETS.flatMap((who) =>
      WINGS.map((wing) => ({
        who,
        wing,
        loose: new LooseWing(copyWing(jet, wing), wing),
        wasThere: null,
      })),
    );
    this.add(...this._watched.map(({ loose }) => loose));
  }

  /** @hot */
  follow(shown: ShownFight, seconds: number): void {
    for (const watched of this._watched) {
      this._watch(watched, shown[watched.who]);
      watched.loose.fall(shown.own.position, seconds);
    }
  }

  /** What fell is not of the moment that is shown next. */
  forget(): void {
    for (const watched of this._watched) {
      watched.loose.vanish();
      watched.wasThere = null;
    }
  }

  /** @hot */
  protected _watch(watched: Watched, jet: ShownJet): void {
    const { wing, loose, wasThere } = watched;

    if (!jet.isSeen) {
      watched.wasThere = null;

      return;
    }

    const isThere = !isLost(jet.airframe, wing);

    // Another fight, or its replay from the start
    if (isThere && wasThere === false) loose.vanish();
    if (!isThere && wasThere === true) loose.breakOff(jet);
    watched.wasThere = isThere;
  }
}

export const LooseWings: FC<{ theatre: Theatre }> = ({ theatre }) => {
  const { finestJetLevel } = useQuality();
  const { scene } = use(loadOutsideJet(finestJetLevel));
  const loose = useInstance(() => new Loose(scene), [scene]);

  useEffect(
    () => theatre.listen({ onCut: () => loose.forget() }),
    [theatre, loose],
  );
  useFrame(() => loose.follow(theatre.shown, theatre.passedSeconds), AT_ONCE);

  return <primitive object={loose} />;
};
