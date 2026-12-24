import {
  Color,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { meshesOf } from "@/scene/meshesOf";
import { partIn } from "./joinByFinish";
import { joinGeometry, type JoinedPart } from "./joinGeometry";
import { JetMaterial } from "./JetMaterial";
import type { PartLight } from "./partLight";
import { placeOf, STAND_IN } from "./visibleParts";

/** Where the strips are from the seat: over it, and before it. */
const TO_STRIPS = new Vector3(-0.3, 0.75, -0.6).normalize();
const LIGHT = 0.6;
/** Where the tub is all dark, and where the canopy's light is whole, in metres. */
const DARK_HEIGHT = 0.5;
const LIT_HEIGHT = 1;
/** The seat's cloth is the palest, for it to be what is made out. */
const SEAT = /^Seat_/;
const SEAT_GAIN = 2.5;
/** Takes off its paint the gold of the bay's lamps, which light it too. */
const COLD = new Color(0.85, 1, 1.25);

/** The strips through the glass: a coarse part's shade leaves too little. */
const light: PartLight = {
  share: 1,
  lampAt: (point, normal) =>
    LIGHT *
    Math.max(normal.dot(TO_STRIPS), 0) *
    MathUtils.smoothstep(point.y, DARK_HEIGHT, LIT_HEIGHT),
};

/** A finish as it is seen through the glass: its colour, and no texture. */
const plainOf = (source: MeshStandardMaterial): MeshStandardMaterial => {
  const plain = new MeshStandardMaterial({
    color: source.map ? 0x262626 : source.color,
    roughness: Math.min(source.roughness, 0.8),
  });

  if (!source.map) plain.metalness = source.metalness;
  plain.color.multiply(COLD);
  if (SEAT.test(source.name)) plain.color.multiplyScalar(SEAT_GAIN);

  return plain;
};

const isInCockpit = ({ name, parent }: Object3D): boolean =>
  placeOf(name) === "cockpit" || placeOf(parent?.name ?? "") === "cockpit";

/**
 * What a shut canopy lets through of the cockpit: the parts of a coarse level
 * as one draw without a texture, some 3000 triangles for the finest's 100 000.
 * @param model The coarse level, before its parts are joined, as it stands
 */
export const createStandIn = (model: Object3D): Mesh => {
  const parts: JoinedPart[] = meshesOf(model)
    .filter((mesh) => isInCockpit(mesh))
    .map((mesh) => {
      const plain = new Mesh(
        mesh.geometry,
        plainOf(mesh.material as MeshStandardMaterial),
      );

      plain.matrixWorld.copy(mesh.matrixWorld);

      return partIn(plain, model, light);
    });
  const material = new JetMaterial(new MeshStandardMaterial(), false);
  const standIn = new Mesh(joinGeometry(parts), material);

  standIn.name = STAND_IN;

  return standIn;
};
