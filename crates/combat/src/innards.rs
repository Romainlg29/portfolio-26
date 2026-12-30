//! What a hit begins, and time ends. Hydraulic fluid runs out of a circuit until that one
//! is dry, an engine without oil seizes, one with broken blades shakes itself apart the
//! faster the harder it is pushed, a wounded pilot bleeds, and a hull with broken frames
//! gives way under a hard pull. A pilot who is gentle with such a jet gets home in it.
use crate::airframe::{Airframe, Part, System};
use crate::jet::Jet;
use crate::random::Random;

const ENGINES: [Part; 2] = [Part::LeftEngine, Part::RightEngine];

/// Of what a hit takes from the hydraulics, how much goes at once. The rest runs out.
const FLUID_AT_ONCE: f32 = 0.3;
/// A hole this big drains its circuit in so many seconds, a smaller one more slowly.
const DRAINS_SECONDS: f32 = 12.0;
const LEAST_FLUID_HOLE: f32 = 0.2;
/// A hit that takes more than this opens both circuits.
const OPENS_BOTH: f32 = 0.7;
/// What each circuit does of all the work.
const CIRCUIT: f32 = 0.5;

/// Of what a hit takes from an engine, how likely it is to open its oil, and to blow out
/// its flame, which comes back by itself.
const OIL_CHANCE: f32 = 1.1;
const FLAMEOUT_CHANCE: f32 = 0.8;
/// How fast it still turns then.
const BLOWN_OUT: f32 = 0.25;
/// How long the oil lasts with the biggest hole, and with the smallest.
const OIL_SECONDS: [f32; 2] = [25.0, 90.0];
/// With less than this left, the bearings run hot, and what that takes each second.
const DRY_OIL: f32 = 0.2;
const RUBS_PER_SECOND: f32 = 0.035;
/// Less whole than this, an engine at full throttle takes so much from itself each second,
/// for all of it that is gone.
const SHAKES_UNDER: f32 = 0.8;
const SHAKES_PER_SECOND: f32 = 0.012;

/// Of a wound, what the pilot loses each second at first, and how long it bleeds.
const BLEEDS: f32 = 0.012;
const BLEEDS_SECONDS: f32 = 35.0;

/// The load that a hull bears which is all but gone, and how much more a whole one does.
const BROKEN_HULL_BEARS: f32 = 5.0;
const HULL_BEARS: f32 = 13.0;
/// What each g past that takes from it each second, in points.
const HULL_TEARS: f32 = 9.0;

/// What of a jet is on its way out.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Innards {
    /// What is left of each engine's oil, from 1 to 0
    pub oil: [f32; 2],
    /// How much of it goes each second
    oil_leaks: [f32; 2],
    /// What is left in each hydraulic circuit, up to `CIRCUIT`
    fluid: [f32; 2],
    fluid_leaks: [f32; 2],
    /// What the pilot loses each second
    bleeding: f32,
}

impl Default for Innards {
    fn default() -> Self {
        Self { oil: [1.0; 2], oil_leaks: [0.0; 2], fluid: [CIRCUIT; 2], fluid_leaks: [0.0; 2], bleeding: 0.0 }
    }
}

impl Innards {
    /// What a hit has opened: by how the jet was before it, and how it is now.
    pub fn open(&mut self, before: &Airframe, jet: &mut Jet, random: &mut Random) {
        self.open_circuits(before, &mut jet.airframe, random);

        for (index, engine) in ENGINES.into_iter().enumerate() {
            let lost = before.of(engine) - jet.airframe.of(engine);

            if lost > 0.0 && random.happens(lost * OIL_CHANCE) {
                let [fastest, slowest] = OIL_SECONDS;
                let seconds = fastest + (slowest - fastest) * random.share();
                self.oil_leaks[index] += 1.0 / seconds;
            }
            if lost > 0.0 && random.happens(lost * FLAMEOUT_CHANCE) {
                let turning = &mut jet.systems.engines[index];
                *turning = turning.min(BLOWN_OUT);
            }
        }

        let wound = before.of_system(System::Pilot) - jet.airframe.of_system(System::Pilot);
        self.bleeding += wound * BLEEDS;
    }

