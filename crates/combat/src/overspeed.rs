//! What the air does to a jet that goes too fast for what it has out in it: its wings and
//! its surfaces, the doors of its bay and its gear. Each has a speed of its own. Under it
//! nothing is worn, and past it the more the farther past, for as long as it lasts.
use crate::air::{density, speed_of_sound};
use crate::airframe::{Airframe, Part, System};
use crate::jet::Surfaces;
use crate::systems::Systems;
use serde::Serialize;

const METERS_PER_SECOND_IN_KNOT: f32 = 0.514_444;

const fn knots(knots: f32) -> f32 {
    knots * METERS_PER_SECOND_IN_KNOT
}

/// What bears no more than some speed.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Exposed {
    /// The wings, and the surfaces on them
    Airframe,
    Bay,
    Gear,
}

/// How fast something may go: as the air pushes on it, in metres a second at sea level,
/// and as a share of the speed of sound.
struct Limit {
    pushed: f32,
    mach: f32,
}

impl Exposed {
    pub const ALL: [Self; 3] = [Self::Airframe, Self::Bay, Self::Gear];

    fn limit(self) -> Limit {
        match self {
            // More than it reaches level with all of its reheat: only a dive gets there
            Self::Airframe => Limit { pushed: knots(800.0), mach: 2.0 },
            Self::Bay => Limit { pushed: knots(650.0), mach: 1.6 },
            Self::Gear => Limit { pushed: knots(300.0), mach: 0.9 },
        }
    }

    /// Of what it bears, what it loses each second at twice its limit.
    fn wears(self) -> f32 {
        match self {
            Self::Airframe => 0.8,
            Self::Bay => 0.6,
            Self::Gear => 0.25,
        }
    }
}

/// From which share of a limit the pilot is warned.
const WARNS_FROM: f32 = 0.98;
/// What a surface that lies in the wind is worn of one that is fully across it.
const STRAIGHT_SURFACE_WEARS: f32 = 0.3;
/// Past this the motors no longer push a surface as far as they should.
const HEAVY_FROM: f32 = knots(700.0);

/// How hard the air is, about a jet.
#[derive(Clone, Copy, Debug)]
pub struct Rush {
    /// The speed at sea level at which the air pushes as much, metres a second
    pushed: f32,
    mach: f32,
}

impl Rush {
    pub fn new(speed: f32, altitude_meters: f32) -> Self {
        Self {
            pushed: speed * (density(altitude_meters) / density(0.0)).sqrt(),
            mach: speed / speed_of_sound(altitude_meters),
        }
    }

    /// Of the speed that something bears, how much this is.
    pub fn share_of(&self, exposed: Exposed) -> f32 {
        let Limit { pushed, mach } = exposed.limit();

        (self.pushed / pushed).max(self.mach / mach)
    }

    fn past(&self, exposed: Exposed) -> f32 {
        (self.share_of(exposed) - 1.0).max(0.0)
    }

    /// Of how far the surfaces go, what their motors still manage against the wind.
    pub fn leaves_surfaces(&self) -> f32 {
        let share = (HEAVY_FROM / self.pushed.max(1.0)).min(1.0);

        share * share
    }

    /// What is out in it, and near what it bears or past that.
    pub fn too_fast_for(&self, systems: &Systems) -> Vec<Exposed> {
        Exposed::ALL
            .into_iter()
            .filter(|exposed| match exposed {
                Exposed::Airframe => true,
                Exposed::Bay => systems.bay > 0.0,
                Exposed::Gear => systems.gear > 0.0,
            })
            .filter(|exposed| self.share_of(*exposed) > WARNS_FROM)
            .collect()
    }

