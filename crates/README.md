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

A jet of the class of a Rafale: 9 g, thrust and drag with height and Mach number.
`flies_like_its_class` in `jet.rs` holds its speed, turn and climb to published figures.
What it leaves out: wind, and what the load factor does to a pilot, which is for the page
to show from `loadFactor`.

- **Moments:** the jet is a stiff body. The computer never turns it by itself: it moves the
  elevons, the split rudders and the nozzles, and what those can do depends on the air.
  Slow or high up they have little to push on, and the nozzles do most of it.
- **The computer** keeps the wing under its stall and the load under 9 g. `isLimiterOff`
  lets the nose go past that, for a cobra or a turn on the nozzles. The wing then stalls,
  and the speed is gone. The load is still held.
- **Fuel:** 3,000 kg, or 4,200 in BVR, which are part of its mass. Reheat takes some three times as much as
  full dry thrust, and an empty jet glides.
- **Height:** there is no ceiling. The air of `air.rs` thins out, and with it lift, thrust
  and grip, until the jet falls back.
- **The arena's edge:** whoever leaves it has 30 s to turn back.

- **Long range missile:** needs the radar, and a lock of 1.6 s. Its jet has to go on
  seeing the target until the last 10 km, where its own radar finds it. Hides from both:
  the notch. Draws it off: chaff.
- **Short range missile:** needs the infrared, and a lock of 0.8 s. Then finds its way by
  itself. Flares draw it off, but hardly in reheat.
- **Launch:** from the hardpoint it hung at, where the site's model has it
  (`Hardpoint::place`). It is pushed down, and its motor burns once it is some 4 m below.
  From the bay it only goes 0.35 s after the press, once the doors are open.
- **Flares and chaff:** 48 of each to a jet, one of each at most every 0.4 s.
- **Gun:** 180 rounds, which take their time: aim ahead.
- **The ground:** the Gulf of Porto, in Corsica (`ground.rs`), a height every 50 m in the
  arena and every 200 m round it. Jets, missiles and rounds end in it, and no sensor or
  missile sees through it: a ridge breaks a lock. `../tools/ground` makes `combat/ground`.

## Two battles

`battle.rs` holds what differs between them, and all of it can be tuned there.

|                           | `dogfight`           | `bvr`, beyond visual range |
| ------------------------- | -------------------- | -------------------------- |
| Between the jets at first | 11 km                | 80 km                      |
| Height and speed at first | 4,500 m, 260 m/s     | 9,000 m, 300 m/s           |
| Arena, from its middle    | 12 km                | 60 km                      |
| At most                   | 5 minutes            | 10 minutes                 |
| Fire                      | Held until the merge | Free from the start        |

The queue only pairs pilots who asked for the same one, whoever joins by a code gets the
host's, and both count for the same rating. The playground is a dogfight.

A bot in BVR (`bot/beyond.rs`) flies to what its sensors tell, launches from a share of the
farthest that a missile locks, then turns off to the side while its radar guides it, and
goes low and square to a missile that comes. A rookie does neither of the last two.

## Sensors

The server works them out (`sensors.rs`), and a page is only told what comes of it
(`picture.rs`, `sensors` in a view). Every number is in `sensors::tuning`. None sees through
the ground.

| Sensor   | Where it looks | How far                                                        | What it tells                            |
| -------- | -------------- | -------------------------------------------------------------- | ---------------------------------------- |
| Eyes     | All round      | 5 km                                                           | Everything                               |
| Radar    | 70° each way   | 120 km for 1 m², less with the fourth root of a smaller echo   | Everything                               |
| Infrared | 75° each way   | 45 km, times 2.2 in reheat and up to 1.6 from behind           | A direction, and everything within 10 km |
| DAS      | All round      | Jets 15 km, times the same. Missiles 40 km burning, 8 km after | A direction                              |

- **Echo:** `rcs.rs` reads how large the jet is to a radar, by the direction it is seen from,
  out of `combat/rcs/jet.csv`. It holds an estimate for now: `combat/rcs/README.md` tells how
  to put a measured one in its place. Pylons, an open bay or a stump add 1 m². So a clean jet
  nose on is found at some 57 km, and one with pylons at 120 km.
- **Notch:** a Doppler radar takes what moves less than 45 m/s along its beam for the ground,
  if there is ground within 15 km behind it. So a jet hides by flying square to the radar
  and below it, but not against the sky, nor within 2 km. The missile's own radar is
  fooled alike.
- **Chaff** draws off long range missiles within 3 km, best from a jet that flies square to
  them, and then may also break the lock of the other jet's radar.
- **Silent:** `switchRadar` keeps the radar from being heard, and from finding anything.
- **Radar warning receiver:** hears the other radar within 240 km while that covers the jet,
  and tells a coarse direction and strength: `search`, `track` while it locks a long range
  missile on, `launch` while it guides one or a missile's own radar has taken over. A missile
  that goes by heat is not heard: only the DAS sees it.
- **Tracks:** all sensors make one track of a jet. When the last loses it, the track flies on
  as it was for 10 s, with no `sources` and a growing `ageSeconds`.
- **Selected track:** `selectedTrackId` is the one a lock is being built or held on. There
  are only ever two jets in a fight, so there is nothing to select between, and no data link
  as there are no teams.
- `foe` in a view is the jet itself, for the page to draw. It is `null` while only its
  direction is known. A missile that comes is in `missiles`, with its place, within 8 km, and
  before that only in `missileWarnings`.

Left out: the curve of the earth, clouds, which the rules know nothing of, and that a radar
needs time to sweep.

## Damage

A jet has 100 points of hull, and five parts that break by themselves (`airframe.rs`).
A round strikes the first part on its way. A missile goes off near the jet, not always at
the same place, and breaks what is near. What strikes a wing costs the hull half as much.

