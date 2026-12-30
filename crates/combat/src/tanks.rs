//! What goes on after a hit: fuel that runs out of its tanks, and what burns.
use crate::airframe::{Airframe, Part, System};
use crate::jet::{FIGHT_FUEL_KILOGRAMS, Jet};
use crate::random::Random;

/// Where fuel is, and runs out, in the order that a view tells it.
pub const TANKS: [System; 3] = [System::LeftTank, System::RightTank, System::BodyTank];

/// Where it can burn, in the order that a view tells it.
const ENGINES: [(Part, System); 2] =
    [(Part::LeftEngine, System::LeftElevon), (Part::RightEngine, System::RightElevon)];
const BODY_FIRE: usize = 2;

/// Of all the fuel aboard, what each holds at first. They are emptied evenly.
const FIRST_SHARES: [f32; 3] = [0.21, 0.21, 0.58];
/// What a jet that fights has aboard at first, about.
const FULL_KILOGRAMS: f32 = FIGHT_FUEL_KILOGRAMS;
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
/// How likely it is each second that the tank in a full fire goes up at once: while it is
/// full, and once there is more vapour than fuel in it.
const FULL_EXPLODES: f32 = 0.02;
const EMPTY_EXPLODES: f32 = 0.07;
/// How likely it is each second that the reheat lights what runs out of the body's tank in
/// front of it, when that is torn open.
const REHEAT_LIGHTS: f32 = 0.025;
/// How likely it is each second that a full fire of an engine gets to the body's tank.
const SPREADS: f32 = 0.02;
/// And what that takes from the tank.
const SPREAD_TEARS: f32 = 0.3;
/// Weaker than this, a fire is out.
const LEAST_FIRE: f32 = 0.02;

/// Where the jet's fuel is, and where it burns. How much there is, `Jet` knows.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tanks {
    /// Of all the fuel aboard, what is in each of `TANKS`
    shares: [f32; 3],
    /// How hard it burns, from 0 to 1: the left engine, the right one, the body's tank
    pub fires: [f32; 3],
}

impl Default for Tanks {
    fn default() -> Self {
        Self { shares: FIRST_SHARES, fires: [0.0; 3] }
    }
}

impl Tanks {
    /// How fast fuel runs out of each of `TANKS`, from 0 to 1.
    pub fn leaks(&self, jet: &Jet) -> [f32; 3] {
        std::array::from_fn(|tank| {
            let is_empty = self.shares[tank] * jet.fuel_kilograms <= 0.0;

            if is_empty { 0.0 } else { 1.0 - jet.airframe.of_system(TANKS[tank]) }
        })
    }

