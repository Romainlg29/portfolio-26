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

What the air does to the jet comes from the shape of the page's own model: aeronautic's
`flight-capture` works it out once, into `combat/flight/jet.flight`, and `aerodynamics.rs`
reads it. `combat/flight/README.md` tells how to make it again after the model's shape or its
moving parts change, and what was corrected. Mass, fuel and engines are of the class of a
Rafale: 9 g, and thrust with height and Mach number. `flies_like_its_class` in `jet.rs` holds
its speed, turn and climb to published figures.
What the load does to the pilot is `pilot.rs`: the jet carries
their `stamina`, and the page darkens the sight by it.

- **Moments:** the jet is a stiff body. The computer never turns it by itself: it moves the
  elevons, the split rudders and the nozzles, and what those can do depends on the air.
  Slow or high up they have little to push on, and the nozzles do most of it.
- **No fin:** by itself it would swap ends, and only the rudders and the nozzles keep it
  straight. A fast roll while it pulls throws its nose aside, so the computer lets it roll
  slower the harder it pulls, and slip no further than it can hold.
- **The computer** keeps the wing under its stall and the load under 9 g. `isLimiterOff`
  lets the nose go past that, for a cobra or a turn on the nozzles. The wing then stalls,
  and the speed is gone. The load is still held, to 13 g instead of 9.
- **The pilot:** has a `stamina` from 1 to 0. Five and a half g cost nothing. More drains it, the
  faster the more, and pushing past -1.5 g does too. As it runs low the pilot can pull less
  and less, down to some 6 g. Who still pulls at 0 faints: for 1.5 seconds it is below 0,
  nobody holds the stick or the trigger, and then they wake with 0.3. Level flight brings
  all of it back in fifteen seconds. Bots tire by the same rule, pull less the less they
  have left, and never switch the limiter off.
- **Fuel:** 3,000 kg, or 4,200 in BVR, and 950 more in each tank under a wing. It is part
  of the jet's mass. Reheat takes some three times as much as full dry thrust, a holed tank
  loses its share, and an empty jet glides.
- **Height:** there is no ceiling. The air of `air.rs` thins out, and with it lift, thrust
  and grip, until the jet falls back.
- **Weight:** the wings bear their 9 g with 20,000 kg, and fewer with more. What hangs under
  them counts more than twice, so two full tanks take a jet to some 7.5 g, and it has nearly
  all of it back once they are empty. It also rolls slower, by how heavy and how far out it
  hangs: 4.5 rad/s clean, 3 with full tanks on the outer pylons. The same loads make it answer
  later. With more on one side, a pull leans it that way.
- **Near its stall**, from 16° on, the air breaks away from the wing: the lift comes and goes
  and the jet rocks, the more the nearer. `wind::buffet` has from where to where.
- **The arena's edge:** whoever leaves it has 30 s to turn back.

- **Long range missile:** needs a lock of 1.6 s by any sensor, or the pilot's eyes. Over the
  datalink it is told where the target is by whatever its jet has of it, and flies by inertia
  on the last it was told once nothing has it. From 10 km on only its own radar and its jet's
  guide it, and there the notch hides from both. Draws it off: chaff. Turns at up to 40 g and reaches Mach 3.3 at 5,000 m, Mach
  4.4 when fired high and fast.
- **Short range missile:** goes by heat, and needs the infrared sensor or the DAS, and a lock
  of 0.8 s. Its own seeker finds a jet within 10 km nose on, and farther off from behind or in
  reheat, as `heat` in `sensors.rs` has it. Its jet has to go on seeing one that is farther.
  Flares draw it off, but hardly in reheat. Turns at up to 50 g, and reaches Mach 3.3.
- **Over the shoulder:** launched at what is beside or behind its jet, a short range missile
  falls clear, swings its nose up to 90° off its way and has its motor push it round. The DAS
  leads it until its seeker faces the target. The turn takes most of its motor's burn, so it
  then flies slower, and is easier to outrun or to outturn. A long range one, launched more
  than 60° off the nose, pulls round with its fins alone. Straight behind, at 4 or 8 km, it
  still misses.
- **In flight:** a missile weighs less as it burns, then coasts and slows down in the air,
  sooner when low. Its fins need speed and thick air for their full load, and a hard turn
  costs speed. So it seldom misses who breaks at 9 g well within its range, and never gets to
  who has made it fly far enough first.
- **Fuse:** it goes off where it is nearest to its target, within 10 m (long range) or 7 m.
- **Launch:** from the hardpoint it hung at, where the site's model has it
  (`Hardpoint::place`). It is pushed down, and its motor burns once it is some 4 m below.
  From the bay it only goes 0.35 s after the press, once the doors are open.
- **Racks:** two or three of a kind at one hardpoint, under the wings only. They let go one
  by one, each from its own place, the lowest first. An empty rack stays, with its weight
  and its drag, until its wing goes.
- **Flares and chaff:** 48 of each to a jet, one of each at most every 0.4 s.
- **Gun:** 180 rounds, 28 a second, which take their time: aim ahead. From dead astern it takes
  some 4 to 11 hits to bring a jet down, by where they strike. A page can have its flight computer help to aim: while the trigger is
  held with the nose near the sight's mark, it flies onto it and lets the rounds go once they
  would hit (`apps/portfolio/src/dogfight/combat/GunAid.ts`).
- **The ground:** all of Corsica (`ground.rs`), a height every 50 m about the Gulf of Porto,
  where jets meet, and every 100 m elsewhere. The map ends 120 km from there, for every
  battle (`MAP_METERS`). Jets, missiles and rounds end in it, and no sensor or
  missile sees through it: a ridge breaks a lock. `../tools/ground` makes `combat/ground`.

## The switches in the cockpit

What the pilot has switched is a number in `controls.switches`, a bit for each switch that
does not stand as a fight begins with it: `Switches` in `systems.rs`, and `jetSwitches.ts` in
the page. `Systems` has what comes of it, and a jet whose switches nobody touches flies as if
there were none, to the bit.

| Switch                      | What it does in the air                                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Engine 1, engine 2          | Off, it runs down in 3 s, and the jet is pulled to its side. On, it is back in 9 s, if it can be lit                       |
| Engine master               | Shuts the fuel to both                                                                                                     |
| Ignition                    | What burns goes on. What is out stays out                                                                                  |
| Engine control on secondary | No reheat, and an engine 2.5 times as slow to answer                                                                       |
| Fuel boost                  | Without it no reheat, at most 90 % throttle, and 60 % over 6,000 m. An engine starves in a push below 0 g                  |
| Generators, battery, APU    | Without a generator that turns or the APU, no radar, helmet, DAS, jammer or laser. Without the battery too, no weapon goes |
| Fuel dump                   | 25 kg a second, down to 700 kg                                                                                             |
| Landing gear                | Down in 4 s, and brakes hard. Over 300 knots it wears until it jams                                                        |
| Anti-ice                    | Off in a storm's cloud, ice takes up to 60 % of the thrust in 75 s. It melts in 12 s                                       |
| Cabin air, oxygen           | Without them the pilot blacks out sooner in thin air, and faints high up                                                   |
| G suit                      | Without it the pilot bears less load                                                                                       |
| Jammer                      | Other radars find the jet later. It is found by who comes near, and missiles go for its noise in the notch                 |
| Laser                       | Armed, the infrared sensor has a range from farther off                                                                    |
| Emergency jettison          | Drops all that hangs under the wings                                                                                       |

