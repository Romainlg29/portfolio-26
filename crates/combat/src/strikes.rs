//! What a round and a warhead do to a jet. A round goes through the skin, and its fuse
//! sets it off a little way behind that: what it bursts beside is torn up, and splinters
//! fly on ahead. One that only grazes may glance off. A warhead throws a belt of fragments
//! about itself, each of which strikes one thing or another, or nothing at all: two that
//! go off at the same place never do the same. Right beside the jet its blast does more.
//!
//! Places are in the jet's own frame, as in `airframe.rs`.
use crate::airframe::{Airframe, Part, System};
use crate::random::Random;
use glam::Vec3;
use libm::{cosf, sinf};
use std::f32::consts::TAU;

/// Whose a volume is.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Piece {
    /// Holds the rest together
    Fuselage,
    Part(Part),
    System(System),
    /// With its drum
    Gun,
    Bay,
    /// Folded away: the nose leg, then the left and the right one
    Leg(usize),
}

/// An ellipsoid that fills some of the jet: whose it is, its middle, and how far it
/// reaches each way, in metres.
struct Volume {
    piece: Piece,
    middle: Vec3,
    reach: Vec3,
}

const fn volume(piece: Piece, middle: [f32; 3], reach: [f32; 3]) -> Volume {
    Volume { piece, middle: Vec3::from_array(middle), reach: Vec3::from_array(reach) }
}

/// The jet, roughly: 15 m long and 11 m across.
const VOLUMES: [Volume; 24] = [
    volume(Piece::Fuselage, [0.0, 0.1, -1.5], [1.25, 1.0, 6.0]),
    volume(Piece::Part(Part::Nose), [0.0, 0.0, -7.1], [0.55, 0.5, 1.3]),
    volume(Piece::Part(Part::LeftEngine), [-0.75, 0.0, 5.0], [0.65, 0.65, 2.6]),
    volume(Piece::Part(Part::RightEngine), [0.75, 0.0, 5.0], [0.65, 0.65, 2.6]),
    volume(Piece::Part(Part::LeftWing), [-2.6, -0.1, 2.6], [1.7, 0.25, 3.2]),
    volume(Piece::Part(Part::LeftWing), [-4.4, -0.1, 4.0], [1.3, 0.18, 1.5]),
    volume(Piece::Part(Part::RightWing), [2.6, -0.1, 2.6], [1.7, 0.25, 3.2]),
    volume(Piece::Part(Part::RightWing), [4.4, -0.1, 4.0], [1.3, 0.18, 1.5]),
    volume(Piece::System(System::LeftElevon), [-3.2, -0.1, 5.75], [1.9, 0.16, 0.77]),
    volume(Piece::System(System::RightElevon), [3.2, -0.1, 5.75], [1.9, 0.16, 0.77]),
    volume(Piece::System(System::Rudders), [-5.65, -0.15, 6.2], [0.8, 0.12, 0.75]),
    volume(Piece::System(System::Rudders), [5.65, -0.15, 6.2], [0.8, 0.12, 0.75]),
    volume(Piece::System(System::LeftTank), [-2.5, -0.1, 2.4], [1.1, 0.2, 1.8]),
    volume(Piece::System(System::RightTank), [2.5, -0.1, 2.4], [1.1, 0.2, 1.8]),
    volume(Piece::System(System::BodyTank), [0.0, 0.1, -0.5], [0.95, 0.7, 2.4]),
    volume(Piece::System(System::Hydraulics), [0.0, -0.4, 3.0], [0.6, 0.3, 1.4]),
    volume(Piece::System(System::Avionics), [0.0, 0.0, -5.6], [0.5, 0.4, 0.9]),
    volume(Piece::System(System::Pilot), [0.0, 0.75, -4.4], [0.4, 0.5, 0.6]),
    // The spine behind the canopy
    volume(Piece::Fuselage, [0.0, 0.9, -1.5], [0.5, 0.6, 3.0]),
    // Its mouth is on the right shoulder
    volume(Piece::Gun, [0.85, 0.35, -2.7], [0.22, 0.22, 1.4]),
    volume(Piece::Bay, [0.0, -0.65, -0.6], [0.8, 0.25, 2.0]),
    volume(Piece::Leg(0), [0.0, -0.55, -4.6], [0.25, 0.3, 0.8]),
    volume(Piece::Leg(1), [-1.25, -0.35, 2.3], [0.3, 0.3, 0.8]),
    volume(Piece::Leg(2), [1.25, -0.35, 2.3], [0.3, 0.3, 0.8]),
];

