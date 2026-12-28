//! How a jet flies: a stiff body with lift, drag and thrust, turned by what its surfaces
//! and its nozzles do to it, and a computer between the stick and those. The computer
//! never lets it stall or pull too much, until the pilot switches its angle limiter off.
//! The numbers are of the class of a Rafale, and `flies_like_its_class` holds them to
//! what is published of that and of the F-16.
use crate::air::{GRAVITY, TROPOPAUSE_METERS, density, relative_density, speed_of_sound};
use crate::airframe::{Airframe, Part};
use glam::{Quat, Vec3};
use libm::{asinf, atan2f, cosf, powf, sinf};
use serde::{Deserialize, Serialize};

/// Without its fuel, and nothing hung on it.
pub const EMPTY_MASS_KILOGRAMS: f32 = 15_000.0;
/// What is left inside when a fight begins, of some 4,700 it takes off with.
pub const FIGHT_FUEL_KILOGRAMS: f32 = 3_000.0;
const WING_SQUARE_METERS: f32 = 60.0;
const SPAN_METERS: f32 = 11.0;
const CHORD_METERS: f32 = 6.0;
/// How hard it is to turn, kilograms square metres for each kilogram of jet: nose up,
/// nose aside and over a wing. A little under an F-15, whose tail is further back.
const PITCH_INERTIA: f32 = 9.0;
const YAW_INERTIA: f32 = 10.8;
const ROLL_INERTIA: f32 = 2.4;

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
/// How far the nozzles are behind the middle of the mass, and either side of it.
const NOZZLE_ARM_METERS: f32 = 6.2;
const NOZZLE_SIDE_METERS: f32 = 0.75;
/// How far they swing, twenty degrees.
const NOZZLE_RADIANS: f32 = 0.35;

const LIFT_SLOPE_PER_RADIAN: f32 = 3.4;
/// Where the computer stops. The wing itself holds on a little longer.
const MOST_ALPHA_RADIANS: f32 = 0.41;
const LEAST_ALPHA_RADIANS: f32 = -0.2;
/// Between these the air lets go of the wing, and it becomes a plate held in the wind.
const STALL_STARTS_RADIANS: f32 = 0.5;
const STALL_ENDS_RADIANS: f32 = 0.85;
const PLATE_LIFT: f32 = 1.25;
const PLATE_DRAG: f32 = 1.9;
/// The most that both do to it, somewhere before it is square across the wind.
const MOST_FORCE: f32 = 2.05;
const PARASITIC_DRAG: f32 = 0.019;
/// What shock waves add, once it is faster than sound.
const WAVE_DRAG: f32 = 0.032;
const INDUCED_DRAG: f32 = 0.145;
const AIRBRAKE_DRAG: f32 = 0.06;
/// What a surface costs fully deflected, elevons and split rudders alike.
const SURFACE_DRAG: f32 = 0.006;
const SIDE_SLOPE_PER_RADIAN: f32 = 1.0;

/// What the surfaces turn it with fully deflected, as coefficients of moment.
const ELEVON_PITCH: f32 = 0.22;
const ELEVON_ROLL: f32 = 0.05;
const SPLIT_RUDDER_YAW: f32 = 0.018;
/// What is left of that once the wing has stalled, and beyond the speed of sound.
const STALLED_GRIP: f32 = 0.3;
const SUPERSONIC_GRIP: f32 = 0.65;
/// It would rather swap ends than fly straight, as a jet without a tail does, until it
/// is faster than sound.
const PITCH_INSTABILITY: f32 = 0.04;
const SUPERSONIC_PITCH_STABILITY: f32 = 0.2;
const YAW_INSTABILITY: f32 = 0.01;
/// What the loss of its fin adds to that.
const FINLESS_YAW_INSTABILITY: f32 = 0.02;
const DIHEDRAL: f32 = 0.05;
/// Past the stall the air pushes the nose back down.
const STALLED_NOSE_DOWN: f32 = 0.12;
/// How the air slows any turning: pitch, yaw and roll.
const DAMPING: Vec3 = Vec3::new(3.0, 0.15, 0.25);

