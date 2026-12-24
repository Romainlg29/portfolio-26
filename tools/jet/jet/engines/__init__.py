"""The engines: intake ducts, fans, tailpipes, nozzles and their heat shields."""

from . import deck, intake, nozzle, shading, tailpipe


def build(root, detail):
    """Both engines under the jet's root, at a level of detail."""
    for side in (-1, 1):
        intake.build(root, side, detail)
        tailpipe.build(root, side, detail)
        nozzle.build(root, side, detail)
        deck.build(root, side, detail)
    shading.shade(root, detail)
