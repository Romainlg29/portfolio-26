//! How a jet flies: a stiff body with lift, drag and thrust, turned by what its surfaces
//! and its nozzles do to it, and a computer between the stick and those. The computer
//! never lets it stall or pull too much, until the pilot switches its angle limiter off.
//! What the air does comes from the shape of its own model, by `aerodynamics`. Its mass
//! and its engines are of the class of a Rafale, and `flies_like_its_class` holds all of it
//! to what is published of that and of the F-16.
use crate::aerodynamics::{self, Push};
use crate::air::{GRAVITY, TROPOPAUSE_METERS, density, relative_density, speed_of_sound};
use crate::airframe::{Airframe, Part};
use crate::overspeed::Rush;
use crate::pilot::{self, Comfort};
use crate::systems::{Around, SECONDARY_IS_SLOWER, Switches, Systems};
use crate::wheels::{self, Rolling, Wear};
use crate::wind::{self, Breeze, Winds};
use aeronautic_flight_data::{Air, Controls as Deflections};
use glam::{Quat, Vec3};
use libm::{asinf, atan2f, cosf, powf, sinf};
use serde::{Deserialize, Serialize};
use std::iter::Sum;
use std::ops::Add;

/// Without its fuel, and nothing hung on it.
pub const EMPTY_MASS_KILOGRAMS: f32 = 15_000.0;
/// What is left inside when a fight begins, of some 4,700 it takes off with.
pub const FIGHT_FUEL_KILOGRAMS: f32 = 3_000.0;

/// Both engines at sea level, newtons.
const DRY_THRUST: f32 = 140_000.0;
const REHEAT_THRUST: f32 = 212_000.0;
/// Kilograms of fuel a second for each newton, as an M88's sheet has them. The reheat
/// is a third stronger for more than three times the fuel.
const DRY_CONSUMPTION: f32 = 22.0e-6;
const REHEAT_CONSUMPTION: f32 = 47.0e-6;
/// Of dry thrust, with the lever at its stop.
const IDLE_SHARE: f32 = 0.05;
const SPOOL_SECONDS: f32 = 0.8;
/// The lever as in aeronautic: dry up to 1, then the reheat up to here.
pub const MAXIMUM_THROTTLE: f32 = 1.1;
/// From where the inlets no longer take in all of the air, and how much they lose then.
const INLET_MACH: f32 = 1.4;
const INLET_LOSS_PER_MACH: f32 = 0.5;
/// How far the nozzles are behind the middle of the mass, and either side of it.
const NOZZLE_ARM_METERS: f32 = 5.0;
const NOZZLE_SIDE_METERS: f32 = 0.75;
/// How far they swing, twenty degrees.
const NOZZLE_RADIANS: f32 = 0.35;

/// Where the computer stops, about where the wing gives its most.
const MOST_ALPHA_RADIANS: f32 = 0.41;
const LEAST_ALPHA_RADIANS: f32 = -0.2;
/// From where the wing starts to stall, how much further the air has let go of all of it.
const STALL_TAKES_RADIANS: f32 = 0.35;
/// The most that lift and drag do to it together at any angle, square metres.
const MOST_FORCE_SQUARE_METERS: f32 = 135.0;
/// What the loss of its rudders adds to how it would rather swap ends, cubic metres.
const RUDDERLESS_CUBIC_METERS: f32 = 13.0;

const MOST_LOAD_FACTOR: f32 = 9.0;
/// With the limiter off, which is just what the wings are built to bear: half as much
/// again as they are flown to. The pilot holds it for a moment only.
const FREE_LOAD_FACTOR: f32 = 13.0;
const LEAST_LOAD_FACTOR: f32 = -3.2;
const ROLL_RATE: f32 = 4.5;
/// How much of that is gone at the most angle.
const HIGH_ANGLE_ROLL_LOSS: f32 = 0.4;
const PEDAL_SIDESLIP_RADIANS: f32 = 0.1;
/// How far one engine alone turns the nose, and one wing alone, as the elevons are too
/// far in to hold all of it. Pedals do.
const ENGINE_SIDESLIP_RADIANS: f32 = 0.09;
const WING_SIDESLIP_RADIANS: f32 = 0.09;
/// How fast it would roll at its most lift, were there a wing on one side only.
const LEAN_ROLL_RATE: f32 = 4.0;
/// How much of that the computer takes out by itself.
const TRIMMED_ROLL_RATE: f32 = 0.25;
/// And how fast at any angle: a torn jet wants to roll even when it flies level, and
/// the pilot has to hold it up.
const DRIFT_ROLL_RATE: f32 = 0.9;
/// The same for engines, were one alone at full thrust.
const ENGINE_ROLL_RATE: f32 = 0.15;
const MOST_PITCH_RATE: f32 = 1.4;
/// With the limiter off a full stick asks for a turn of the nose, however far it goes.
const FREE_PITCH_RATE: f32 = 2.0;
/// And a pedal turns it about, once it hangs on its engines.
const FREE_YAW_RATE: f32 = 0.8;
/// Pascals from which it rolls as fast as it can.
const FULL_AUTHORITY_PRESSURE: f32 = 9_000.0;
const LEAST_AUTHORITY: f32 = 0.15;
/// How soon it turns as asked, seconds, as long as the surfaces have the force.
const RESPONSE_SECONDS: f32 = 0.14;
/// How soon a surface or a nozzle is where the computer wants it, and an airbrake.
const ACTUATOR_SECONDS: f32 = 0.05;
/// Of what one elevon does the other way when it is left alone, what the canards and the
/// nozzles do not take back out.
const UNPAIRED_SHARE: f32 = 0.35;
/// How fast a jet tips when it loses all the lift of one side at once, radians a second, and
/// from which speed on, metres a second: slower, less hangs on its wings.
const GIVES_WAY_RATE: f32 = 3.0;
const GIVES_WAY_SPEED: f32 = 150.0;
const AIRBRAKE_SECONDS: f32 = 0.35;
/// How fast it closes in on the angle it wants, each second.
const ANGLE_GAIN: f32 = 4.0;
/// Slower than this there is no telling where the air comes from.
const LEAST_AIRSPEED: f32 = 1.0;
/// As much as the wings bear their most load with, in kilograms. Heavier, they bear as many
/// newtons and so fewer g.
const FULL_LOAD_KILOGRAMS: f32 = 20_000.0;
/// What hangs under them pulls at one place. So much more of it counts than its weight.
const HUNG_COUNTS_MORE: f32 = 1.5;
/// How much slower it rolls for what hangs far out: by its share of the inertia, to this.
const SWING_POWER: f32 = 0.7;
/// Of what hangs on one side only, what the computer does not trim out.
const UNTRIMMED_SHARE: f32 = 0.2;
/// How large the air's own turmoil is as it breaks away from the wings: what rattles the jet,
/// and what rocks it.
const RATTLE_METERS: f32 = 14.0;
const ROCK_METERS: f32 = 60.0;
/// How much of the lift comes and goes with it, and how much of the lift that one wing
/// loses to the other rolls the jet. Past the stall it rocks twice as hard.
const RATTLED_LIFT: f32 = 0.06;
const ROCKING_LIFT: f32 = 0.008;

/// Of what the surfaces can do, what the computer counts on to hold a sideslip or to keep
/// up a roll. The rest is there to end it.
const COUNTED_ON: f32 = 0.3;
/// Of what the rudders and nozzles can do, how much a pull may use up while it rolls, how
/// much a roll may while it pulls, and what is always left to change its angle with.
const PULLS_IN_A_ROLL: f32 = 0.3;
const ROLLS_IN_A_PULL: f32 = 0.5;
const LEAST_SPARED: f32 = 0.1;
/// Metres a second through the air under which the wings do nothing for a jet on its wheels,
/// and from which they do all: a wind from behind is slower than the first.
const RESTS_UNDER_SPEED: f32 = 15.0;
const FLIES_AT_SPEED: f32 = 30.0;
/// Pascals under which no wing lifts anything worth telling.
const LEAST_LIFTING_PRESSURE: f32 = 1.0;
/// Radians. Under it there is no telling how far aside it could be held.
const LEAST_SIDESLIP_HELD: f32 = 0.01;

/// What a pilot holds, as aeronautic's `PilotInput` has it: stick aft, stick right
/// and right pedal are positive.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Controls {
    pub pitch: f32,
    pub roll: f32,
    #[serde(default)]
    pub yaw: f32,
    pub throttle: f32,
    #[serde(default)]
    pub airbrake: f32,
    /// Fires the gun for as long as it is held
    #[serde(default)]
    pub is_firing: bool,
    /// Lets the nose go past the angle at which the wing stalls
    #[serde(default)]
    pub is_limiter_off: bool,
    /// Which switches stand otherwise than a fight begins with. An older page says none
    #[serde(default)]
    pub switches: Switches,
}

impl Controls {
    /// How many steps there are to a full stick. Nothing falls in between, so that a
    /// recording holds just what was flown.
    pub(crate) const STEPS: f32 = 20_000.0;

    /// Within what a stick can do, whatever was sent. No JSON holds a NaN, but a
    /// number too large for an f32 becomes an infinity.
    pub fn within_reach(self) -> Self {
        let clean = |value: f32, least: f32, most: f32| {
            let held = if value.is_finite() { value.clamp(least, most) } else { 0.0 };

            (held * Self::STEPS).round() / Self::STEPS
        };

        Self {
            pitch: clean(self.pitch, -1.0, 1.0),
            roll: clean(self.roll, -1.0, 1.0),
            yaw: clean(self.yaw, -1.0, 1.0),
            throttle: clean(self.throttle, 0.0, MAXIMUM_THROTTLE),
            airbrake: clean(self.airbrake, 0.0, 1.0),
            switches: self.switches.within_reach(),
            ..self
        }
    }
}

impl Airframe {
    /// What one elevon that is left alone does besides what it is moved for, as shares of what
    /// a whole pair turns the jet by: a pull rolls it over that elevon, and a roll moves the
    /// nose. The computer does not know that it is alone, and only sees the jet turn.
    fn one_sided(&self, surfaces: &Surfaces) -> Vec3 {
        let unpaired = self.unpaired() * UNPAIRED_SHARE * self.authority();

        Vec3::new(surfaces.roll * unpaired, 0.0, -surfaces.pitch * unpaired)
    }

    /// The stick that holds a torn jet level, in level flight.
    pub(crate) fn roll_trim(&self) -> f32 {
        -self.lean() * DRIFT_ROLL_RATE / (ROLL_RATE * self.roll_share())
    }
}

/// What the load does to the flight. The fuel comes on top of its mass.
#[derive(Clone, Copy, Debug, Default)]
#[repr(C)]
pub struct Burden {
    pub mass_kilograms: f32,
    pub drag_area_square_meters: f32,
    /// What fits inside of the jet's fuel. The rest of it is in the tanks under the wings,
    /// which are emptied first
    pub internal_fuel_kilograms: f32,
    /// Under its wings, without the fuel in the tanks there
    pub hung: Hung,
    /// That fuel, as long as the tanks are full
    pub tanks: Hung,
}