const MOST_LOAD_FACTOR: f32 = 9.0;
const LEAST_LOAD_FACTOR: f32 = -3.2;
const ROLL_RATE: f32 = 4.2;
/// How much of that is gone at the most angle.
const HIGH_ANGLE_ROLL_LOSS: f32 = 0.6;
/// How far past a full pedal it may slip aside until it no longer rolls at all.
const ROLL_GIVES_WAY_RADIANS: f32 = 0.12;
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
const FULL_AUTHORITY_PRESSURE: f32 = 12_000.0;
const LEAST_AUTHORITY: f32 = 0.15;
/// How soon it turns as asked, seconds, as long as the surfaces have the force.
const RESPONSE_SECONDS: f32 = 0.14;
/// How soon a surface or a nozzle is where the computer wants it, and an airbrake.
const ACTUATOR_SECONDS: f32 = 0.05;
const AIRBRAKE_SECONDS: f32 = 0.35;
/// How fast it closes in on the angle it wants, each second.
const ANGLE_GAIN: f32 = 4.0;
/// Slower than this there is no telling where the air comes from.
const LEAST_AIRSPEED: f32 = 1.0;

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
            ..self
        }
    }
}

impl Airframe {
    /// The stick that holds a torn jet level, in level flight.
    pub(crate) fn roll_trim(&self) -> f32 {
        -self.lean() * DRIFT_ROLL_RATE / (ROLL_RATE * self.roll_share())
    }
}

