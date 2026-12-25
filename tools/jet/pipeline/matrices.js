// Column-major 4 by 4 matrices of a rigid or scaled frame, as glTF keeps them

/** @returns {number[]} left × right */
export const multiply = (left, right) => {
  const made = new Array(16);

  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;

      for (let at = 0; at < 4; at++) sum += left[at * 4 + row] * right[column * 4 + at];

      made[column * 4 + row] = sum;
    }
  }

  return made;
};

/** The inverse of a matrix whose last row is 0 0 0 1. */
export const invert = (matrix) => {
  const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = matrix;
  const determinant = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
  const rows = [
    [e * i - f * h, g * f - d * i, d * h - g * e],
    [h * c - b * i, a * i - g * c, g * b - a * h],
    [b * f - c * e, d * c - a * f, a * e - d * b],
  ].map((row) => row.map((value) => value / determinant));
  const offset = rows.map((row) => -(row[0] * x + row[1] * y + row[2] * z));

  return [
    rows[0][0], rows[1][0], rows[2][0], 0,
    rows[0][1], rows[1][1], rows[2][1], 0,
    rows[0][2], rows[1][2], rows[2][2], 0,
    ...offset, 1,
  ];
};
