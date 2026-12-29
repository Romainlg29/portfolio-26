# The trainer

Teaches the dogfight's AI pilot, on your own computer, with [Burn](https://burn.dev). It writes
`crates/combat/models/pilot.bin`, which the server is built with and the page downloads.

```sh
cd tools/trainer
cargo run --release -- train                 # 20 million choices, from nothing
cargo run --release -- train --resume        # as many more, from where it got to
cargo run --release -- eval                  # the game's model against the scripted bots
cargo run --release -- tune                  # how it had best fly beyond sight
cargo run --release -- tune-reflexes ../../crates/combat/models/pilot.bin   # when it had best shoot
cargo test
sh train-league.sh                           # a long run against a league, see below
```

Then, from the repository's root, `pnpm --filter portfolio rules` hands the models to the page.

The guns-only mode has a model of its own, `crates/combat/models/guns.bin`. `--guns` trains and
tests in that mode; give `train` its own `--run` and `--out`, and start from a model that flies:

```sh
cargo run --release -- train --guns --from ../../crates/combat/models/pilot.bin \
  --run runs/guns --out ../../crates/combat/models/guns.bin
```

There, whatever it chooses, its nose goes for the mark while there is a shot to be had, with the
same hands as the scripted bots' (`bot/gunner.rs`): what it learns is how to get there.

| Option           | What it does                                                         |
| ---------------- | -------------------------------------------------------------------- |
| `--decisions N`  | How many choices to learn from in this run                           |
| `--battle which` | `dogfight`, `bvr` or `both`                                          |
| `--threads N`    | How many fights fly at once, one a core by default                   |
| `--out FILE`     | Where the best model goes. **The default is the game's own**         |
| `--run DIR`      | Checkpoints and curves, `runs/pilot` by default                      |
| `--patience N`   | Stops after N tests in a row without gain, 10 by default. 0 never    |
| `--from FILE`    | A model to start from                                                |
| `--rate R`       | How far each step goes at the start, 0.0007 by default               |
| `--league DIR`   | Models that are flown against too                                    |
| `--against FILE` | The only opponent, to train one that hunts it                        |
| `--rivals DIR`   | Models from before that each test is flown against too               |
| `--gpu`          | Learns on the graphics card (build with `--features gpu`, see below) |

On a Mac mini with an M4 the graphics card learns about twice as fast as the processor, but
only when built with `--features gpu,burn/metal,burn/fusion,burn/autotune`. With `gpu` alone
it is slower than the processor. `GPU=metal sh train-league.sh` does both. The fights are
always flown on the processor.

## What it learns

The network does not move the stick. Five times a second it makes eight choices, and the
game's own autopilot flies them:

| Choice | Ways | What it means                                                |
| ------ | ---- | ------------------------------------------------------------ |
| turn   | 11   | How far left or right of the mark                            |
| climb  | 5    | How steeply, or straight at the mark                         |
| mark   | 2    | Turn from the other jet, or from the missile that comes      |
| power  | 4    | Air brake, cruise, full, reheat                              |
| pull   | 3    | How hard, which costs the pilot stamina                      |
| launch | 5    | From how far off, once locked. One way holds fire            |
| decoys | 4    | None, flares, chaff or both, and only while something comes  |
| target | 3    | The easiest to get at, the nearest, or the one that looks at |

The gun, the helmet lock, the choice of missile, putting out fires and staying off the ground
are reflexes, as in the other bots. It reads only its own view of the fight: what its sensors
do not know, it does not know either. It is told two things:

- 152 numbers about itself (speed, height, weapons, what is broken, fires, leaks, what its
  warnings hear) and about the jet that it goes for. The last 24 are how high it is over the
  ground 1.5, 4 and 10 km off, in eight ways round about.
- A list of up to 12 contacts of 28 numbers each: the other jets, friend or foe, every missile
  and every warning.

## The network, for who knows PyTorch

The actor and the critic are each a small "deep set", and the actor has a memory. One layer of 32, the encoder, reads
every contact by itself, and the maximum over the contacts, place by place, goes beside the
152 numbers into an MLP of 96 × 96 with `tanh`. In PyTorch:

```python
e = torch.tanh(encoder(contacts))                  # [batch, 12, 32]
e = e.masked_fill(~present, -1).amax(dim=1)        # [batch, 32]
x = torch.tanh(first(torch.cat([own, e], dim=1)))  # [batch, 96]
h = gru(x, h)                                      # nn.GRUCell(96, 64), as `Memory` has it
logits = head(torch.tanh(second(torch.cat([x, h], dim=1))))
```

The memory is learned over runs of 16 choices (`SEQUENCE`), each begun with what it held as
the fight was flown: truncated backpropagation through time. The critic has no memory.

The same weights read every contact, so their order does not matter, and one model flies a duel
and a fight of eight. The actor's eight heads are eight independent `Categorical`
distributions. It learns by PPO.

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

1. `src/play.rs` is the environment and the rollout buffer. 512 fights run at once, and
   `weighed` works out GAE.
2. `src/learn.rs` is the update: `Net::forward` is the network, and `grade` has the PPO loss.
3. `crates/combat/src/bot/neural.rs` has the observations and the choices.
4. `crates/combat/src/bot/network.rs` runs the trained network in the game, without Burn, so
   that the page stays small. It is what `model(x)` does under `no_grad`.

## What it trains against

No two fights are alike, or it would learn one of them by heart:

- **Numbers:** under a third are duels, the rest teams of every size up to 4v4, uneven ones,
  three teams at once and free-for-alls of three to six.
- **Opponents:** the latest network, earlier snapshots of it, the scripted rookie, veteran and
  ace, and in `train-league.sh` the models from before. Most have habits of their own
  (`Bot::varied`): how hard they pull, how late they answer, when they launch, how high they
  fly beyond sight. Wingmen are now and then scripted or an earlier self.
- **Place:** anywhere over the map, turned any way, as in the game (`Fight::scattered`).
- **Loads:** the game's own, or missiles and tanks drawn by chance.
- **Starts:** mostly somewhere else beside the others, turned, higher, lower, faster or slower;
  some short of fuel, some with a damaged hull and systems.
- **Sky:** day, night, storm or stormy night, with wind.

The reward is who wins (a draw costs, and within sight so does every moment that the fight
goes on), the hull that each side loses, a little for dodging and for getting
behind, and among many for bringing one down and staying up. Each flare, each bundle of chaff
and each missile that hits nothing costs a little, so that they are not thrown away.

Beyond 12 km the network does not choose. The habits of the scripted bots fly there
(`bot/beyond.rs`), as PPO never learned to shake off a missile that it cannot see. `tune`
searches those habits by the cross-entropy method: it tries 40 sets of them, keeps the best
eight, draws the next 40 around those, and so on. What it prints goes into `Habits::TUNED` in
`beyond.rs`.

Some of what the network chooses is still gated by reflexes: the wait between two launches, how
far to launch, when the gun fires, and how near is in sight. `tune-reflexes` searches those the
same way, the model unchanged. What it prints goes into `Reflexes::default` in `bot/neural.rs`.

## The curves

Each run writes `runs/pilot/curves.csv`, a line a round, and `curves.html`, which draws it and
loads again every 30 seconds: open it in a browser while it trains. It has the duels against each
scripted bot, and the fights of many against aces. The CSV is there for
`pandas` or a notebook. Test fights are flown every 50 rounds, always the same ones. Each test also keeps the
model of that moment in `checkpoints/`, to show later how it got better.

## Against the models from before

The scripted bots are soon beaten, so they no longer tell two good models apart. `rivals/` keeps
models from before, and `eval --rivals rivals/dogfight` (or `rivals/guns`, with `--guns`) flies
duels against each. It also tells what the lost jets were lost to.

`train-league.sh` is the long run: it first trains a hunter whose only opponent is the model as
it is, then the model against the rivals, the hunter and its own earlier selves. It writes to
`runs/league/` and leaves the game's models alone. Copy a `best.bin` over the model in
`crates/combat/models/` once its `eval.txt` is better, and weigh the rookie and the veteran
again, as they are the same network held back.

## When to train again

A model says which observations and choices it was made for (`INTERFACE` in `network.rs`).
Raise that number when either changes: an older model is then left alone, and the bots fly
by their scripts until you train a new one. A model from before the ground was told is still
read, with weights of nothing for what is new, so it flies as it did and can learn from there. A change of the flight or the weapons does not stop
a model from flying, but it may fly worse. `eval` tells.