/// The damage that it takes to break each of these.
const GUN_TOUGHNESS: f32 = 35.0;
const BAY_TOUGHNESS: f32 = 60.0;
const LEG_TOUGHNESS: f32 = 45.0;

/// Of a round's points, what it does as a lump of metal at the speed that it left the gun
/// with, to all that it goes through before it bursts.
const LUMP_SHARE: f32 = 0.3;
const USUAL_PACE: f32 = 1_050.0;
/// What it does to whatever it bursts in.
const BURST_SHARE: f32 = 0.4;
/// And what each of its splinters does.
const SPLINTERS: usize = 10;
const SPLINTER_SHARE: f32 = 0.045;
const SPLINTERS_REACH_METERS: f32 = 2.5;
/// How far they leave its way, at most, as a slope.
const SPLINTERS_SPREAD: f32 = 1.0;
/// How far behind the skin its fuse sets it off.
const FUSE_METERS: [f32; 2] = [0.25, 1.1];
/// Flatter than this on the skin, as the cosine of the angle, a round may glance off, and
/// then only dents it.
const GRAZES_UNDER: f32 = 0.1;
const GLANCES_OFF: f32 = 0.5;
const DENT_SHARE: f32 = 0.12;

/// What each thing leaves of what goes through it. An engine leaves next to nothing.
const LEFT_BEHIND: f32 = 0.6;
const LEFT_BEHIND_ENGINE: f32 = 0.2;

/// The fragments of a warhead, all round it, and what each does of its points close by.
const FRAGMENTS: usize = 170;
const FRAGMENT_SHARE: f32 = 0.065;
/// How fast they leave it sideways, metres a second, and how much of that some of them have
/// along it. Where it flies to is added to that, so the belt leans ahead.
const FRAGMENT_PACE: f32 = 1_900.0;
const BELT_WIDTH: f32 = 0.45;
/// How near the blast itself still tears at the jet, and what it does of the points.
const BLAST_METERS: f32 = 3.5;
const BLAST_SHARE: f32 = 0.4;
/// What each thing in between leaves of the blast.
const LEFT_IN_COVER: f32 = 0.6;

/// Of what strikes the hull, how likely it is to meet a frame that carries, and what the
/// whole jet feels of it then, and of a mere hole.
const FRAME_CHANCE: f32 = 0.25;
const FRAME_HULL_SHARE: f32 = 2.2;
const HOLE_HULL_SHARE: f32 = 0.5;
/// And of what strikes a wing, an engine or the nose.
const PART_HULL_SHARE: f32 = 0.4;

/// What a round or a missile did, besides what it wore of the airframe.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Strike {
    /// Where on the jet
    pub place: Vec3,
    /// What the whole jet feels of it
    pub hull_damage: f32,
    /// What it takes of the gun, of the bay and of each folded leg, as shares
    pub gun: f32,
    pub bay: f32,
    pub legs: [f32; 3],
}

/// A thing on a line's way, and how far along that it goes in and out.
#[derive(Clone, Copy)]
struct Crossing {
    from: f32,
    to: f32,
    index: usize,
}

impl Volume {
    /// Where a line goes through it, if it does. `along` is a unit long.
    fn crossing(&self, from: Vec3, along: Vec3) -> Option<[f32; 2]> {
        // Squeezed until the ellipsoid is a ball of radius one
        let (from, along) = ((from - self.middle) / self.reach, along / self.reach);
        let (square, half, rest) = (along.length_squared(), from.dot(along), from.length_squared() - 1.0);
        let within = half * half - square * rest;

        (within >= 0.0).then(|| {
            let root = within.sqrt();

            [(-half - root) / square, (-half + root) / square]
        })
    }

