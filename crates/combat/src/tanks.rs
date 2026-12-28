//! What goes on after a hit: fuel that runs out of its tanks, and what burns.
use crate::airframe::{Airframe, Part, System};
use crate::random::Random;

/// Where fuel is, and runs out, in the order that a view tells it.
pub const TANKS: [System; 3] = [System::LeftTank, System::RightTank, System::BodyTank];

/// Where it can burn, in the order that a view tells it.
const ENGINES: [(Part, System); 2] =
    [(Part::LeftEngine, System::LeftElevon), (Part::RightEngine, System::RightElevon)];
const BODY_FIRE: usize = 2;

/// Half of what fits, as the jet's mass has it.
const FULL_KILOGRAMS: [f32; 3] = [500.0, 500.0, 1_350.0];
/// What runs out each second of a tank that is torn open.
const LEAK_KILOGRAMS_PER_SECOND: f32 = 25.0;

/// How likely it is that a hit which breaks an engine or the tank for good lights it.
const ENGINE_LIGHTS: f32 = 0.6;
const BODY_LIGHTS: f32 = 0.9;
/// How strong a fire begins.
const FIRST_FLAMES: f32 = 0.3;
/// How much stronger an engine's fire gets each second at full throttle, and what the
/// wind takes from it. A lever at its stop starves it.
const ENGINE_FEEDS: f32 = 0.12;
const WIND_TAKES: f32 = 0.05;
/// The same for the tank's own fire, for as long as it leaks.
const TANK_FEEDS: f32 = 0.1;
/// What a full fire takes each second of its engine, of what is near, and of the jet.
const BURNS_ENGINE: f32 = 0.09;
const BURNS_NEARBY: f32 = 0.025;
const ENGINE_FIRE_DAMAGE: f32 = 1.5;
const BODY_FIRE_DAMAGE: f32 = 5.0;
/// How likely it is each second that the tank in a full fire goes up at once.
const EXPLODES: f32 = 0.04;
/// Weaker than this, a fire is out.
const LEAST_FIRE: f32 = 0.02;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tanks {
    /// What is left in each of `TANKS`
    kilograms: [f32; 3],
    /// How hard it burns, from 0 to 1: the left engine, the right one, the body's tank
    pub fires: [f32; 3],
}

impl Default for Tanks {
    fn default() -> Self {
        Self { kilograms: FULL_KILOGRAMS, fires: [0.0; 3] }
    }
}

impl Tanks {
    pub fn kilograms(&self) -> f32 {
        self.kilograms.iter().sum()
    }

    /// What the jet weighs less than with all that it began with.
    pub fn lost_kilograms(&self) -> f32 {
        FULL_KILOGRAMS.iter().sum::<f32>() - self.kilograms()
    }

    /// How fast fuel runs out of each of `TANKS`, from 0 to 1.
    pub fn leaks(&self, airframe: &Airframe) -> [f32; 3] {
        std::array::from_fn(|tank| {
            if self.kilograms[tank] > 0.0 { 1.0 - airframe.of_system(TANKS[tank]) } else { 0.0 }
        })
    }

    /// A hit may light what it broke.
    pub fn catch_fire(&mut self, before: &Airframe, after: &Airframe, random: &mut Random) {
        let broken = [
            (before.of(Part::LeftEngine) - after.of(Part::LeftEngine)) * ENGINE_LIGHTS,
            (before.of(Part::RightEngine) - after.of(Part::RightEngine)) * ENGINE_LIGHTS,
            (before.of_system(System::BodyTank) - after.of_system(System::BodyTank)) * BODY_LIGHTS,
        ];

        for (fire, chance) in self.fires.iter_mut().zip(broken) {
            if random.happens(chance) {
                *fire = (*fire + FIRST_FLAMES).min(1.0);
            }
        }
    }

    /// Goes on for a while, and returns what the whole jet suffers from it.
    pub fn step(&mut self, airframe: &mut Airframe, throttle: f32, random: &mut Random, seconds: f32) -> f32 {
        let leaks = self.leaks(airframe);

        for (kilograms, leak) in self.kilograms.iter_mut().zip(leaks) {
            *kilograms = (*kilograms - leak * LEAK_KILOGRAMS_PER_SECOND * seconds).max(0.0);
        }

        // Without fuel there is nothing to run on
        if self.kilograms() <= 0.0 {
            airframe.0[Part::LeftEngine as usize] = 0.0;
            airframe.0[Part::RightEngine as usize] = 0.0;
        }

        if self.fires == [0.0; 3] {
            return 0.0;
        }

        let mut damage = 0.0;

        for (at, (engine, elevon)) in ENGINES.into_iter().enumerate() {
            let fed = if airframe.has_lost(engine) { 0.0 } else { ENGINE_FEEDS * throttle.min(1.0) };
            let burnt = self.burn(at, fed, seconds);

            airframe.wear_part(engine, burnt * BURNS_ENGINE);
            airframe.wear_system(elevon, burnt * BURNS_NEARBY);
            airframe.wear_system(System::Hydraulics, burnt * BURNS_NEARBY);
            damage += burnt * ENGINE_FIRE_DAMAGE;
        }

        let fed = if leaks[BODY_FIRE] > 0.0 { TANK_FEEDS } else { 0.0 };
        let burnt = self.burn(BODY_FIRE, fed, seconds);
        airframe.wear_system(System::BodyTank, burnt * BURNS_NEARBY);
        airframe.wear_system(System::Hydraulics, burnt * BURNS_NEARBY);
        airframe.wear_system(System::Avionics, burnt * BURNS_NEARBY);

        if burnt > 0.0 && random.happens(burnt * EXPLODES) {
            return f32::INFINITY;
        }

        damage + burnt * BODY_FIRE_DAMAGE
    }

