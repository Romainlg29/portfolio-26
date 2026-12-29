import { readFileSync } from "node:fs";
import {
  Box3,
  BoxGeometry,
  type InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Rules } from "@/dogfight/flight/Rules";
import type { View } from "@/dogfight/net/messages";
import { TrainingLine } from "@/dogfight/net/TrainingLine";
import { OtherStores } from "@/dogfight/scene/OtherStores";
import { createStoreShapes } from "@/dogfight/scene/storeShapes";
import { wideScreenTiles } from "@/jet/cockpit/paintWideScreen";
import { showPage, useCockpit } from "@/jet/cockpit/useCockpit";
import { weaponsAboard } from "@/jet/cockpit/weapon";
import {
  type Assignment,
  assign,
  EMPTY,
  readAssignment,
  summarize,
} from "@/jet/hardpoints/assignment";
import { fittingAt } from "@/jet/hardpoints/hardpoints";
import {
  countEach,
  countLeft,
  isLoadId,
  type LoadId,
  loadOf,
  loads,
  readLoad,
  stationsOf,
} from "@/jet/hardpoints/loads";
import { presetNamed } from "@/jet/hardpoints/presets";
import {
  PYLON,
  PYLON_MASS_KILOGRAMS,
  stores,
} from "@/jet/hardpoints/storeKinds";
import { useLoadout } from "@/jet/hardpoints/useLoadout";
import { createRack } from "@/jet/rackGeometry";
import { MOST_OF_A_KIND } from "@/jet/StoreRack";

vi.hoisted(() => vi.stubGlobal("Worker", vi.fn()));

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
/** Where `Numbers` in `crates/page` has the weight. */
const MASS_AT = 21;

/** What a full tank holds, which the rules weigh as fuel and not as load. */
const TANK_FUEL_KILOGRAMS = 950;

const fuelIn = (id: string) => (id === "fuel_tank" ? TANK_FUEL_KILOGRAMS : 0);

/** What the server's rules say a jet weighs, with something hung on it. */
const createScales = () => {
  const instance = new WebAssembly.Instance(module);
  const rules = new Rules(instance);
  const { memory, numbers } = instance.exports as unknown as {
    memory: WebAssembly.Memory;
    numbers: () => number;
  };

  return (assignment: Record<string, string>): number => {
    rules.hang({
      assignment: assignment as Assignment,
      arePylonsFitted: false,
    });

    return new Float32Array(memory.buffer, numbers())[MASS_AT]!;
  };
};

describe("a rack on the jet", () => {
  const racks = loads.filter(({ count }) => count > 1);

  it("hangs under the wings only", () => {
    for (const { id } of racks) {
      expect(fittingAt("bay-1")).not.toContain(id);
      expect(assign(EMPTY, "bay-1", id)).toBe(EMPTY);
      expect(readAssignment({ "bay-1": id, "left-wing-1": id })).toEqual({
        "left-wing-1": id,
      });
    }
  });

  it("counts and weighs all that is on it, and itself", () => {
    const rack = assign(EMPTY, "left-wing-1", "aam_short_range_3");
    const { storeCount, massKilograms } = summarize(rack, false);

    expect(storeCount).toBe(3);
    expect(massKilograms).toBe(3 * 90 + 60 + PYLON_MASS_KILOGRAMS);
    expect(loadOf("aam_short_range_2").name).toBe("2 short range missiles");
  });

  it("has room for a full one on every pylon", () => {
    expect(MOST_OF_A_KIND).toBe(12);
  });
});

