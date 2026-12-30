"""Covers a square of heights with few triangles: "right-triangulated irregular networks", by Evans and others."""

import numpy


def _reach(errors, rows, columns, down, across):
    """The errors some corners away from each of a grid of them, and none outside of the square."""
    last = errors.shape[0] - 1
    row, column = rows + down, columns + across
    is_inside = (row >= 0) & (row <= last) & (column >= 0) & (column <= last)
    return numpy.where(is_inside, errors[numpy.clip(row, 0, last), numpy.clip(column, 0, last)], 0)


def _settle(heights, errors, weights, rows, columns, end, finer, directions):
    """How far off the middle of a side is from straight between its ends, or whatever needs that middle."""
    down, across = end
    between = (heights[rows - down, columns - across] + heights[rows + down, columns + across]) / 2
    error = numpy.abs(between - heights[rows, columns]) * weights[rows, columns]
    for south, east in directions if finer else ():
        error = numpy.maximum(error, _reach(errors, rows, columns, south * finer, east * finer))
    errors[rows, columns] = error


def _measure(heights, weights):
    """How far off the ground would be without each corner, from the smallest triangles up."""
    errors = numpy.zeros(heights.shape)
    cells = heights.shape[0] - 1
    slanted = ((-1, -1), (-1, 1), (1, -1), (1, 1))
    straight = ((-1, 0), (0, -1), (0, 1), (1, 0))
    side = 2
    while side <= cells:
        half = side // 2
        on_grid, between = numpy.arange(0, cells + 1, side), numpy.arange(half, cells, side)
        finer = side // 4
        for rows, columns, end in ((on_grid, between, (0, half)), (between, on_grid, (half, 0))):
            rows, columns = numpy.meshgrid(rows, columns, indexing="ij")
            _settle(heights, errors, weights, rows, columns, end, finer, slanted)
        rows, columns = numpy.meshgrid(between, between, indexing="ij")
        is_rising = (rows + columns - side) // side % 2 == 1
        for chosen, end in ((is_rising, (half, -half)), (~is_rising, (half, half))):
            _settle(heights, errors, weights, rows[chosen], columns[chosen], end, half, straight)
        side *= 2
    return errors


def triangulate(heights, most_off, weights=1.0):
    """
    Covers all of a square, of 2^n cells a side, within some metres of its heights where a corner is.
    Returns the rows and columns of the corners used, and triangles of three of those, face up. What is
    under the sea is left out. Where a corner has a weight, it may be off by so many times less.
    """
    cells = heights.shape[0] - 1
    errors = _measure(heights, numpy.broadcast_to(weights, heights.shape))
    places = {}
    triangles = []

    def place_of(corner):
        return places.setdefault(corner, len(places))

    # Each is its longest side, from one end to the other, and the tip across from it
    waiting = [((0, 0), (cells, cells), (0, cells)), ((cells, cells), (0, 0), (cells, 0))]
    while waiting:
        start, end, tip = waiting.pop()
        middle = ((start[0] + end[0]) // 2, (start[1] + end[1]) // 2)
        is_smallest = abs(start[0] - tip[0]) + abs(start[1] - tip[1]) == 1
        if not is_smallest and errors[middle] > most_off:
            waiting += [(tip, start, middle), (end, tip, middle)]
        elif max(heights[start], heights[end], heights[tip]) > 0:
            triangles.append((place_of(start), place_of(end), place_of(tip)))
    return numpy.array(list(places), int).reshape(-1, 2), numpy.array(triangles, int).reshape(-1, 3)
