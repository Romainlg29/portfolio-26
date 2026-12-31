# The jet's radar cross-section

`jet.rcs` says how large the jet is to a radar, by the direction it is seen from. The tool
`radar-capture` of [aeronautic](https://github.com/Romainlg29/aeronautic) works it out from
the site's 3D models, on the graphics card, in the X band. `src/rcs.rs` builds it in and reads
it with that project's `aeronautic-radar-cross-section`.

## Capture it again

After a change to the shape of `jet-0.glb` or `stores.glb`, to a rack, to a hardpoint or to
the presets `missiles`, `heavy` and `air`, from the repository's root:

```sh
pnpm --filter portfolio rcs --side 33 --views 1
pnpm --filter portfolio rules
cargo test
```

The first takes some 30 minutes on an Apple M4, and writes this folder's `jet.rcs` when all is
done. It installs the tool in `target/rcs`, at the commit of the reader in `Cargo.lock`, and
puts the pylons, racks and stores together itself: the page draws those by code
(`apps/portfolio/scripts/capture-rcs.ts`).

That is half the tool's resolution, and what the file here was made with, from the models of
commit `22bfd8a` with the tool of `3d147c1`. Once the jet's shape has settled, take it at full
resolution, in some 6 hours:

```sh
pnpm --filter portfolio rcs
```

It will change little. For the clean jet of `d309b61`, before its larger control
surfaces, the averages within 30° of the nose, the side, the
tail, below and above were 0.1 to 0.5 dB apart. A quarter (`--side 17`) is up to 2.3 dB off, and
is only good to see whether it works.

## What is in it

| State      | The jet, its wheels up                                                       |
| ---------- | ---------------------------------------------------------------------------- |
| `clean`    | Nothing under the wings, the bay closed                                      |
| `pylons`   | Four bare pylons                                                             |
| `singles`  | A missile on each: long range on the inner ones, short range on the outer    |
| `racks`    | The preset `missiles`: two long range on each inner one, three short outside |
| `heavy`    | The preset `heavy`: a cruise missile on each inner one, a fuel tank outside  |
| `bay open` | The doors open on the six missiles of the preset `air`, nothing on the wings |

The jet's two sides differ a little, so the tool measures both, and the file has both. The
averages within 30° of each axis, in m², where `Side` is the mean of the two:

| State      | Front | Side | Rear | Below | Above |
| ---------- | ----- | ---- | ---- | ----- | ----- |
| `clean`    | 0.079 | 3.89 | 1.59 | 27.5  | 42.7  |
| `pylons`   | 0.107 | 8.74 | 1.61 | 30.3  | 42.7  |
| `singles`  | 0.125 | 10.4 | 1.81 | 32.8  | 42.7  |
| `racks`    | 0.877 | 13.2 | 2.64 | 37.4  | 42.7  |
| `heavy`    | 0.140 | 12.8 | 2.15 | 42.3  | 42.6  |
| `bay open` | 4.07  | 8.42 | 5.58 | 48.7  | 42.3  |

A fight adds up what a jet has. Each pylon is a quarter of what `pylons` has more than
`clean`, each load a quarter of what its state has more than `pylons`, and the open bay is what
`bay open` has more than `clean`. So the presets are as they were captured, and what lies
between them is close: the echoes of parts far from each other add up on average.

- A rack counts the same when it is empty. Its flat arms face ahead and are most of what is
  seen from there.
- Which wing something hangs from makes no difference, nor whether a load is a missile or a bomb.
- A wing that broke off adds 1 m² from everywhere, which is a guess: no capture has a torn jet.
- `Airframe_RAM*`, the paint of the body, is taken to swallow 10 dB, which is a guess too.
- The intakes are bare metal, and most of what a radar sees from ahead with nothing under the
  wings. To line them as well, add `--absorb Intake_Interior=10` to the command above: a
  clean jet would then be found about 20 percent closer.
- The file also has how much an echo flickers. The game leaves that out, or locks would come
  and go.
