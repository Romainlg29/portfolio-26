//! What the air does to the jet, as aeronautic's `flight-capture` worked it out from the
//! jet's own model. `combat/flight/README.md` tells how, and what is not to be trusted.
use aeronautic_flight_data::{Air, Channel, Controls, FlightData, Reference};
use glam::Vec3;
use libm::cosf;
use std::sync::LazyLock;

static JET: LazyLock<FlightData> = LazyLock::new(|| {
    FlightData::from_bytes(include_bytes!("../flight/jet.flight")).expect("the tests read this very file")
});

/// Of the drag that its shock waves have in the capture, what is kept. That theory is off
/// by more than any other in there, and whole it would stop the jet at Mach 1 low down,
/// where its class does 1.13.
const WAVES_KEPT: f32 = 0.5;
/// Slower than this it makes no waves.
const WAVELESS_MACH: f32 = 0.8;
/// Its lift is close to a line up to here, radians.
const LINEAR_ALPHA: f32 = 0.1;

/// The jet's sizes, and where it starts to stall.
pub fn reference() -> &'static Reference {
    &JET.reference
}

/// What the air pushes the jet with and turns it by, along its own axes: right, up, back.
pub struct Push {
    /// Newtons
    pub force: Vec3,
    /// Newton metres, with every surface let go: nose up, nose left, right wing up
    pub moment: Vec3,
    /// What its surfaces add fully deflected: nose up, nose right and right wing down.
    /// Each is given as a size
    pub reach: Vec3,
    /// What the elevons fully up add to its lift by themselves, newtons: they push down
    pub pull_lifts: f32,
    /// How far a stick held right turns the nose right by the way
    pub roll_turns_nose: f32,
    /// How hard a roll of a radian a second is held back
    pub roll_damping: f32,
    /// For the sine of a sideslip: how far it turns the nose away from the wind, and
    /// rolls the jet away from it
    pub slip_turns: f32,
    pub slip_rolls: f32,
}

pub fn push(air: &Air, controls: &Controls) -> Push {
    let row = JET.row(air.mach, air.angle_of_attack_radians);
    let pressure = pressure(air);
    let of = |channel: Channel| row[channel as usize] * pressure;
    let whole = JET.push(air, controls);
    let straight = 1.0 - air.sideslip_sine * air.sideslip_sine;
    let steered = Vec3::new(
        straight * controls.pitch * of(Channel::PullNoseUp),
        controls.roll * of(Channel::RollNoseLeft) + controls.yaw * of(Channel::YawNoseLeft),
        controls.roll * of(Channel::RollWingUp) + controls.yaw * of(Channel::YawWingUp),
    );
    let relief = pressure * (1.0 - WAVES_KEPT) * waves(air.mach) * cosf(air.angle_of_attack_radians).max(0.0);

    Push {
        force: Vec3::from_array(whole.force) - Vec3::Z * relief,
        moment: Vec3::from_array(whole.moment) - steered,
        reach: Vec3::new(
            straight * of(Channel::PullNoseUp),
            -of(Channel::YawNoseLeft),
            -of(Channel::RollWingUp),
        )
        .max(Vec3::ZERO),
        pull_lifts: straight * of(Channel::PullUp),
        roll_turns_nose: -of(Channel::RollNoseLeft),
        roll_damping: -row[Channel::RollRateWingUp as usize] * pressure / air.speed_meters_per_second,
        slip_turns: of(Channel::SlipNoseLeft),
        slip_rolls: of(Channel::SlipWingUp),
    }
}

fn pressure(air: &Air) -> f32 {
    0.5 * air.density_kilograms_per_cubic_meter * air.speed_meters_per_second * air.speed_meters_per_second
}

/// What the waves add to the drag in the capture, square metres.
fn waves(mach: f32) -> f32 {
    let straight = |mach: f32| JET.row(mach, 0.0)[Channel::Aft as usize];

    if mach <= WAVELESS_MACH { 0.0 } else { (straight(mach) - straight(WAVELESS_MACH)).max(0.0) }
}