describe("the stores of a rack", () => {
  it("are so many of their kind to the weapons, and no other weapon", () => {
    useLoadout.setState({ assignment: presetNamed("missiles").assignment });

    expect([...weaponsAboard()]).toEqual([
      ["aam_long_range", 8],
      ["aam_short_range", 8],
    ]);
    useLoadout.getState().load("air");
  });

  it("are not saved in part, and are read so in a fight", () => {
    expect(isLoadId("aam_short_range_3:1")).toBe(false);
    expect(readLoad("aam_short_range_3:1")).toEqual({
      kind: "aam_short_range",
      count: 3,
      left: 1,
    });
    expect(
      countLeft(
        {
          "bay-1": "aam_short_range",
          "left-wing-1": "aam_short_range_3:2",
          "right-wing-1": "aam_long_range_2",
          "right-wing-2": "something new",
        },
        "aam_short_range",
      ),
    ).toBe(3);
  });

  it("are told by their kind on the fight's screen, also once all let go", () => {
    expect([
      ...countEach({
        "bay-1": "aam_short_range",
        "left-wing-1": "aam_short_range_3:2",
        "right-wing-1": "aam_long_range_2:0",
        "right-wing-2": "something new",
      }),
    ]).toEqual([
      ["aam_short_range", 3],
      ["aam_long_range", 0],
      ["something new", 1],
    ]);
  });
});

describe("the places on a rack", () => {
  it("are clear of each other", () => {
    // Half as wide as a store with its fins, and how far they rise, as modelled
    const reach = { x: 0.1155, over: 0.033, under: 0.217 };

    for (const count of [2, 3]) {
      const boxes = stationsOf(count).map(
        ([x, y]) =>
          new Box3(
            new Vector3(x - reach.x, y - reach.under, -1),
            new Vector3(x + reach.x, y + reach.over, 1),
          ),
      );

      for (const [index, box] of boxes.entries()) {
        for (const other of boxes.slice(index + 1)) {
          expect(box.intersectsBox(other)).toBe(false);
        }
      }

      const size = new Box3()
        .setFromObject(createRack(count, new MeshStandardMaterial()))
        .getSize(new Vector3());

      expect(size.x).toBeLessThan(0.6);
      expect(size.y).toBeLessThan(0.18);
    }
  });
});

describe("the names of what hangs", () => {
  it("are those of the server, which weighs each as the site does", () => {
    const weigh = createScales();
    // What it cannot read is the load a jet has unless told otherwise
    const unread = weigh({ "left-wing-1": "banana" });
    const clean = weigh({});

    for (const { kind } of stores) {
      for (const count of [1, 2, 3, 4]) {
        const id = count === 1 ? kind : `${kind}_${count}`;
        const mass = weigh({ "left-wing-1": id });

        if (isLoadId(id)) {
          expect(mass - clean + fuelIn(id), id).toBe(
            summarize({ "left-wing-1": id }, false).massKilograms,
          );
        } else {
          expect(mass, id).toBe(unread);
        }
        if (count > 1) expect(weigh({ "bay-1": id }), id).toBe(unread);
      }
    }
  });

  it("say what is left of a rack, which weighs less", () => {
    const weigh = createScales();

    expect(
      weigh({ "left-wing-1": "aam_short_range_3" }) -
        weigh({ "left-wing-1": "aam_short_range_3:1" }),
    ).toBe(180);
  });
});

describe("a rack in a fight", () => {
  /** Chases a drone with a finger on the trigger, and keeps what is said. */
  const fight = (rack: LoadId): View[] => {
    const views: View[] = [];
    const line = new TrainingLine(new Rules(new WebAssembly.Instance(module)), {
      onMessage: (message) => {
        if (message.type === "view") views.push(message);
      },
    });

    line.send({
      type: "playground",
      drill: "drones",
      loadout: {
        assignment: { "left-wing-1": rack },
        arePylonsFitted: false,
      },
    });
    line.send({ type: "ready" });
    for (let number = 1; number <= 60 * 60; number += 1) {
      line.send({ type: "launch" });
      line.send({
        type: "controls",
        number,
        pitch: 0,
        roll: 0,
        yaw: 0,
        throttle: 0.8,
        airbrake: 0,
        isFiring: false,
        isLimiterOff: false,
        switches: 0,
      });
    }

    return views;
  };

  it.each(["aam_long_range_2", "aam_short_range_3"] as const)(
    "lets go of one at a time: %s",
    (rack) => {
      const said = fight(rack).map(({ you }) => you.stores["left-wing-1"]!);
      const steps = said.filter((load, index) => load !== said[index - 1]);
      const { count } = loadOf(rack);

      expect(steps.slice(0, count + 1)).toEqual([
        rack,
        ...Array.from(
          { length: count },
          (_one, gone) => `${rack}:${count - 1 - gone}`,
        ),
      ]);
    },
  );
});

