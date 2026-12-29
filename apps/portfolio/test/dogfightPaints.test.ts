import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { useLook, wornPaint } from "@/deck/useLook";
import { Rules } from "@/dogfight/flight/Rules";
import type { FlownFlight } from "@/dogfight/flights/flight";
import { readLocalFlight, readServerFlights } from "@/dogfight/flights/flight";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { FlightReplay } from "@/dogfight/replay/FlightReplay";
import { paintsOf } from "@/dogfight/replay/roster";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const createRules = () => new Rules(new WebAssembly.Instance(module));

const NOTHING = { onMessage: () => {} };
const LOADOUT = { assignment: {}, arePylonsFitted: false };
const STEPS = 600;

/** A fight against the best of the bots, cut short. */
const flyAce = (): FlownFlight => {
  const kept: FlownFlight[] = [];
  const line = new TrainingLine(createRules(), NOTHING, (flight) => {
    kept.push(flight);
  });

  line.send({ type: "train", skill: "ace", loadout: LOADOUT });
  line.send({ type: "ready" });
  for (let number = 1; number <= STEPS; number += 1) {
    line.send({
      type: "controls",
      number,
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: 1,
      airbrake: 0,
      isFiring: false,
      isLimiterOff: false,
      switches: 0,
    });
  }
  line.close();

  return kept[0]!;
};

afterEach(() => useLook.setState(useLook.getInitialState()));

describe("the paints of a flight", () => {
  it("are kept as it was flown, and shown again", () => {
    const { file, paints } = flyAce();
    const film = new FlightReplay(createRules());

    expect(paints).toEqual([wornPaint(), "aggressor"]);

    film.open(file, {
      side: "one",
      opponent: "Ace",
      players: [],
      paints: ["gold", "ocean"],
    });
    expect([film.paintOf("own"), film.paintOf("foe")]).toEqual([
      "gold",
      "ocean",
    ]);
  });

  it("are found by the side that the visitor flew on", () => {
    const paints = paintsOf({
      side: "two",
      opponent: "2 others",
      paints: ["gold", "ocean", "desert"],
    });

    expect(paints.get("own")).toBe("ocean");
    expect(paints.get("foe")).toBe("gold");
    expect(paints.get("jet3")).toBe("desert");
  });

  it("are the likely ones for a flight from before they were kept", () => {
    const { file: _file, paints: _paints, ...older } = flyAce();
    const flight = readLocalFlight({
      ...older,
      uploadedAs: null,
      isRefused: false,
    })!;
    const paints = paintsOf({ side: "one", ...flight });

    expect(flight.paints).toEqual([]);
    expect(paints.get("own")).toBe(wornPaint());
    expect(paints.get("foe")).toBe("aggressor");
  });

  it("are grey where the page has never heard of one", () => {
    const [flight] = readServerFlights([
      {
        id: 1,
        mode: "ranked",
        side: "one",
        opponent: "Falcon",
        paints: ["gold", "invisible"],
        score: "won",
        ending: "shotDown",
        seconds: 60,
        endedAt: 1,
      },
    ]);

    expect(flight!.paints).toEqual(["gold", "grey"]);
  });
});