/// What hangs under the wings.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[repr(C)]
pub struct Hung {
    pub kilograms: f32,
    /// What it takes to roll it along, kilograms times square metres
    pub swing: f32,
    /// How much more of it is on the right, kilograms times metres
    pub lean: f32,
}

impl Hung {
    /// So much of something, so far to the right of the middle.
    pub fn at(aside_meters: f32, kilograms: f32) -> Self {
        Self { kilograms, swing: kilograms * aside_meters * aside_meters, lean: kilograms * aside_meters }
    }

    fn times(self, share: f32) -> Self {
        Self { kilograms: self.kilograms * share, swing: self.swing * share, lean: self.lean * share }
    }
}

impl Add for Hung {
    type Output = Self;

    fn add(self, other: Self) -> Self {
        Self {
            kilograms: self.kilograms + other.kilograms,
            swing: self.swing + other.swing,
            lean: self.lean + other.lean,
        }
    }
}

impl Sum for Hung {
    fn sum<I: Iterator<Item = Self>>(all: I) -> Self {
        all.fold(Self::default(), Add::add)
    }
}

impl Burden {
    /// Under the wings, with the fuel that is left there.
    fn hung_with(&self, fuel_kilograms: f32) -> Hung {
        let outside = fuel_kilograms - self.internal_fuel_kilograms;

        self.hung + self.tanks.times((outside / self.tanks.kilograms.max(1.0)).clamp(0.0, 1.0))
    }
}

/// Where the computer has the surfaces, each a share of how far it goes: nose up, right
/// wing down and nose right. The nozzles swing along.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Surfaces {
    pub pitch: f32,
    pub roll: f32,
    pub yaw: f32,
    pub airbrake: f32,
}

impl Surfaces {
    pub fn to_array(self) -> [f32; 4] {
        [self.pitch, self.roll, self.yaw, self.airbrake]
    }

