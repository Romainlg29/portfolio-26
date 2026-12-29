import { BoxGeometry, Mesh, Object3D, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BoxTarget } from "@/access/BoxTarget";
import { beaconsAt, spotOf } from "@/access/beaconSpots";
import { bracketPath } from "@/access/brackets";
import { JET_SIDES, sideAfter, turnOfDrag } from "@/access/jetTurns";
import { type AccessKey, isUnder, keysAt, wayBack } from "@/access/keys";
import {
  clearOutlines,
  focusOutline,
  hoverOutline,
  leaveOutline,
  outlinesOf,
  traceOutlines,
  useOutlines,
} from "@/access/outlined";
import { boxesOf } from "@/access/partBoxes";
import { matchRoute, routes } from "@/router/routes";

const pathsOf = (keys: readonly AccessKey[]): string[] =>
  keys.flatMap((key) => (key.does === "go" ? [key.path] : []));

const labelsAt = (path: string): string[] =>
  keysAt(matchRoute(path)).map(({ label }) => label);

describe("the hidden buttons", () => {
  it("offer at the desk all that can be pressed there", () => {
    expect(labelsAt("/")).toEqual([
      "Projects",
      "About",
      "Test bench",
      "GitHub",
      "Articles",
      "Contact",
      "Red button",
      "Jet",
    ]);
  });

  it("offer beside the jet its seat, as its sides are seen", () => {
    expect(labelsAt("/jet")).toEqual(["Sit in the cockpit", "Text version"]);
  });

  it("lead to every place but the doors, and to those from none", () => {
    const reached = new Set(["/"]);

    // A set goes on with what is added to it on the way
    for (const path of reached) {
      const route = matchRoute(path);
      const back = wayBack(route);

      for (const next of pathsOf(keysAt(route))) reached.add(next);
      if (back) reached.add(back.path);
    }

    const places = routes.map(({ path }) => path);

    expect([...reached].sort()).toEqual(
      places.filter((path) => path !== "/doors").sort(),
    );
  });

  it("have the way back and the text wherever no button for them is seen", () => {
    for (const route of routes) {
      const hasText = keysAt(route).some(({ does }) => does === "read");

      expect(hasText).toBe(route.station !== "desk");
      expect(wayBack(route) === null).toBe(route.path === "/");
    }
    expect(wayBack(matchRoute("/projects/earthkit"))).toEqual({
      path: "/projects",
      name: "Projects",
    });
  });

  it("mark a page as current from what is under it", () => {
    expect(isUnder(matchRoute("/projects/earthkit"), "/projects")).toBe(true);
    expect(isUnder(matchRoute("/projects"), "/")).toBe(false);
  });
});

describe("what is outlined", () => {
  it("keeps the keyboard's place while the mouse comes and goes", () => {
    focusOutline("jet");
    hoverOutline("projects");
    // The mouse goes from one straight to the other: over before out
    hoverOutline("button");
    leaveOutline("projects");
    expect(outlinesOf(useOutlines.getState())).toEqual(["jet", "button"]);

    clearOutlines();
    expect(outlinesOf(useOutlines.getState())).toEqual([]);
  });

  it("ends the first cue as soon as something is pointed at", () => {
    traceOutlines(["projects", "jet"]);
    expect(outlinesOf(useOutlines.getState())).toEqual(["projects", "jet"]);

    hoverOutline("button");
    expect(outlinesOf(useOutlines.getState())).toEqual(["button"]);
    clearOutlines();
  });

  it("has a bracket on each corner, outside of what it is round", () => {
    const path = bracketPath(
      Float64Array.of(100, 100, 300, 100, 300, 200, 100, 200),
    );
    const numbers = path.match(/-?[\d.]+/g)!.map(Number);
    const across = numbers.filter((_value, index) => index % 2 === 0);
    const down = numbers.filter((_value, index) => index % 2 === 1);

    expect(path.match(/M/g)).toHaveLength(4);
    expect([Math.min(...across), Math.max(...across)]).toEqual([94, 306]);
    expect([Math.min(...down), Math.max(...down)]).toEqual([94, 206]);
  });
});

describe("the lights on what can be pressed", () => {
  it("are only on what a press answers at that place", () => {
    for (const { path, station } of [matchRoute("/"), matchRoute("/jet")]) {
      const answers = keysAt(matchRoute(path)).map(({ outline }) => outline);
      const lights = beaconsAt(station, "front");

      expect(lights.length).toBeGreaterThan(0);
      expect(answers).toEqual(expect.arrayContaining([...lights]));
    }
  });

  it("leave the canopy alone where the jet is before it", () => {
    expect(beaconsAt("jet", "bay")).toEqual([]);
    expect(beaconsAt("jet", "nozzles")).toEqual([]);
    expect(beaconsAt("cockpit", "front")).toEqual([]);
  });

  it("are at the foot of a screen, and on top of the canopy", () => {
    const points = [
      new Vector3(0, 3, 0),
      new Vector3(2, 3, 0),
      new Vector3(2, 1, 0),
      new Vector3(0, 1, 0),
    ];
    const at = (name: "projects" | "canopy", look: "panel" | "solid") =>
      spotOf(name, { node: null, points, look }).point.toArray();

    expect(at("projects", "panel")).toEqual([1, 1, 0]);
    expect(at("canopy", "solid")).toEqual([1, 3, 0]);
  });
});

describe("a part found by its boxes", () => {
  const root = new Object3D();
  const left = new Mesh(new BoxGeometry(1, 1, 1));
  const right = new Mesh(new BoxGeometry(1, 1, 1));

  left.position.x = -5;
  right.position.x = 5;
  root.position.set(0, 0, -10);
  root.add(left, right);

  const target = new BoxTarget(root, () => boxesOf(root, 2));
  const meets = (x: number): number =>
    new Raycaster(new Vector3(x, 0, 0), new Vector3(0, 0, -1)).intersectObject(
      target,
    ).length;

  it("is met where its meshes are, and not between them", () => {
    expect(meets(-5)).toBe(1);
    expect(meets(5)).toBe(1);
    expect(meets(0)).toBe(0);
  });
});

describe("turning round the jet", () => {
  it("comes by each side once, and back to the first", () => {
    const passed = JET_SIDES.map(({ side }) => side);

    expect(new Set(passed).size).toBe(5);
    for (const [index, side] of passed.entries()) {
      expect(sideAfter(side, 1)).toBe(passed[(index + 1) % passed.length]);
    }
  });

  it("goes all the way round, either way", () => {
    expect(sideAfter("front", 1)).toBe("bay");
    expect(sideAfter("nozzles", 1)).toBe("front");
    expect(sideAfter("front", -1)).toBe("nozzles");
  });

  it("takes a drag across, and neither a press nor one up", () => {
    expect(turnOfDrag(-80, 10)).toBe(1);
    expect(turnOfDrag(80, 10)).toBe(-1);
    expect(turnOfDrag(20, 0)).toBeNull();
    expect(turnOfDrag(70, 90)).toBeNull();
  });
});
