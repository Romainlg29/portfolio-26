"""The engines: intake ducts, fans, tailpipes, nozzles and their heat shields."""

from . import deck, intake, join, nozzle, shading, tailpipe


def build(root, detail, is_joined=True):
    """Both engines under the jet's root, at a level of detail.

    Past the hero's, what never moves apart is one mesh, unless told not to.
    """
    for side in (-1, 1):
        intake.build(root, side, detail)
        tailpipe.build(root, side, detail)
        nozzle.build(root, side, detail)
        deck.build(root, side, detail)
    shading.shade(root, detail)
    if detail and is_joined:
        join.fixed(root)