An engine is lit by a spark, with fuel, below 12,000 m, and with air to turn it: 140 m/s of
wind, the APU, or the other engine. The stick needs the pumps on the engines: with none
turning the APU gives most of their force, and what is left without it is less than half.

## Wind and rough air

`wind.rs` works out how the air moves from a number (`windSeed` in a view), the sky, the place and
the step. Nothing of it is drawn as the fight goes on, so both pilots are in the same air, the
page flies ahead of the server in it, and a recording flies again in it. The number tells
nothing of the seed that decoys and hits are drawn from.

- **Wind:** 2 to 8 m/s at the sea and 12 to 28 at 10 km, half as much again in a storm, from any
  side. It carries jets and missiles along, so a fight goes on in it as on a still day. Over the
  ground, and for a radar's notch, they go another way than their noses point. Speed and Mach on
  the display are those through the air.
- **Gusts:** `roughness`, in m/s as a root mean square: 0.35 in calm air, up to 0.95 more over warm
  ground (0.45 at night) that is gone 1,500 m above it, 3 more in a storm up to its top, and 1.5
  more inside its cloud. They lift the jet and roll it, and the flight computer only learns of it
  as it happens. In a storm that is some 0.3 g, and up to 1 g now and then.
- **Left out:** missiles feel the wind but no gusts, and rounds neither.

A fight only has wind if it was asked for (`Fight::in_wind`). The server and the page always do.
Recordings from before, and tests, have still air. An older server says no `windSeed`, and its
page flies in still air as well.

## Airfields

Ajaccio, Bastia, Calvi, Figari and Solenzara have their real runways, in `ground/airfields.json`:
where each end is, how high, and how wide it is. `airfield.rs` reads them for the fight, the
server and the page. `../tools/ground` levels the land under them, to an even slope from one end to
the other and 75 m to both sides. Each one's `pads` are what else is even: the ground under its taxiways
and where jets are parked, in metres along the runway from its middle and to the right of it.

`wheels.rs` is what carries a jet there, on a gear that is all the way out:

- **The legs** are springs that get harder the deeper they go, and take less of the bounce out of a hard landing
  than of a soft one. What happens goes by how fast a jet comes down:

  | Down, m/s | What the jet does                                                         |
  | --------- | ------------------------------------------------------------------------- |
  | Up to 2   | Stays down, or nearly                                                     |
  | 2 to 5    | Bounces, by up to some 3 m                                                |
  | About 6   | Bursts its tyres                                                          |
  | From 6.5  | Loses its main legs, then the nose leg, and slides to a stop on its belly |
  | From 11   | Crashes                                                                   |

- **A bounce** comes down again by itself: with the lever at idle, low over an airfield and with its gear out, the computer
  holds a little less than the jet's weight (`eased`).
- **Tyres** also wear when the jet comes down aslant or rolls at over 105 m/s, and legs by the same or by fast
  rolling on grass. A burst one rolls on its rim, which grips less and pulls to its side.
- **Rolling:** the pedals steer the nose wheel, less so the faster it goes. The air brake brakes the wheels too, as does
  an idle throttle. Tyres grip less on the grass beside the runway.
- **Elsewhere** than on an airfield, up to 600 m beside its runway and 300 m past its ends, no wheel carries.
- On the ground the lever does not fold the legs.
- **In the wind** a jet that stands has no angle of attack, up to 15 m/s of air: a wind from behind would be a
  stall otherwise, and shake its pilot.

`belly.rs` is what the rest of a jet does on the ground, for one without its gear or with a leg gone. The belly, the nose, the
tail and the wings' tips give way a little, slow the jet down, and grind themselves away: a tip its wing, and the nose its
radar. Only what is driven in by 40 cm is a crash.

What is broken is kept in `Systems::legs` and `Systems::tyres`. Others see it, and a recording keeps it, as a bit for each
(`Systems::broken`). All else is worked out anew at each step.

`fight/service.rs` is the crew. A jet that stands on an airfield with its throttle idle gets, all
at once:

| What               | How fast                                                                    |
| ------------------ | --------------------------------------------------------------------------- |
| Fuel               | 250 kg a second, to as much as it began with                                |
| Gun, flares, chaff | A crate each half a second: 12 rounds, 4 flares or 4 of chaff               |
| Missiles           | One each 2 s, where it hung                                                 |
| Repairs            | Hull, airframe, systems, a jammed gear or bay, wheels: all of it after 12 s |

A jet on its belly gets it too, and is put back on its wheels once it is mended. It stops as soon as the jet moves or its throttle is up, and can be shot at meanwhile. The view's
`you.serviceSeconds` is what is left of it, 0 when the jet is ready, and null when nobody is at it.
Bots do not land.

## Locking

A missile is only launched at a locked jet. There are two ways to a lock
(`fight/lock.rs`), and `you.lockOn` in a view says which holds, by which sensor, and how far
it has come.

- **Boresight**, what there is without the helmet: the lock builds by itself while the
  chosen missile's sensor has the jet, anywhere that it covers and however near, but no farther
  off than the missile's range. For heat that is the infrared sensor ahead and the DAS all round.
  For a long range missile it is any sensor, the radar first. It runs out twice as fast as it builds once that is over.
- **Helmet:** the pilot looks at the jet and presses `lock`. Whatever radar, infrared or DAS has, or for a long range missile the eyes,
  within 8° of the head's direction is taken (`helmetRadians`, the circle on the visor), and
  held wherever the head and the nose go, for as long as one of the two has it. A press
  with another jet nearer to where the head points takes that one, and else it drops it. It goes by the chosen missile's sensor where that has the jet, and else by
  the other, after the old lock has run out. For a short range missile a lock by one is of no
  use to the other: it builds anew. A long range one keeps it. A radar lock is heard by the other jet as `track`, one by heat is not.

A lock builds at angles, and near by, where no launch is allowed. A pass that is too close
only holds the launch back, and the lock is still there after it. The launch is allowed so
far from the nose, by either lock:

| Missile     | From the nose | Its seeker turns to |
| ----------- | ------------- | ------------------- |
| Long range  | All round     | 1.25 rad            |
| Short range | All round     | 1.3 rad             |

No missile can come round in time to what is close behind. Its nearest launch is
300 m up to square to the nose, and from there grows to 2,500 m straight behind
(`least_meters_at`).

`you.launchRefusal` says why the chosen missile cannot go now, the first of `noMissile`,
`fireHeld`, `noRadar` or `noHeat`, `tooClose`, `tooFar`, `offAxis`, `noLock`, `reloading`, and
is left out when it can. `you.lock` counts up to 1 towards a launch as before, and stays 0
while the missile cannot get there, so that a page says to shoot only when it can. Until the
missile's sensor has the jet, the refusal is `noRadar` or `noHeat` and tells nothing of how far
off or where it is.

