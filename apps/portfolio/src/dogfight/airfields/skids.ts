import { Vector3 } from "three";
import type { Foot } from "./wheels";

const skid = (x: number, y: number, z: number): Foot => ({
  foot: new Vector3(x, y, z),
  hangsMeters: 0,
});

/**
 * Where the skin meets the ground when no wheel keeps it off, as in
 * `crates/combat/src/belly.rs`: the belly, the nose, the tail and the wings' tips.
 */
export const SKIDS: readonly Foot[] = [
  skid(0, -0.85, -3.6),
  skid(-1.2, -0.8, 2.6),
  skid(1.2, -0.8, 2.6),
  skid(0, -0.5, -8),
  skid(0, -0.55, 6.8),
  skid(-6.5, -0.2, 5.5),
  skid(6.5, -0.2, 5.5),
];
