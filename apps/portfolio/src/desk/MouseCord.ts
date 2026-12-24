import { BufferAttribute, type Mesh, Vector3 } from "three";
import { attribute, float, positionLocal, uniform, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial, type NodeMaterial } from "three/webgpu";
import { findPieceNear } from "./connectedPiece";
import { type Bend, measureCord, slackFor } from "./cordShape";

/** Where the cord leaves the mouse, in the mouse's own frame. */
const OUTLET = new Vector3(0, 0.014, -0.06);

/**
 * The mouse's cord, which lies in the same mesh as the rest of the desk. Its
 * points are told at load how much they follow the mouse, and how far they are
 * out of line: the vertex shader does the rest.
 */
export class MouseCord {
  protected readonly _bend: Bend;
  /** Across the desk, along it, and how much deeper the cord's waves are */
  protected readonly _pull = uniform(new Vector3());

  /**
   * @param desk The mesh the cord is a piece of, which gets a material of its own
   * @param mouse Where the mouse rests, in the desk's frame
   */
  constructor(desk: Mesh, mouse: Vector3) {
    const { geometry } = desk;
    const position = geometry.getAttribute("position");
    const points = findPieceNear(geometry, OUTLET.clone().add(mouse));
    const { weights, bend } = measureCord(position, points);

    this._bend = bend;
    geometry.setAttribute("cord", new BufferAttribute(weights, 2));

    const cord = attribute<"vec2">("cord", "vec2");
    const baked = desk.material as NodeMaterial;
    const material = new MeshBasicNodeMaterial();

    material.name = "Desk_With_Cord";
    material.side = baked.side;
    material.colorNode = baked.colorNode;
    material.positionNode = positionLocal.add(
      vec3(
        cord.x.mul(this._pull.x).add(cord.y.mul(this._pull.z)),
        float(0),
        cord.x.mul(this._pull.y),
      ),
    );
    desk.material = material;
  }

  /**
   * Follows the mouse, which has moved this far in the desk's frame.
   * @hot
   */
  follow(acrossMeters: number, alongMeters: number): void {
    this._pull.value.set(
      acrossMeters,
      alongMeters,
      slackFor(this._bend, acrossMeters, alongMeters),
    );
  }
}
