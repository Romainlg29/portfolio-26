# The jet's radar cross-section

`jet.rcs` says how large the jet is to a radar, by the direction it is seen from. The tool
`radar-capture` of [aeronautic](https://github.com/Romainlg29/aeronautic) works it out from
the site's 3D models, on the graphics card, in the X band. `src/rcs.rs` builds it in and reads
it with that project's `aeronautic-radar-cross-section`.

## Capture it again

After a change to the shape of `jet-0.glb` or `stores.glb`, to a rack, to a hardpoint or to
the presets `missiles`, `heavy` and `air`, from the repository's root:

```sh
pnpm --filter portfolio rcs
pnpm --filter portfolio rules
cargo test
```

The first takes some HOURS hours on an Apple M4, and writes this folder's `jet.rcs` when all is done.
`pnpm --filter portfolio rcs --side 17 --views 1` makes a coarse one in two minutes, to see
whether it works. It installs the tool in `target/rcs`, at the commit of the reader in
`Cargo.lock`, and puts the pylons, racks and stores together itself: the page draws those by
code (`apps/portfolio/scripts/capture-rcs.ts`).

The one here was made from the models of commit `dfc41b6` with the tool of `dd673d0`.

## What is in it

| State      | The jet, its wheels up                                                       |
| ---------- | ---------------------------------------------------------------------------- |
| `clean`    | Nothing under the wings, the bay closed                                      |
| `pylons`   | Four bare pylons                                                             |
| `singles`  | A missile on each: long range on the inner ones, short range on the outer    |
| `racks`    | The preset `missiles`: two long range on each inner one, three short outside |
| `heavy`    | The preset `heavy`: a cruise missile on each inner one, a fuel tank outside  |
| `bay open` | The doors open on the six missiles of the preset `air`, nothing on the wings |

A fight adds up what a jet has. Each pylon is a quarter of what `pylons` has more than
`clean`, each load a quarter of what its state has more than `pylons`, and the open bay is what
`bay open` has more than `clean`. So the presets are as they were captured, and what lies
between them is close: the echoes of parts far from each other add up on average.

- A rack counts the same when it is empty. Its flat arms face ahead and are most of what is
  seen from there.
- Which wing something hangs from makes no difference, nor whether a load is a missile or a bomb.
- A wing that broke off adds 1 m² from everywhere, which is a guess: no capture has a torn jet.
- `Airframe_RAM*`, the paint of the body, is taken to swallow 10 dB, which is a guess too.
- The file also has how much an echo flickers. The game leaves that out, or locks would come
  and go.