/// What the load does to the flight. The fuel comes on top of its mass.
#[derive(Clone, Copy, Debug)]
pub struct Burden {
    pub mass_kilograms: f32,
    pub drag_area_square_meters: f32,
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
    pub surfaces: Surfaces,
    /// What it still has to fly with
    pub airframe: Airframe,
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
            surfaces: Surfaces::default(),
            airframe: Airframe::default(),
        }
    }

    pub fn nose(&self) -> Vec3 {
        self.attitude * Vec3::NEG_Z
    }

    pub fn is_in_reheat(&self) -> bool {
        self.throttle > 1.0 && self.fuel_kilograms > 0.0 && self.airframe.has_reheat()
    }

    pub fn step(&mut self, controls: &Controls, burden: &Burden, seconds: f32) {
        let is_dry = self.fuel_kilograms <= 0.0;
        let asked = if is_dry { 0.0 } else { controls.throttle };
        self.throttle += (asked - self.throttle) * (seconds / SPOOL_SECONDS).min(1.0);

        let (up, right) = (self.attitude * Vec3::Y, self.attitude * Vec3::X);
        let speed = self.velocity.length().max(LEAST_AIRSPEED);
        let through_air = self.attitude.inverse() * self.velocity;
        let alpha = atan2f(-through_air.y, -through_air.z);
        let sideslip = asinf((through_air.x / speed).clamp(-1.0, 1.0));
        let pressure = 0.5 * density(self.position.y) * speed * speed;
        let wing_force = pressure * WING_SQUARE_METERS;
        let mach = speed / speed_of_sound(self.position.y);
        let stalled = stalled_share(alpha);

        // Lift
        let lift_share = self.airframe.lift_share();
        let lift_coefficient = lift_coefficient(alpha) * lift_share;
        let lift = wing_force * lift_coefficient;
        let along_path = self.velocity / speed;
        let lift_direction = right.cross(along_path).normalize_or(up);

        // Drag
        let Surfaces { pitch, roll, yaw, airbrake } = self.surfaces;
        let sine = sinf(alpha);
        // The shorter the wings, the more it costs to be held up by them
        let induced = INDUCED_DRAG * lift_coefficient * lift_coefficient / (lift_share * lift_share);
        let drag_coefficient = straight_drag(mach)
            + self.airframe.torn_drag()
            + induced * (1.0 - stalled)
            + PLATE_DRAG * sine * sine * stalled
            + AIRBRAKE_DRAG * airbrake
            + SURFACE_DRAG * (pitch * pitch + roll * roll + yaw * yaw)
            + sideslip * sideslip;
        let drag = wing_force * drag_coefficient + pressure * burden.drag_area_square_meters;
        let side = -wing_force * SIDE_SLOPE_PER_RADIAN * sideslip;

        // Thrust, and the fuel it takes
        let engines = [Part::LeftEngine, Part::RightEngine].map(|engine| {
            if is_dry {
                return 0.0;
            }

            let throttle = self.throttle.min(self.airframe.most_throttle(engine));
            let share = self.airframe.thrust_share(engine) / 2.0;
            let burnt = share * consumption(throttle, self.position.y, mach) * seconds;
            self.fuel_kilograms = (self.fuel_kilograms - burnt).max(0.0);

            // An intake turned away from the wind swallows less of it
            share * thrust(throttle, self.position.y, mach) * (1.0 - 0.25 * stalled)
        });
        let engines_thrust = engines[0] + engines[1];
        let mass = burden.mass_kilograms + self.fuel_kilograms;
        let weight = mass * GRAVITY;
        // To lift the nose, the nozzles push the tail down
        let thrust_direction = self.attitude
            * Vec3::new(-sinf(yaw * NOZZLE_RADIANS), -sinf(pitch * NOZZLE_RADIANS), -1.0).normalize();
        let from_air = lift_direction * lift - along_path * drag + right * side;
        let force = from_air + thrust_direction * engines_thrust;

        self.turn(
            controls,
            &Flow {
                alpha,
                sideslip,
                speed,
                mach,
                stalled,
                pressure,
                wing_force: wing_force * lift_share,
                lift,
                side,
                weight,
                mass,
                thrust: engines_thrust,
            },
            up.y,
            right.y,
            seconds,
        );

        self.angle_of_attack_radians = alpha;
        self.load_factor = from_air.dot(up) / weight;
        self.velocity += (force / mass - Vec3::Y * GRAVITY) * seconds;
        self.position += self.velocity * seconds;
    }

    /// The flight computer: the stick asks for a load, the pedals for a sideslip, and
    /// the nose follows the path as it bends. How fast each should turn goes to `steer`.
    fn turn(&mut self, controls: &Controls, flow: &Flow, up_share: f32, right_share: f32, seconds: f32) {
        let airframe = self.airframe;
        let end =
            airframe.load_share() * if controls.pitch >= 0.0 { MOST_LOAD_FACTOR } else { LEAST_LOAD_FACTOR };
        // A stick let go holds the path, whichever way up
        let load_factor = up_share + (end - up_share) * controls.pitch.abs();
        let alpha_for =
            |load_factor: f32| load_factor * flow.weight / (flow.wing_force * LIFT_SLOPE_PER_RADIAN).max(1.0);
        let bend = |share: f32| share * GRAVITY / flow.speed.max(40.0);
        let path_pitch_rate = bend(flow.lift / flow.weight - up_share);
        let path_yaw_rate = bend(flow.side / flow.weight - right_share);

        // What is torn answers later, and turns its nose slower
        let agility = airframe.pitch_share();
        let most_pitch_rate = MOST_PITCH_RATE * agility;
        let towards = |wanted_alpha: f32| path_pitch_rate + ANGLE_GAIN * (wanted_alpha - flow.alpha);
        let limited = towards(alpha_for(load_factor).clamp(LEAST_ALPHA_RADIANS, MOST_ALPHA_RADIANS))
            .clamp(-most_pitch_rate, most_pitch_rate);
        // Too fast for that, the wings would come off: the load is still limited. A plate
        // across the wind takes more of it than the wing does before it stalls
        let is_free = controls.is_limiter_off && flow.wing_force * MOST_FORCE <= end.abs() * flow.weight;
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

        let engines_lean = airframe.thrust_share(Part::LeftEngine) - airframe.thrust_share(Part::RightEngine);
        let pushing = if self.fuel_kilograms > 0.0 { self.throttle.min(1.0) } else { 0.0 };
        let pulled_aside =
            engines_lean * pushing * ENGINE_SIDESLIP_RADIANS + airframe.lean() * WING_SIDESLIP_RADIANS;
        let nose_up = (flow.alpha / MOST_ALPHA_RADIANS).clamp(-1.0, 1.0);
        // A roll at a high angle needs all of the rudders for itself
        let pedals = controls.yaw * (1.0 - controls.roll.abs() * nose_up.abs());
        let pedalled =
            if controls.is_limiter_off { controls.yaw * FREE_YAW_RATE * flow.stalled } else { 0.0 };
        let yaw_rate = path_yaw_rate
            + pedalled * airframe.yaw_share()
            + ANGLE_GAIN
                * airframe.yaw_share()
                * (flow.sideslip + pedals * PEDAL_SIDESLIP_RADIANS + pulled_aside);
        let authority = (flow.pressure / FULL_AUTHORITY_PRESSURE).clamp(LEAST_AUTHORITY, 1.0);
        // The harder it pulls, the more the better wing rolls it over the other one
        let leaning = airframe.lean() * (flow.alpha / MOST_ALPHA_RADIANS).clamp(-1.5, 1.5) * LEAN_ROLL_RATE;
        let untrimmed = leaning - leaning.clamp(-TRIMMED_ROLL_RATE, TRIMMED_ROLL_RATE)
            + airframe.lean() * DRIFT_ROLL_RATE
            + engines_lean * pushing * ENGINE_ROLL_RATE;
        // The nearer to its angle, the slower it rolls: the rudders have to keep up. Where
        // they do not, the computer stops the roll before the jet swaps ends
        let slips_too_far =
            smooth_step((flow.sideslip.abs() - PEDAL_SIDESLIP_RADIANS) / ROLL_GIVES_WAY_RADIANS);
        let held_back = if is_free { 0.0 } else { slips_too_far };
        let most_roll_rate = ROLL_RATE * (1.0 - HIGH_ANGLE_ROLL_LOSS * nose_up * nose_up) * (1.0 - held_back);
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

        self.steer(wanted, controls.airbrake, flow, seconds);
    }

    /// Finds the surfaces and the nozzles that would turn it as wanted, moves them as
    /// fast as they go, and turns it by what they and the air then do. All about the
    /// jet's own axes: right, up and back.
    fn steer(&mut self, wanted: Vec3, airbrake: f32, flow: &Flow, seconds: f32) {
        // Of all that turns it about each axis, what is left
        let shares = self.airframe.turning_shares();
        let rates = Vec3::new(self.pitch_rate, -self.yaw_rate, -self.roll_rate);
        let inertia = Vec3::new(PITCH_INERTIA, YAW_INERTIA, ROLL_INERTIA) * flow.mass;
        let arms = Vec3::new(CHORD_METERS, SPAN_METERS, SPAN_METERS);
        let supersonic = smooth_step((flow.mach - 0.9) / 0.4);
        let leverage = arms * flow.wing_force;

        // What the air does by itself
        let settled = flow.alpha.clamp(-STALL_STARTS_RADIANS, STALL_STARTS_RADIANS);
        let leaning = Vec3::new(
            (PITCH_INSTABILITY - (PITCH_INSTABILITY + SUPERSONIC_PITCH_STABILITY) * supersonic) * settled
                - STALLED_NOSE_DOWN * flow.stalled * sinf(flow.alpha),
            (YAW_INSTABILITY + FINLESS_YAW_INSTABILITY * self.airframe.fin_loss()) * flow.sideslip,
            DIHEDRAL * flow.sideslip,
        );
        let damping = DAMPING * arms / (2.0 * flow.speed) * rates;
        let gyroscopic = rates.cross(inertia * rates);
        let by_itself = leverage * (leaning - damping) - gyroscopic;

        // What the surfaces and the nozzles can add
        let grip = (1.0 - (1.0 - STALLED_GRIP) * flow.stalled) * (1.0 - (1.0 - SUPERSONIC_GRIP) * supersonic);
        let sideways = flow.thrust * sinf(NOZZLE_RADIANS);
        let reach = leverage * Vec3::new(ELEVON_PITCH, SPLIT_RUDDER_YAW, ELEVON_ROLL) * grip * shares
            + Vec3::new(NOZZLE_ARM_METERS, NOZZLE_ARM_METERS, NOZZLE_SIDE_METERS) * sideways;

        let needed = inertia * (wanted - rates) / RESPONSE_SECONDS * shares - by_itself;
        let deflection = (needed / reach.max(Vec3::ONE)).clamp(Vec3::NEG_ONE, Vec3::ONE);
        let moved = (seconds / ACTUATOR_SECONDS).min(1.0);
        let surfaces = &mut self.surfaces;
        surfaces.pitch += (deflection.x - surfaces.pitch) * moved;
        surfaces.yaw += (-deflection.y - surfaces.yaw) * moved;
        surfaces.roll += (-deflection.z - surfaces.roll) * moved;
        surfaces.airbrake += (airbrake - surfaces.airbrake) * (seconds / AIRBRAKE_SECONDS).min(1.0);

        let steered = Vec3::new(surfaces.pitch, -surfaces.yaw, -surfaces.roll) * reach;
        let rates = (rates + (by_itself + steered) / inertia * seconds)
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
    /// 0 while the air follows the wing, 1 once it has let go
    stalled: f32,
    pressure: f32,
    /// With what is left of the wings
    wing_force: f32,
    lift: f32,
    side: f32,
    weight: f32,
    mass: f32,
    thrust: f32,
}