/// The angle at which it lifts so much over the air's pressure, square metres. Past
/// `most` radians there is no telling.
pub fn alpha_for(lift_square_meters: f32, mach: f32, most: f32) -> f32 {
    let slope_at = |alpha: f32| {
        let alpha = alpha.abs().clamp(LINEAR_ALPHA, most);

        (JET.row(mach, alpha)[Channel::Up as usize] / alpha).max(1.0)
    };
    let first = lift_square_meters / slope_at(LINEAR_ALPHA);

    // What it lifts bends so little that this is as good as exact
    lift_square_meters / slope_at(lift_square_meters / slope_at(first))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn air(mach: f32, alpha: f32, sideslip_sine: f32) -> Air {
        Air {
            density_kilograms_per_cubic_meter: 1.0,
            speed_meters_per_second: mach * 330.0,
            mach,
            angle_of_attack_radians: alpha,
            sideslip_sine,
            ..Air::default()
        }
    }

    #[test]
    fn was_captured_from_a_jet_of_its_size() {
        let reference = reference();

        assert!((80.0..90.0).contains(&reference.wing_area_square_meters), "{reference:?}");
        assert!((13.0..14.0).contains(&reference.span_meters), "{reference:?}");
        assert!((0.3..0.5).contains(&reference.stall_radians), "{reference:?}");
    }

    #[test]
    fn finds_the_angle_that_lifts_so_much() {
        for mach in [0.3, 0.8, 1.2, 1.8] {
            for alpha in [-0.15_f32, 0.05, 0.2, 0.35] {
                let lift = JET.row(mach, alpha)[Channel::Up as usize];
                let found = alpha_for(lift, mach, 0.41);

                assert!((found - alpha).abs() < 0.02, "Mach {mach}: {found}, not {alpha}");
            }
        }
    }

    #[test]
    fn has_no_fin_to_keep_it_straight() {
        let straight = push(&air(0.6, 0.1, 0.0), &Controls::default());
        let from_the_right = push(&air(0.6, 0.1, 0.1), &Controls::default());

        assert!(straight.moment.y.abs() < 1.0, "{}", straight.moment);
        assert!(from_the_right.moment.y > 0.0, "{}", from_the_right.moment);

        let expected = from_the_right.slip_turns * 0.1;
        let off_by = (from_the_right.moment.y - expected).abs() / expected;

        // The rest is the push on its body, broadside to the wind
        assert!(off_by < 0.1, "{off_by}");
    }

    /// What the surfaces do is told apart from the rest, and nothing counts twice.
    #[test]
    fn tells_its_surfaces_apart() {
        let air = air(0.7, 0.15, 0.05);
        let held = Controls { pitch: 0.4, roll: -0.7, yaw: 0.3, ..Controls::default() };
        let (let_go, steered) = (push(&air, &Controls::default()), push(&air, &held));
        let whole = Vec3::from_array(JET.push(&air, &held).moment);
        let by_surfaces = Vec3::new(
            held.pitch * steered.reach.x,
            -held.yaw * steered.reach.y - held.roll * steered.roll_turns_nose,
            -held.roll * steered.reach.z,
        );

        assert!(steered.moment.x.is_finite() && (let_go.moment.x - steered.moment.x).abs() < 1.0);
        assert!((whole.x - steered.moment.x - by_surfaces.x).abs() < whole.x.abs().max(1000.0) * 0.01);
        assert!((whole.y - steered.moment.y - by_surfaces.y).abs() < 1000.0, "{whole} {by_surfaces}");
    }

    #[test]
    fn drags_more_past_the_speed_of_sound() {
        let drag = |mach: f32| {
            push(&air(mach, 0.0, 0.0), &Controls::default()).force.z / pressure(&air(mach, 0.0, 0.0))
        };

        assert!(drag(1.1) > drag(0.8) * 2.0, "{} {}", drag(1.1), drag(0.8));
        assert!(drag(1.8) < drag(1.1), "{} {}", drag(1.8), drag(1.1));
    }
}
