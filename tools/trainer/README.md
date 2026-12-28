# The trainer

Teaches the dogfight's AI pilot, on your own computer, with [Burn](https://burn.dev). It writes
`crates/combat/models/pilot.bin`, which the server is built with and the page downloads.

```sh
cd tools/trainer
cargo run --release -- train                 # 20 million choices, from nothing
cargo run --release -- train --resume        # as many more, from where it got to
cargo run --release -- eval                  # the game's model against the scripted bots
cargo test
```

Then, from the repository's root, `pnpm --filter portfolio rules` hands the model to the page.

| Option           | What it does                                                         |
| ---------------- | -------------------------------------------------------------------- |
| `--decisions N`  | How many choices to learn from in this run                           |
| `--battle which` | `dogfight`, `bvr` or `both`                                          |
| `--threads N`    | How many fights fly at once, one a core by default                   |
| `--out FILE`     | Where the best model goes. **The default is the game's own**         |
| `--run DIR`      | Checkpoints and curves, `runs/pilot` by default                      |
| `--gpu`          | Learns on the graphics card (build with `--features gpu`). Not tried |

The networks are small and the fights take most of the time, so try the processor first.

## What it learns

The network does not move the stick. Five times a second it makes seven choices, and the
game's own autopilot flies them:

| Choice | Ways | What it means                                           |
| ------ | ---- | ------------------------------------------------------- |
| turn   | 11   | How far left or right of the mark                       |
| climb  | 5    | How steeply, or straight at the mark                    |
| mark   | 2    | Turn from the other jet, or from the missile that comes |
| power  | 4    | Air brake, cruise, full, reheat                         |
| pull   | 3    | How hard, which costs the pilot stamina                 |
| launch | 5    | From how far off, once locked. One way holds fire       |
| decoys | 2    | Flares and chaff                                        |

The gun, the helmet lock, the choice of missile, putting out fires and staying off the ground
are reflexes, as in the other bots. It is told 96 numbers, all from its own view of the fight:
what its sensors do not know, it does not know either.

## How it learns, for who knows PyTorch

It is PPO, with two MLPs of 96 × 96 and `tanh`: the actor, whose seven heads are seven
independent `Categorical` distributions, and the critic.

| Here                                 | In PyTorch                                              |
| ------------------------------------ | ------------------------------------------------------- |
| `#[derive(Module)] struct Net`       | `class Net(nn.Module)`                                  |
| `device.autodiff()`                  | Tensors with `requires_grad`                            |
| `let grads = loss.backward()`        | `loss.backward()`, but the gradients are returned       |
| `GradientsParams::from_grads`        | Collecting each `p.grad` of `model.parameters()`        |
| `optimiser.step(rate, model, grads)` | `optimiser.step()`, which here gives back the new model |
| `tensor.gather(1, chosen)`           | `tensor.gather(1, chosen)`                              |
| `into_scalar()`                      | `.item()`                                               |

There is no `zero_grad`: each backward pass has its own gradients.

Where to read:

1. `src/play.rs` is the environment and the rollout buffer. 512 fights run at once. A rollout is
   128 choices of each, then `weighed` works out GAE.
2. `src/learn.rs` is the update: `grade` has the whole PPO loss.
3. `crates/combat/src/bot/neural.rs` has the observations and the choices.
4. `crates/combat/src/bot/network.rs` runs the trained network in the game, in forty lines and
   without Burn, so that the page stays small. It is what `model(x)` does under `no_grad`.

Half of the fights are against itself, a fifth against earlier selves, and the rest against the
scripted rookie, veteran and ace. The reward is who wins, the hull that each loses, and a little
for getting behind the other one.

## The curves

Each run writes `runs/pilot/curves.csv`, a line a round, and `curves.html`, which draws it and
loads again every 30 seconds: open it in a browser while it trains. The CSV is there for
`pandas` or a notebook. Test fights are flown every 25 rounds, always the same ones.

## When to train again

A model says which observations and choices it was made for (`INTERFACE` in `network.rs`).
Raise that number when either changes: an older model is then left alone, and the AI bot flies
as the ace does until you train a new one. A change of the flight or the weapons does not stop
a model from flying, but it may fly worse. `eval` tells.