A page from before the helmet never sends `lock`, and has boresight as it always was. A
server from before takes no notice of `lock`, and says nothing of `lockOn`: a page then has
`helmetRadians` 0, and draws no circle. Bots make less of the wide cone than
they could, to stay as good as their skill. They launch a long range missile only by radar, within
0.6 rad (scripts) or 1.05 rad (the network) of the nose, and a short range one within 0.9 rad.
Farther off with the short range missile a veteran takes 2.3 s to look over and take the jet with
the helmet, an ace 1.5 s, and a rookie only points.

## Three battles

`battle.rs` holds what differs between them, and all of it can be tuned there.

|                           | `dogfight`           | `bvr`, beyond visual range | `guns`               |
| ------------------------- | -------------------- | -------------------------- | -------------------- |
| Between the jets at first | 11 km                | 80 km                      | 6 km                 |
| Height and speed at first | 4,500 m, 260 m/s     | 9,000 m, 300 m/s           | 4,500 m, 260 m/s     |
| At most                   | 5 minutes            | 10 minutes                 | 5 minutes            |
| Fire                      | Held until the merge | Free from the start        | Held until the merge |
| What hangs from the jets  | What the pilot chose | What the pilot chose       | Nothing              |

With `guns` every jet is clean, without so much as a pylon, whatever its pilot asked for
(`Terms::allowed`). So all are alike, and only the flying decides.

The queue only pairs pilots who asked for the same one, whoever joins by a code gets the
host's, and all count for the same rating. The playground is a dogfight.

A bot in BVR (`bot/beyond.rs`) flies to what its sensors tell, launches from a share of the
farthest that a missile locks, then turns off to the side while its radar guides it, and
goes low and square to a missile that comes. A rookie does neither of the last two.

With guns only a scripted bot (`bot/gunner.rs`) reckons where the other jet will be when its
rounds are there, by the turn that it sees it fly, and leads its nose along with that. It takes
power off to turn in less room and not to shoot past, and swerves for a jet that it would run
into. The better the bot, the more it minds the other one's turn, and the slower it dares to
fly.

## Who flies by a network

In free training and in rooms the rookie, the veteran and the ace all fly by the trained
network within sight (`models/pilot.bin`, and `models/guns.bin` with guns only), and an ace with
all of it. The network is far better than the scripts of the easier levels, so it is dulled
for them (`Reflexes::of` in `bot/neural.rs`): a rookie makes up its mind every two and a half seconds,
pulls far less hard, waits long between launches and drops no decoys, a veteran somewhat less of each.
Against the script of its level with no launch limit, a
veteran so wins about half of its duels, and a rookie about a third. Once
its missiles are gone, whatever its level, its nose goes for a gun shot as the scripted bots' do. In a fight of three sides or more, or of teams of four, an ace draws its
choices less sharply, so that the many who shoot at it foresee it less. With
guns only, where aiming asks for the exact choice, it draws them more sharply instead.

A bot launches a missile only at one near enough to its nose for its level: a rookie within
45 degrees each way, a veteran within 100, an ace all round. Scripted or trained, it holds the
shot until then. A pilot's own jet has no such limit. Lessons keep the
scripts for their opponents, but for the last one.

Within sight a fight of the game opens head-on: each flies at the other one and passes it on
the right, and the network takes over once they have met, or as soon as a missile comes. Left
to itself the dogfight model dives away at once, and the two never cross.

## Among many

`fight/group.rs` has up to eight jets in one fight, each for itself or in teams. The server's
rooms open one, see "Rooms".

- **Sides:** each jet has a number, from `one` to `eight`, and a team goes by the first of its
  jets. Between two, that is the jet itself, so an outcome's `winner` means the same.
- **The end:** who is lost stays out, and the last team with a jet in the air wins. It lasts
  10 minutes at most. Then the team with the most jets left wins, and among those the one that
  has taken the least damage, for which a jet that is lost counts whole.
- **The start:** the teams stand all round the middle, noses to it, those of one team abreast.
  Where fire is held, the first two enemies who pass each other free it for all, or else the
  first 20 seconds. Each begins with the jet across from it as its target, if that is an enemy.
- **The target:** each pilot goes for one jet, and `foe`, the lock and every launch are about
  that one. `select { id }` takes another that there is a track of, and drops the lock. So
  does the helmet lock on another one in its circle. One is only chosen for the pilot while
  there is no track of their own. A missile stays with the jet that it was launched at.
- **Friends:** those of one team always know where the others are, and there is no track of
  them. Rounds go by them, and no warning tells of their missiles. But who flies into a friend
  is lost with them.
- **Bots** change over to a jet that is far easier to get at, unless they are locked on
  (`bot/target.rs`).

Measured with eight bots: 40 to 100 µs for a step, so a fight takes some half a percent of a
core, and 2.5 to 4 kB for a view.

## Rooms

`server/src/rooms.rs` has the rooms in which up to eight meet for a fight among many. Its
opener says what is flown: `freeForAll` or `teams`, which battle, the sky, how many jets,
and how good the bots are that take the seats left empty.

- **A public one** is on the list, and starts by itself: 45 s after it was opened, or 5 s after
  its last seat was taken.
- **A private one** is entered by its code, and starts when its host says so. If the host
  leaves, the next one in is the host. One that never starts is closed after an hour.
- **Who is lost** or leaves is out, and the rest fight on. Once no pilot is connected and
  nobody watches, the fight is over.
- **Whoever has its code can watch** a fight that is on (`watchRoom`, or `join`), and the public
  ones are listed as `fights`. Up to 20 watch one (`MOST_WATCHERS`). They are told of every jet,
  missile and event as they are (`Fight::view_from_outside`), with no delay: a friend could
  tell a pilot what they see, which is let be as no rating is at stake. Who gives up is told
  the code to come back by, as `goesOn`.
- **No rating** comes of it. Its recording is on the list of each pilot who flew in it.

## Four skies

`sky.rs` has what a fight is flown under: `day`, `night`, `storm` or `nightStorm`. It is the
same for both pilots, is said in every view, and goes into a recording. Radar minds none of it.

| Sky          | Eyes see a jet from       | Heat                                          |
| ------------ | ------------------------- | --------------------------------------------- |
| `day`        | 5 km                      | As under "Sensors"                            |
| `night`      | 1.5 km, or 5 km in reheat | The same                                      |
| `storm`      | 3 km in the rain          | Half as far in the rain, and through no cloud |
| `nightStorm` | 1.5 km, or 3 km in reheat | The same as in a storm                        |

A storm is one deck of cloud over all of the map, from 5,200 to 8,000 m. It rains below it,
and above it the sky is clear. More than 500 m of it hides a jet from eyes, IRST and DAS, and
the target from a missile that goes by heat.

Whoever trains or hosts chooses the sky, and `day` is what an older page gets. For a ranked
fight it is drawn (`DRAWN_SKIES`): half of them are by day, the rest one of the other three.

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