    /// One fire goes on: stronger by what feeds it, weaker by the wind. Returns how much
    /// of a full fire burned, in seconds.
    fn burn(&mut self, at: usize, fed: f32, seconds: f32) -> f32 {
        let fire = &mut self.fires[at];

        if *fire > 0.0 {
            let grown = (*fire + (fed - WIND_TAKES) * seconds).min(1.0);
            *fire = if grown < LEAST_FIRE { 0.0 } else { grown };
        }

        *fire * seconds
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STEP: f32 = 1.0 / 60.0;

    fn go_on(tanks: &mut Tanks, airframe: &mut Airframe, throttle: f32, seconds: f32) -> f32 {
        let mut random = Random::new(3);

        (0..(seconds / STEP) as u32).map(|_| tanks.step(airframe, throttle, &mut random, STEP)).sum()
    }

    #[test]
    fn a_whole_jet_loses_and_burns_nothing() {
        let (mut tanks, mut airframe) = (Tanks::default(), Airframe::default());
        assert_eq!(go_on(&mut tanks, &mut airframe, 1.1, 60.0), 0.0);
        assert_eq!((tanks, airframe), (Tanks::default(), Airframe::default()));
    }

    #[test]
    fn fuel_runs_out_of_a_holed_tank_only() {
        let (mut tanks, mut airframe) = (Tanks::default(), Airframe::default());
        airframe.wear_system(System::LeftTank, 0.5);
        go_on(&mut tanks, &mut airframe, 1.0, 10.0);
        assert!((tanks.lost_kilograms() - 125.0).abs() < 2.0, "{tanks:?}");
        assert_eq!(tanks.leaks(&airframe), [0.5, 0.0, 0.0]);

        go_on(&mut tanks, &mut airframe, 1.0, 40.0);
        assert_eq!(tanks.leaks(&airframe), [0.0; 3], "it is empty: {tanks:?}");
        assert!(!airframe.has_lost(Part::LeftEngine), "the others still feed the engines");
    }

    #[test]
    fn engines_stop_without_any_fuel() {
        let (mut tanks, mut airframe) = (Tanks::default(), Airframe::default());
        TANKS.into_iter().for_each(|tank| airframe.wear_system(tank, 1.0));
        go_on(&mut tanks, &mut airframe, 1.0, 60.0);
        assert!(airframe.has_lost(Part::LeftEngine) && airframe.has_lost(Part::RightEngine));
    }

    #[test]
    fn a_burning_engine_dies_unless_the_lever_is_pulled_back() {
        let burnt = |throttle: f32| {
            let mut tanks = Tanks { fires: [FIRST_FLAMES, 0.0, 0.0], ..Tanks::default() };
            let mut airframe = Airframe::default();
            let damage = go_on(&mut tanks, &mut airframe, throttle, 40.0);

            (tanks.fires[0], airframe, damage)
        };

        let (_, airframe, damage) = burnt(1.0);
        assert!(airframe.has_lost(Part::LeftEngine), "{airframe:?}");
        assert!(airframe.of(Part::RightEngine) == 1.0 && (5.0..70.0).contains(&damage), "{damage}");

        let (fire, airframe, _) = burnt(0.0);
        assert!(fire == 0.0 && airframe.of(Part::LeftEngine) > 0.8, "{fire} {airframe:?}");
    }

    #[test]
    fn a_fire_in_the_body_is_the_end_of_it() {
        let mut tanks = Tanks { fires: [0.0, 0.0, FIRST_FLAMES], ..Tanks::default() };
        let mut airframe = Airframe::default();
        airframe.wear_system(System::BodyTank, 0.4);
        assert!(go_on(&mut tanks, &mut airframe, 1.0, 40.0) >= 100.0);
    }

    #[test]
    fn only_what_is_broken_catches_fire() {
        let whole = Airframe::default();
        let mut wingless = whole;
        wingless.wear_part(Part::LeftWing, 1.0);
        let mut holed = whole;
        holed.wear_part(Part::RightEngine, 0.4);
        let lit = |after: &Airframe| {
            (0..400)
                .filter(|seed| {
                    let mut tanks = Tanks::default();
                    tanks.catch_fire(&whole, after, &mut Random::new(*seed));

                    tanks.fires != [0.0; 3]
                })
                .count()
        };

        assert_eq!(lit(&wingless), 0);
        assert!((60..140).contains(&lit(&holed)), "about a quarter: {}", lit(&holed));
    }
}