/** A `stores.glb` with a box for each of what hangs. */
const createLibrary = (): Object3D => {
  const library = new Object3D();

  for (const kind of [...stores.map((store) => store.kind), PYLON]) {
    const node = new Object3D();

    node.userData.store_kind = kind;
    node.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    library.add(node);
  }

  return library;
};

describe("the other jet's racks", () => {
  const shapes = createStoreShapes(createLibrary());

  const show = (wingStores: Record<string, string>) => {
    const drawn = new OtherStores(shapes);

    drawn.show({ wingStores });

    return new Map(
      (drawn.children as InstancedMesh[]).map((mesh) => [mesh.name, mesh]),
    );
  };

  it("show what is left on them", () => {
    const drawn = show({
      "left-wing-1": "aam_short_range_3:1",
      "right-wing-1": "fuel_tank",
    });
    const counts = [...drawn].filter(([, { count }]) => count > 0);

    expect(
      Object.fromEntries(counts.map(([name, { count }]) => [name, count])),
    ).toEqual({ aam_short_range: 1, fuel_tank: 1, pylon: 2, "rack 3": 1 });
  });

  it("have room for all four full", () => {
    const bodies = show(
      Object.fromEntries(
        ["left-wing-1", "left-wing-2", "right-wing-1", "right-wing-2"].map(
          (place) => [place, "aam_short_range_3"],
        ),
      ),
    ).get("aam_short_range")!;

    expect(bodies.count).toBe(bodies.instanceMatrix.count);

    const places = Array.from({ length: bodies.count }, (_one, index) => {
      const at = new Matrix4();

      bodies.getMatrixAt(index, at);

      return new Vector3().setFromMatrixPosition(at).toArray().join(" ");
    });

    expect(new Set(places).size).toBe(bodies.count);
  });

  it("are empty once all is let go", () => {
    const drawn = new OtherStores(shapes);

    drawn.show({ wingStores: { "left-wing-1": "aam_long_range" } });
    drawn.show({ wingStores: {} });

    expect(
      (drawn.children as InstancedMesh[]).every(({ count }) => count === 0),
    ).toBe(true);
  });
});

describe("the stores' page", () => {
  beforeEach(() => showPage("stores"));

  it("has every load of a wing, and of the bay, inside its place", () => {
    for (const hardpoint of ["left-wing-1", "bay-1"] as const) {
      useCockpit.setState({ hardpoint });

      const tiles = wideScreenTiles(null).filter(({ id }) =>
        id.startsWith("store-"),
      );

      expect(tiles).toHaveLength(fittingAt(hardpoint).length + 1);
      for (const [index, { id, box }] of tiles.entries()) {
        expect(box.x + box.width, id).toBeLessThanOrEqual(700);
        expect(box.y + box.height, id).toBeLessThan(200);
        for (const { box: next } of tiles.slice(index + 1)) {
          expect(next.y > box.y || next.x >= box.x + box.width).toBe(true);
        }
      }
    }
  });

  it("hangs a rack from the seat", () => {
    useCockpit.setState({ hardpoint: "left-wing-2" });
    wideScreenTiles(null)
      .find(({ id }) => id === "store-gbu_small_3")!
      .activate();

    expect(useLoadout.getState().assignment["left-wing-2"]).toBe("gbu_small_3");
  });
});
