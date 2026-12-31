# What the air does to the jet

`jet.flight` holds the lift, the drag and the moments of the jet at every Mach number and
angle, and what each of its surfaces adds. aeronautic's `flight-capture` works them out from
the page's own model, `apps/portfolio/public/models/jet-0.glb`. `src/aerodynamics.rs` builds the
file in, so replace it, rebuild, run `pnpm rules`, and nothing else has to change.

## Making it again

Needed whenever the shape of the model or of its moving surfaces changes. In aeronautic, at the
commit that `crates/combat/Cargo.toml` names:

```sh
cargo build --release --bin flight-capture
./target/release/flight-capture <this repository>/apps/portfolio/public/models/jet-0.glb \
  --play ANIM_Gear_Retract=1 --without 'PYLON_*' --without 'CKPT_*' \
  --inlet-area 0.53 --inlet-at -2 \
  --centre-of-mass 0,0,1.2 --sharpness 0.4 --friction 0.004 \
  --output <this repository>/crates/combat/flight/jet.flight
```

Then `cargo test -p combat` holds the jet to published figures of its class.

## What was chosen, and why

- **Pylons and stores** are left out: `loadout.rs` adds the drag of what a jet carries.
- **Centre of mass:** 1.2 m behind the model's origin. Slow, the jet is then a little unstable, as
  modern fighters are. At the origin its elevons use up their force to hold the nose up.
- **Sharpness 0.4:** the capture flies its leading edge flaps, which droop as it pulls. At the
  default of 0.5 a hard turn then drags more (0.43 against 0.39 at 25°) and the stall moves out
  to 30°, past what `aerodynamics.rs` holds the jet to. 0.4 keeps both near where they were.
- **Friction 0.004:** a painted jet with gaps, and not a polished one.

## What is not to be trusted

- **Waves near Mach 1.** The capture's theory says too much, and the jet would stop at Mach 1 low
  down. `aerodynamics.rs` keeps half of it, for the Mach 1.13 that its class does.
- **Steep angles with a wide sideslip** are a guess, and so is all that comes past the stall.
