# The dogfight

Three crates in the image of `cats`: rules that know nothing of a network, a server
that runs them, and the same rules for the page.

| Folder   | What it holds                                                                   |
| -------- | ------------------------------------------------------------------------------- |
| `combat` | The fight: flight, sensors, missiles, gun, decoys, a bot, and what a pilot sees |
| `server` | Pilots, the ranked queue, invitations, running fights, ratings (axum, SQLite)   |
| `page`   | `combat` as WebAssembly, for `apps/portfolio/src/dogfight` (`pnpm rules` there) |

```sh
cargo run                       # on port 8788, with its pilots in ./data
cargo test
cargo clippy --all-targets
docker compose -f crates/server/compose.yaml up --build
```

## Who decides what

The server decides everything. A page sends what its pilot holds (`controls`) and
presses, never where its jet is. The fight goes on sixty times a second, and each
pilot gets a `view` of it twenty times a second. The other jet is `null` in there
while nothing aboard sees it, so a changed page finds out no more than an honest one.

`combat` compiles to `wasm32-unknown-unknown` and works out its sines itself, so that a
page can fly its own jet ahead of the server by the same rules, and correct it by
`acknowledged`. For the two to agree, a fight flies one step by each `controls` it gets:
`hands.rs` keeps those that come early for the next step, as a line never brings them
evenly, and lets go of some when too many wait.

## The flight

A jet of the class of a Rafale: 9 g, a fly-by-wire computer that never lets it stall,
thrust and drag with height and Mach number. `flies_like_its_class` in `jet.rs` holds
its speed, turn and climb to published figures. What it leaves out: fuel, wind, and what
the load factor does to a pilot, which is for the page to show from `loadFactor`.

Ranges of radar and missiles are far shorter than real ones, as the arena is 12 km in
radius.

- **Long range missile:** needs the radar, and a lock of 1.6 s. Its jet has to go on
  seeing the target until the last 3.5 km. Hides from it: flying square to it, with decoys.
- **Short range missile:** needs the infrared, and a lock of 0.8 s. Then finds its way by
  itself. Decoys work, but hardly in reheat.
- **Launch:** from the hardpoint it hung at, where the site's model has it
  (`Hardpoint::place`). It is pushed down, and its motor burns once it is some 4 m below.
  From the bay it only goes 0.35 s after the press, once the doors are open.
- **Decoys:** 48 to a jet, one at most every 0.4 s.
- **Gun:** 180 rounds, which take their time: aim ahead.
- **The ground:** the Gulf of Porto, in Corsica (`ground.rs`), a height every 50 m in the
  arena and every 200 m round it. Jets, missiles and rounds end in it, and no sensor or
  missile sees through it: a ridge breaks a lock. `../tools/ground` makes `combat/ground`.
- **Pylons**, or a bay that has just launched, more than double the range at which a
  radar sees the jet.

## Damage

A round flies through the jet itself (`airframe.rs`), which is 18 ellipsoids: skin, wings,
engines and what lies inside them. It strikes what is on its way, first the skin and then,
weaker each time, what is within 3 m behind, or nothing at all: a round between a wing and
the fin is a miss. A missile's fragments reach all that is near, less with the square of
the distance and less behind something else. A round does 14 points.

| Struck             | Points | What it does                                                             |
| ------------------ | ------ | ------------------------------------------------------------------------ |
| Wing               | 62     | Less lift, load and pitch, more drag, and it rolls to that side. Lost, a |
|                    |        | quarter of all lift goes, with its outer store, its tank and most of its |
|                    |        | elevon, and a radar sees the stump from far off                          |
| Engine             | 34     | Less thrust, no reheat under half, then none. The nose turns towards it  |
| Nose               | 27     | The radar, and with it the lock of long range missiles                   |
| Elevon             | 26     | Less roll and pitch, and a jet out of balance                            |
| Fin                | 45     | The nose hardly finds back into the wind, and the pedals do little       |
| Tank, wing or body | 40, 60 | Fuel runs out, up to 25 kg/s. The jet gets lighter, and without any fuel |
|                    |        | both engines stop                                                        |
| Hydraulics         | 24     | Every surface has less force. Dry, 22 % of it is left                    |
| Avionics           | 24     | The radar, and a slower answer to the stick                              |
| Pilot              | 14     | Stands less load. Dead, the jet is down                                  |

Fire (`tanks.rs`) may break out where an engine or the body's tank is struck. An engine's
fire grows with the throttle, wears the engine, the elevon beside it and the hydraulics, and
goes out once the engine is dead or the lever is pulled back for long enough. A fire of the
body's tank is fed by its leak, and sooner or later the jet is gone.

The hull has 100 points, which strikes on the skin and fires take. A jet is down without
hull, without either wing or without its pilot. Nothing is repaired in a fight.

The page never says what was struck, on either jet. The pilot has the jet's own behaviour,
the sound, the shake and the cautions of the cockpit for that.

A fight lasts five minutes at most, and then goes to whoever has more hull left.

## Fire held until the merge

Nobody fires gun or missile until the merge, in training, invitations and ranked fights
alike, as there is no fight beyond visual range yet. The merge is when the jets draw apart
within 2 km of each other, so have passed. Locks and decoys work meanwhile. Nothing else frees
it: whoever stays away only runs out the five minutes. `isFireHeld` in a view says whether it
is still held. Bots pass 250 m aside.

## Playground

