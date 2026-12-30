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

There, whatever it chooses, its nose goes for the mark while there is a shot to be had (see
below): what it learns is how to get there.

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
| `--curiosity C`  | What trying other ways is worth, 0.0005 by default                   |
| `--held-back H`  | How far new ways are held back in an older model, 3 by default       |
| `--league DIR`   | Models that are flown against too                                    |
| `--against FILE` | The only opponent, to train one that hunts it                        |
| `--rivals DIR`   | Models from before that each test is flown against too               |
| `--gpu`          | Learns on the graphics card (build with `--features gpu`, see below) |

On a Mac mini with an M4 the graphics card learns about twice as fast as the processor, but
only when built with `--features gpu,burn/metal,burn/fusion,burn/autotune`. With `gpu` alone
it is slower than the processor. `GPU=metal sh train-league.sh` does both. The fights are
always flown on the processor.

## What it learns

The network does not move the stick. Five times a second it makes ten choices, and the
game's own autopilot flies them:

| Choice  | Ways | What it means                                                           |
| ------- | ---- | ----------------------------------------------------------------------- |
| turn    | 15   | How far left or right of the mark                                       |
| climb   | 9    | How steeply, up to near straight up or down, or straight at the mark    |
| mark    | 4    | The other jet's lead, away from the missile, behind the other, or at it |
| power   | 5    | Air brake, part throttle, cruise, full, reheat                          |
| pull    | 6    | How hard, which costs the pilot stamina. The last frees the limiter     |
| launch  | 5    | From how far off, once locked. One way holds fire                       |
| decoys  | 4    | None, flares, chaff or both, and only while something comes             |
| target  | 3    | The easiest to get at, the nearest, or the one that looks at it         |
| missile | 3    | By the range, the short range one or the long range one                 |
| gun     | 3    | As the reflex has it, held back, or fired with the nose only near       |

The helmet lock, putting out fires and staying off the ground are reflexes, as in the other
bots. So is the gun, within what it chose. With guns only, and once its missiles are gone,
its nose also goes for the mark while there is a shot to be had, with the same hands as the
scripted bots' (`bot/gunner.rs`).

It reads only its own view of the fight: what its sensors
do not know, it does not know either. It is told two things:

- 152 numbers about itself (speed, height, weapons, what is broken, fires, leaks, what its
  warnings hear) and about the jet that it goes for. The last 24 are how high it is over the
  ground 1.5, 4 and 10 km off, in eight ways round about.
- A list of up to 12 contacts of 28 numbers each: the other jets, friend or foe, every missile
  and every warning.

## The network, for who knows PyTorch

The actor and the critic are each a small "deep set", and the actor has a memory. One layer of 48, the encoder, reads
every contact by itself, and the maximum over the contacts, place by place, goes beside the
152 numbers into an MLP of 160 × 160 with `tanh`. In PyTorch:

```python
e = torch.tanh(encoder(contacts))                  # [batch, 12, 48]
e = e.masked_fill(~present, -1).amax(dim=1)        # [batch, 48]
x = torch.tanh(first(torch.cat([own, e], dim=1)))  # [batch, 160]
h = gru(x, h)                                      # nn.GRUCell(160, 128), as `Memory` has it
logits = head(torch.tanh(second(torch.cat([x, h], dim=1))))
```

The memory is learned over runs of 32 choices (`SEQUENCE`, six seconds), each begun with what it held as
the fight was flown: truncated backpropagation through time.

The critic only judges while training, so it is told what no pilot knows: how the three nearest
foes really stand, the two nearest missiles that come, how the fight stands, and what the
actor's memory holds. It has no memory of its own, and a `critic.bin` of before this cannot be
resumed. With `--from`, the first 20 rounds teach the critic alone, so that a pilot who already
flies well is not changed by a judge that knows nothing yet.

The same weights read every contact, so their order does not matter, and one model flies a duel
and a fight of eight. The actor's ten heads are ten independent `Categorical`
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
- **Mutants:** now and then an earlier or kept pilot has every weight moved a little by
  chance, so that it flies in ways of its own.
- **Cheats:** a quarter of the others are given more than the game gives anyone: up to 1.2
  times the thrust and the turn, with a pilot who does not tire, up to 1.6 times the hits
  taken before falling, or answers twice as quick and launches sooner. Tests never are.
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

`--from` also takes a model that is narrower or has fewer choices, as those from before. It is
first made as large as this trainer's, with weights of nothing for what is new, so that it
flies as it did, and new ways are all but shut until it has been taught them.

## The curves

Each run writes `runs/pilot/curves.csv`, a line a round, and `curves.html`, which draws it and
loads again every 30 seconds: open it in a browser while it trains. It has the duels against each
scripted bot, and the fights of many against aces. The CSV is there for
`pandas` or a notebook. Test fights are flown every 50 rounds, always the same ones. Each test also keeps the
model of that moment in `checkpoints/`, to show later how it got better.

To find out why a run does not learn, look at these first:

- **`against_start`**, the duels with the model that the run began from. It is the fairest
  sign of learning, as the opponent never changes.
- **`entropy_*`** and **`new_ways_share`**: entropy that climbs with a falling share of wins
  means that `--curiosity` outweighs the rest.
- **`reward_*`**: what the return is made of, so which reward drives it.
- **`explained_variance`**: near 0 the critic foresees nothing, and the steps are noise.

## What it is told of missiles

Of the one that comes, the last three plain numbers tell whether it is after the jet itself, how
soon it would be there, and how fast the line to it turns. The one that comes is the nearest of
those that the missile warning says can reach the jet, so that one aimed at a team mate does not
hide it. Models of before interface 6 are flown with these inputs at nothing, as they were taught.

## Who it learns against

A team is flown by a script 15 % of the time, and by a pilot that does not learn 60 % of the
time: one of `--league` in four cases of five, and otherwise an earlier self. The more one of
the league still wins at a test, the more it is met. A test prints the score against each.
In close fights 60 % are duels besides those of the usual mix.

The bigger dogfight model of the game came out of this, started from a model and continued with
`--held-back 6 --rate 0.0003`, and `--curiosity 0.001` for guns. A longer memory (runs of 64
or 96 choices) was tried too and did not help.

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
by their scripts until you train a new one. Models from before the ground was told, or with
fewer choices, are still read, with weights of nothing for what is new and new ways all but
shut, so they fly as they did and can learn from there. A change of the flight or the weapons does not stop
a model from flying, but it may fly worse. `eval` tells.
