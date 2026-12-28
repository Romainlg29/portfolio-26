# The jet's radar cross-section

`jet.csv` says how large the jet is to a radar, by the direction it is seen from. `src/rcs.rs`
builds it in: replace the file, rebuild, and nothing else has to change.

**The table here now is an estimate for play, not measured data.** Whoever replaces it should
say in its comments where the new one comes from.

## Format

```csv
# a comment
azimuth_degrees,elevation_degrees,dbsm
0,0,-13
15,0,-13
```

- `azimuth_degrees`, from -180 to 360: 0 is the nose, 90 the right wing, 180 the tail. The left
  wing is -90 or 270, as you like, but the file may not go round more than once.
- `elevation_degrees`, from -90 (seen from below) to 90 (seen from above).
- `dbsm`, from -100 to 100: decibels over a square metre. 0 is 1 m², -10 is 0.1 m², 10 is 10 m².
- Columns after the third are ignored, and so are empty lines and those that start with `#`.

The rows come in any order, but make a full grid: every azimuth has a row at every elevation.
Steps may be uneven. A grid of 1 degree (361 x 181) is fine, and 721 x 361 rows are the most.

With azimuths from 0 to 180 only, the jet is symmetric and the left is the mirrored right. With
any other azimuth, the file has to give both sides.

Between the samples, the decibels are interpolated. Past the first and last elevation, those
are kept.

`cargo test -p combat rcs` reads the file and tells the line of what is wrong in it. It also
holds the table to a stealthy jet's shape: faint nose, bright beam, tail in between.