fn stalled_share(alpha: f32) -> f32 {
    smooth_step((alpha.abs() - STALL_STARTS_RADIANS) / (STALL_ENDS_RADIANS - STALL_STARTS_RADIANS))
}

/// In line with the angle until the wing stalls, then that of a plate, at any angle.
fn lift_coefficient(alpha: f32) -> f32 {
    let stalled = stalled_share(alpha);
    let attached = LIFT_SLOPE_PER_RADIAN * alpha.clamp(-STALL_STARTS_RADIANS, STALL_STARTS_RADIANS);

    attached * (1.0 - stalled) + PLATE_LIFT * sinf(2.0 * alpha) * stalled
}

/// Without any lift.
fn straight_drag(mach: f32) -> f32 {
    PARASITIC_DRAG + WAVE_DRAG * smooth_step((mach - 0.9) / 0.25)
}

/// Dry and in reheat, newtons at sea level and standing still.
fn thrust_at_sea_level(throttle: f32) -> (f32, f32) {
    let dry = IDLE_SHARE + (1.0 - IDLE_SHARE) * throttle.min(1.0);
    let reheat = ((throttle - 1.0) / (MAXIMUM_THROTTLE - 1.0)).clamp(0.0, 1.0);

    (DRY_THRUST * dry, (REHEAT_THRUST - DRY_THRUST) * reheat)
}