    fn open_circuits(&mut self, before: &Airframe, airframe: &mut Airframe, random: &mut Random) {
        let had = before.of_system(System::Hydraulics);
        let lost = had - airframe.of_system(System::Hydraulics);

        if lost <= 0.0 {
            return;
        }

        airframe.1[System::Hydraulics as usize] = had - lost * FLUID_AT_ONCE;
        let first = usize::from(random.happens(0.5));
        let hole = lost.max(LEAST_FLUID_HOLE) * CIRCUIT / DRAINS_SECONDS;
        self.fluid_leaks[first] += hole;

        if lost > OPENS_BOTH {
            self.fluid_leaks[1 - first] += hole;
        }
    }

    /// Goes on for a while, and returns what the hull suffers from it.
    pub fn step(&mut self, jet: &mut Jet, health_share: f32, seconds: f32) -> f32 {
        if *self != Self::default() {
            self.drain(&mut jet.airframe, seconds);
            self.bleed(&mut jet.airframe, seconds);
        }

        self.turn(jet, seconds);

        let bears = BROKEN_HULL_BEARS + HULL_BEARS * health_share;
        let past = (jet.load_factor.abs() - bears).max(0.0);

        past * HULL_TEARS * seconds
    }

    fn drain(&mut self, airframe: &mut Airframe, seconds: f32) {
        for (fluid, leak) in self.fluid.iter_mut().zip(self.fluid_leaks) {
            let gone = (leak * seconds).min(*fluid);

            if gone > 0.0 {
                *fluid -= gone;
                airframe.wear_system(System::Hydraulics, gone);
            }
        }
    }

    fn bleed(&mut self, airframe: &mut Airframe, seconds: f32) {
        if self.bleeding > 0.0 {
            airframe.wear_system(System::Pilot, self.bleeding * seconds);
            self.bleeding *= 1.0 - seconds / BLEEDS_SECONDS;
        }
    }