    /// Takes from the jet's fuel what runs out of its tanks.
    fn leak(&mut self, jet: &mut Jet, leaks: [f32; 3], seconds: f32) {
        if leaks == [0.0; 3] {
            return;
        }

        let left: [f32; 3] = std::array::from_fn(|tank| {
            let kilograms = self.shares[tank] * jet.fuel_kilograms;

            (kilograms - leaks[tank] * LEAK_KILOGRAMS_PER_SECOND * seconds).max(0.0)
        });
        jet.fuel_kilograms = left.iter().sum();

        if jet.fuel_kilograms > 0.0 {
            self.shares = left.map(|kilograms| kilograms / jet.fuel_kilograms);
        }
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

    /// The pilot pulls the fire handle: the engine that burns hardest gets no more fuel, and
    /// its bottle puts it out. It never runs again. Nothing reaches a fire of the tank.
    pub fn put_out(&mut self, jet: &mut Jet) {
        let hardest = if self.fires[1] > self.fires[0] { 1 } else { 0 };

        if self.fires[hardest] > 0.0 {
            self.fires[hardest] = 0.0;
            jet.airframe.wear_part(ENGINES[hardest].0, 1.0);
        }
    }

    /// Goes on for a while, and returns what the whole jet suffers from it.
    pub fn step(&mut self, jet: &mut Jet, random: &mut Random, seconds: f32) -> f32 {
        let leaks = self.leaks(jet);
        self.leak(jet, leaks, seconds);
        self.light_by_reheat(jet, leaks[BODY_FIRE] * seconds, random);

        if self.fires == [0.0; 3] {
            return 0.0;
        }

        let mut damage = 0.0;
        let mut spreads = 0.0;
        let feeds = if jet.fuel_kilograms > 0.0 { ENGINE_FEEDS * jet.throttle.min(1.0) } else { 0.0 };
        let pushes = [jet.systems.push(0), jet.systems.push(1)];
        let filled = self.shares[BODY_FIRE] * jet.fuel_kilograms / (FIRST_SHARES[BODY_FIRE] * FULL_KILOGRAMS);
        let explodes = EMPTY_EXPLODES + (FULL_EXPLODES - EMPTY_EXPLODES) * filled.min(1.0);
        let airframe = &mut jet.airframe;

        for (at, (engine, elevon)) in ENGINES.into_iter().enumerate() {
            // One that is shut gets no more fuel
            let fed = if airframe.has_lost(engine) { 0.0 } else { feeds * pushes[at] };
            let burnt = self.burn(at, fed, seconds);

            airframe.wear_part(engine, burnt * BURNS_ENGINE);
            airframe.wear_system(elevon, burnt * BURNS_NEARBY);
            airframe.wear_system(System::Hydraulics, burnt * BURNS_NEARBY);
            damage += burnt * ENGINE_FIRE_DAMAGE;
            spreads += burnt * SPREADS;
        }

        // What an engine's fire gets to is torn open by it, and then feeds it
        if spreads > 0.0 && self.fires[BODY_FIRE] == 0.0 && random.happens(spreads) {
            self.fires[BODY_FIRE] = FIRST_FLAMES;
            airframe.wear_system(System::BodyTank, SPREAD_TEARS);
        }

        let fed = if leaks[BODY_FIRE] > 0.0 { TANK_FEEDS } else { 0.0 };
        let burnt = self.burn(BODY_FIRE, fed, seconds);
        airframe.wear_system(System::BodyTank, burnt * BURNS_NEARBY);
        airframe.wear_system(System::Hydraulics, burnt * BURNS_NEARBY);
        airframe.wear_system(System::Avionics, burnt * BURNS_NEARBY);

        if burnt > 0.0 && random.happens(burnt * explodes) {
            return f32::INFINITY;
        }

        damage + burnt * BODY_FIRE_DAMAGE
    }

    /// The fuel trails past the nozzles. A pilot who leaves the reheat off runs no such risk.
    fn light_by_reheat(&mut self, jet: &Jet, leaked: f32, random: &mut Random) {
        let is_lit = jet.throttle > 1.0 && jet.airframe.has_reheat() && jet.systems.has_reheat();

        if leaked > 0.0 && is_lit && self.fires[BODY_FIRE] == 0.0 && random.happens(leaked * REHEAT_LIGHTS) {
            self.fires[BODY_FIRE] = FIRST_FLAMES;
        }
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

    use glam::{Quat, Vec3};

    const STEP: f32 = 1.0 / 60.0;

    fn jet(throttle: f32) -> Jet {
        Jet { throttle, ..Jet::new(Vec3::Y * 3000.0, Quat::IDENTITY, 230.0) }
    }

    fn go_on(tanks: &mut Tanks, jet: &mut Jet, seconds: f32) -> f32 {
        let mut random = Random::new(3);

        (0..(seconds / STEP) as u32).map(|_| tanks.step(jet, &mut random, STEP)).sum()
    }

    #[test]
    fn a_whole_jet_loses_and_burns_nothing() {
        let (mut tanks, mut jet) = (Tanks::default(), jet(1.1));
        assert_eq!(go_on(&mut tanks, &mut jet, 60.0), 0.0);
        assert_eq!((tanks, jet.airframe), (Tanks::default(), Airframe::default()));
        assert_eq!(jet.fuel_kilograms, FIGHT_FUEL_KILOGRAMS);
    }

    #[test]
    fn fuel_runs_out_of_a_holed_tank_only() {
        let (mut tanks, mut jet) = (Tanks::default(), jet(1.0));
        jet.airframe.wear_system(System::LeftTank, 0.5);
        go_on(&mut tanks, &mut jet, 10.0);
        let lost = FIGHT_FUEL_KILOGRAMS - jet.fuel_kilograms;
        assert!((lost - 125.0).abs() < 2.0, "{lost}");
        assert_eq!(tanks.leaks(&jet), [0.5, 0.0, 0.0]);

        go_on(&mut tanks, &mut jet, 60.0);
        assert_eq!(tanks.leaks(&jet), [0.0; 3], "it is empty: {tanks:?}");
        let left = FIGHT_FUEL_KILOGRAMS * (1.0 - FIRST_SHARES[0]);
        assert!((jet.fuel_kilograms - left).abs() < 2.0, "the others still feed the engines: {jet:?}");
    }

    #[test]
    fn all_of_it_runs_out_where_all_are_holed() {
        let (mut tanks, mut jet) = (Tanks::default(), jet(1.0));
        TANKS.into_iter().for_each(|tank| jet.airframe.wear_system(tank, 1.0));
        go_on(&mut tanks, &mut jet, 90.0);
        assert_eq!((jet.fuel_kilograms, tanks.leaks(&jet)), (0.0, [0.0; 3]));
        assert!(!jet.airframe.has_lost(Part::LeftEngine), "dry is not broken");
    }

    #[test]
    fn the_reheat_lights_what_leaks_in_front_of_it() {
        let burns = |throttle: f32| {
            (0..60)
                .filter(|seed| {
                    let (mut tanks, mut jet) = (Tanks::default(), jet(throttle));
                    let mut random = Random::new(*seed);
                    jet.airframe.wear_system(System::BodyTank, 0.6);
                    (0..1800).for_each(|_| _ = tanks.step(&mut jet, &mut random, STEP));

                    tanks.fires[BODY_FIRE] > 0.0
                })
                .count()
        };

        assert_eq!(burns(1.0), 0);
        assert!((8..45).contains(&burns(1.3)), "{}", burns(1.3));
    }

    #[test]
    fn a_burning_engine_dies_unless_the_lever_is_pulled_back() {
        let burnt = |throttle: f32, fuel_kilograms: f32| {
            let mut tanks = Tanks { fires: [FIRST_FLAMES, 0.0, 0.0], ..Tanks::default() };
            let mut jet = Jet { fuel_kilograms, ..jet(throttle) };
            let damage = go_on(&mut tanks, &mut jet, 40.0);

            (tanks.fires[0], jet.airframe, damage)
        };

        let (_, airframe, damage) = burnt(1.0, 1000.0);
        assert!(airframe.has_lost(Part::LeftEngine), "{airframe:?}");
        assert!(airframe.of(Part::RightEngine) == 1.0 && (5.0..70.0).contains(&damage), "{damage}");

        for (fire, airframe, _) in [burnt(0.0, 1000.0), burnt(1.0, 0.0)] {
            assert!(fire == 0.0 && airframe.of(Part::LeftEngine) > 0.8, "{fire} {airframe:?}");
        }
    }

    #[test]
    fn the_fire_handle_ends_one_engine_and_its_fire() {
        let mut tanks = Tanks { fires: [0.3, 0.7, 0.4], ..Tanks::default() };
        let mut jet = jet(1.0);

        tanks.put_out(&mut jet);
        assert_eq!(tanks.fires, [0.3, 0.0, 0.4], "the one that burns hardest");
        assert!(jet.airframe.has_lost(Part::RightEngine) && !jet.airframe.has_lost(Part::LeftEngine));

        tanks.put_out(&mut jet);
        tanks.put_out(&mut jet);
        assert_eq!(tanks.fires, [0.0, 0.0, 0.4], "it does not get to the tank");

        let (mut tanks, mut whole) = (Tanks::default(), Jet::new(Vec3::ZERO, Quat::IDENTITY, 200.0));
        tanks.put_out(&mut whole);
        assert_eq!(whole.airframe, Airframe::default(), "without a fire it does nothing");
    }

    #[test]
    fn an_engine_left_to_burn_may_light_the_tank() {
        let lit = |throttle: f32| {
            (0..200)
                .filter(|seed| {
                    let mut random = Random::new(*seed);
                    let mut tanks = Tanks { fires: [FIRST_FLAMES, 0.0, 0.0], ..Tanks::default() };
                    let mut jet = jet(throttle);

                    (0..60 * 40).any(|_| {
                        tanks.step(&mut jet, &mut random, STEP);

                        tanks.fires[BODY_FIRE] > 0.0
                    })
                })
                .count()
        };
        let (fed, starved) = (lit(1.0), lit(0.0));

        assert!((20..100).contains(&fed), "{fed} of 200");
        assert!(starved * 4 < fed, "{starved} of 200");
    }

    #[test]
    fn a_fire_in_the_body_is_the_end_of_it() {
        let mut tanks = Tanks { fires: [0.0, 0.0, FIRST_FLAMES], ..Tanks::default() };
        let mut jet = jet(1.0);
        jet.airframe.wear_system(System::BodyTank, 0.4);
        assert!(go_on(&mut tanks, &mut jet, 40.0) >= 100.0);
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