    /// How squarely a line meets its skin at a place: 1 straight on, and 0 along it.
    fn squareness(&self, at: Vec3, along: Vec3) -> f32 {
        let outwards = ((at - self.middle) / (self.reach * self.reach)).normalize_or(-along);

        outwards.dot(along).abs()
    }

    /// About how far a place is from its skin, metres.
    fn gap(&self, place: Vec3) -> f32 {
        let away = place - self.middle;
        let share = (away / self.reach).length();

        if share <= 1.0 { 0.0 } else { away.length() * (1.0 - 1.0 / share) }
    }
}

/// How far all of a jet is from its middle, at most.
const JET_REACH_METERS: f32 = 9.0;

impl Airframe {
    /// Takes a round that flies by from one place towards another, at a pace against the
    /// jet. It may well go through just over a wing, and strike nothing.
    pub fn shoot(
        &mut self,
        from: Vec3,
        to: Vec3,
        damage: f32,
        pace: f32,
        random: &mut Random,
    ) -> Option<Strike> {
        let along = (to - from).normalize_or(Vec3::NEG_Z);
        let mut way = Vec::with_capacity(VOLUMES.len());
        self.find_way(from, along, f32::MAX, &mut way);

        let Crossing { from: skin, index: first, .. } = *way.first()?;
        let place = from + along * skin;
        let mut strike = Strike { place, ..Strike::default() };

        if VOLUMES[first].squareness(place, along) < GRAZES_UNDER && random.happens(GLANCES_OFF) {
            self.wear(first, damage * DENT_SHARE, &mut strike, random);

            return Some(strike);
        }

        let [soonest, latest] = FUSE_METERS;
        let bursts_at = skin + soonest + (latest - soonest) * random.share();
        let faster = pace / USUAL_PACE;
        let mut lump = damage * LUMP_SHARE * faster * faster;
        let mut burst = damage * BURST_SHARE;

        for crossing in way.iter().filter(|crossing| crossing.from <= bursts_at) {
            self.wear(crossing.index, lump, &mut strike, random);
            lump *= left_behind(crossing.index);
            burst *= if crossing.to < bursts_at { left_behind(crossing.index) } else { 1.0 };
        }

        // What is around it shares the burst
        let around = way.iter().filter(|crossing| (crossing.from..=crossing.to).contains(&bursts_at));
        let sharers = around.clone().count().max(1) as f32;

        for crossing in around {
            self.wear(crossing.index, burst / sharers, &mut strike, random);
        }

        self.splinter(from + along * bursts_at, along, damage * SPLINTER_SHARE, &mut strike, random);

        Some(strike)
    }

    fn splinter(&mut self, at: Vec3, along: Vec3, damage: f32, strike: &mut Strike, random: &mut Random) {
        let mut way = Vec::with_capacity(VOLUMES.len());

        for _ in 0..SPLINTERS {
            let off = Vec3::from_array([(); 3].map(|()| random.either_way() * SPLINTERS_SPREAD));
            let along = (along + off).normalize_or(along);

            self.find_way(at, along, SPLINTERS_REACH_METERS, &mut way);
            self.go_through(&way, damage, strike, random);
        }
    }

    /// Takes a warhead that goes off somewhere near, as it flies past the jet at that
    /// velocity. Nothing gets beyond `lethal_meters`.
    pub fn blast(
        &mut self,
        at: Vec3,
        velocity: Vec3,
        damage: f32,
        lethal_meters: f32,
        random: &mut Random,
    ) -> Strike {
        let mut strike = Strike { place: self.nearest_to(at), ..Strike::default() };
        self.press(at, damage * BLAST_SHARE, &mut strike, random);

        let ahead = velocity.normalize_or(Vec3::NEG_Z);
        let (side, up) = ahead.any_orthonormal_pair();
        let mut way = Vec::with_capacity(VOLUMES.len());

        for _ in 0..FRAGMENTS {
            let turn = random.share() * TAU;
            let sideways = side * cosf(turn) + up * sinf(turn);
            let along = (sideways + ahead * random.either_way() * BELT_WIDTH) * FRAGMENT_PACE + velocity;
            let along = along.normalize_or(sideways);

            // Most of them go nowhere near it
            if along.dot(-at) < 0.0 && at.length() > JET_REACH_METERS {
                continue;
            }

            self.find_way(at, along, lethal_meters, &mut way);

            if let Some(first) = way.first() {
                // They lose their pace on the way
                let left = 1.0 - first.from.max(0.0) / lethal_meters;

                self.go_through(&way, damage * FRAGMENT_SHARE * left.sqrt(), &mut strike, random);
            }
        }

        strike
    }