    /// What the engines do to themselves as they turn.
    fn turn(&mut self, jet: &mut Jet, seconds: f32) {
        for (index, engine) in ENGINES.into_iter().enumerate() {
            let left = jet.airframe.of(engine);
            let turning = jet.systems.engines[index];

            if left <= 0.0 || turning <= 0.0 {
                continue;
            }

            self.oil[index] = (self.oil[index] - self.oil_leaks[index] * turning * seconds).max(0.0);
            let pushed = jet.throttle * jet.throttle * turning;
            let rubs = if self.oil[index] < DRY_OIL { RUBS_PER_SECOND * (0.3 + pushed) } else { 0.0 };
            let shakes = if left < SHAKES_UNDER { SHAKES_PER_SECOND * (1.0 - left) * pushed } else { 0.0 };

            if rubs + shakes > 0.0 {
                jet.airframe.wear_part(engine, (rubs + shakes) * seconds);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use glam::{Quat, Vec3};

    const STEP: f32 = 1.0 / 60.0;

    fn jet(throttle: f32) -> Jet {
        Jet { throttle, load_factor: 1.0, ..Jet::new(Vec3::Y * 3000.0, Quat::IDENTITY, 230.0) }
    }

    fn go_on(innards: &mut Innards, jet: &mut Jet, seconds: f32) -> f32 {
        (0..(seconds / STEP) as u32).map(|_| innards.step(jet, 1.0, STEP)).sum()
    }

    /// Struck by something that takes such a share of a system or a part.
    fn struck(jet: &mut Jet, seed: u64, wear: impl Fn(&mut Airframe)) -> Innards {
        let (mut innards, before) = (Innards::default(), jet.airframe);
        wear(&mut jet.airframe);
        innards.open(&before, jet, &mut Random::new(seed));

        innards
    }

    #[test]
    fn a_whole_jet_wears_nothing() {
        let (mut innards, mut jet) = (Innards::default(), jet(1.3));
        jet.load_factor = 11.0;
        assert_eq!(go_on(&mut innards, &mut jet, 120.0), 0.0);
        assert_eq!((innards, jet.airframe), (Innards::default(), Airframe::default()));
    }

    #[test]
    fn a_holed_circuit_runs_dry_and_leaves_the_other() {
        let mut jet = jet(1.0);
        let mut innards = struck(&mut jet, 1, |airframe| airframe.wear_system(System::Hydraulics, 0.5));
        let at_once = jet.airframe.of_system(System::Hydraulics);
        assert!((0.8..0.9).contains(&at_once), "{at_once}");

        go_on(&mut innards, &mut jet, 10.0);
        let later = jet.airframe.of_system(System::Hydraulics);
        assert!((0.4..at_once - 0.1).contains(&later), "{later}");
        go_on(&mut innards, &mut jet, 200.0);
        let last = jet.airframe.of_system(System::Hydraulics);
        assert!((0.3..0.5).contains(&last), "the other one holds: {last}");

        let mut jet = self::jet(1.0);
        let mut innards = struck(&mut jet, 1, |airframe| airframe.wear_system(System::Hydraulics, 0.9));
        go_on(&mut innards, &mut jet, 60.0);
        assert_eq!(jet.airframe.of_system(System::Hydraulics), 0.0);
    }

    #[test]
    fn an_engine_without_oil_seizes_later_when_it_is_spared() {
        let lasts = |throttle: f32| {
            let mut jet = jet(throttle);
            let mut innards = Innards { oil_leaks: [1.0 / 40.0, 0.0], ..Innards::default() };
            let mut seconds = 0.0;

            while !jet.airframe.has_lost(Part::LeftEngine) && seconds < 600.0 {
                go_on(&mut innards, &mut jet, 1.0);
                seconds += 1.0;
            }
            assert_eq!(jet.airframe.of(Part::RightEngine), 1.0);

            seconds
        };

        assert!((40.0..80.0).contains(&lasts(1.0)), "{}", lasts(1.0));
        assert!(lasts(0.3) > lasts(1.0) + 30.0, "{}", lasts(0.3));
    }

    #[test]
    fn a_torn_engine_shakes_itself_apart_at_full_power_only() {
        let left = |throttle: f32| {
            let mut jet = jet(throttle);
            jet.airframe.wear_part(Part::LeftEngine, 0.5);
            go_on(&mut Innards::default(), &mut jet, 60.0);

            jet.airframe.of(Part::LeftEngine)
        };

        assert!(left(1.3) == 0.0 && left(0.4) > 0.4, "{} {}", left(1.3), left(0.4));
    }

    #[test]
    fn a_hit_may_blow_out_an_engine_that_still_works() {
        let blown = (0..100)
            .filter(|seed| {
                let mut jet = jet(1.0);
                struck(&mut jet, *seed, |airframe| airframe.wear_part(Part::LeftEngine, 0.4));

                assert_eq!(jet.systems.engines[1], 1.0);
                jet.systems.engines[0] < 1.0
            })
            .count();

        assert!((15..50).contains(&blown), "{blown}");
    }

    #[test]
    fn a_pilot_bleeds_for_a_while_and_dies_only_of_a_bad_wound() {
        let left = |wound: f32| {
            let mut jet = jet(1.0);
            let mut innards = struck(&mut jet, 1, |airframe| airframe.wear_system(System::Pilot, wound));
            go_on(&mut innards, &mut jet, 300.0);

            jet.airframe.of_system(System::Pilot)
        };

        assert!((0.5..0.6).contains(&left(0.3)), "{}", left(0.3));
        assert_eq!(left(0.8), 0.0);
    }

    #[test]
    fn a_broken_hull_gives_way_under_a_hard_pull() {
        let mut jet = jet(1.0);
        jet.load_factor = 9.0;
        let mut worn = |share: f32| Innards::default().step(&mut jet, share, 1.0);

        assert_eq!([worn(1.0), worn(0.35)], [0.0; 2]);
        assert!(worn(0.2) > 5.0 && worn(0.1) > worn(0.2));
    }
}