- **Echo:** `rcs.rs` reads how large the jet is to a radar, by the direction it is seen from
  and by what it carries, out of `combat/rcs/jet.rcs`, captured from the site's models
  (`combat/rcs/README.md` tells how, and when to do it again). Pylons, stores, racks and an
  open bay each add their own echo, and the stump of a wing a guessed 1 m². Within 10° of its
  nose, a clean jet is mostly found from 77 km, one with bare pylons from 82 km, one with a
  missile on each from 89 km, and one with racks or its bay open from the full 120 km. From
  10° to 30° off, where the fewest echoes are, these are 55, 61, 68 and 120 km. A little
  turn changes an echo much, so at 30 to 60 km a contact may go for a fraction of a second. Tracks
  and locks outlast that.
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
- **Missile warnings:** the DAS warns only of missiles that may still reach the jet. That has
  to be within reach of the missile's seeker, and the missile has to burn, or to come near
  fast enough. So the warning ends 0.4 s after the missile has passed. The page still draws it.
- **Tracks:** all sensors make one track of a jet. When the last loses it, the track flies on
  as it was for 10 s, with no `sources` and a growing `ageSeconds`.
- **Selected track:** `selectedTrackId` is the one a lock is being built or held on, by the
  helmet or the nose, and `targetId` the one that the pilot goes for, with a lock or without.
  A track's `id` is the number of its jet, from 0.
- `foe` in a view is the jet itself, for the page to draw. It is `null` while only its
  direction is known. A missile that comes is in `missiles`, with its place, within 8 km, and
  before that only in `missileWarnings`.

Left out: the curve of the earth, clouds, which the rules know nothing of, and that a radar
needs time to sweep.

## Damage

Nothing takes a jet down but what breaks of it. `strikes.rs` has what a hit strikes, `airframe.rs`
what the jet still does with what is left, and `tanks.rs` and `innards.rs` what goes on
afterwards. The jet is 24 ellipsoids: skin, wings, engines and what lies inside them.

**A round** goes through the skin, and its fuse sets it off 0.25 to 1.1 m behind it. It does up
to 30 % of its 28 points to all that it goes through, more the faster it meets the jet: head on
that is twice what it is from behind. Then it does 40 % to what it bursts in, and ten splinters
fly on ahead, up to 2.5 m, with 4.5 % each. Whatever they go through leaves 60 % of them, and an
engine 20 %. One that comes along the skin, flatter than some 6 degrees, glances off half the time.
A round between a wing and the hull is a miss.

**A warhead** throws 170 fragments about itself, in a belt across its way that leans ahead as it
overtakes the jet. Each strikes what is on its own way, with 6.5 % of the warhead's points close
by and nothing past its `lethalMeters`. Within 3.5 m its blast does more than all of them. So
what a miss of some metres breaks is a matter of luck: of the jets that the bots hit with a
missile, about one in five is not down at once, and some of those are lost later.

| Struck             | Points | What it does                                                             |
| ------------------ | ------ | ------------------------------------------------------------------------ |
| Hull               | 100    | Mostly a hole, and one time in four a frame that carries, which counts   |
|                    |        | four times as much. With less than a third left, a hard pull breaks it   |
| Wing               | 62     | Less lift, load and pitch, more drag, and it rolls to that side. Lost, a |
|                    |        | quarter of all lift goes, with its outer store, its tank and most of its |
|                    |        | elevon, and a radar sees the stump from far off                          |
| Engine             | 44     | Less thrust, no reheat under half, then none, nor its generator and its  |
|                    |        | pump. The nose turns towards it. A hit may blow its flame out, which     |
|                    |        | comes back within ten seconds                                            |
| Nose               | 27     | The radar and the infrared camera see less and less far. Lost, there is  |
|                    |        | no radar, and only the missiles' own seekers find heat, nearby           |
| Elevon             | 26     | Less roll and pitch, and a jet out of balance                            |
| Rudders            | 45     | The nose hardly finds back into the wind, and the pedals do little. A    |
|                    |        | wild hand has the jet swap ends: let go, and it comes back               |
| Tank, wing or body | 40, 60 | Fuel runs out, up to 25 kg/s. The jet gets lighter, and without any fuel |
|                    |        | both engines stop                                                        |
| Hydraulics         | 24     | One of the two circuits runs dry, or both. Every surface has less force: |
|                    |        | 61 % with one of them, and 22 % with none                                |
| Avionics           | 24     | Radar and DAS see less far, and nothing once they are lost: no warning   |
|                    |        | of missiles either. A slower answer to the stick                         |
| Pilot              | 14     | Stands less load, and bleeds. Dead, the jet is down                      |
| Gun                | 35     | May jam for good                                                         |
| Bay                | 60     | Its doors jam open, and a missile in it may break. One in seven of those |
|                    |        | goes off, and the jet with it                                            |
| Folded leg         | 45     | Its tyre bursts, then it is gone: felt on the landing                    |

What a hit opens goes on by itself (`innards.rs`), and a careful pilot has longer:

- **Hydraulic fluid** runs out of a circuit within 12 seconds to a minute.
- **Oil** runs out of an engine within 25 to 90 seconds, in a brown trail. With less than a
  fifth left the engine seizes: in some twenty seconds at full throttle, or a minute and a half at idle.
- **An engine** that is less than 80 % whole shakes itself apart, the faster the more throttle it
  has, and hardly at all with little.
- **A wound** bleeds for half a minute or so, and takes up to 40 % more than it did at first.
- **The hull** bears 5 g once it is all but gone, and 13 more when it is whole. The page has it
  groan and shake from 3 g before that.

Fire (`tanks.rs`) may break out where an engine or the body's tank is struck. An engine's
fire grows with the throttle, wears the engine, the elevon beside it and the hydraulics, and
goes out once the engine is dead or the lever is pulled back for long enough. Left to burn,
it may light the body's tank. `putOutFire` ends it at once, and the engine with it: the one
that burns hardest is shut down for good. So a pilot chooses between an engine and time. A
fire of the body's tank is fed by its leak, nothing puts it out, and sooner or later the jet
is gone: the sooner the less fuel and the more vapour is in it. The reheat may light what
leaks from that tank, and a pilot who leaves it off runs no such risk. Of the bots a rookie lets
it burn, a veteran and an ace shut the engine down.

The targets of a range take only 60 % of what a jet does (`TARGET_TOUGHNESS`), as whoever learns to
shoot misses more.

A holed wing bears less (`Airframe::strain`): some 13 g with hardly a hole, and 5.5 g about to
break. The computer never asks for so much, but with the limiter off a hard pull tears it off.

What is worn comes off bit by bit in the picture, which the page works out by itself
(`dogfight/combat/pieces.ts`): a wing loses its tip under 65 % and a piece of its leading edge under
35 %, an elevon its outer panel under 35 %, and the rudders and the cone over the radar go at 0. Of
these the rules know the two that a wing flies on, by the same numbers in `airframe.rs`: with its tip
5 % of its lift goes at once, and with its leading edge as much again.

What goes at once also tips the jet over that side before the computer can answer (`Jet::give_way`):
some 0.3 rad/s for a tip and 1.5 for a whole wing, less where it is slow and little hangs on its wings.

An elevon that is gone does nothing at all, and only on its own side. A pair goes the same way for a
pull and against each other for a roll, so the one that is left brings some of the other
(`Airframe::unpaired`): a pull also rolls the jet over it, and a roll also moves the nose. With both
gone, the nozzles still move the nose and the canards roll the jet a little.