    /// The blast itself, on all that is right beside it.
    fn press(&mut self, at: Vec3, damage: f32, strike: &mut Strike, random: &mut Random) {
        let whole = *self;

        for (index, volume) in VOLUMES.iter().enumerate().filter(|(_, volume)| whole.is_there(volume)) {
            let near = 1.0 - volume.gap(at) / BLAST_METERS;

            if near > 0.0 {
                let pressed = damage * near * near * whole.cover(at, volume);

                self.wear(index, pressed, strike, random);
            }
        }
    }

    /// The middle of what is nearest to a place.
    fn nearest_to(&self, at: Vec3) -> Vec3 {
        VOLUMES
            .iter()
            .filter(|volume| self.is_there(volume))
            .min_by(|one, two| one.gap(at).total_cmp(&two.gap(at)))
            .map_or(Vec3::ZERO, |volume| volume.middle)
    }

    /// What gets to a volume of what goes off at a place, through all that lies between.
    fn cover(&self, at: Vec3, covered: &Volume) -> f32 {
        let way = covered.middle - at;
        let along = way.normalize_or(Vec3::NEG_Z);
        let end = covered.crossing(at, along).map_or_else(|| way.length(), |[from, _]| from);

        VOLUMES
            .iter()
            .filter(|volume| volume.piece != covered.piece && self.is_there(volume))
            .filter(|volume| volume.crossing(at, along).is_some_and(|[from, _]| (0.0..end).contains(&from)))
            .fold(1.0, |left, _| left * LEFT_IN_COVER)
    }

    /// All that is on a line's way ahead, the nearest first.
    fn find_way(&self, from: Vec3, along: Vec3, reach_meters: f32, into: &mut Vec<Crossing>) {
        into.clear();
        into.extend(VOLUMES.iter().enumerate().filter(|(_, volume)| self.is_there(volume)).filter_map(
            |(index, volume)| {
                let [enters, leaves] = volume.crossing(from, along)?;

                (leaves > 0.0 && enters < reach_meters).then_some(Crossing {
                    from: enters,
                    to: leaves,
                    index,
                })
            },
        ));
        into.sort_by(|one, two| one.from.total_cmp(&two.from));
    }

    /// A splinter or a fragment, weaker behind each thing that it goes through.
    fn go_through(&mut self, way: &[Crossing], damage: f32, strike: &mut Strike, random: &mut Random) {
        let mut left = damage;

        for crossing in way {
            self.wear(crossing.index, left, strike, random);
            left *= left_behind(crossing.index);
        }
    }

    /// Nothing strikes what has fallen off. What stopped is still in the way.
    fn is_there(&self, volume: &Volume) -> bool {
        use System::{LeftElevon, LeftTank, RightElevon, RightTank, Rudders};

        match volume.piece {
            Piece::System(Rudders) => {
                !self.has_lost(if volume.middle.x < 0.0 { Part::LeftWing } else { Part::RightWing })
            }
            Piece::Part(wing @ (Part::LeftWing | Part::RightWing)) => !self.has_lost(wing),
            Piece::System(LeftElevon | LeftTank) => !self.has_lost(Part::LeftWing),
            Piece::System(RightElevon | RightTank) => !self.has_lost(Part::RightWing),
            _ => true,
        }
    }