/// How an engine breathes: the cold makes up for some of the thin air, up to where it
/// gets no colder.
fn breath(altitude_meters: f32, mach: f32) -> f32 {
    let below = powf(relative_density(altitude_meters.min(TROPOPAUSE_METERS)), 0.6);
    let above =
        relative_density(altitude_meters.max(TROPOPAUSE_METERS)) / relative_density(TROPOPAUSE_METERS);

    below * above * (1.0 + 0.25 * mach.min(2.0))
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

fn smooth_step(share: f32) -> f32 {
    let share = share.clamp(0.0, 1.0);

    share * share * (3.0 - 2.0 * share)
}

#[cfg(test)]
mod tests {
    use super::*;

    const STEP: f32 = 1.0 / 60.0;
    const CLEAN: Burden = Burden { mass_kilograms: 16_000.0, drag_area_square_meters: 0.0 };

    fn level(altitude: f32, speed: f32) -> Jet {
        Jet::new(Vec3::Y * altitude, Quat::IDENTITY, speed)
    }

    fn fly(jet: &mut Jet, controls: Controls, seconds: f32) {
        for _ in 0..(seconds / STEP) as u32 {
            jet.step(&controls, &CLEAN, STEP);
        }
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

    fn points(altitude: f32) -> Vec<Point> {
        let weight = (CLEAN.mass_kilograms + FIGHT_FUEL_KILOGRAMS) * GRAVITY;

        (80..700)
            .map(|speed| {
                let speed = speed as f32;
                let mach = speed / speed_of_sound(altitude);
                let wing_force = 0.5 * density(altitude) * speed * speed * WING_SQUARE_METERS;
                let thrust = thrust(MAXIMUM_THROTTLE, altitude, mach);
                let turn = |lift: f32| {
                    let load_factor = (lift * wing_force / weight).min(MOST_LOAD_FACTOR);

                    (load_factor * load_factor - 1.0).max(0.0).sqrt() * GRAVITY / speed.to_radians()
                };
                let most_lift = lift_coefficient(MOST_ALPHA_RADIANS);
                let spare_drag = thrust / wing_force - straight_drag(mach);
                let held_lift = (spare_drag.max(0.0) / INDUCED_DRAG).sqrt().min(most_lift);
                let level_lift = weight / wing_force;
                let level_drag = straight_drag(mach) + INDUCED_DRAG * level_lift * level_lift;

                Point {
                    mach,
                    instant_turn: turn(most_lift),
                    sustained_turn: turn(held_lift),
                    climb: (thrust - level_drag * wing_force) * speed / weight,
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
            jet.step(&free(0.8, 1.1), &CLEAN, STEP);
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

        assert!((8.0..11.0).contains(&most), "{most}");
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
    fn stays_within_its_limits_however_it_is_flown() {
        for altitude in [1000.0, 3000.0, 6000.0] {
            let (load, alpha, sideslip) = hardest(false, altitude);
            assert!(load < 10.2 && alpha < 0.5 && sideslip < 0.3, "{load} {alpha} {sideslip}");
        }
    }

    #[test]
    fn keeps_to_nine_g_with_the_limiter_off() {
        for altitude in [1000.0, 3000.0, 6000.0] {
            let (load, ..) = hardest(true, altitude);
            assert!(load < 10.5, "{load}");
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
}
