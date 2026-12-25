"""Two-ended parts, as jacks and scissor links, that stay joined as the gear moves.

Each end is a `LINK_` node under the part it is pinned to. The clips turn the
two towards each other at every step; at rest they are as modelled.
"""

from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Matrix, Vector

from .. import rig


@dataclass
class Link:
    """A pinned end, and what it points at: `target` is a point in `other`'s frame."""

    node: bpy.types.Object
    other: bpy.types.Object
    target: Vector
    # The pin's axis, in the frame of the node's parent
    hinge: Vector
    rest: Matrix


LINKS = []
SCISSORS = []


def clear():
    LINKS.clear()
    SCISSORS.clear()


def pointed(name, parent, origin, other, target, hinge=(1, 0, 0)):
    """A node at a point of `parent`, its Z along the line to a point of `other`.

    Both points and the hinge's axis are in the world as modelled.
    """
    origin, target, hinge = Vector(origin), Vector(target), Vector(hinge)
    matrix = _aimed(origin, target, hinge)
    node = rig.empty(name, parent, matrix=matrix)
    LINKS.append(
        Link(
            node, other, rig.world_matrix(other).inverted() @ target,
            rig.world_matrix(parent).to_3x3().inverted() @ hinge, node.matrix_basis.copy(),
        )
    )
    return node


def _aimed(origin, target, hinge):
    z = (target - origin).normalized()
    x = (hinge - z * hinge.dot(z)).normalized()
    matrix = Matrix((x, z.cross(x), z)).transposed().to_4x4()
    matrix.translation = origin
    return matrix


def jack(name, barrel_parent, barrel_at, rod_parent, rod_at, hinge=(1, 0, 0)):
    """A telescoping pair: the barrel's node and the rod's."""
    return (
        pointed(f"LINK_{name}_Barrel", barrel_parent, barrel_at, rod_parent, rod_at, hinge),
        pointed(f"LINK_{name}_Rod", rod_parent, rod_at, barrel_parent, barrel_at, hinge),
    )


@dataclass
class Scissor:
    """Two arms pinned to two parts and to each other."""

    upper: bpy.types.Object
    lower: bpy.types.Object
    upper_length: float
    lower_length: float
    # Which way the knee stands, in the upper arm's parent's frame
    knee: Vector


def scissor(name, upper_parent, upper_at, lower_parent, lower_at, knee_at, knee_way, hinge=(1, 0, 0)):
    """The two arms' nodes, each with its Z towards the knee."""
    upper_at, lower_at, knee_at = Vector(upper_at), Vector(lower_at), Vector(knee_at)
    nodes = [
        rig.empty(f"LINK_{name}_{end}", parent, matrix=_aimed(at, knee_at, Vector(hinge)))
        for end, parent, at in (("Upper", upper_parent, upper_at), ("Lower", lower_parent, lower_at))
    ]
    way = rig.world_matrix(upper_parent).to_3x3().inverted() @ Vector(knee_way)
    SCISSORS.append(Scissor(*nodes, (knee_at - upper_at).length, (knee_at - lower_at).length, way))
    return nodes


def settle():
    """Turn every link to where its other end now is."""
    for link in LINKS:
        parent = rig.world_matrix(link.node.parent)
        target = rig.world_matrix(link.other) @ link.target
        _turn(link.node, parent, target, parent.to_3x3() @ link.hinge)
    for scissor_ in SCISSORS:
        _settle_scissor(scissor_)


def _settle_scissor(scissor_):
    parent = rig.world_matrix(scissor_.upper.parent)
    upper = rig.world_matrix(scissor_.upper).translation
    lower = rig.world_matrix(scissor_.lower).translation
    apart = lower - upper
    length = apart.length
    a, b = scissor_.upper_length, scissor_.lower_length
    share = np.clip((a * a - b * b + length * length) / (2 * length), -a, a)
    way = parent.to_3x3() @ scissor_.knee
    way = (way - apart * way.dot(apart) / length**2).normalized()
    knee = upper + apart * share / length + way * np.sqrt(max(a * a - share * share, 0))
    hinge = rig.world_matrix(scissor_.upper).to_3x3().col[0]
    _turn(scissor_.upper, parent, knee, hinge)
    _turn(scissor_.lower, rig.world_matrix(scissor_.lower.parent), knee, hinge)


def _turn(node, parent, target, hinge):
    origin = (parent @ node.matrix_basis).translation
    world = _aimed(origin, target, hinge)
    node.rotation_mode = "QUATERNION"
    # Under a mirrored parent the node keeps a mirroring scale: only the turn
    turned = (parent.inverted() @ world).decompose()[1]
    # The nearer of the two quaternions, so that keys do not go the long way
    if turned.dot(node.rotation_quaternion) < 0:
        turned.negate()
    node.rotation_quaternion = turned
