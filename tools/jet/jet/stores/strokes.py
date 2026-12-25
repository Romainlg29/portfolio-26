"""Stencilled capitals and digits, each a few straight strokes."""

import numpy as np

# Points on a grid three wide and five high, from the lower left: `A` to `O` by
# rows from the bottom, so A B C is the foot and M N O the top
GRID = {chr(65 + index): (index % 3 / 2, index // 3 / 4) for index in range(15)}
LETTERS = {
    "A": "AJ JN NL LC GI", "B": "AM MN NL LH GH HF FB BA", "C": "OM MA AC", "D": "AM MN NL LF FB BA", "E": "OM MA AC GH",
    "F": "AM MO GH", "G": "OM MA AC CI IH", "H": "AM CO GI", "I": "BN", "J": "OC CA AD", "K": "AM GO GC", "L": "MA AC",
    "M": "AM MH HO OC", "N": "AM MC CO", "O": "AM MO OC CA", "P": "AM MO OI IG", "Q": "AM MO OC CA HC", "R": "AM MO OI IG HC",
    "S": "OM MG GI IC CA", "T": "MO NB", "U": "MA AC CO", "V": "MB BO", "W": "MA AH HC CO", "X": "AO MC", "Y": "MH HO HB",
    "Z": "MO OA AC", "0": "AM MO OC CA", "1": "BN", "2": "MO OI IG GA AC", "3": "MO OC CA GI", "4": "MG GI OC",
    "5": "OM MG GI IC CA", "6": "OM MA AC CI IG", "7": "MO OB", "8": "AM MO OC CA GI", "9": "IG GM MO OC CA", "-": "GI", ".": "AB",
}
LETTER_WIDTH, LETTER_GAP, STROKE = 0.56, 0.24, 0.13


def strokes(text):
    """The strokes of a line of text one unit high, as (n, 4, 2), and its width."""
    quads, at = [], 0.0
    for letter in text:
        for pair in LETTERS.get(letter, "").split():
            start, end = (np.array(GRID[each]) * (LETTER_WIDTH, 1) + (at, 0) for each in pair)
            along = (end - start) / np.linalg.norm(end - start) * STROKE / 2
            across = np.array([-along[1], along[0]])
            # Short of its ends, as a stencil's bridges leave it: none lies on another
            start, end = start + along, end - along
            quads.append([start - across, end - across, end + across, start + across])
        at += LETTER_WIDTH + LETTER_GAP
    return np.array(quads), at - LETTER_GAP