### Too fast

`overspeed.rs` has the speeds that a jet bears. They go by how hard the air pushes, as the speed
at sea level that pushes as much, and by the speed of sound:

| What is out in the wind | Bears               | Past that                                                              |
| ----------------------- | ------------------- | ---------------------------------------------------------------------- |
| Wings and surfaces      | 800 knots, Mach 2   | Both wings and all surfaces wear, those held across the wind the most  |
| The bay's doors         | 650 knots, Mach 1.6 | They wear while they are open, then stay open: seen by radar, and slow |
| The gear                | 300 knots, Mach 0.9 | It wears while it is out, then jams where it is                        |

What each loses grows with how far past its limit the jet is. Level, with all of its reheat, it
gets to none of the wings': only a dive with the power on does. Over 700 knots the surfaces are too
heavy to go all the way. The view names what is within 2 % of its limit or past it, while it is
out, in `overspeeds`: `airframe`, `bay` and `gear`. A bot takes the power off at 96 % of what its
wings bear, and brakes at 99 %.

A jet is down without hull, which fires take too, without either wing or without its pilot. Only at an airfield is anything repaired.

The page never says that anything was struck, on either jet. The pilot has the jet's own
behaviour, the sound, the shake, the cautions and the picture of their own jet's systems.

A fight lasts five minutes at most, or ten in BVR, and then goes to whoever has more hull
left.

## Other guns and missiles

`ARMS` holds JSON with the settings that are to change, and all others stay as they are:
`{ "shortRange": { "mostLoadFactor": 60 }, "gun": { "damage": 20 } }`. `ARMS_FILE` names a
file of it instead. The server does not start with one that it does not know or that is out of
bounds, and says which. They hold for all its fights, but not for what the page runs by itself,
as the playground: that has the usual ones.

| `gun`             | Unit    | Usual  | From, to | What it is                               |
| ----------------- | ------- | ------ | -------- | ---------------------------------------- |
| `roundsPerSecond` | 1/s     | 28     | 1, 60    | The page draws 28 whatever it is         |
| `spreadRadians`   | radians | 0.0025 | 0, 0.05  | How far off its aim a round goes at most |
| `damage`          | points  | 14     | 0, 1000  | What a round takes from what it strikes  |

The speed of the rounds cannot be changed, as the page shows where to aim by it.

| `longRange`, `shortRange` | Unit   | Long  | Short | From, to     | What it is                                      |
| ------------------------- | ------ | ----- | ----- | ------------ | ----------------------------------------------- |
| `leastMeters`             | m      | 600   | 300   | 0, 10000     | No launch from nearer. Farther behind the jet   |
| `mostMeters`              | m      | 70000 | 35000 | 500, 100000  | No launch from farther. More than `leastMeters` |
| `damage`                  | points | 260   | 150   | 0, 5000      | What it takes from what it touches              |
| `fuseMeters`              | m      | 10    | 7     | 1, 50        | How near it has to pass. At most `lethalMeters` |
| `lethalMeters`            | m      | 14    | 9     | 1, 100       | How far its fragments do harm                   |
| `massKilograms`           | kg     | 160   | 90    | 20, 1000     | At launch                                       |
| `propellantKilograms`     | kg     | 55    | 27    | 1, 800       | Of that, what burns. At most four fifths        |
| `ignitionSeconds`         | s      | 0.35  | 0.35  | 0.3, 3       | How long it falls before it burns               |
| `boostNewtons`            | N      | 25000 | 23500 | 1000, 200000 | Its push at first                               |
| `boostSeconds`            | s      | 4     | 2.8   | 0.5, 20      |                                                 |
| `sustainNewtons`          | N      | 7000  | 0     | 0, 100000    | Its push after that                             |
| `sustainSeconds`          | s      | 5     | 0     | 0, 60        |                                                 |
| `dragAreaSquareMeters`    | m²     | 0.018 | 0.011 | 0.001, 0.1   | As a plate, just past the speed of sound        |
| `mostLoadFactor`          | g      | 40    | 50    | 5, 80        | How hard it turns at most                       |
| `fullTurnKilopascals`     | kPa    | 170   | 130   | 10, 1000     | How hard the air has to press for that          |
| `flipRadians`             | rad    | 0     | 1.57  | 0, 3.14      | How far off its way it swings to come round     |
| `lagSeconds`              | s      | 0.12  | 0.08  | 0.02, 1      | How far its fins are behind its guidance        |
| `livesSeconds`            | s      | 80    | 40    | 5, 120       | How long its battery lasts                      |

How far off a jet may be for a missile to get to it, when both fly alike. One that runs turns
away at 7 g at the launch. A lock says nothing of it: `mostMeters` is only the farthest shot.

| Missile     | Height, speed     | Flies at it | Runs  | Flies ahead |
| ----------- | ----------------- | ----------- | ----- | ----------- |
| Long range  | 12,000 m, 420 m/s | 97 km       | 38 km | 31 km       |
|             | 9,000 m, 300 m/s  | 71 km       | 28 km | 25 km       |
|             | 500 m, 250 m/s    | 32 km       | 14 km | 11 km       |
| Short range | 12,000 m, 420 m/s | 54 km       | 27 km | 21 km       |
|             | 9,000 m, 300 m/s  | 42 km       | 21 km | 18 km       |
|             | 500 m, 250 m/s    | 28 km       | 11 km | 9 km        |

`reach.rs` finds this out for any two jets, by flying the missile itself from one distance
after another. The page has it work out the launch zone on the pilot's display, a try a frame
(`seek_reach`, `advance_reach`), always by the usual arms and never from farther than
`mostMeters`. So how far a short range missile gets goes by height, speed and which way the other
jet flies: low and from behind that is a fourth of what it is high up and head-on.

The same missile at a jet that comes from straight behind, by how both fly:

| Height, speed    | Flies on after you | Turns and runs |
| ---------------- | ------------------ | -------------- |
| 9,000 m, 300 m/s | 23 km              | Never          |
| 4,500 m, 260 m/s | 22 km              | 4.5 km         |
| 500 m, 250 m/s   | 21 km              | 4.5 km         |

The DAS sees such a jet from 15 km, or 33 km in reheat, which is where it may be launched at.

## The network

The bots fly by a small network that `../tools/trainer` taught, from
`combat/models/pilot.bin`. It reads only its view, with a list of the other jets, missiles and
warnings of any length up to twelve, chooses five times a second which way to go, how fast,
which jet to go for, when to launch and with which missile, how to use the gun and whether to
let decoys go, keeps a memory from one
choice to the next, and leaves the stick to the same hands
as the other bots (`bot/neural.rs`). The server is built with the model, or reads the file that
`PILOT_FILE` names. The page downloads it beside `rules.wasm`. A model for other observations
or choices is left alone, and each bot then flies by its script. Beyond 12 km the network
does not choose: the habits of `bot/beyond.rs` fly there, as `trainer tune` found them.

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