    /// Wears what is out in it for a while.
    pub(crate) fn wear(
        &self,
        airframe: &mut Airframe,
        systems: &mut Systems,
        surfaces: &Surfaces,
        seconds: f32,
    ) {
        let worn = |exposed: Exposed| self.past(exposed) * exposed.wears() * seconds;
        let skin = worn(Exposed::Airframe);

        if skin > 0.0 {
            let across = |moved: f32| {
                skin * (STRAIGHT_SURFACE_WEARS + (1.0 - STRAIGHT_SURFACE_WEARS) * moved.abs().min(1.0))
            };

            airframe.wear_system(System::LeftElevon, across(surfaces.pitch + surfaces.roll));
            airframe.wear_system(System::RightElevon, across(surfaces.pitch - surfaces.roll));
            airframe.wear_system(System::Rudders, across(surfaces.yaw));

            for wing in [Part::LeftWing, Part::RightWing] {
                if !airframe.has_lost(wing) {
                    airframe.wear_part(wing, skin);
                }
            }
        }

        systems.wear_bay(worn(Exposed::Bay) * systems.bay);
        systems.wear_gear(worn(Exposed::Gear) * systems.gear);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jet::{Controls, Jet, MAXIMUM_THROTTLE};
    use crate::loadout::Loadout;
    use glam::{Quat, Vec3};

    const LOW: f32 = 500.0;
    const HIGH: f32 = 11_000.0;

    fn after(rush: &Rush, systems: Systems, surfaces: Surfaces, seconds: f32) -> (Airframe, Systems) {
        let (mut airframe, mut systems) = (Airframe::default(), systems);

        (0..(seconds * 60.0) as u32)
            .for_each(|_| rush.wear(&mut airframe, &mut systems, &surfaces, 1.0 / 60.0));

        (airframe, systems)
    }

    #[test]
    fn nothing_wears_under_its_limit_however_long() {
        let all_out = Systems { bay: 1.0, gear: 1.0, ..Systems::default() };
        let slow = Rush::new(knots(280.0), 0.0);

        assert_eq!(after(&slow, all_out, Surfaces::default(), 600.0), (Airframe::default(), all_out));
        assert_eq!(slow.too_fast_for(&all_out), []);
        // Level and as fast as it goes, low and high
        for (speed, altitude) in [(385.0, 0.0), (531.0, HIGH)] {
            let rush = Rush::new(speed, altitude);

            assert_eq!(after(&rush, Systems::default(), Surfaces::default(), 60.0).0, Airframe::default());
            assert_eq!(rush.too_fast_for(&Systems::default()), []);
        }
    }

    #[test]
    fn only_what_is_out_is_worn_and_warned_of() {
        let fast = Rush::new(knots(720.0), 0.0);
        let tucked = after(&fast, Systems::default(), Surfaces::default(), 10.0);
        assert_eq!(tucked, (Airframe::default(), Systems::default()));

        let all_out = Systems { bay: 1.0, gear: 1.0, ..Systems::default() };
        let (airframe, systems) = after(&fast, all_out, Surfaces::default(), 1.0);
        assert_eq!(airframe, Airframe::default());
        assert!(systems.bay_wholeness < 1.0 && systems.gear_wholeness < 1.0);
        assert_eq!(fast.too_fast_for(&all_out), [Exposed::Bay, Exposed::Gear]);
    }

    #[test]
    fn a_dive_past_its_limit_warns_first_and_then_breaks_the_wings() {
        let near = Rush::new(knots(790.0), 0.0);
        assert_eq!(near.too_fast_for(&Systems::default()), [Exposed::Airframe]);
        assert_eq!(after(&near, Systems::default(), Surfaces::default(), 60.0).0, Airframe::default());

        let past = Rush::new(knots(900.0), 0.0);
        let (short, long) = (
            after(&past, Systems::default(), Surfaces::default(), 2.0).0,
            after(&past, Systems::default(), Surfaces::default(), 12.0).0,
        );
        assert!((0.7..0.9).contains(&short.of(Part::LeftWing)), "{short:?}");
        assert!(short.can_fly() && !long.can_fly(), "{long:?}");
    }

    #[test]
    fn surfaces_that_are_held_across_the_wind_wear_sooner() {
        let past = Rush::new(knots(880.0), LOW);
        let held = Surfaces { pitch: 1.0, ..Surfaces::default() };
        let of = |surfaces| after(&past, Systems::default(), surfaces, 2.0).0.of_system(System::LeftElevon);

        assert!(of(held) < of(Surfaces::default()));
    }

    #[test]
    fn surfaces_get_heavy_only_when_fast() {
        assert_eq!(Rush::new(knots(690.0), 0.0).leaves_surfaces(), 1.0);
        assert!((0.7..0.8).contains(&Rush::new(knots(800.0), 0.0).leaves_surfaces()));
        // The same speed in thin air pushes far less
        assert_eq!(Rush::new(knots(900.0), HIGH).leaves_surfaces(), 1.0);
    }

    /// How a jet comes out of a steep dive from high up.
    fn dived(throttle: f32, boost: f32) -> Jet {
        let burden = Loadout::default().burden(4_700.0);
        let mut jet = Jet { boost, ..Jet::new(Vec3::Y * 11_000.0, Quat::from_rotation_x(-0.7), 300.0) };

        while jet.position.y > 500.0 && jet.airframe.can_fly() {
            jet.step(&Controls { throttle, ..Controls::default() }, &burden, 1.0 / 60.0);
        }

        jet
    }

    #[test]
    fn only_a_dive_with_the_power_on_wears_a_jet() {
        let (pushed, eased) = (dived(MAXIMUM_THROTTLE, 1.0), dived(0.0, 1.0));

        assert!(pushed.airframe.of(Part::LeftWing) < 0.7, "{pushed:?}");
        assert_eq!(eased.airframe, Airframe::default());
        // One that outdoes the real jet is not held to what that bears
        assert_eq!(dived(MAXIMUM_THROTTLE, 1.3).airframe, Airframe::default());
    }
}