    fn wear(&mut self, index: usize, damage: f32, strike: &mut Strike, random: &mut Random) {
        match VOLUMES[index].piece {
            Piece::Fuselage => {
                let share = if random.happens(FRAME_CHANCE) { FRAME_HULL_SHARE } else { HOLE_HULL_SHARE };
                strike.hull_damage += damage * share;
            }
            Piece::Part(part) => {
                self.wear_part(part, damage / part.toughness());
                strike.hull_damage += damage * PART_HULL_SHARE;
            }
            Piece::System(system) => self.wear_system(system, damage / system.toughness()),
            Piece::Gun => strike.gun += damage / GUN_TOUGHNESS,
            Piece::Bay => strike.bay += damage / BAY_TOUGHNESS,
            Piece::Leg(leg) => strike.legs[leg] += damage / LEG_TOUGHNESS,
        }
    }
}

fn left_behind(index: usize) -> f32 {
    match VOLUMES[index].piece {
        Piece::Part(Part::LeftEngine | Part::RightEngine) => LEFT_BEHIND_ENGINE,
        _ => LEFT_BEHIND,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROUND: f32 = 28.0;
    /// As a missile from behind goes by
    const PAST: Vec3 = Vec3::new(0.0, 0.0, -500.0);

    fn shoot(airframe: &mut Airframe, from: [f32; 3], to: [f32; 3], random: &mut Random) -> Option<Strike> {
        airframe.shoot(from.into(), to.into(), ROUND, USUAL_PACE, random)
    }

    /// What is left on average of each, once so many rounds have gone the same way.
    fn after(rounds: usize, from: [f32; 3], to: [f32; 3]) -> Vec<Airframe> {
        (0..200)
            .map(|seed| {
                let (mut airframe, mut random) = (Airframe::default(), Random::new(seed));
                (0..rounds).for_each(|_| _ = shoot(&mut airframe, from, to, &mut random));

                airframe
            })
            .collect()
    }

    fn mean(airframes: &[Airframe], of: impl Fn(&Airframe) -> f32) -> f32 {
        airframes.iter().map(of).sum::<f32>() / airframes.len() as f32
    }

    #[test]
    fn a_round_wears_most_what_lies_in_its_way() {
        let worn = |from: [f32; 3], to: [f32; 3]| {
            let all = after(1, from, to);
            let parts = Part::ALL.map(|part| (format!("{part:?}"), mean(&all, |one| one.of(part))));
            let systems =
                System::ALL.map(|system| (format!("{system:?}"), mean(&all, |one| one.of_system(system))));

            parts.into_iter().chain(systems).min_by(|one, two| one.1.total_cmp(&two.1)).expect("some").0
        };

        assert_eq!(worn([0.75, 0.0, 20.0], [0.75, 0.0, 0.0]), "RightEngine");
        assert_eq!(worn([-3.4, 9.0, 5.9], [-3.4, 0.0, 5.9]), "LeftElevon");
        assert_eq!(worn([0.0, 0.0, -20.0], [0.0, 0.0, 0.0]), "Nose");
        assert_eq!(worn([0.0, 9.0, -4.4], [0.0, 0.0, -4.4]), "Pilot");
    }

    #[test]
    fn a_round_that_passes_beside_strikes_nothing() {
        let (mut airframe, mut random) = (Airframe::default(), Random::new(1));

        for from in [[3.0, 1.5, 20.0], [0.0, -1.5, 20.0], [-6.5, 0.0, 20.0]] {
            let [x, y, _] = from;
            assert_eq!(shoot(&mut airframe, from, [x, y, 0.0], &mut random), None, "{from:?}");
        }

        assert_eq!(airframe, Airframe::default());
    }

    #[test]
    fn a_few_rounds_do_heavy_damage_though_never_twice_the_same() {
        let lost = |airframes: &[Airframe], is_lost: fn(&Airframe) -> bool| {
            airframes.iter().filter(|airframe| is_lost(airframe)).count() as f32 / airframes.len() as f32
        };
        let engine = |rounds| {
            lost(&after(rounds, [0.75, 0.0, 20.0], [0.75, 0.0, 0.0]), |one| one.has_lost(Part::RightEngine))
        };
        let wing = |rounds| {
            lost(&after(rounds, [-3.0, 9.0, 3.0], [-3.0, 0.0, 3.0]), |one| one.has_lost(Part::LeftWing))
        };
        let pilot = |rounds| lost(&after(rounds, [0.0, 9.0, -4.4], [0.0, 0.0, -4.4]), |one| !one.can_fly());

        assert!(engine(1) < 0.4 && engine(3) > 0.9, "{} {}", engine(1), engine(3));
        assert!(wing(1) == 0.0 && wing(9) > 0.8, "{} {}", wing(1), wing(9));
        assert!((0.3..1.0).contains(&pilot(1)) && pilot(3) > 0.9, "{} {}", pilot(1), pilot(3));
    }

    #[test]
    fn a_faster_round_does_more() {
        let left = |pace: f32| {
            let all: Vec<_> = (0..100)
                .map(|seed| {
                    let mut airframe = Airframe::default();
                    let (from, to) = (Vec3::new(-3.0, 9.0, 3.0), Vec3::new(-3.0, 0.0, 3.0));
                    airframe.shoot(from, to, ROUND, pace, &mut Random::new(seed));

                    airframe
                })
                .collect();

            mean(&all, |one| one.of(Part::LeftWing))
        };

        assert!(left(1_500.0) < left(1_000.0) - 0.05 && left(1_000.0) < left(700.0) - 0.03);
    }

    #[test]
    fn a_round_along_a_wing_may_glance_off() {
        // From just over it, all but along it
        let all = after(1, [-2.6, 0.6, 12.6], [-2.6, 0.0, 1.6]);
        let dented = all.iter().filter(|one| one.of(Part::LeftWing) > 0.9).count();

        assert!((20..180).contains(&dented), "{dented}");
    }

    #[test]
    fn what_broke_off_is_not_struck_again() {
        let mut airframe = Airframe::default();
        airframe.wear_part(Part::LeftWing, 1.0);
        assert_eq!(airframe.of_system(System::LeftTank), 0.0, "its tank is open");
        assert_eq!(shoot(&mut airframe, [-4.8, 9.0, 4.0], [-4.8, 0.0, 4.0], &mut Random::new(1)), None);
    }

    fn blasted(at: Vec3, seed: u64) -> (Airframe, Strike) {
        let mut airframe = Airframe::default();
        let strike = airframe.blast(at, PAST, 150.0, 9.0, &mut Random::new(seed));

        (airframe, strike)
    }

    #[test]
    fn a_warhead_breaks_what_is_near_and_spares_what_is_covered() {
        let all: Vec<_> = (0..40).map(|seed| blasted(Vec3::new(-6.5, 0.8, 4.5), seed).0).collect();
        let left = |part: Part| mean(&all, |one| one.of(part));

        assert!(left(Part::LeftWing) < 0.4, "{}", left(Part::LeftWing));
        assert!(left(Part::RightWing) > 0.8 && left(Part::Nose) > 0.9);
        assert!(left(Part::RightEngine) > left(Part::LeftEngine));

        let (airframe, far) = blasted(Vec3::Y * 15.0, 1);
        assert_eq!((airframe, far.hull_damage), (Airframe::default(), 0.0));
    }

    #[test]
    fn a_warhead_beside_the_jet_ends_it() {
        for seed in 0..40 {
            let (airframe, strike) = blasted(Vec3::new(0.0, -1.8, 0.0), seed);
            assert!(strike.hull_damage >= 100.0 || !airframe.can_fly(), "{seed}: {strike:?} {airframe:?}");
        }
    }

    #[test]
    fn fragments_from_afar_are_a_matter_of_luck() {
        let all: Vec<_> = (0..60).map(|seed| blasted(Vec3::new(0.0, 6.5, 0.0), seed)).collect();
        let hulls: Vec<f32> = all.iter().map(|(_, strike)| strike.hull_damage).collect();
        let (least, most) =
            hulls.iter().fold((f32::MAX, 0.0_f32), |(least, most), one| (least.min(*one), most.max(*one)));

        assert!(most > least * 1.8 && least < 60.0, "{least} to {most}");
        assert!(all.iter().any(|(one, _)| one.of_system(System::Pilot) < 1.0));
        assert!(all.iter().any(|(one, _)| one.of_system(System::Pilot) == 1.0));
    }
}