The page's school has more drills there (`training.rs` in `combat`), whose targets come in
by an `Entry`: head-on and then in a hard turn to the left (`Drone::rival`), on the pilot's
tail with a gun or with heat missiles, from 24 km off without or with radar missiles, or
head-on as an ace with only a gun. What is shot from behind or from afar there hits, but
does no harm, and the one with radar missiles gives way to the next within 9 km. A
recording keeps the entry, since the flight is flown again from it.

## Ranked

Glicko-2 (`rating.rs`, tested by the example of its paper). The queue looks near a
pilot's own rating first and anywhere after 45 seconds. Two from one address meet
at once unless somebody else fits. Whoever finds nobody can train against a bot and stay
in the queue. The page offers one after 20 s of waiting, and the ranked fight takes over
when somebody comes.

Nobody can tell two friends in one home from one visitor with two devices. So three
fights a day within an address are rated, and ten between the same two pilots anywhere
(`stakes.rs`). The rest are `friendly` and change no rating.

A new pilot gets a token, which the page keeps, and a drawn callsign: nobody has to type a
name. The server keeps only a hash of the token.

## Accounts

Whoever wants to be the same pilot in every browser makes an account (`accounts.rs`), signs in
with a passkey, and has a username in place of the drawn callsign. Without `ACCOUNTS_DOMAIN` there
are none, and every address below answers `noAccounts`.

- **What is kept:** the username, the public half of each passkey, and hashes of sessions and
  recovery codes. No password, email or address. Nothing in the file opens an account.
- **The pilot** is the one the browser was, by the token it sends along (`Authorization`). That
  token is worth nothing from then on. Without one a new pilot is made.
- **The session** is a cookie that no script reads: `__Host-session`, `HttpOnly`, `Secure`,
  `SameSite=Strict`. So the server has to be on the same site as the page, such as on a subdomain.
  It ends 30 days after the last visit, and after 180 days in any case. `play` and `flights` go by
  it before they go by a token.
- **Only the site's pages** are answered: each request has to name an `Origin` of `ALLOWED_ORIGINS`, or
  the server's own. Browsers leave it out where a page reads from its own site, and say
  `Sec-Fetch-Site: same-origin` instead.
- **A question to a passkey** is answered once, within 5 minutes, by its `ticket`, and only for
  what it was asked for (`ceremonies.rs`). The checks are those of `webauthn-rs`. The user has to be
  verified every time, by a finger, a face or a PIN.
- **What could take an account away** needs a passkey shown for just that, within the last
  5 minutes: those marked with a key below. `confirm` asks for one. To have signed in is not enough.
- **Usernames** (`usernames.rs`) are 3 to 20 plain letters, digits, `-` and `_`. None looks like
  another, poses as the site or is on the list of rude words. For the rest there is
  `docker exec <container> combat rename-account <username> <new username>`.
- **Recovery:** ten codes of 99 bits, each good for one new passkey. Using one signs out everybody.
  Whoever has neither a passkey nor a code has lost the account.
- **Settings** (`settings.rs`) are five parts, `controls`, `loadout`, `screens`, `aids` and `look`,
  of 8 kB at most. The page reads them with care, as the server only keeps them.
- **The welcome** of `play` says as `account` whether the pilot is `signedIn`, `signedOut`, or `none`
  where there are no accounts. The page shows the way to them by that.
- **A browser without a passkey**, such as a headset's, shows a code of 8 letters (`links.rs`). Its
  owner types that where they are signed in, sees what device it is, and lets it in with a passkey. The
  code is good once, for 5 minutes, and only if both have the same address, as somebody could else
  be talked into typing the code of a stranger. That session has shown no passkey, so it cannot
  do what needs one.
- **A headset with a camera** can read a QR code instead (`offers.rs`), so that nobody takes it off to type. The
  owner has it shown where they are signed in, and whoever reads it is in: there is no second question, as
  the owner may have the headset on by then. So a passkey comes first, and the code is good once, for 2 minutes,
  and from the same address only. The page that shows it then says what device took it.
- **What is left to know.** A script that got into a page of the site could act as whoever is signed in,
  and take the account over if a passkey was shown and not used up yet: hence no scripts from elsewhere there but the
  site's own analytics. Who shares a network, as in a café, can still talk somebody into typing a code.
  And nobody can tell a pilot from a program that holds the stick for them, or from a friend who
  hands over their own recording with another seed: a simple lesson can be passed so, for stars and paints.
- **Deleting** takes the pilot, the rating, notices and training flights along. Flights with others
  stay, by "Deleted pilot". The same happens to an account after three years without a visit.

| `POST /v1/account…`                                   | What for                                                       |
| ----------------------------------------------------- | -------------------------------------------------------------- |
| `GET /v1/account`                                     | Who is signed in, and with which passkeys                      |
| `/create/begin` `{ username }`, `/create/finish`      | Makes one. Tells the recovery codes, once                      |
| `/sign-in/begin`, `/sign-in/finish`                   | The passkey says whose it is                                   |
| `/recover/begin` `{ code }`, `/recover/finish`        | A new passkey for a code                                       |
| `/confirm/begin`, `/confirm/finish`                   | Shows that it is still the owner                               |
| `/link/begin` `{ name }`, `/link/finish` `{ ticket }` | A code for a browser to show, and whether it is let in by now  |
| `/link/look` `{ code }`                               | Which device shows that code                                   |
| 🔑 `/link/approve` `{ code }`                         | Lets it in                                                     |
| 🔑 `/offer/make`                                      | What a QR code says that lets a headset in                     |
| `/offer/standing`, `/offer/withdraw`                  | Who has read it by now, and that nobody may any more           |
| `/offer/take` `{ code, name }`                        | Whoever has read it is signed in                               |
| 🔑 `/passkeys/begin`, `/passkeys/finish`              | Another passkey, ten at most                                   |
| 🔑 `/passkeys/{id}/remove`                            | Also signs out everybody else. The last one stays              |
| 🔑 `/recovery-codes`                                  | New ones in place of all before                                |
| 🔑 `/username` `{ username }`                         | Another one, also in flights that are over. Not during a fight |
| `GET /settings`, `/settings`                          | How the game is set, by parts. Those that are sent are changed |
| 🔑 `/export`                                          | All that is kept, as JSON                                      |
| 🔑 `/delete`                                          | For good. Not during a fight                                   |
| `/sign-out`, `/sign-out-everywhere`                   |                                                                |

A `begin` answers `{ ticket, publicKey }`, for `navigator.credentials`. Its `finish` takes
`{ ticket, credential }`, and a `name` for a new passkey. Whatever is refused says why, as `reason`.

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
start and kept in `portfolio.db`. A page that finds another key subscribes anew.

## The protocol

JSON over `/v1/play`. `protocol.rs` is the truth of it.

