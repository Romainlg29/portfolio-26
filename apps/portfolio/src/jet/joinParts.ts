import {
  type AnimationClip,
  Mesh,
  type MeshStandardMaterial,
  Object3D,
} from "three";
import { meshesOf } from "@/scene/meshesOf";
import { controlOf, joinControls } from "./cockpit/joinControls";
import { finish, type Steps } from "@/scene/steps";
import { Finishes, joiningByFinish, partIn } from "./joinByFinish";
import { createFormationGlow } from "./formationGlow";
import { cockpitLight } from "./JetMaterial";
import type { JoinedPart } from "./joinGeometry";
import { joinPetals, petalOf } from "./joinPetals";
import { lightOn } from "./partLight";
import { isSheer, SheerMaterial } from "./SheerMaterial";
import { isHiddenByDefault, type PartPlace, placeOf } from "./visibleParts";

/** What nothing in the hangar moves: the jet stands on its wheels. */
const STILL_GROUPS = new Set([
  "console_buttons",
  "gear",
  "gear_doors",
  "guards",
  "gun",
  "knobs",
  "ladder",
  "levers",
  "panel_buttons",
  "radar",
  "stick_grip",
  "throttle",
  "throttle_grip",
  "toggles",
  "wheels",
]);
const PETAL = "_Petal_";
/** What the canopy turns with, its frame lit as the cockpit is. */
const CANOPY = "CTRL_Canopy_C";
/** Meshes the scene draws on: they keep their names and themselves. */
const LEFT_ALONE = /^CKPT_Screen_/;

/** A joined mesh's name, which `showParts` reads as it does a part's own. */
const PREFIXES: Readonly<
  Record<Exclude<PartPlace, "hidden" | "standIn">, string>
> = {
  cockpit: "CKPT",
  bay: "BAY",
  underside: "GEAR",
  outside: "AIRFRAME",
};

/** The nodes a clip moves. */
const nodesIn = (clip: AnimationClip | undefined): string[] =>
  clip?.tracks.map(({ name }) => name.slice(0, name.lastIndexOf("."))) ?? [];

const findMoving = (
  model: Object3D,
  clip: AnimationClip | undefined,
): Set<Object3D> => {
  const moving = new Set<Object3D>([model]);
  const inClip = new Set(nodesIn(clip));

  model.traverse((node) => {
    const { group } = node.userData as { group?: string };
    const isControl =
      group !== undefined &&
      !STILL_GROUPS.has(group) &&
      !node.name.includes(PETAL);

    if (isControl || inClip.has(node.name)) moving.add(node);
  });

  return moving;
};

/** Where a mesh is, by its name or by that of what holds it. */
const placeIn = (mesh: Object3D, model: Object3D): PartPlace => {
  for (
    let node: Object3D | null = mesh;
    node && node !== model;
    node = node.parent
  ) {
    const place = isHiddenByDefault(node) ? "hidden" : placeOf(node.name);

    if (place !== "outside") return place;
  }

  return "outside";
};

const holderOf = (mesh: Object3D, moving: ReadonlySet<Object3D>): Object3D => {
  let node = mesh;

  while (!moving.has(node)) node = node.parent!;

  return node;
};

/** What moves together and is seen together. */
type Group = {
  place: keyof typeof PREFIXES;
  holder: Object3D;
  parts: JoinedPart[];
};

/**
 * Every mesh to be joined, by what it is joined with; glass stays apart, and
 * so do what the pilot's hands move and the nozzles' petals.
 */
const groupParts = (
  model: Object3D,
  moving: ReadonlySet<Object3D>,
): {
  groups: Iterable<Group>;
  handled: readonly Mesh[];
  petals: readonly Mesh[];
} => {
  const groups = new Map<string, Group>();
  const handled: Mesh[] = [];
  const petals: Mesh[] = [];

  for (const mesh of meshesOf(model)) {
    const place = placeIn(mesh, model);

    if (place === "hidden" || place === "standIn") {
      mesh.removeFromParent();
    } else if (mesh.material instanceof SheerMaterial) {
      continue;
    } else if (place === "cockpit" && controlOf(mesh)) {
      handled.push(mesh);
    } else if (petalOf(mesh)) {
      petals.push(mesh);
    } else if (!LEFT_ALONE.test(mesh.name)) {
      const holder = holderOf(mesh, moving);
      const key = `${holder.uuid} ${place}`;
      const group = groups.get(key) ?? {
        place,
        holder,
        parts: [],
      };

      const { name } = mesh.material as MeshStandardMaterial;

      group.parts.push(partIn(mesh, holder, lightOn(mesh.name, place, name)));
      groups.set(key, group);
    }
  }

  return { groups: groups.values(), handled, petals };
};

/** Takes a mesh out, leaving what hangs from it where it is. */
const replace = (mesh: Mesh): void => {
  if (mesh.children.length > 0) {
    const { parent, matrix } = mesh;
    const stand = new Object3D();

    stand.name = mesh.name;
    stand.userData = mesh.userData;
    matrix.decompose(stand.position, stand.quaternion, stand.scale);
    stand.add(...mesh.children);
    parent!.add(stand);
  }

  mesh.removeFromParent();
};

const dressSheer = (model: Object3D): void => {
  for (const mesh of meshesOf(model)) {
    const material = mesh.material as MeshStandardMaterial;

    if (isSheer(material)) mesh.material = new SheerMaterial(material);
  }
};

/** Joins the parts of a model, a part a step: see `joinParts`. */
export const joiningParts = function* (
  model: Object3D,
  bayClip?: AnimationClip,
): Steps<void> {
  const finishes = new Finishes();
  const cockpitFinishes = new Finishes(cockpitLight);

  dressSheer(model);

  const glow = createFormationGlow(model, meshesOf(model));
  const { groups, handled, petals } = groupParts(
    model,
    findMoving(model, bayClip),
  );

  for (const { place, holder, parts } of groups) {
    const isCockpit = place === "cockpit" || holder.name === CANOPY;
    const made = isCockpit ? cockpitFinishes : finishes;

    for (const { geometry, material } of yield* joiningByFinish(parts, made)) {
      const joined = new Mesh(geometry, material);

      joined.name = `${PREFIXES[place]}_Joined_${material.name}`;
      holder.add(joined);
    }
    for (const { mesh } of parts) replace(mesh);
  }

  joinControls(model, handled);
  joinPetals(model, petals, finishes);
  for (const mesh of [...handled, ...petals]) replace(mesh);
  if (glow) model.add(glow);
};

/**
 * Joins what never moves apart and is seen together, so the jet is some forty
 * draws rather than two hundred and fifty. The nodes stay for aeronautic to
 * find and move; what can never be seen is dropped.
 * @param model Posed as it stands, with its matrices up to date
 * @param bayClip The clip that opens the bay, whose rods move by themselves
 */
export const joinParts = (model: Object3D, bayClip?: AnimationClip): void =>
  finish(joiningParts(model, bayClip));