    pub fn from_array([pitch, roll, yaw, airbrake]: [f32; 4]) -> Self {
        Self { pitch, roll, yaw, airbrake }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Jet {
    pub position: Vec3,
    pub velocity: Vec3,
    pub attitude: Quat,
    /// Nose up, right wing down and nose right, radians a second
    pub pitch_rate: f32,
    pub roll_rate: f32,
    pub yaw_rate: f32,
    /// What the engines have reached of what the lever asks
    pub throttle: f32,
    pub angle_of_attack_radians: f32,
    pub load_factor: f32,
    pub fuel_kilograms: f32,
    /// What is left of its pilot, from 1, rested, to 0, spent by pulling hard. Below that
    /// they have fainted, and nobody flies
    pub stamina: f32,
    pub surfaces: Surfaces,
    /// What it still has to fly with
    pub airframe: Airframe,
    /// And what its pilot has switched on
    pub systems: Systems,
    /// How far it outdoes the real jet in thrust, lift and load, and 1 for that one. Only
    /// the trainer asks for more, of those that a pilot learns against
    pub boost: f32,
}

impl Jet {
    pub fn new(position: Vec3, attitude: Quat, meters_per_second: f32) -> Self {
        Self {
            position,
            velocity: attitude * Vec3::NEG_Z * meters_per_second,
            attitude,
            pitch_rate: 0.0,
            roll_rate: 0.0,
            yaw_rate: 0.0,
            throttle: 0.8,
            angle_of_attack_radians: 0.0,
            load_factor: 1.0,
            fuel_kilograms: FIGHT_FUEL_KILOGRAMS,
            stamina: 1.0,
            surfaces: Surfaces::default(),
            airframe: Airframe::default(),
            systems: Systems::default(),
            boost: 1.0,
        }
    }

    pub fn nose(&self) -> Vec3 {
        self.attitude * Vec3::NEG_Z
    }

    pub fn is_in_reheat(&self) -> bool {
        self.throttle > 1.0
            && self.fuel_kilograms > 0.0
            && self.airframe.has_reheat()
            && self.systems.has_reheat()
    }

    /// Whether its pilot has fainted.
    pub fn is_pilot_out(&self) -> bool {
        pilot::is_out(self.stamina)
    }

    /// The air that it is in, so long after the fight began.
    pub fn breeze_in(&self, winds: &Winds, seconds: f32) -> Breeze {
        winds.about(self.position, self.attitude * Vec3::X, seconds)
    }

    /// Flies on through air that stands still.
    pub fn step(&mut self, controls: &Controls, burden: &Burden, seconds: f32) {
        self.step_in(&Breeze::default(), controls, burden, seconds);
    }

    pub fn step_in(&mut self, breeze: &Breeze, controls: &Controls, burden: &Burden, seconds: f32) {
        // Who has fainted holds nothing. The levers stay where they were
        let limp =
            Controls { throttle: controls.throttle, switches: controls.switches, ..Controls::default() };
        let controls = if self.is_pilot_out() { &limp } else { controls };
        let is_dry = self.fuel_kilograms <= 0.0;
        let standing_weight = (burden.mass_kilograms + self.fuel_kilograms) * GRAVITY;
        let rolling = wheels::roll(self, controls, self.turning(), standing_weight, seconds);
        let around = Around {
            speed: self.velocity.distance(breeze.wind),
            altitude_meters: self.position.y,
            load_factor: self.load_factor,
            is_on_ground: rolling.is_some(),
            are_broken: [Part::LeftEngine, Part::RightEngine].map(|engine| self.airframe.has_lost(engine)),
        };
        self.systems.step(controls.switches, breeze, &around, seconds);
        if let Some(rolling) = &rolling {
            self.wear_by(&rolling.wear);
        }
        self.fuel_kilograms = self.systems.dump(self.fuel_kilograms, seconds);

        let asked =
            if is_dry { 0.0 } else { controls.throttle.min(self.systems.most_throttle(self.position.y)) };
        let spool_seconds =
            if self.systems.is_on_secondary() { SPOOL_SECONDS * SECONDARY_IS_SLOWER } else { SPOOL_SECONDS };
        self.throttle += (asked - self.throttle) * (seconds / spool_seconds).min(1.0);

        let (up, right) = (self.attitude * Vec3::Y, self.attitude * Vec3::X);
        // What it does to the air is what counts, and not where it gets to
        let airflow = self.velocity - breeze.wind;
        let speed = airflow.length().max(LEAST_AIRSPEED);
        let through_air = self.attitude.inverse() * airflow;
        let alpha = atan2f(-through_air.y, -through_air.z) * settled(rolling.as_ref(), speed);
        let sideslip = asinf((through_air.x / speed).clamp(-1.0, 1.0));
        let pressure = 0.5 * density(self.position.y) * speed * speed;
        let mach = speed / speed_of_sound(self.position.y);
        let rush = Rush::new(speed, self.position.y);
        let stalled = stalled_share(alpha);
        let along_path = airflow / speed;
        let lift_direction = right.cross(along_path).normalize_or(up);

        // What the air does to a whole jet
        let Surfaces { pitch, roll, yaw, airbrake } = self.surfaces;
        let air = Air {
            density_kilograms_per_cubic_meter: density(self.position.y),
            speed_meters_per_second: speed,
            mach,
            angle_of_attack_radians: alpha,
            sideslip_sine: through_air.x / speed,
            turn: self.turning().to_array(),
        };
        let push =
            aerodynamics::push(&air, &Deflections { pitch, roll, yaw, airbrake, ..Default::default() });
        let whole = self.attitude * push.force;

        // Torn wings lift less and drag no less for it
        let lift_share = self.airframe.lift_share() * self.boost;
        let whole_lift = whole.dot(lift_direction);
        // Near its stall the air breaks away from it, now here and now there
        let shaken = wind::buffet(alpha) * (1.0 + stalled);
        let rattled = whole_lift * RATTLED_LIFT * shaken * wind::unrest(self.position, RATTLE_METERS).y;
        let torn_drag = self.airframe.torn_drag() * aerodynamics::reference().wing_area_square_meters;
        let from_air = whole
            - lift_direction * (whole_lift * (1.0 - lift_share) - rattled * lift_share)
            - along_path
                * pressure
                * (torn_drag + burden.drag_area_square_meters + self.systems.drag_square_meters());

        // Thrust, and the fuel it takes
        let engines = [(0, Part::LeftEngine), (1, Part::RightEngine)].map(|(index, engine)| {
            if is_dry {
                return 0.0;
            }

            let throttle = self.throttle.min(self.airframe.most_throttle(engine));
            let share = self.airframe.thrust_share(engine) / 2.0 * self.systems.push(index);
            let burnt = share * consumption(throttle, self.position.y, mach) * seconds;
            self.fuel_kilograms = (self.fuel_kilograms - burnt).max(0.0);

            // An intake turned away from the wind swallows less of it
            share
                * self.boost
                * thrust(throttle, self.position.y, mach)
                * (1.0 - 0.25 * stalled)
                * self.systems.breath()
        });
        let engines_thrust = engines[0] + engines[1];
        let mass = burden.mass_kilograms + self.fuel_kilograms;
        let weight = mass * GRAVITY;
        let hung = burden.hung_with(self.fuel_kilograms);
        // What no computer sees come: gusts, a wing that rocks, and what hangs on one side
        let reference = aerodynamics::reference();
        let own_swing = reference.inertia_square_meters[2] * mass;
        let rocked = pressure * reference.wing_area_square_meters * reference.span_meters * ROCKING_LIFT;
        let unseen_roll = (push.roll_damping * breeze.rolls
            + rocked * shaken * wind::unrest(self.position, ROCK_METERS).x)
            * lift_share
            - UNTRIMMED_SHARE * hung.lean * self.load_factor * GRAVITY;
        // To lift the nose, the nozzles push the tail down
        let thrust_direction = self.attitude
            * Vec3::new(-sinf(yaw * NOZZLE_RADIANS), -sinf(pitch * NOZZLE_RADIANS), -1.0).normalize();
        let from_wheels = rolling.map_or(Vec3::ZERO, |rolling| rolling.force);
        let force = from_air + from_wheels + thrust_direction * engines_thrust;

        self.turn(
            controls,
            &Flow {
                alpha,
                sideslip,
                speed,
                mach,
                rush,
                stalled,
                pressure,
                lift_share,
                lift: whole_lift * lift_share,
                side: whole.dot(right),
                push,
                weight,
                mass,
                hung_swing: hung.swing,
                nimble: own_swing / (own_swing + hung.swing),
                bears: (FULL_LOAD_KILOGRAMS / (mass + HUNG_COUNTS_MORE * hung.kilograms)).min(1.0),
                unseen_roll,
                thrust: engines_thrust,
                rolling,
            },
            up.y,
            right.y,
            seconds,
        );

        self.angle_of_attack_radians = alpha;
        self.load_factor = (from_air + from_wheels).dot(up) / weight;
        let comfort = Comfort { chokes: self.systems.chokes(self.position.y), rests: self.systems.rests() };
        // Nor does the pilot of a jet that outdoes the real one tire of it
        self.stamina = if self.boost > 1.0 {
            self.stamina
        } else {
            pilot::stamina_after(self.stamina, self.load_factor, &comfort, seconds)
        };
        // Nor does one break that outdoes the real one
        if self.boost <= 1.0 {
            rush.wear(&mut self.airframe, &mut self.systems, &self.surfaces, seconds);
        }
        self.velocity += (force / mass - Vec3::Y * GRAVITY) * seconds;
        self.position += self.velocity * seconds;
    }

    /// How fast it turns nose up, nose left and right wing up.
    fn turning(&self) -> Vec3 {
        Vec3::new(self.pitch_rate, -self.yaw_rate, -self.roll_rate)
    }

    /// The flight computer: the stick asks for a load, the pedals for a sideslip, and
    /// the nose follows the path as it bends. How fast each should turn goes to `steer`.
    fn turn(&mut self, controls: &Controls, flow: &Flow, up_share: f32, right_share: f32, seconds: f32) {
        let airframe = self.airframe;
        let rated = match () {
            () if controls.pitch < 0.0 => LEAST_LOAD_FACTOR,
            () if controls.is_limiter_off => FREE_LOAD_FACTOR,
            () => MOST_LOAD_FACTOR,
        };
        // Neither what is torn nor a pilot who is spent bears as much
        let [most, least] = pilot::bearable_loads(self.stamina);
        let bearable = |load_factor: f32| load_factor.clamp(least, most);
        let end = airframe.load_share() * rated * self.boost * flow.bears;
        // A stick let go holds the path, whichever way up
        let held = up_share - wheels::eased(self, controls);
        let load_factor = bearable(held + (end - held) * controls.pitch.abs());
        let alpha_for = |load_factor: f32| {
            let square_meters =
                |newtons: f32| newtons / (flow.pressure * flow.lift_share).max(LEAST_LIFTING_PRESSURE);
            let found =
                |lift: f32| aerodynamics::alpha_for(square_meters(lift), flow.mach, MOST_ALPHA_RADIANS);

            // The elevons that hold the nose there cost some of the lift. So it goes by how
            // much is missing at the angle it has now
            flow.alpha + found(load_factor * flow.weight) - found(self.steady_lift(flow))
        };
        let bend = |share: f32| share * GRAVITY / flow.speed.max(40.0);
        let path_pitch_rate = bend(flow.lift / flow.weight - up_share);
        let path_yaw_rate = bend(flow.side / flow.weight - right_share);

        // Aside of the wind it wants to swap ends and to roll away, the more the higher its
        // angle. The computer lets it slip no further than the surfaces can hold
        let reach = self.reach(flow);
        let holds = |reach: f32, by_slip: f32| reach / by_slip.abs().max(1.0);
        let held_sideslip = holds(reach.y, flow.push.slip_turns).max(LEAST_SIDESLIP_HELD);
        let most_sideslip = (COUNTED_ON * held_sideslip.min(holds(reach.z, flow.push.slip_rolls)))
            .min(PEDAL_SIDESLIP_RADIANS);
        let slips_too_far =
            smooth_step((flow.sideslip.abs() / held_sideslip - COUNTED_ON) / (1.0 - COUNTED_ON));

        // A long jet that rolls while its nose comes up throws that nose aside. And the angle
        // it rolls about has to follow, or its change becomes sideslip. Without a fin only the
        // rudders and the nozzles do both. So of rolling and pulling, each waits for the other
        let [pitch_inertia, yaw_inertia, roll_inertia] = aerodynamics::reference().inertia_square_meters;
        let thrown = (pitch_inertia - roll_inertia) * flow.mass;
        let followed = yaw_inertia * flow.mass;

        // What is torn answers later, and turns its nose slower
        let agility = airframe.pitch_share() * self.systems.force();
        let most_pitch_rate = MOST_PITCH_RATE * agility * self.boost;
        // How fast its angle may change while it rolls
        let spared = PULLS_IN_A_ROLL * reach.y - thrown * (self.roll_rate * path_pitch_rate).abs();
        let most_change =
            spared.max(LEAST_SPARED * reach.y) / ((thrown + followed) * self.roll_rate.abs()).max(1.0);
        let towards = |wanted_alpha: f32| {
            path_pitch_rate + (ANGLE_GAIN * (wanted_alpha - flow.alpha)).clamp(-most_change, most_change)
        };
        let limited = towards(alpha_for(load_factor).clamp(LEAST_ALPHA_RADIANS, MOST_ALPHA_RADIANS))
            .clamp(-most_pitch_rate, most_pitch_rate);
        // Too fast for that, the wings would come off: the load is still limited. A plate
        // across the wind takes more of it than the wing does before it stalls
        let is_free = controls.is_limiter_off
            && flow.pressure * flow.lift_share * MOST_FORCE_SQUARE_METERS
                <= bearable(end).abs() * flow.weight;
        let pitch_rate = if controls.is_limiter_off {
            // The further the stick, the less the angle holds the nose back, until nothing
            // does and it goes right round
            let stick = controls.pitch.abs();
            let let_go = towards(alpha_for(up_share).clamp(LEAST_ALPHA_RADIANS, MOST_ALPHA_RADIANS))
                .clamp(-most_pitch_rate, most_pitch_rate);
            let free = let_go * (1.0 - stick) + controls.pitch * FREE_PITCH_RATE * agility;

            if is_free {
                free
            } else if controls.pitch >= 0.0 {
                free.min(limited)
            } else {
                free.max(limited)
            }
        } else {
            limited
        };

        let engines_lean = airframe.thrust_share(Part::LeftEngine) * self.systems.push(0)
            - airframe.thrust_share(Part::RightEngine) * self.systems.push(1);
        let pushing = if self.fuel_kilograms > 0.0 { self.throttle.min(1.0) } else { 0.0 };
        let pulled_aside =
            engines_lean * pushing * ENGINE_SIDESLIP_RADIANS + airframe.lean() * WING_SIDESLIP_RADIANS;
        let nose_up = (flow.alpha / MOST_ALPHA_RADIANS).clamp(-1.0, 1.0);
        // A roll at a high angle or with a pull needs all of the rudders for itself
        let pedals = controls.yaw * (1.0 - controls.roll.abs() * nose_up.abs().max(controls.pitch.abs()));
        let pedalled =
            if controls.is_limiter_off { controls.yaw * FREE_YAW_RATE * flow.stalled } else { 0.0 };
        let yaw_rate = path_yaw_rate
            + pedalled * airframe.yaw_share()
            + ANGLE_GAIN * airframe.yaw_share() * (flow.sideslip + pedals * most_sideslip + pulled_aside);
        let authority = (flow.pressure / FULL_AUTHORITY_PRESSURE).clamp(LEAST_AUTHORITY, 1.0);
        // The harder it pulls, the more the better wing rolls it over the other one
        let leaning = airframe.lean() * (flow.alpha / MOST_ALPHA_RADIANS).clamp(-1.5, 1.5) * LEAN_ROLL_RATE;
        let untrimmed = leaning - leaning.clamp(-TRIMMED_ROLL_RATE, TRIMMED_ROLL_RATE)
            + airframe.lean() * DRIFT_ROLL_RATE
            + engines_lean * pushing * ENGINE_ROLL_RATE;
        // The nearer to its angle, the slower it rolls: the rudders have to keep up. Where
        // they do not, the computer stops the roll before the jet swaps ends
        let held_back = if is_free { 0.0 } else { slips_too_far };
        // Nor faster than the elevons keep up against the air
        let kept_up = reach.z / flow.push.roll_damping.max(1.0);
        let nose_rate = self.pitch_rate.abs().max(pitch_rate.abs());
        let change = (self.pitch_rate - path_pitch_rate).abs().max((pitch_rate - path_pitch_rate).abs());
        let held_straight = ROLLS_IN_A_PULL * reach.y / (thrown * nose_rate + followed * change).max(1.0);
        let most_roll_rate = (ROLL_RATE * powf(flow.nimble, SWING_POWER)).min(kept_up).min(held_straight)
            * (1.0 - HIGH_ANGLE_ROLL_LOSS * nose_up * nose_up)
            * (1.0 - held_back);
        let roll_rate = (controls.roll * most_roll_rate * airframe.roll_share() + untrimmed) * authority;

        // It rolls about where it goes and not about its nose, or a roll at a high angle
        // would turn that angle into sideslip
        let (sine, cosine) = (sinf(flow.alpha), cosf(flow.alpha));
        let yaw_rate = yaw_rate.clamp(-1.0, 1.0);
        // While it slips aside, a roll also turns sideslip into angle. The nose makes up for it
        let rolling = self.roll_rate * cosine + self.yaw_rate * sine;
        let slipped = rolling * flow.sideslip.clamp(-0.5, 0.5) * (1.0 - flow.stalled);
        let wanted = Vec3::new(
            pitch_rate + slipped,
            -(roll_rate * sine + yaw_rate * cosine),
            -(roll_rate * cosine - yaw_rate * sine),
        );
        let wanted = flow.rolling.map_or(wanted, |rolling| wanted.lerp(rolling.wanted, rolling.share));

        self.steer(wanted, controls.airbrake, flow, seconds);
    }

    /// Loses what a step on the ground takes.
    fn wear_by(&mut self, wear: &Wear) {
        for index in 0..wear.legs.len() {
            self.systems.wear_wheel(index, wear.legs[index], wear.tyres[index]);
        }
        for part in Part::ALL {
            if wear.parts[part as usize] > 0.0 {
                self.airframe.wear_part(part, wear.parts[part as usize]);
            }
        }
    }

    /// What the air and the wheels do to it by themselves, with every surface let go.
    fn turned_by_air(&self, flow: &Flow) -> Vec3 {
        let inertia = flow.inertia();
        let rudderless =
            RUDDERLESS_CUBIC_METERS * self.airframe.rudder_loss() * flow.pressure * flow.sideslip;
        let rates = self.turning();

        let by_air = flow.push.moment * flow.lift_share + Vec3::Y * rudderless - rates.cross(inertia * rates);

        flow.rolling.map_or(by_air, |rolling| by_air + rolling.moment)
    }

    /// What it lifts once its elevons only hold its nose where it is. As they move they push
    /// the wrong way at first, which the computer should not chase.
    fn steady_lift(&self, flow: &Flow) -> f32 {
        let holding = (-self.turned_by_air(flow).x / self.reach(flow).x.max(1.0)).clamp(-1.0, 1.0);

        flow.lift
            + (holding - self.surfaces.pitch) * flow.push.pull_lifts * flow.lift_share * cosf(flow.alpha)
    }

    /// What the surfaces would turn it by, fully deflected, with none of them damaged.
    fn whole_reach(&self, flow: &Flow) -> Vec3 {
        flow.push.reach * flow.lift_share * self.systems.force() * flow.rush.leaves_surfaces()
    }

    /// A part of a wing breaks away: what it held up is gone at once, and the jet tips over
    /// that side before the computer can answer.
    /// @param leant How its wings leant before (`Airframe::lean`)
    pub fn give_way(&mut self, leant: f32) {
        let held_up = (self.velocity.length() / GIVES_WAY_SPEED).min(1.0);

        self.roll_rate += (self.airframe.lean() - leant) * GIVES_WAY_RATE * held_up;
    }

    /// What all the surfaces and the nozzles turn it by, fully deflected, with what is left
    /// of them.
    fn reach(&self, flow: &Flow) -> Vec3 {
        let sideways = flow.thrust * sinf(NOZZLE_RADIANS);

        self.whole_reach(flow) * self.airframe.turning_shares()
            + Vec3::new(NOZZLE_ARM_METERS, NOZZLE_ARM_METERS, NOZZLE_SIDE_METERS) * sideways
    }

    /// Finds the surfaces and the nozzles that would turn it as wanted, moves them as
    /// fast as they go, and turns it by what they and the air then do. All about the
    /// jet's own axes: right, up and back.
    fn steer(&mut self, wanted: Vec3, airbrake: f32, flow: &Flow, seconds: f32) {
        // Of all that turns it about each axis, what is left
        let shares = self.airframe.turning_shares();
        let rates = self.turning();
        let inertia = flow.inertia();

        let by_itself = self.turned_by_air(flow);

        // What the surfaces and the nozzles can add
        let reach = self.reach(flow);
        let whole = self.whole_reach(flow);
        // The heavier it is, the later it answers
        let quickness = Vec3::new(flow.bears, flow.bears, flow.nimble) / RESPONSE_SECONDS;
        let needed = inertia * (wanted - rates) * quickness * shares - by_itself;
        let within = |needed: f32, reach: f32| (needed / reach.max(1.0)).clamp(-1.0, 1.0);
        let turned_by_roll = flow.push.roll_turns_nose * flow.lift_share * shares.z;
        let roll = within(needed.z, reach.z);
        // The elevons turn the nose along, which the rudders take back out
        let yaw = within(needed.y - turned_by_roll * roll, reach.y);
        let deflection = Vec3::new(within(needed.x, reach.x), yaw, roll);
        let moved = (seconds / ACTUATOR_SECONDS).min(1.0);
        let surfaces = &mut self.surfaces;
        surfaces.pitch += (deflection.x - surfaces.pitch) * moved;
        surfaces.yaw += (-deflection.y - surfaces.yaw) * moved;
        surfaces.roll += (-deflection.z - surfaces.roll) * moved;
        surfaces.airbrake += (airbrake - surfaces.airbrake) * (seconds / AIRBRAKE_SECONDS).min(1.0);

        let steered = Vec3::new(surfaces.pitch, -surfaces.yaw, -surfaces.roll) * reach
            - Vec3::Y * turned_by_roll * surfaces.roll
            + self.airframe.one_sided(surfaces) * whole;
        let unseen = Vec3::Z * flow.unseen_roll;
        let rates = (rates + (by_itself + steered + unseen) / inertia * seconds)
            .clamp(Vec3::splat(-MOST_TUMBLE_RATE), Vec3::splat(MOST_TUMBLE_RATE));
        self.pitch_rate = rates.x;
        self.yaw_rate = -rates.y;
        self.roll_rate = -rates.z;
        self.attitude = (self.attitude * Quat::from_scaled_axis(rates * seconds)).normalize();
    }
}

/// Faster than any jet tumbles, radians a second. It keeps the sums sound.
const MOST_TUMBLE_RATE: f32 = 8.0;

/// The air about the jet, and what it does to it, in newtons and radians.
struct Flow {
    alpha: f32,
    sideslip: f32,
    speed: f32,
    mach: f32,
    rush: Rush,
    /// 0 while the air follows the wing, 1 once it has let go
    stalled: f32,
    pressure: f32,
    /// Of all its lift, what the wings still have
    lift_share: f32,
    lift: f32,
    side: f32,
    weight: f32,
    mass: f32,
    thrust: f32,
    /// What it takes to roll what hangs under the wings, kilograms times square metres
    hung_swing: f32,
    /// Of what it takes to roll all of it, the clean jet's share
    nimble: f32,
    /// Of the most load that the wings are built for, what they bear with this weight
    bears: f32,
    /// What rolls it and the computer does not know of, newton metres, right wing up
    unseen_roll: f32,
    /// What the air does to a whole jet
    push: Push,
    /// And what the ground does, while it is on its wheels
    rolling: Option<Rolling>,
}

impl Flow {
    /// What it takes to turn the jet about each axis, with what hangs from it.
    fn inertia(&self) -> Vec3 {
        Vec3::from_array(aerodynamics::reference().inertia_square_meters) * self.mass
            + Vec3::Z * self.hung_swing
    }
}

/// On its wheels and slow, where the air comes from says nothing of how the jet flies.
fn settled(rolling: Option<&Rolling>, speed: f32) -> f32 {
    rolling.map_or(1.0, |_| smooth_step((speed - RESTS_UNDER_SPEED) / (FLIES_AT_SPEED - RESTS_UNDER_SPEED)))
}

fn stalled_share(alpha: f32) -> f32 {
    smooth_step((alpha.abs() - aerodynamics::reference().stall_radians) / STALL_TAKES_RADIANS)
}

/// Dry and in reheat, newtons at sea level and standing still.
fn thrust_at_sea_level(throttle: f32) -> (f32, f32) {
    let dry = IDLE_SHARE + (1.0 - IDLE_SHARE) * throttle.min(1.0);
    let reheat = ((throttle - 1.0) / (MAXIMUM_THROTTLE - 1.0)).clamp(0.0, 1.0);

    (DRY_THRUST * dry, (REHEAT_THRUST - DRY_THRUST) * reheat)
}

/// How an engine breathes: the cold makes up for some of the thin air, up to where it
/// gets no colder. Inlets that do not move spill ever more of it past Mach 1.4.
fn breath(altitude_meters: f32, mach: f32) -> f32 {
    let below = powf(relative_density(altitude_meters.min(TROPOPAUSE_METERS)), 0.6);
    let above =
        relative_density(altitude_meters.max(TROPOPAUSE_METERS)) / relative_density(TROPOPAUSE_METERS);

    let spilled = INLET_LOSS_PER_MACH * (mach - INLET_MACH).max(0.0);

    below * above * (1.0 + 0.25 * mach.min(2.0)) * (1.0 - spilled).max(0.0)
}

fn thrust(throttle: f32, altitude_meters: f32, mach: f32) -> f32 {
    let (dry, reheat) = thrust_at_sea_level(throttle);

    (dry + reheat) * breath(altitude_meters, mach)
}

/// Kilograms of fuel a second.
fn consumption(throttle: f32, altitude_meters: f32, mach: f32) -> f32 {
    let (dry, reheat) = thrust_at_sea_level(throttle);
    // All of the thrust costs more once the reheat is lit, as the sheets have it
    let lit = reheat / (REHEAT_THRUST - DRY_THRUST);
    let each_newton = DRY_CONSUMPTION + (REHEAT_CONSUMPTION - DRY_CONSUMPTION) * lit;

    (dry + reheat) * each_newton * breath(altitude_meters, mach)
}

pub(crate) fn smooth_step(share: f32) -> f32 {
    let share = share.clamp(0.0, 1.0);

    share * share * (3.0 - 2.0 * share)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::airframe::System;
    use crate::loadout::{Loadout, LoadoutRequest};
    use crate::sky::Sky;

    const STEP: f32 = 1.0 / 60.0;
    const CLEAN: Burden = Burden {
        mass_kilograms: 16_000.0,
        drag_area_square_meters: 0.0,
        internal_fuel_kilograms: FIGHT_FUEL_KILOGRAMS,
        hung: Hung { kilograms: 0.0, swing: 0.0, lean: 0.0 },
        tanks: Hung { kilograms: 0.0, swing: 0.0, lean: 0.0 },
    };

    fn level(altitude: f32, speed: f32) -> Jet {
        Jet::new(Vec3::Y * altitude, Quat::IDENTITY, speed)
    }

    fn fly(jet: &mut Jet, controls: Controls, seconds: f32) {
        for _ in 0..(seconds / STEP) as u32 {
            jet.step(&controls, &CLEAN, STEP);
        }
    }

    #[test]
    fn a_boosted_jet_turns_harder_and_climbs_faster_than_the_real_one() {
        let turned = |boost: f32, speed: f32| {
            let mut jet = level(3000.0, speed);
            jet.boost = boost;
            fly(&mut jet, Controls { throttle: 2.0, pitch: 1.0, ..Controls::default() }, 2.0);

            jet.nose().angle_between(Vec3::NEG_Z)
        };
        let climbed = |boost: f32| {
            let mut jet = level(3000.0, 200.0);
            jet.boost = boost;
            fly(&mut jet, Controls { throttle: 2.0, ..Controls::default() }, 10.0);

            jet.velocity.length()
        };

        for speed in [150.0, 300.0] {
            assert!(turned(1.2, speed) > turned(1.0, speed) * 1.05, "at {speed}");
        }

        assert!(climbed(1.2) > climbed(1.0) + 5.0);
    }

    #[test]
    fn holds_its_path_with_the_stick_let_go() {
        let mut jet = level(3000.0, 230.0);
        fly(&mut jet, Controls { throttle: 0.6, ..Controls::default() }, 20.0);

        assert!((jet.position.y - 3000.0).abs() < 150.0, "{jet:?}");
        assert!((jet.load_factor - 1.0).abs() < 0.05, "{jet:?}");
        assert!(jet.position.x.abs() < 1.0, "{jet:?}");
    }

    #[test]
    fn pulls_nine_g_when_fast_and_never_more() {
        let mut jet = level(1000.0, 300.0);
        let mut most: f32 = 0.0;

        for _ in 0..180 {
            jet.step(&Controls { pitch: 1.0, throttle: 1.1, ..Controls::default() }, &CLEAN, STEP);
            most = most.max(jet.load_factor);
        }

        assert!((8.0..9.9).contains(&most), "{most}");
        assert!(jet.nose().y > 0.5, "{jet:?}");
    }

    #[test]
    fn stays_within_its_angle_when_slow() {
        let mut jet = level(3000.0, 110.0);

        for _ in 0..600 {
            jet.step(&Controls { pitch: 1.0, throttle: 0.2, ..Controls::default() }, &CLEAN, STEP);
            assert!(jet.angle_of_attack_radians < MOST_ALPHA_RADIANS + 0.12, "{jet:?}");
        }
    }

    #[test]
    fn answers_the_stick_the_way_it_is_moved() {
        let mut jet = level(3000.0, 250.0);
        fly(&mut jet, Controls { roll: 1.0, throttle: 0.8, ..Controls::default() }, 0.35);
        assert!((jet.attitude * Vec3::X).y < -0.3, "the right wing goes down: {jet:?}");

        fly(&mut jet, Controls { pitch: 0.6, throttle: 1.0, ..Controls::default() }, 3.0);
        assert!(jet.velocity.x > 60.0, "and it turns right: {jet:?}");

        let mut jet = level(3000.0, 250.0);
        fly(&mut jet, Controls { yaw: 1.0, throttle: 0.8, ..Controls::default() }, 1.0);
        assert!(jet.nose().x > 0.05, "a right pedal turns the nose right: {jet:?}");
    }

    fn without(part: Part) -> Airframe {
        let mut airframe = Airframe::default();
        airframe.0[part as usize] = 0.0;

        airframe
    }

    #[test]
    fn flies_on_with_one_wing_but_far_worse() {
        let mut jet = Jet { airframe: without(Part::LeftWing), ..level(3000.0, 230.0) };
        fly(&mut jet, Controls { throttle: 0.9, ..Controls::default() }, 1.0);
        assert!((jet.attitude * Vec3::X).y > 0.2, "a stick let go lets it roll over the stump: {jet:?}");

        // The pilot holds it up against that
        let mut jet = Jet { airframe: without(Part::LeftWing), ..level(3000.0, 230.0) };

        for _ in 0..60 * 20 {
            let roll = ((jet.attitude * Vec3::X).y * 3.0 + 0.16).clamp(-1.0, 1.0);
            jet.step(&Controls { roll, throttle: 0.9, ..Controls::default() }, &CLEAN, STEP);
        }

        assert!((jet.position.y - 3000.0).abs() < 400.0, "and can fly on: {jet:?}");
        assert!((jet.attitude * Vec3::X).y.abs() < 0.2, "{jet:?}");

        let turned = |airframe: Airframe| {
            let mut jet = Jet { airframe, ..level(3000.0, 230.0) };
            let mut most: f32 = 0.0;

            for _ in 0..90 {
                jet.step(&Controls { pitch: 1.0, throttle: 1.1, ..Controls::default() }, &CLEAN, STEP);
                most = most.max(jet.load_factor);
            }

            (most, (jet.attitude * Vec3::X).y, jet.velocity.length())
        };
        let ((whole, _, _), (torn, right_up, _)) =
            (turned(Airframe::default()), turned(without(Part::LeftWing)));
        assert!(torn < whole * 0.8, "{torn} {whole}");
        assert!(right_up > 0.3, "it rolls over the stump: {right_up}");
        let (_, mirrored, _) = turned(without(Part::RightWing));
        assert!((mirrored + right_up).abs() < 0.05, "either way: {mirrored} {right_up}");
    }

    #[test]
    fn what_is_holed_is_felt_before_it_breaks() {
        let mut holed = Airframe::default();
        holed.0[Part::LeftWing as usize] = 0.5;
        let after = |airframe: Airframe, controls: Controls, seconds: f32| {
            let mut jet = Jet { airframe, ..level(3000.0, 230.0) };
            fly(&mut jet, controls, seconds);

            jet
        };
        let let_go = Controls { throttle: 0.9, ..Controls::default() };
        assert!((after(holed, let_go, 2.0).attitude * Vec3::X).y > 0.1, "it drifts that way");
        let pull = Controls { pitch: 1.0, throttle: 1.1, ..Controls::default() };
        let (whole, torn) = (after(Airframe::default(), pull, 2.0), after(holed, pull, 2.0));
        assert!(torn.load_factor < whole.load_factor * 0.85, "{torn:?} {whole:?}");
        assert!(torn.velocity.length() < whole.velocity.length() + 30.0, "{torn:?}");
    }

    #[test]
    fn an_engine_less_costs_speed_and_turns_the_nose() {
        let after = |airframe: Airframe| {
            let mut jet = Jet { airframe, ..level(3000.0, 230.0) };
            fly(&mut jet, Controls { throttle: 1.1, ..Controls::default() }, 15.0);

            jet
        };
        let (both, one) = (after(Airframe::default()), after(without(Part::RightEngine)));
        assert!(one.velocity.length() < both.velocity.length() - 60.0, "{one:?}");
        assert!(one.velocity.length() > 200.0, "it still holds itself up: {one:?}");
        assert!(one.velocity.x > 5.0, "towards the engine that stopped: {one:?}");

        let mut none = without(Part::RightEngine);
        none.0[Part::LeftEngine as usize] = 0.0;
        let glider = after(none);
        assert!(glider.velocity.length() < 200.0 && !glider.is_in_reheat(), "{glider:?}");
    }

    #[test]
    fn has_a_top_speed_that_the_reheat_and_a_clean_wing_raise() {
        let after = |throttle: f32, drag_area_square_meters: f32| {
            let mut jet = level(5000.0, 280.0);
            let burden = Burden { drag_area_square_meters, ..CLEAN };

            for _ in 0..60 * 90 {
                jet.step(&Controls { throttle, ..Controls::default() }, &burden, STEP);
            }

            jet.velocity.length()
        };
        let (dry, reheat, laden) = (after(1.0, 0.0), after(1.1, 0.0), after(1.1, 0.5));

        assert!((250.0..420.0).contains(&dry), "{dry}");
        assert!((dry + 50.0..700.0).contains(&reheat), "{reheat}");
        assert!(laden < reheat - 20.0, "{laden} {reheat}");
    }

    #[test]
    fn survives_whatever_a_page_sends() {
        let controls: Controls =
            serde_json::from_str(r#"{ "pitch": 1e39, "roll": -50, "throttle": 9 }"#).unwrap();

        assert_eq!(controls.within_reach(), Controls { roll: -1.0, throttle: 1.1, ..Controls::default() });
    }

    /// What it does at one height and speed, in full reheat with its missiles aboard.
    struct Point {
        mach: f32,
        /// Degrees a second, for a moment and for as long as one likes
        instant_turn: f32,
        sustained_turn: f32,
        /// Metres a second, straight up at an even speed
        climb: f32,
    }

    /// What it lifts and drags at each angle up to its most, over the air's pressure.
    fn polar(altitude: f32, speed: f32) -> Vec<(f32, f32)> {
        let air = Air {
            density_kilograms_per_cubic_meter: density(altitude),
            speed_meters_per_second: speed,
            mach: speed / speed_of_sound(altitude),
            ..Air::default()
        };
        let pressure = 0.5 * density(altitude) * speed * speed;

        (0..=41)
            .map(|step| {
                let alpha = MOST_ALPHA_RADIANS * step as f32 / 41.0;
                let air = Air { angle_of_attack_radians: alpha, ..air };
                let force = aerodynamics::push(&air, &Deflections::default()).force / pressure;
                let (sine, cosine) = alpha.sin_cos();

                (force.y * cosine - force.z * sine, force.y * sine + force.z * cosine)
            })
            .collect()
    }

    fn points(altitude: f32) -> Vec<Point> {
        let weight = (CLEAN.mass_kilograms + FIGHT_FUEL_KILOGRAMS) * GRAVITY;

        (80..700)
            .map(|speed| {
                let speed = speed as f32;
                let mach = speed / speed_of_sound(altitude);
                let pressure = 0.5 * density(altitude) * speed * speed;
                let thrust = thrust(MAXIMUM_THROTTLE, altitude, mach);
                let polar = polar(altitude, speed);
                let turn = |lift: f32| {
                    let load_factor = (lift * pressure / weight).min(MOST_LOAD_FACTOR);

                    (load_factor * load_factor - 1.0).max(0.0).sqrt() * GRAVITY / speed.to_radians()
                };
                let most_lift = polar.iter().map(|(lift, _)| *lift).fold(0.0, f32::max);
                let held = polar.iter().filter(|(_, drag)| drag * pressure <= thrust);
                let held_lift = held.map(|(lift, _)| *lift).fold(0.0, f32::max);
                let level = polar.iter().find(|(lift, _)| lift * pressure >= weight);
                let level_drag = level.map_or(f32::MAX, |(_, drag)| drag * pressure);

                Point {
                    mach,
                    instant_turn: turn(most_lift),
                    sustained_turn: turn(held_lift),
                    climb: (thrust - level_drag) * speed / weight,
                }
            })
            .collect()
    }

    fn most(points: &[Point], of: impl Fn(&Point) -> f32) -> f32 {
        points.iter().map(of).fold(f32::MIN, f32::max)
    }

    #[test]
    fn flies_like_its_class() {
        let (low, middle, high) = (points(0.0), points(4_500.0), points(11_000.0));
        let top = |points: &[Point]| most(points, |point| if point.climb > 0.0 { point.mach } else { 0.0 });
        let at = |points: &[Point], mach: f32| points.iter().position(|point| point.mach >= mach).unwrap();

        // Dassault: 750 knots low down, which is Mach 1.13, and Mach 1.8 high up
        assert!((1.08..1.2).contains(&top(&low)), "{}", top(&low));
        assert!((1.6..1.95).contains(&top(&high)), "{}", top(&high));
        // F-16 at sea level and Mach 0.7: 21.7 degrees a second for as long as one likes
        let held = low[at(&low, 0.7)].sustained_turn;
        assert!((19.5..23.0).contains(&held), "{held}");
        // The same at 15,000 feet and Mach 0.8: 14 held, 20 for a moment
        let point = &middle[at(&middle, 0.8)];
        assert!((12.5..15.5).contains(&point.sustained_turn), "{}", point.sustained_turn);
        assert!((18.0..22.0).contains(&point.instant_turn), "{}", point.instant_turn);
        // Some 25 to 30 at its best, and about 300 metres a second straight up
        let best = most(&low, |point| point.instant_turn);
        assert!((25.0..30.0).contains(&best), "{best}");
        let climb = most(&low, |point| point.climb);
        assert!((270.0..340.0).contains(&climb), "{climb}");
    }

    fn free(pitch: f32, throttle: f32) -> Controls {
        Controls { pitch, throttle, is_limiter_off: true, ..Controls::default() }
    }

    /// Past the vertical and back, without having gone up much: Pugachev's cobra.
    #[test]
    fn does_a_cobra_with_the_limiter_off() {
        let mut jet = level(2000.0, 125.0);
        fly(&mut jet, free(0.0, 1.1), 1.0);
        let (height, speed) = (jet.position.y, jet.velocity.length());
        let mut most: f32 = 0.0;

        for _ in 0..90 {
            jet.step(&free(1.0, 1.1), &CLEAN, STEP);
            most = most.max(jet.angle_of_attack_radians);
        }

        assert!(most.to_degrees() > 75.0, "{} {jet:?}", most.to_degrees());
        assert!(jet.velocity.length() < speed * 0.88, "it is a brake: {jet:?}");

        fly(&mut jet, free(0.0, 1.1), 2.5);
        assert!(jet.angle_of_attack_radians.to_degrees().abs() < 35.0, "and it comes back: {jet:?}");
        assert!((jet.position.y - height).abs() < 250.0, "{jet:?}");
    }

    #[test]
    fn swaps_ends_with_the_stick_all_the_way_back() {
        let mut jet = level(3000.0, 90.0);
        let mut turned = 0.0;

        for _ in 0..60 * 6 {
            jet.step(&free(1.0, 1.1), &CLEAN, STEP);
            turned += jet.pitch_rate * STEP;
        }

        assert!(turned > std::f32::consts::TAU, "a kulbit goes all the way round: {turned}");
    }

    #[test]
    fn needs_its_engines_to_turn_at_such_angles() {
        let most_angle = |throttle: f32| {
            let mut jet = Jet { throttle, ..level(3000.0, 75.0) };
            let mut most: f32 = 0.0;

            for _ in 0..90 {
                jet.step(&free(0.8, throttle), &CLEAN, STEP);
                most = most.max(jet.angle_of_attack_radians);
            }

            most.to_degrees()
        };
        let (idle, reheat) = (most_angle(0.0), most_angle(1.1));

        assert!(reheat > idle + 15.0, "{idle} {reheat}");
    }

    #[test]
    fn keeps_its_wings_on_with_the_limiter_off() {
        let mut jet = level(1000.0, 320.0);
        let mut most: f32 = 0.0;

        for _ in 0..60 * 8 {
            jet.step(&free(1.0, 1.1), &CLEAN, STEP);
            most = most.max(jet.load_factor);
        }

        assert!((12.0..14.5).contains(&most), "{most}");
    }

    /// How long a pull at full stick stays over each load, and what it has come to.
    fn pulled(is_limiter_off: bool, over: f32, seconds: f32) -> (f32, Jet) {
        let mut jet = level(1000.0, 320.0);
        let mut held = 0.0;

        for _ in 0..(seconds / STEP) as u32 {
            jet.step(
                &Controls { pitch: 1.0, throttle: 1.1, is_limiter_off, ..Controls::default() },
                &CLEAN,
                STEP,
            );
            // As fast as before, so that only the pilot gives way
            jet.velocity = jet.velocity.normalize() * 320.0;
            jet.position.y = 1000.0;

            if jet.load_factor > over {
                held += STEP;
            }
        }

        (held, jet)
    }

    #[test]
    fn holds_thirteen_g_for_a_moment_only() {
        let (held, _) = pulled(true, 12.0, 10.0);

        assert!((0.8..2.5).contains(&held), "{held}");
    }

    /// Its most, radians a second, pulled at `pitch` as it rolls.
    fn roll_rate(speed: f32, pitch: f32) -> f32 {
        let mut jet = level(1000.0, speed);
        fly(&mut jet, Controls { pitch, throttle: 1.0, ..Controls::default() }, 1.0);
        let mut most: f32 = 0.0;

        for _ in 0..(1.5 / STEP) as u32 {
            jet.step(&Controls { pitch, roll: 1.0, throttle: 1.0, ..Controls::default() }, &CLEAN, STEP);
            let flow = jet.attitude.inverse() * jet.velocity;

            most = most.max(jet.turning().z.abs());
            assert!((flow.x / flow.length()).abs() < 0.12, "it rolls about its path: {jet:?}");
        }

        most
    }

    #[test]
    fn rolls_fast_and_still_well_in_a_full_pull() {
        assert!((3.4..4.0).contains(&roll_rate(200.0, 0.0)), "{}", roll_rate(200.0, 0.0));
        assert!((4.2..4.6).contains(&roll_rate(300.0, 0.0)), "{}", roll_rate(300.0, 0.0));
        assert!((1.5..2.2).contains(&roll_rate(200.0, 1.0)), "{}", roll_rate(200.0, 1.0));
        assert!((3.8..4.5).contains(&roll_rate(300.0, 1.0)), "{}", roll_rate(300.0, 1.0));
    }

    #[test]
    fn a_pilot_who_pulls_too_long_turns_worse_and_worse() {
        let (held, jet) = pulled(false, 8.5, 15.0);
        assert!((8.0..13.0).contains(&held), "{held}");
        assert!((6.0..8.0).contains(&jet.load_factor) && !jet.is_pilot_out(), "{jet:?}");

        let mut resting = Jet { stamina: jet.stamina, ..level(1000.0, 250.0) };
        fly(&mut resting, Controls { throttle: 0.8, ..Controls::default() }, 20.0);
        assert!(resting.stamina > 0.9, "{resting:?}");
    }

    #[test]
    fn nobody_flies_while_the_pilot_is_out() {
        let mut jet = level(3000.0, 300.0);
        let hard = Controls { pitch: 1.0, roll: 1.0, throttle: 1.0, ..Controls::default() };
        jet.stamina = -1.0;
        fly(&mut jet, hard, 1.2);

        assert!(jet.is_pilot_out() && jet.throttle > 0.9, "{jet:?}");
        assert!(jet.load_factor < 2.0 && jet.turning().length() < 0.2, "{jet:?}");

        fly(&mut jet, hard, 1.5);
        assert!(!jet.is_pilot_out() && jet.load_factor > 4.0, "{jet:?}");
    }

    /// All the ways to hold the stick and the pedals, from all speeds.
    fn hardest(is_limiter_off: bool, altitude: f32) -> (f32, f32, f32) {
        let (mut load, mut alpha, mut sideslip) = (0.0_f32, 0.0_f32, 0.0_f32);

        for speed in (100..=400).step_by(25) {
            for [pitch, roll, yaw] in [
                [1.0, 0.0, 0.0],
                [1.0, 1.0, 0.0],
                [1.0, 1.0, 1.0],
                [1.0, 1.0, -1.0],
                [1.0, 0.0, 1.0],
                [0.5, 1.0, 1.0],
                [-1.0, 1.0, 1.0],
                [-1.0, 1.0, -1.0],
            ] {
                let mut jet = level(altitude, speed as f32);
                let controls =
                    Controls { pitch, roll, yaw, throttle: 1.1, is_limiter_off, ..Controls::default() };
                let mut own = (0.0_f32, 0.0_f32, 0.0_f32);

                for _ in 0..600 {
                    jet.step(&controls, &CLEAN, STEP);
                    let through_air = jet.attitude.inverse() * jet.velocity;
                    let aside = asinf(through_air.x / jet.velocity.length());
                    own = (
                        own.0.max(jet.load_factor.abs()),
                        own.1.max(jet.angle_of_attack_radians.abs()),
                        own.2.max(aside.abs()),
                    );
                }
                load = load.max(own.0);
                alpha = alpha.max(own.1);
                sideslip = sideslip.max(own.2);
            }
        }

        (load, alpha, sideslip)
    }

    #[test]
    fn neither_sinks_nor_climbs_in_a_minute_with_the_stick_let_go() {
        for (height, speed) in [(3000.0, 200.0), (3000.0, 300.0), (3000.0, 400.0), (9000.0, 250.0)] {
            let mut jet = level(height, speed);

            fly(&mut jet, Controls { throttle: 0.8, ..Controls::default() }, 60.0);

            assert!((jet.position.y - height).abs() < 300.0, "{height} {speed}: {}", jet.position.y);
        }
    }

    #[test]
    fn pulls_its_nine_g_as_fast_as_its_wings_bear() {
        let pulled = |speed: f32| {
            let mut jet = level(3000.0, speed);
            fly(&mut jet, Controls { throttle: 1.1, pitch: 1.0, ..Controls::default() }, 2.0);

            jet.load_factor
        };

        for speed in [250.0, 300.0, 400.0, 470.0] {
            assert!((8.5..9.5).contains(&pulled(speed)), "{speed}: {}", pulled(speed));
        }
        // Far past that its surfaces are too heavy, but it still comes out of a dive
        assert!((6.5..8.5).contains(&pulled(550.0)), "{}", pulled(550.0));
    }

    #[test]
    fn never_swaps_ends_when_the_stick_goes_from_one_stop_to_another() {
        let mut random = crate::random::Random::new(9);

        for run in 0..300 {
            let mut jet = level(3000.0, 150.0 + (run % 6) as f32 * 50.0);

            for _ in 0..40 {
                let mut hard = || (4.0 * random.share() - 2.0).clamp(-1.0, 1.0);
                let controls = Controls {
                    pitch: hard(),
                    roll: hard(),
                    yaw: hard(),
                    throttle: 0.6,
                    ..Controls::default()
                };

                for _ in 0..30 {
                    // A pilot who grew tired would spare the jet
                    jet.stamina = 1.0;
                    jet.step(&controls, &CLEAN, STEP);

                    if jet.velocity.length() > 110.0 {
                        assert!(jet.angle_of_attack_radians.abs() < 0.6, "{run} {controls:?} {jet:?}");
                        assert!(jet.load_factor.abs() < 11.5, "{run} {controls:?} {jet:?}");
                    }
                }
            }
        }
    }

    /// Every part and system at random: whole, gone or anything in between.
    fn torn(random: &mut crate::random::Random) -> Airframe {
        let mut left = || (2.0 * random.share() - 0.5).clamp(0.0, 1.0);

        Airframe(std::array::from_fn(|_| left()), std::array::from_fn(|_| left()))
    }

    #[test]
    fn stays_a_jet_however_it_is_torn_and_flown() {
        let mut random = crate::random::Random::new(21);

        for run in 0..400 {
            let airframe = torn(&mut random);
            // Every other pair of them inside of a storm
            let storm = (run % 4 > 1).then(|| Winds::new(run, Sky::Storm));
            let altitude = if storm.is_some() { 6500.0 } else { 4000.0 };
            let mut jet = Jet { airframe, ..level(altitude, 120.0 + (run % 6) as f32 * 50.0) };

            for part in 0..30 {
                let mut hard = || (4.0 * random.share() - 2.0).clamp(-1.0, 1.0);
                let controls = Controls {
                    pitch: hard(),
                    roll: hard(),
                    yaw: hard(),
                    throttle: 1.1,
                    is_limiter_off: run % 2 == 0,
                    ..Controls::default()
                };

                for step in 0..30 {
                    let seconds = (part * 30 + step) as f32 * STEP;
                    let breeze = storm.map_or_else(Breeze::default, |winds| jet.breeze_in(&winds, seconds));
                    jet.stamina = 1.0;
                    jet.step_in(&breeze, &controls, &CLEAN, STEP);
                    assert!(jet.position.is_finite() && jet.attitude.is_normalized(), "{run} {jet:?}");
                    assert!(jet.load_factor.abs() < 45.0, "{run} {controls:?} {jet:?}");
                    assert!(jet.velocity.length() < 900.0, "{run} {controls:?} {jet:?}");
                }
            }
        }
    }

    /// Without its rudders a wild hand has it swap ends. Whoever then lets go gets it back.
    #[test]
    fn comes_back_from_a_spin_once_it_is_let_go() {
        let mut random = crate::random::Random::new(4);
        let (mut spins, mut recovered) = (0, 0);

        for run in 0..100 {
            let mut airframe = Airframe::default();
            airframe.wear_system(System::Rudders, 1.0);
            let mut jet = Jet { airframe, ..level(6000.0, 150.0 + (run % 5) as f32 * 50.0) };

            let has_spun = (0..40).any(|_| {
                let mut hard = || (4.0 * random.share() - 2.0).clamp(-1.0, 1.0);
                let controls = Controls {
                    pitch: hard(),
                    roll: hard(),
                    yaw: hard(),
                    throttle: 0.8,
                    ..Controls::default()
                };
                fly(&mut jet, controls, 0.5);

                jet.angle_of_attack_radians.abs() > 0.8 && jet.velocity.length() > 110.0
            });

            if has_spun {
                spins += 1;
                fly(&mut jet, Controls { throttle: 0.8, ..Controls::default() }, 15.0);
                recovered +=
                    u32::from(jet.angle_of_attack_radians.abs() < 0.5 && jet.turning().length() < 0.5);
            }
        }

        assert!((3..60).contains(&spins), "{spins}");
        assert!(recovered * 10 >= spins * 8, "{recovered} of {spins}");
    }

    /// With its trim held, so that only what the pull itself does is left.
    #[test]
    fn a_pull_with_one_elevon_rolls_it_over_that_one() {
        let rolled = |lost: Option<System>| {
            let mut jet = level(5000.0, 250.0);

            if let Some(system) = lost {
                jet.airframe.wear_system(system, 1.0);
            }
            let trim = jet.airframe.roll_trim();
            let by = |pitch: f32| {
                let mut jet = jet;
                fly(&mut jet, Controls { pitch, roll: trim, throttle: 1.0, ..Controls::default() }, 0.8);

                (jet.attitude * Vec3::X).y
            };

            by(0.8) - by(0.0)
        };

        assert!(rolled(None).abs() < 0.001);
        assert!(rolled(Some(System::LeftElevon)) < -0.03, "{}", rolled(Some(System::LeftElevon)));
        assert!(rolled(Some(System::RightElevon)) > 0.03, "{}", rolled(Some(System::RightElevon)));
    }

    #[test]
    fn tips_over_the_side_that_gives_way() {
        let kick = |lost: f32, speed: f32| {
            let mut jet = level(5000.0, speed);
            let leant = jet.airframe.lean();
            jet.airframe.wear_part(Part::LeftWing, lost);
            jet.give_way(leant);

            jet.roll_rate
        };

        let [tip, wing] = [kick(0.4, 250.0), kick(1.0, 250.0)];

        assert!(tip < -0.2 && wing < tip * 2.0 && wing > -2.0, "{tip} {wing}");
        assert_eq!(kick(1.0, 0.0), 0.0, "nothing hangs on the wings of one that stands");
    }

    /// One thing gone, and a pilot who only holds the wings level: it can be flown home.
    #[test]
    fn can_be_nursed_home_with_any_one_thing_gone() {
        let parts = Part::ALL.map(|part| {
            let mut airframe = Airframe::default();
            airframe.wear_part(part, 1.0);

            airframe
        });
        let systems = System::ALL.into_iter().filter(|system| *system != System::Pilot).map(|system| {
            let mut airframe = Airframe::default();
            airframe.wear_system(system, 1.0);

            airframe
        });

        let torn: Vec<_> = parts.into_iter().chain(systems).collect();
        let skies = [None, Some(Winds::new(3, Sky::Day)), Some(Winds::new(3, Sky::Storm))];

        for (airframe, winds) in torn.iter().flat_map(|airframe| skies.map(|winds| (*airframe, winds))) {
            let mut jet = Jet { airframe, ..level(5500.0, 230.0) };

            for step in 0..60 * 40 {
                let level = jet.attitude.inverse() * Vec3::Y;
                let climb = -jet.velocity.y / 60.0;
                let controls = Controls {
                    roll: (level.x * 0.8 - jet.roll_rate * 0.2 + airframe.roll_trim()).clamp(-1.0, 1.0),
                    pitch: climb.clamp(0.0, 0.4),
                    throttle: 1.0,
                    ..Controls::default()
                };
                let breeze =
                    winds.map_or_else(Breeze::default, |winds| jet.breeze_in(&winds, step as f32 * STEP));
                jet.step_in(&breeze, &controls, &CLEAN, STEP);
            }

            assert!(jet.position.y > 4000.0 && (jet.attitude * Vec3::Y).y > 0.7, "{jet:?}");
            assert!(jet.velocity.length() > 130.0, "{jet:?}");
        }
    }

    #[test]
    fn stays_a_jet_where_there_is_no_air() {
        let mut jet = level(1.0e6, 200.0);

        fly(&mut jet, Controls::default(), 1.0);

        assert!(jet.position.is_finite() && jet.attitude.is_finite(), "{jet:?}");
    }

    #[test]
    fn stays_within_its_limits_however_it_is_flown() {
        for altitude in [1000.0, 3000.0, 6000.0] {
            let (load, alpha, sideslip) = hardest(false, altitude);
            assert!(load < 10.2 && alpha < 0.5 && sideslip < 0.3, "{load} {alpha} {sideslip}");
        }
    }

    #[test]
    fn keeps_to_what_its_wings_bear_with_the_limiter_off() {
        for altitude in [1000.0, 3000.0, 6000.0] {
            let (load, ..) = hardest(true, altitude);
            assert!(load < 14.5, "{load}");
        }
    }

    #[test]
    fn keeps_its_wings_on_in_whatever_the_pilot_does_with_the_limiter_off() {
        let mut random = crate::random::Random::new(11);

        for run in 0..300 {
            let mut jet = level(2000.0, 150.0 + (run % 6) as f32 * 50.0);

            for _ in 0..40 {
                let mut hard = || (4.0 * random.share() - 2.0).clamp(-1.0, 1.0);
                let controls = Controls {
                    pitch: hard(),
                    roll: hard(),
                    yaw: hard(),
                    throttle: 1.1,
                    is_limiter_off: true,
                    ..Controls::default()
                };

                for _ in 0..30 {
                    jet.stamina = 1.0;
                    jet.step(&controls, &CLEAN, STEP);
                    assert!(jet.load_factor.abs() < 15.5, "{run} {controls:?} {jet:?}");
                }
            }
        }
    }

    #[test]
    fn stays_within_its_angle_whatever_the_pilot_does() {
        let mut random = crate::random::Random::new(5);
        let mut draw = |least: f32| least + (1.0 - least) * random.share();

        for _ in 0..300 {
            let mut jet = level(3000.0, 200.0);

            for _ in 0..40 {
                let controls = Controls {
                    pitch: draw(-1.0),
                    roll: draw(-1.0),
                    yaw: draw(-1.0),
                    throttle: draw(0.0),
                    ..Controls::default()
                };

                for _ in 0..30 {
                    jet.step(&controls, &CLEAN, STEP);
                    let is_fast = jet.velocity.length() > 90.0;
                    assert!(!is_fast || jet.angle_of_attack_radians.abs() < 0.65, "{controls:?} {jet:?}");
                }
            }
        }
    }

    #[test]
    fn climbs_until_the_air_no_longer_holds_it() {
        let highest = |speed: f32, climbs: f32| {
            let attitude = Quat::from_rotation_x(climbs.to_radians());
            let mut jet = Jet::new(Vec3::Y * 11_000.0, attitude, speed);
            let mut most: f32 = 0.0;

            for _ in 0..60 * 150 {
                jet.step(&Controls { throttle: 1.1, ..Controls::default() }, &CLEAN, STEP);
                most = most.max(jet.position.y);
                assert!(jet.position.is_finite() && jet.attitude.is_finite(), "{jet:?}");
            }

            (most, jet)
        };
        let (zoom, jet) = highest(480.0, 50.0);

        assert!((16_000.0..32_000.0).contains(&zoom), "nothing stops it but the air: {zoom}");
        assert!(jet.position.y < zoom - 1_000.0, "and it comes back down: {jet:?}");
    }

    #[test]
    fn burns_far_more_in_reheat() {
        let burnt = |throttle: f32| {
            let mut jet = Jet { throttle, ..level(3000.0, 250.0) };
            fly(&mut jet, Controls { throttle, ..Controls::default() }, 30.0);

            (FIGHT_FUEL_KILOGRAMS - jet.fuel_kilograms) / 30.0
        };
        let (idle, dry, reheat) = (burnt(0.0), burnt(1.0), burnt(1.1));

        // Two M88s at full dry thrust burn some 2.2 kilograms a second each at sea level
        assert!((1.8..4.0).contains(&dry), "{dry}");
        assert!((2.5..4.5).contains(&(reheat / dry)), "{reheat} {dry}");
        assert!(idle < dry * 0.1, "{idle}");
    }

    #[test]
    fn glides_once_its_fuel_is_gone() {
        let mut jet = Jet { fuel_kilograms: 20.0, ..level(3000.0, 250.0) };
        fly(&mut jet, Controls { throttle: 1.1, ..Controls::default() }, 40.0);

        assert_eq!(jet.fuel_kilograms, 0.0);
        assert!(!jet.is_in_reheat() && jet.throttle < 0.01, "{jet:?}");
        assert!(jet.velocity.length() < 230.0, "it slows down: {jet:?}");
        assert!((jet.attitude * Vec3::Y).y > 0.7, "it still answers: {jet:?}");
    }

    #[test]
    fn moves_its_surfaces_the_way_it_turns() {
        let mut jet = level(3000.0, 200.0);
        fly(&mut jet, Controls { pitch: 1.0, throttle: 1.0, airbrake: 1.0, ..Controls::default() }, 0.15);
        assert!(jet.surfaces.pitch > 0.1 && jet.surfaces.airbrake > 0.2, "{:?}", jet.surfaces);

        let mut jet = level(3000.0, 200.0);
        fly(&mut jet, Controls { roll: 1.0, throttle: 1.0, ..Controls::default() }, 0.1);
        assert!(jet.surfaces.roll > 0.1 && jet.surfaces.pitch.abs() < 0.1, "{:?}", jet.surfaces);
    }

    fn fly_in(
        sky: Sky,
        seed: u32,
        jet: &mut Jet,
        controls: Controls,
        seconds: f32,
        mut each: impl FnMut(&Jet),
    ) {
        let winds = Winds::new(seed, sky);

        for step in 0..(seconds / STEP) as u32 {
            let breeze = jet.breeze_in(&winds, step as f32 * STEP);
            jet.step_in(&breeze, &controls, &CLEAN, STEP);
            each(jet);
        }
    }

    /// Flying on by itself, how unevenly it is lifted, as a root mean square, and how far
    /// it rolls at most.
    fn shaken(sky: Sky, altitude: f32) -> (f32, f32) {
        let (mut squares, mut steps, mut leans) = (0.0, 0, 0.0_f32);

        for seed in 0..8 {
            let mut jet = level(altitude, 250.0);
            // Over the sea
            jet.position.x = -40_000.0;
            jet.velocity += Winds::new(seed, sky).steady(altitude);
            let controls = Controls { throttle: 0.7, ..Controls::default() };
            // Until it has found its angle
            fly_in(sky, seed, &mut jet, controls, 5.0, |_| {});
            fly_in(sky, seed, &mut jet, controls, 20.0, |jet| {
                squares += (jet.load_factor - 1.0) * (jet.load_factor - 1.0);
                steps += 1;
                leans = leans.max((jet.attitude * Vec3::X).y.abs());
            });
        }

        ((squares / steps as f32).sqrt(), leans)
    }

    #[test]
    fn rough_air_is_felt_and_a_storm_far_more() {
        let (high, low, storm) =
            (shaken(Sky::Day, 6_000.0), shaken(Sky::Day, 300.0), shaken(Sky::Storm, 4_000.0));
        println!("{high:?} {low:?} {storm:?}");

        assert!((0.01..0.1).contains(&high.0), "hardly, high up on a fair day: {high:?}");
        assert!((0.1..0.35).contains(&low.0), "{low:?}");
        assert!((0.25..0.8).contains(&storm.0), "{storm:?}");
        assert!(storm.1 > high.1 && storm.1 < 0.5, "it rocks, and stays the right way up: {storm:?}");
    }

    /// How it flies level for a while, by switches that stand so.
    fn switched(switches: Switches, throttle: f32, seconds: f32) -> Jet {
        let mut jet = level(5_000.0, 230.0);
        let controls = Controls { throttle, switches, ..Controls::default() };
        (0..(seconds / STEP) as u32).for_each(|_| jet.step(&controls, &CLEAN, STEP));

        jet
    }

    #[test]
    fn slows_down_and_leans_with_an_engine_shut() {
        let whole = switched(Switches::default(), 1.0, 20.0);
        let one = switched(Switches::LEFT_ENGINE_OFF, 1.0, 20.0);
        let none = switched(Switches::MASTER_OFF, 1.0, 20.0);
        let speed = |jet: &Jet| jet.velocity.length();

        assert!(speed(&one) < speed(&whole) - 10.0, "{} {}", speed(&one), speed(&whole));
        assert!(speed(&none) < speed(&one) - 20.0, "{} {}", speed(&none), speed(&one));
        assert!(one.fuel_kilograms > whole.fuel_kilograms && none.fuel_kilograms > one.fuel_kilograms);
        assert!(one.surfaces.yaw.abs() > whole.surfaces.yaw.abs(), "it has to be held straight");

        let other = switched(Switches::RIGHT_ENGINE_OFF, 1.0, 20.0);
        let nose = |jet: &Jet| jet.nose().x;
        assert!(nose(&one) * nose(&other) < 0.0, "each to its own side: {} {}", nose(&one), nose(&other));
    }

    #[test]
    fn has_no_reheat_on_its_simple_computer() {
        assert!(switched(Switches::default(), 1.1, 6.0).is_in_reheat());
        assert!(!switched(Switches::SECONDARY_CONTROL, 1.1, 6.0).is_in_reheat());
        assert!(!switched(Switches::BOOST_OFF, 1.1, 6.0).is_in_reheat());
    }

    #[test]
    fn its_gear_holds_it_back() {
        let [clean, wheels] =
            [Switches::default(), Switches::GEAR_DOWN].map(|switches| switched(switches, 0.8, 20.0));

        assert!(wheels.velocity.length() < clean.velocity.length() - 25.0);
    }

    #[test]
    fn answers_later_without_current() {
        let dark =
            Switches::LEFT_GENERATOR_OFF.with(Switches::RIGHT_GENERATOR_OFF).with(Switches::BATTERY_OFF);
        let rolled = |switches: Switches| {
            let mut jet = level(5_000.0, 230.0);
            let controls = Controls { roll: 1.0, throttle: 0.8, switches, ..Controls::default() };
            (0..15).for_each(|_| jet.step(&controls, &CLEAN, STEP));

            jet.roll_rate
        };

        assert!(rolled(dark) < rolled(Switches::default()) * 0.8);
    }

    #[test]
    fn is_carried_along_by_a_wind_from_the_side() {
        let mut jet = level(3000.0, 230.0);
        let breeze = Breeze { wind: Vec3::X * 20.0, ..Breeze::default() };
        jet.velocity += breeze.wind;

        for _ in 0..60 * 30 {
            jet.step_in(&breeze, &Controls { throttle: 0.6, ..Controls::default() }, &CLEAN, STEP);
        }

        assert!((jet.velocity.x - 20.0).abs() < 1.0 && jet.nose().x.abs() < 0.01, "{jet:?}");
        assert!((jet.load_factor - 1.0).abs() < 0.05 && (jet.position.y - 3000.0).abs() < 200.0, "{jet:?}");
    }

    #[test]
    fn stays_in_hand_in_a_storm_whatever_the_pilot_does() {
        let mut random = crate::random::Random::new(21);

        for run in 0..200 {
            let mut jet = level(4000.0, 150.0 + (run % 6) as f32 * 50.0);
            let winds = Winds::new(run, Sky::Storm);
            jet.velocity += winds.steady(4000.0);

            for part in 0..40 {
                let mut hard = || (4.0 * random.share() - 2.0).clamp(-1.0, 1.0);
                let controls = Controls {
                    pitch: hard(),
                    roll: hard(),
                    yaw: hard(),
                    throttle: 0.8,
                    ..Controls::default()
                };

                for step in 0..30 {
                    jet.stamina = 1.0;
                    let breeze = jet.breeze_in(&winds, (part * 30 + step) as f32 * STEP);
                    jet.step_in(&breeze, &controls, &CLEAN, STEP);
                    assert!(jet.position.is_finite() && jet.attitude.is_finite(), "{run} {jet:?}");

                    if (jet.velocity - breeze.wind).length() > 120.0 {
                        assert!(jet.angle_of_attack_radians.abs() < 0.65, "{run} {controls:?} {jet:?}");
                        assert!(jet.load_factor.abs() < 13.0, "{run} {controls:?} {jet:?}");
                    }
                }
            }
        }
    }

    /// How unevenly the wing lifts from one step to the next, held at a pull.
    fn rattle(speed: f32, pitch: f32) -> f32 {
        let mut jet = level(3000.0, speed);
        fly(&mut jet, Controls { pitch, throttle: 1.1, ..Controls::default() }, 1.0);
        let mut change = 0.0;

        for _ in 0..60 {
            let before = jet.load_factor;
            jet.step(&Controls { pitch, throttle: 1.1, ..Controls::default() }, &CLEAN, STEP);
            change += (jet.load_factor - before).abs() / 60.0;
        }

        change
    }

    #[test]
    fn shakes_near_its_stall_only() {
        let (easy, near_stall) = (rattle(180.0, 0.2), rattle(180.0, 1.0));

        assert!(near_stall > 4.0 * easy && near_stall > 0.03, "{easy} {near_stall}");
    }

    /// With this under its wings, at the start of a fight.
    fn laden(assignment: &str) -> (Burden, f32) {
        let request = format!(r#"{{ "assignment": {{ {assignment} }} }}"#);
        let loadout: Loadout = serde_json::from_str::<LoadoutRequest>(&request).unwrap().try_into().unwrap();

        (loadout.burden(FIGHT_FUEL_KILOGRAMS), FIGHT_FUEL_KILOGRAMS + loadout.fuel_kilograms())
    }

    const TANKS: &str = r#""left-wing-2": "fuel_tank", "right-wing-2": "fuel_tank""#;

    fn most_of((burden, fuel_kilograms): (Burden, f32), controls: Controls) -> (f32, f32) {
        let mut jet = Jet { fuel_kilograms, ..level(1000.0, 330.0) };
        let mut most = (0.0_f32, 0.0_f32);

        for _ in 0..90 {
            jet.step(&controls, &burden, STEP);
            most = (most.0.max(jet.load_factor), most.1.max(jet.roll_rate));
        }

        most
    }

    #[test]
    fn full_tanks_make_it_pull_and_roll_worse_until_they_are_empty() {
        let pull = Controls { pitch: 1.0, throttle: 1.1, ..Controls::default() };
        let roll = Controls { roll: 1.0, throttle: 1.1, ..Controls::default() };
        let clean = laden("");
        let (burden, full) = laden(TANKS);
        let emptied = (burden, FIGHT_FUEL_KILOGRAMS);
        let missiles = laden(
            r#""left-wing-1": "aam_short_range_2", "right-wing-1": "aam_short_range_2",
               "left-wing-2": "aam_long_range_2", "right-wing-2": "aam_long_range_2""#,
        );
        let of = |load| (most_of(load, pull).0, most_of(load, roll).1);
        let (clean, full, emptied, missiles) = (of(clean), of((burden, full)), of(emptied), of(missiles));
        println!("{clean:?} {full:?} {emptied:?} {missiles:?}");

        assert!(clean.0 > 8.8 && (6.5..8.0).contains(&full.0), "{clean:?} {full:?}");
        assert!(emptied.0 > full.0 + 0.8, "{emptied:?} {full:?}");
        assert!(full.1 < 0.75 * clean.1 && emptied.1 > full.1 + 0.5, "{clean:?} {full:?} {emptied:?}");
        assert!(missiles.0 < clean.0 && missiles.1 < 0.9 * clean.1, "{missiles:?}");
    }

    #[test]
    fn leans_to_the_side_that_more_hangs_on() {
        let leaning = |assignment: &str| {
            let (burden, fuel_kilograms) = laden(assignment);
            let mut jet = Jet { fuel_kilograms, ..level(3000.0, 250.0) };

            for _ in 0..60 {
                jet.step(&Controls { pitch: 0.5, throttle: 1.0, ..Controls::default() }, &burden, STEP);
            }

            (jet.attitude * Vec3::X).y
        };
        let right = leaning(r#""right-wing-2": "fuel_tank""#);

        assert!((-0.4..-0.01).contains(&right), "right wing down: {right}");
        assert!((leaning(r#""left-wing-2": "fuel_tank""#) + right).abs() < 0.02);
        assert!(leaning(TANKS).abs() < 0.01);
    }
}