| The page says                                                                                            | What for                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hello { token }`                                                                                        | First, with `null` for somebody new                                                                                                                                        |
| `queue`, `host`, `train { skill }`, `join { code }`, each `{ loadout }`                                  | `skill` is `rookie`, `veteran`, `ace` or `ai`. All but `join` take a `battle`, `dogfight` without one. `host` and `train` take a `sky`, `day` without one                  |
| `cancel`                                                                                                 | Neither waits nor hosts any more                                                                                                                                           |
| `ready`                                                                                                  | It can show the fight, which begins 4 s after both can                                                                                                                     |
| `controls { number, pitch, roll, yaw, throttle, airbrake, isFiring, isLimiterOff, switches }`            | One for each step that the page flies, sixty a second. `switches` is 0 if left out                                                                                         |
| `switchWeapon`, `launch`, `releaseDecoy`, `releaseChaff`, `switchRadar`, `putOutFire`, `leave`, `rename` | `releaseDecoy` lets a flare go, `putOutFire` shuts down the engine that burns                                                                                              |
| `lock { look }`                                                                                          | The helmet lock, see "Locking". `look` is the head's direction `[x, y, z]`, or left out                                                                                    |
| `select { id }`                                                                                          | Goes for another jet, see "Among many"                                                                                                                                     |
| `openRoom { isPublic, format, battle, sky, jets, skill }`, `enterRoom { code }`, each `{ loadout }`      | See "Rooms"                                                                                                                                                                |
| `chooseTeam { team }`, `beginRoom`, `listRooms`                                                          | In a room, its team and for its host the start. The list is of the public ones                                                                                             |
| `watchRoom { code }`                                                                                     | Watches the fight of a room that has begun, until `leave`                                                                                                                  |
| `dress { paint }`                                                                                        | How the pilot is painted, for others to see from the next fight on: `look` of an `opponent` and of `players`. What is not earned yet is grey, and the rank is the server's |
| `subscribe { endpoint, frequency }`, `unsubscribe { endpoint }`                                          | Notices, at that address of a push service, `eachTime`, `hourly` or `daily`                                                                                                |
| `here`                                                                                                   | Once a minute, if there is nothing else, or it is cut off                                                                                                                  |

`loadout` is `{ assignment, arePylonsFitted }` as the site saves it in `jet-loadout`;
without one the jet has the `air` preset. A rack is named after its store, as
`aam_short_range_3`, and in a view `aam_short_range_3:1` is one with a single missile
left. The controls are `PilotInput` of `@aeronautic/flight-model`: stick aft, stick right
and right pedal positive, throttle up to 1.1. They are analogue, so a keyboard has to move
them over some tenths of a second.

| The server says                                                                 | When                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `welcome { pilot, token, pushKey }`                                             | `token` only for a new pilot                                        |
| `subscribed { isSubscribed, frequency }`                                        | After both of its askings                                           |
| `queued { seconds, pilotsWaiting }`, `hosting { code }`                         |                                                                     |
| `cancelled`, `renamed { callsign }`                                             |                                                                     |
| `room { code, members, isHost, startsInSeconds, … }`, `rooms { rooms, fights }` | At each change of the room that one is in, and as asked             |
| `matched { fight, mode, battle, side, opponent, isResumed, … }`                 | Also after coming back, for which there are 20 s                    |
| `view { fight, step, phase, seconds, isFireHeld, you, foe, missiles, sensors }` | Those of another `fight` are to be left out                         |
| `events { events }`                                                             | `launched`, `decoyReleased`, `chaffReleased`, `hit`, `missileEnded` |
| `opponentAway { isAway }`, `ended { score, ending, rating }`                    |                                                                     |
| `refused { reason }`, `closing`                                                 | A fight that a restart of the server ends does not count            |

Among many a view also has `others`, each a jet as `foe` with its `id` and `isFriend`, and
`fallen` once the own jet is lost. `matched` then has all `players`, each with its `side`, `team`,
`callsign` and `isBot`, and `ended` has the `standings`, the best first. `downed { side, ending, by }` is one more event there.

The world is three.js's: metres, y up, a jet along its own -z, attitudes as x, y, z, w.

Both jets have an `airframe` in the view: how whole the left wing, the right wing, the left
engine, the right engine and the nose are, from 1 to 0. Both have `surfaces`: elevons as
they pitch and as they roll, split rudders and air brake, each a share of its travel. One's
own has `fuelKilograms` too, and `systems`: how fast each engine and the APU turn, how far the
gear is down, how much ice there is and how far the bay is open, from 0 to 1, and how whole the
gear and the bay's doors are, from 1 to 0.

A jet that is damaged inside also has a `damage`: `systems`, how whole the left elevon, the
right elevon, the rudders, the left tank, the right tank, the body's tank, the hydraulics, the
avionics and the pilot are; `fires`, how hard the left engine, the right engine and the
body's tank burn; and `leaks`, how fast the left, the right and the body's tank lose fuel,
all from 0 to 1. A `hit` tells its `place`, in the frame of the jet that was struck.

Without a socket: `/v1/status`, `/v1/leaderboard?limit=`, `/v1/pilots/{id}`, `/health`,
the challenge of a day, and the recordings below.

## Attempts

What counts for a pilot is begun with the server (`attempts.rs`). A page asks for an attempt before
a lesson or a challenge: an `id`, and the `seed` that a lesson has to be flown with. It is good for
one flight of that pilot, for three days, and not for one that is longer than the time since it was
given. So a recording cannot be sent in twice, nor by somebody else. The page has the next one ready
all the time, and a flight that began without one, as off the net, does not count.

`POST /v1/attempts` gives one. `?attempt=<id>` goes with what is sent in, and without it the answer is 403.

## The daily challenge

One short task a day, the same for everybody: a course high up, one along the ground, or a
few drones for the gun, in turn. `daily.rs` in `combat` draws it from the day alone, which
counts since the first of January 1970 in UTC, so the page needs no server for it.

- **The time** is never the page's word. It sends its recording, and the server flies what the
  pilot did again, in the fight as it is on that day, and sees for itself when it was done.
  It can only do so for a page on the same `RULES`.
- **The best** of each pilot on each day is in the table `dailies` of `portfolio.db`. A flight
  is taken on its day, and on the one after for who began before midnight.

| Address                | What for                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/daily/{day}`  | The ten fastest: `place`, `callsign`, `seconds`                                                                                       |
| `POST /v1/daily/{day}` | Sends a recording in, as below. Tells its `seconds`, and the pilot's `standing`. 410 for another day, 422 where the task was not done |

## The school

The page's twenty lessons are judged by the rules, so that the page and the server come to the
same stars. `school/lessons.rs` in `combat` says what each asks, `judges.rs` when a move is done,
and `run.rs` what it brings. The page flies a lesson in a `Training` and is told how it goes
with each report.

- **The stars** are never the page's word. It sends its recording, and the server flies what the
  pilot did again, from the same seed, against the same bot. It can only do so for a page on
  the same `RULES`. Whether a pilot was shown it by the instructor only the page knows, and then
  sends nothing.
- **A chapter** opens with the checkride before it, also here: 403 for a lesson that is still closed.
- **The best** of each pilot in each lesson is in the table `lessons` of `portfolio.db`. The rank
  goes by the sum of the stars, and the paints that a pilot may wear by the rank.