To get the feel of the jet, a pilot flies alone (`Fight::range`), in the page only: free
flight, drones that circle level at 4,000 m and
some 210 m/s, 2.5 km in radius, or a bandit that dodges and drops flares.
Nobody shoots back. There is no clock, a target that is down is followed by the next after
4 s, and spent rounds, flares and missiles come back after 5 s. Only the ground, the edge
of the arena and giving up end it. Running into a target does not.

## Ranked

Glicko-2 (`rating.rs`, tested by the example of its paper). The queue looks near a
pilot's own rating first and anywhere after 45 seconds. Two from one address meet
at once unless somebody else fits. Whoever finds nobody can train against a bot and stay
in the queue. The page offers one after 20 s of waiting, and the ranked fight takes over
when somebody comes.

Nobody can tell two friends in one home from one visitor with two devices. So three
fights a day within an address are rated, and ten between the same two pilots anywhere
(`stakes.rs`). The rest are `friendly` and change no rating.

There are no accounts. A new pilot gets a token, which the page keeps, and a drawn
callsign: nobody types a name, so there is nothing to moderate. The server keeps only a
hash of the token.

## Notices

Whoever asked for it is told when somebody looks for a ranked fight, also with no page
open, by web push (`notices.rs`). After 30 seconds without an opponent, one notice goes
to every subscriber who is not in a fight or looking for one. Each chooses to hear of it
every time, once an hour at most or once a day at most. Whoever leaves the queue and
comes back is not told of again for 5 minutes (`news.rs`). A push service that says a
subscriber is gone has them forgotten.

The page says where its browser takes notices, so the server sends to the known push
services only (`SERVICES`). A notice is empty: its words are in
`apps/portfolio/public/dogfight-notices.js`. The key that signs them is made at the first
start and kept in `pilots.db`. A page that finds another key subscribes anew.

## The protocol

JSON over `/v1/play`. `protocol.rs` is the truth of it.

| The page says                                                           | What for                                                                    |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `hello { token }`                                                       | First, with `null` for somebody new                                         |
| `queue`, `host`, `train { skill }`, `join { code }`, each `{ loadout }` | `skill` is `rookie`, `veteran` or `ace`.                                    |
| `cancel`                                                                | Neither waits nor hosts any more                                            |
| `ready`                                                                 | It can show the fight, which begins 4 s after both can                      |
| `controls { number, pitch, roll, yaw, throttle, airbrake, isFiring }`   | One for each step that the page flies, sixty a second                       |
| `switchWeapon`, `launch`, `releaseDecoy`, `leave`, `rename`             |                                                                             |
| `subscribe { endpoint, frequency }`, `unsubscribe { endpoint }`         | Notices, at that address of a push service, `eachTime`, `hourly` or `daily` |
| `here`                                                                  | Once a minute, if there is nothing else, or it is cut off                   |

`loadout` is `{ assignment, arePylonsFitted }` as the site saves it in `jet-loadout`;
without one the jet has the `air` preset. The controls are `PilotInput` of
`@aeronautic/flight-model`: stick aft, stick right and right pedal positive, throttle up
to 1.1. They are analogue, so a keyboard has to move them over some tenths of a second.

| The server says                                                        | When                                                     |
| ---------------------------------------------------------------------- | -------------------------------------------------------- |
| `welcome { pilot, token, pushKey }`                                    | `token` only for a new pilot                             |
| `subscribed { isSubscribed, frequency }`                               | After both of its askings                                |
| `queued { seconds, pilotsWaiting }`, `hosting { code }`                |                                                          |
| `cancelled`, `renamed { callsign }`                                    |                                                          |
| `matched { fight, mode, side, opponent, isResumed, … }`                | Also after coming back, for which there are 20 s         |
| `view { fight, step, phase, seconds, isFireHeld, you, foe, missiles }` | Those of another `fight` are to be left out              |
| `events { events }`                                                    | `launched`, `decoyReleased`, `hit`, `missileEnded`       |
| `opponentAway { isAway }`, `ended { score, ending, rating }`           |                                                          |
| `refused { reason }`, `closing`                                        | A fight that a restart of the server ends does not count |

The world is three.js's: metres, y up, a jet along its own -z, attitudes as x, y, z, w.

Both jets have an `airframe` in the view: how whole the left wing, the right wing, the left
engine, the right engine and the nose are, from 1 to 0.

A jet that is damaged inside also has a `damage`: `systems`, how whole the left elevon, the
right elevon, the fin, the left tank, the right tank, the body's tank, the hydraulics, the
avionics and the pilot are; `fires`, how hard the left engine, the right engine and the
body's tank burn; and `leaks`, how fast the left, the right and the body's tank lose fuel,
all from 0 to 1. A `hit` tells its `place`, in the frame of the jet that was struck.

Without a socket: `/v1/status`, `/v1/leaderboard?limit=`, `/v1/pilots/{id}`, `/health`.

## Hosting

A Compose service from this repository with `crates/server/compose.yaml`, and a domain
on service `combat`, port 8080, with HTTPS. It has to stand behind a proxy that writes
`X-Forwarded-For`, by which it tells visitors apart. It reaches the push services over
HTTPS, and nothing else outside.

| Setting           | What it is for                                                         |
| ----------------- | ---------------------------------------------------------------------- |
| `ALLOWED_ORIGINS` | The sites whose pages may connect, with commas between them            |
| `PORT`            | 8080 in the container, 8788 without one                                |
| `DATA_DIR`        | Where `pilots.db` is. Losing it loses all ratings and who gets notices |

Measured with 200 pilots in 100 fights at once: a fifth of one processor core, 16 MB of
memory, and 14 kB a second to each pilot.