| Lost   | What it does                                                                        |
| ------ | ----------------------------------------------------------------------------------- |
| Wing   | A quarter of all lift, far less load and pitch, more drag. Rolls over the stump,    |
|        | gently when level, which the stick has to hold, and hard in a pull                  |
|        | What hung from its outer hardpoint is gone, and a radar sees the stump from far off |
| Engine | Half of the thrust. The nose turns towards it, which the pedals hold                |
| Nose   | The radar, and with it the lock of long range missiles                              |

A part that is hit but not lost already costs some of that, and an engine under half has
no reheat. Without either wing the jet is down. Nothing is repaired in a fight.

A fight lasts five minutes at most, or ten in BVR, and then goes to whoever is less damaged.

## Fire held until the merge

In a dogfight nobody fires gun or missile until the merge, in training, invitations and
ranked fights alike. BVR is there for those who want to fire from afar. The merge is when the jets draw apart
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

| The page says                                                                              | What for                                                                                        |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `hello { token }`                                                                          | First, with `null` for somebody new                                                             |
| `queue`, `host`, `train { skill }`, `join { code }`, each `{ loadout }`                    | `skill` is `rookie`, `veteran` or `ace`. All but `join` take a `battle`, `dogfight` without one |
| `cancel`                                                                                   | Neither waits nor hosts any more                                                                |
| `ready`                                                                                    | It can show the fight, which begins 4 s after both can                                          |
| `controls { number, pitch, roll, yaw, throttle, airbrake, isFiring, isLimiterOff }`                      | One for each step that the page flies, sixty a second                                           |
| `switchWeapon`, `launch`, `releaseDecoy`, `releaseChaff`, `switchRadar`, `leave`, `rename` | `releaseDecoy` lets a flare go                                                                  |
| `subscribe { endpoint, frequency }`, `unsubscribe { endpoint }`                            | Notices, at that address of a push service, `eachTime`, `hourly` or `daily`                     |
| `here`                                                                                     | Once a minute, if there is nothing else, or it is cut off                                       |

`loadout` is `{ assignment, arePylonsFitted }` as the site saves it in `jet-loadout`;
without one the jet has the `air` preset. The controls are `PilotInput` of
`@aeronautic/flight-model`: stick aft, stick right and right pedal positive, throttle up
to 1.1. They are analogue, so a keyboard has to move them over some tenths of a second.

| The server says                                                                 | When                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `welcome { pilot, token, pushKey }`                                             | `token` only for a new pilot                                        |
| `subscribed { isSubscribed, frequency }`                                        | After both of its askings                                           |
| `queued { seconds, pilotsWaiting }`, `hosting { code }`                         |                                                                     |
| `cancelled`, `renamed { callsign }`                                             |                                                                     |
| `matched { fight, mode, battle, side, opponent, isResumed, … }`                 | Also after coming back, for which there are 20 s                    |
| `view { fight, step, phase, seconds, isFireHeld, you, foe, missiles, sensors }` | Those of another `fight` are to be left out                         |
| `events { events }`                                                             | `launched`, `decoyReleased`, `chaffReleased`, `hit`, `missileEnded` |
| `opponentAway { isAway }`, `ended { score, ending, rating }`                    |                                                                     |
| `refused { reason }`, `closing`                                                 | A fight that a restart of the server ends does not count            |

The world is three.js's: metres, y up, a jet along its own -z, attitudes as x, y, z, w.

Both jets have an `airframe` in the view: how whole the left wing, the right wing, the left
engine, the right engine and the nose are, from 1 to 0. Both have `surfaces`: elevons as
they pitch and as they roll, split rudders and air brake, each a share of its travel. One's
own has `fuelKilograms` too.

Without a socket: `/v1/status`, `/v1/leaderboard?limit=`, `/v1/pilots/{id}`, `/health`,
and the recordings below.

## Recordings

Every fight that got off the ground is kept, to show it again and to teach bots. Also one
that was cut short, whose `ending` is then null. None is ever deleted.

- **The file** (`recording.rs`) has all that both pilots did, step by step, so `fly_again`
  flies the same fight to the last bit, and fifteen frames a second, which can be shown
  under any later rules. `RULES` in its header says which rules it was flown by: only the
  same fly it again. Some 200 kB a minute, and 20 minutes at most.
- **The server** keeps `flights/<id>.flight` in `DATA_DIR`, and who flew it in the table
  `flights` of `pilots.db`.
- **A page** flies training by itself. It keeps the last flights in the browser, and sends
  them in for a pilot whom the server knows. The server believes them no further than that
  pilot's own list. All of them together may take up 5 GB.

| Address                            | What for                                                             |
| ---------------------------------- | -------------------------------------------------------------------- |
| `GET /v1/pilots/{id}/flights`      | A pilot's last 50                                                    |
| `GET /v1/flights/{id}`             | A recording                                                          |
| `POST /v1/flights?opponent=<name>` | Sends one in, 6 MB at most, with `Authorization: Bearer <the token>` |

## Hosting

A Compose service from this repository with `crates/server/compose.yaml`, and a domain
on service `combat`, port 8080, with HTTPS. It has to stand behind a proxy that writes
`X-Forwarded-For`, by which it tells visitors apart. It reaches the push services over
HTTPS, and nothing else outside.

| Setting           | What it is for                                                         |
| ----------------- | ---------------------------------------------------------------------- |
| `ALLOWED_ORIGINS` | The sites whose pages may connect, with commas between them            |
| `PORT`            | 8080 in the container, 8788 without one                                |
| `DATA_DIR`        | Where `pilots.db` and the recordings are. Losing it loses all of them  |

Measured with 200 pilots in 100 fights at once: a fifth of one processor core, 16 MB of
memory, and 14 kB a second to each pilot.