| Address                    | What for                                                                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/school`           | What the pilot who asks has reached: the best of their `lessons`, and of the last `daily` challenge its `day`, its `seconds` and the `streak` of days                 |
| `POST /v1/school/{lesson}` | Sends a recording in, as below. Tells its `score`, and the pilot's `best`, both `points` and `stars`. 409 for one by other rules, 422 where the lesson was not passed |

## Recordings

Every fight that got off the ground is kept, to show it again and to teach bots. Also one
that was cut short, whose `ending` is then null. None is ever deleted.

- **The file** (`recording.rs`) has all that both pilots did, step by step, so `fly_again`
  flies the same fight to the last bit, and fifteen frames a second, which can be shown
  under any later rules, with all that was damaged. Its header has what differed from the
  usual guns and missiles too. `RULES` in its header says which rules it was flown by: only the
  same fly it again. Some 200 kB a minute, and 20 minutes at most. A press of the helmet lock
  is one more kind of input: recordings from before it still read, and a server from before it
  refuses one that has it, as no recording.
- **Among many** the file is of version 3, as its sides take more bits. One between two is
  still of version 2.
- **The server** keeps `flights/<id>.flight` in `DATA_DIR`, and who flew it in the table
  `flights` of `portfolio.db`. Those of a room are in `fliers`, one row for each jet, and each
  pilot has it on their list, with `players`: the callsigns by the number of the side. `paints` has how each jet was
  painted in the same order, and is empty for a flight from before that was kept.
- **A page** flies training by itself. It keeps the last flights in the browser, and sends
  them in for a pilot whom the server knows. The server believes them no further than that
  pilot's own list. All of them together may take up 5 GB.

- **Who may have one:** those who flew in it, by their account or their token. For all others it
  is a 404, until one of the pilots shows it in the **gallery** (`gallery.rs`, table `shares`).
  Each of them can hide it again, and then only that one can show it once more. The gallery
  has the last 60, six of one pilot at most. A flight that would win the challenge of
  a day is not shown while that still counts. To take out what should not be there, for good:
  `docker exec <container> combat hide-flight <id>`.

- **A flight of a page** is only shown once the server has flown it itself (`checks.rs`): it takes
  the seed, the load and what the pilot did, works out the bot and all else anew, and has to come to
  the same bytes. That needs the same `RULES`. Lessons, copies of what another has shown, and whatever
  does not hold are a 422. The paints are those that the pilot has earned.

| Address                                                 | What for                                                                         |
| ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `GET /v1/pilots/{id}/flights`                           | The last 50 of the pilot who asks, and none of anybody else                      |
| `GET /v1/flights/{id}`                                  | A recording                                                                      |
| `GET /v1/gallery`                                       | Those that are shown, each with the `pilot` who shows it                         |
| `POST /v1/flights/{id}/show`, `/hide`                   | 403 if another has hidden it, 409 while the challenge still counts, 422 as above |
| `POST /v1/flights?opponent=<name>&paints=<own>,<other>` | Sends one in, 6 MB at most, with `Authorization: Bearer <the token>`             |

## Hosting

A Compose service from this repository with `crates/server/compose.yaml`, and a domain
on service `combat`, port 8080, with HTTPS. It has to stand behind a proxy that writes
`X-Forwarded-For`, by which it tells visitors apart. It reaches the push services over
HTTPS, and nothing else outside.

Dokploy builds it again after a merge that changes `crates`, and `combat.yml` runs then. A
merge of thousands of files, as when `tools/ground` makes its tiles anew, can hide that
change from both, as GitHub lists only the first of them. The page is then on the new rules
and the server on the last ones. Merge what is in `crates` on its own, and afterwards see
that `matched` has the `arenaMeters` of `battle.rs`.

| Setting             | What it is for                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `ALLOWED_ORIGINS`   | The sites whose pages may connect, with commas between them                               |
| `PORT`              | 8080 in the container, 8788 without one                                                   |
| `ARMS`, `ARMS_FILE` | Other guns and missiles, as above. Neither has to be there                                |
| `ACCOUNTS_DOMAIN`   | Turns accounts on, such as `romain-legall.fr`. Passkeys are bound to this domain for good |
| `PILOT_FILE`        | Another model for the bots than the one built in                                          |
| `ALERTS_URL`        | Is told of alerts, as below                                                               |
| `ALERTS_TOKEN`      | What is shown there, as `Authorization: Bearer`                                           |
| `DATA_DIR`          | Where `portfolio.db` and the recordings are. Losing it loses all of them                  |

### Watching over it

Once a minute the server keeps how it fares (`watch.rs`, table `metrics`): its processor time and
memory as shares of what the container may use, those of the whole machine (`machine.rs`), the disk,
pilots, and how many requests came, were refused or failed. Once an hour the log has a line of it.

`sentry.rs` goes by every answer and counts refusals by address. Some of a kind within ten minutes are
an alert, and so are ten times as many from all addresses together:

| Alert                         | From one address | What it is                                                           |
| ----------------------------- | ---------------- | -------------------------------------------------------------------- |
| `breakIn`                     | 5                | Wrong passkeys, recovery codes or codes of another browser           |
| `cheating`                    | 5                | Lessons, challenges and shared flights that the server does not take |
| `probing`                     | 10               | Addresses that do not exist, such as `/.env`                         |
| `trespassing`                 | 10               | Pages of other sites                                                 |
| `flooding`                    | 20               | More than is allowed (`guard.rs`), or a socket that is hung up on    |
| `failing`                     | 5, from anybody  | Answers of 500 and above                                             |
| `processor`, `memory`, `disk` |                  | Over 90% for five minutes                                            |

Alerts are counted within the minute, and stay with their address (`/64` for IPv6) for 30 days, as do
metrics. The privacy page says so. Nobody is shut out by an alert: the limits of `guard.rs` hold anyway.

- `docker exec <container> combat alerts [days]` and `combat metrics [hours]` print them, in UTC.
- The log has each alert as a warning, without the address.
- `ALERTS_URL` is told of each kind once an hour at most, also without addresses. That is the
  topic `combat` of the ntfy for all projects, which takes it with `ALERTS_TOKEN`, set in Dokploy.
  A Discord webhook would do as well, without a token.

A whole server that is down cannot tell anybody. That takes a check from outside.

Once a day the server writes `copies/portfolio.db` in `DATA_DIR`, whole and as of then. That is the
file for a backup to take, along with `flights`: `portfolio.db` itself may be halfway through a
change. The backup is made in Dokploy, as nothing here sends one elsewhere. Keep backups for 30 days
at most, so that a deleted account is gone from them too.

### Changing the database

`portfolio.db` says itself how many steps it has had (`user_version`), and at its start the
server takes those that are missing (`migrations.rs`), each whole or not at all. To change a
table, add a file to `server/src/migrations` and a step for it at the end of `STEPS`. One that
has been on the server never changes again.

- **Up only.** Before the first missing step the server leaves a copy, `before-step-<n>.db`. To go
  back, stop the server, put that copy in place of `portfolio.db`, remove `portfolio.db-wal` and
  `portfolio.db-shm`, and start the server from before. What was kept since the copy is lost. The
  copy goes after 30 days.
- **An older server** refuses a file that has had more steps than it knows, and does not start.
- **`pilots.db`** is the file from before it had a general name. The first start with the new name
  copies it to `portfolio.db`, and it goes 30 days after it was last written to.

Measured with 200 pilots in 100 fights at once: a fifth of one processor core, 16 MB of
memory, and 14 kB a second to each pilot.
