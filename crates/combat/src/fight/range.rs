//! A fight to get skill in, not to win: one jet, a target that never shoots, or none at
//! all. There is no clock, what is spent comes back, and a target that is down is followed
//! by the next. Only the pilot's own mistakes end it.
use super::*;
use serde::{Deserialize, Serialize};

/// How long until the next target is there, and until what is spent is back.
/// Who learns to shoot need not hit as well as in a fight.
const TARGET_TOUGHNESS: f32 = 0.6;
const SECONDS_TO_NEXT: f32 = 4.0;
const SECONDS_TO_REFILL: f32 = 5.0;
const TARGET_LOWEST_METERS: f32 = 2_500.0;
const TARGET_HIGHEST_METERS: f32 = 6_000.0;
/// Over what it comes to in its first seconds.
const TARGET_OVER_GROUND_METERS: f32 = 800.0;
const TARGET_LOOKS_AHEAD_SECONDS: f32 = 20.0;
/// Nearer to the end of the map than this, a target comes in the other way.
const TARGET_FROM_EDGE_METERS: f32 = 10_000.0;
/// Nearer than this there is no time to dodge what a radar leads.
const LEAST_FAR_METERS: f32 = 9_000.0;
/// So high that nothing aboard sees it, and nothing strikes it: where no target is.
const AWAY_METERS: f32 = 1_000_000.0;

/// Where a target comes in, and what it carries. It says no more than that: how the target
/// flies is up to whoever flies it.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Entry {
    /// Ahead, and flying the same way
    #[default]
    Ahead,
    /// Towards the pilot, to be met head-on, with nothing but its gun
    HeadOn,
    /// On the pilot's tail, with nothing but its gun
    Behind,
    /// Farther back there, with what flies by heat
    BehindWithHeat,
    /// Far ahead and coming nearer, with nothing but its gun
    Far,
    /// The same, with what its radar leads
    FarWithRadar,
}

impl Entry {
    pub fn is_ahead(&self) -> bool {
        *self == Self::Ahead
    }

    /// Whether what it shoots does no harm: who learns to dodge is hit now and then.
    pub(super) fn is_blunt(self) -> bool {
        matches!(self, Self::Behind | Self::BehindWithHeat | Self::FarWithRadar)
    }

    /// How far ahead of the pilot, and behind them where it is less than nothing.
    fn ahead_meters(self) -> f32 {
        match self {
            Self::Ahead => 2_500.0,
            Self::HeadOn => 5_000.0,
            Self::Behind => -900.0,
            Self::BehindWithHeat => -4_200.0,
            Self::Far | Self::FarWithRadar => 24_000.0,
        }
    }

    fn loadout(self) -> Loadout {
        match self {
            Self::Ahead => Loadout::default(),
            Self::HeadOn | Self::Behind | Self::Far => Loadout::only(None),
            Self::BehindWithHeat => Loadout::only(Some(MissileKind::ShortRange)),
            Self::FarWithRadar => Loadout::only(Some(MissileKind::LongRange)),
        }
    }
}

pub(super) struct Range {
    /// What the jet began with, to fill it up by
    loadout: Loadout,
    has_targets: bool,
    entry: Entry,
    /// Until the next target, or none while there is one
    seconds_to_target: Option<f32>,
    seconds_to_rounds: f32,
    seconds_to_decoys: f32,
    seconds_to_chaff: f32,
    seconds_to_missiles: f32,
    seconds_to_fuel: f32,
    seconds_to_target_missiles: f32,
}

impl Range {
    pub fn has_targets(&self) -> bool {
        self.has_targets
    }

    pub fn entry(&self) -> Entry {
        self.entry
    }
}

impl Fight {
    /// The pilot of side one flies alone, with targets as side two or without any.
    pub fn range(loadout: Loadout, has_targets: bool, seed: u64) -> Self {
        let mut fight = Self::new([loadout.clone(), Loadout::default()], seed);
        fight.range = Some(Range {
            loadout,
            has_targets,
            entry: Entry::default(),
            seconds_to_target: Some(0.0),
            seconds_to_rounds: SECONDS_TO_REFILL,
            seconds_to_decoys: SECONDS_TO_REFILL,
            seconds_to_chaff: SECONDS_TO_REFILL,
            seconds_to_missiles: SECONDS_TO_REFILL,
            seconds_to_fuel: SECONDS_TO_REFILL,
            seconds_to_target_missiles: SECONDS_TO_REFILL,
        });
        fight.remove_target();
        // There is no merge to wait for
        fight.is_fire_held = false;
        // There is nobody else to wait for
        fight.be_ready(Side::Two);

        fight
    }

    /// Has the targets of a range come in some other way than ahead.
    pub fn with_entry(mut self, entry: Entry) -> Self {
        if let Some(range) = &mut self.range {
            range.entry = entry;
        }

        self
    }

    /// Whether there is another jet to fly at, for whoever flies it.
    pub fn has_target(&self) -> bool {
        self.range.as_ref().is_none_or(|range| range.seconds_to_target.is_none())
    }

    fn remove_target(&mut self) {
        self.combatants[1].jet.position = Vec3::Y * AWAY_METERS;
        // Nothing of it is seen any more, from this very step on
        for combatant in &mut self.combatants {
            combatant.sight = Sight::default();
            combatant.sights = [Sight::default(); MOST_JETS];
            combatant.picture = Picture::of_nobody(combatant);
        }
        self.combatants[0].lock = 0.0;
        self.combatants[0].is_helmet_locked = false;
    }

    /// A new jet near the pilot's, within the arena.
    fn bring_target(&mut self) {
        let own = self.combatants[0].jet;
        let ahead = own.velocity.with_y(0.0).normalize_or(Vec3::NEG_Z);
        let entry = self.range.as_ref().map_or_else(Entry::default, Range::entry);
        let away = entry.ahead_meters();
        let mut place = own.position + ahead * away;
        let from_middle = own.position.with_y(0.0);

        if place.with_y(0.0).length() > ARENA_METERS - TARGET_FROM_EDGE_METERS {
            place = own.position - from_middle.normalize_or(ahead) * away.abs();
        }

        let from_pilot = (place - own.position).with_y(0.0).normalize_or(ahead);
        // Only the one that comes in ahead lets the pilot come after it
        let way = if entry.is_ahead() { from_pilot } else { -from_pilot };
        let terms = self.battle.terms();
        let highest = self.ground.highest_ahead(place, way * terms.start_speed, TARGET_LOOKS_AHEAD_SECONDS);
        let lowest = TARGET_LOWEST_METERS.max(highest + TARGET_OVER_GROUND_METERS);
        place.y = own.position.y.clamp(lowest, TARGET_HIGHEST_METERS);

        let mut target = Combatant::new(Side::Two, entry.loadout(), terms);
        target.toughness = TARGET_TOUGHNESS;
        target.jet = Jet::new(place, Quat::from_rotation_arc(Vec3::NEG_Z, way), terms.start_speed);
        if let Some(winds) = self.winds() {
            target.jet.velocity += winds.steady(place.y);
        }
        target.is_ready = true;
        self.combatants[1] = target;
    }

    /// Whether one that launches from afar is no longer far: it makes room for the next one,
    /// once nothing of its own is in the air.
    fn has_come_too_near(&self) -> bool {
        let is_far_one = self.range.as_ref().is_some_and(|range| range.entry == Entry::FarWithRadar);
        let [own, target] = [0, 1].map(|side| self.combatants[side].jet.position);

        is_far_one && self.missiles.is_empty() && self.has_target() && own.distance(target) < LEAST_FAR_METERS
    }

    /// Follows a step of the flight, in place of a decision on who has won.
    pub(super) fn step_range(&mut self) -> Option<Outcome> {
        if let Some(ending) = self.fall_of(Side::One) {
            return Some(Outcome { winner: Some(Side::Two), ending });
        }

        if self.has_come_too_near() {
            self.range.as_mut()?.seconds_to_target = Some(SECONDS_TO_NEXT);
            self.remove_target();

            return None;
        }

        let fallen = self.has_target().then(|| self.fall_of(Side::Two)).flatten();
        let range = self.range.as_mut()?;

        if fallen.is_some() {
            range.seconds_to_target = Some(SECONDS_TO_NEXT);
            // One that only strayed out of the arena was not brought down
            if fallen != Some(Ending::LeftArena) {
                self.tell_all(Event::TargetDowned);
            }
            // What still waits in the bay or flies at it has nowhere to go
            self.combatants[0].release = None;
            for missile in std::mem::take(&mut self.missiles) {
                self.tell_all(Event::MissileEnded { missile: missile.id, has_hit: false });
            }
            self.remove_target();
        } else if let Some(seconds) = range.seconds_to_target.filter(|_| range.has_targets) {
            let left = seconds - STEP_SECONDS;
            range.seconds_to_target = (left > 0.0).then_some(left);

            if left <= 0.0 {
                self.bring_target();
            }
        } else if !range.has_targets {
            // It flies on up there, and would come down some day
            self.remove_target();
        }

        self.refill();

        None
    }

    fn refill(&mut self) {
        let Some(range) = &mut self.range else { return };
        let own = &mut self.combatants[0];

        if is_due(&mut range.seconds_to_rounds, own.rounds == 0) {
            own.rounds = gun::ROUNDS;
        }
        if is_due(&mut range.seconds_to_decoys, own.decoys == 0) {
            own.decoys = DECOYS;
        }
        if is_due(&mut range.seconds_to_chaff, own.chaff == 0) {
            own.chaff = CHAFF;
        }

        if is_due(&mut range.seconds_to_fuel, own.jet.fuel_kilograms == 0.0) {
            own.jet.fuel_kilograms = fuel_of(&range.loadout, self.battle.terms());
        }

        let has_spent_a_kind = [MissileKind::LongRange, MissileKind::ShortRange]
            .into_iter()
            .any(|kind| range.loadout.has(kind) && !own.loadout.has(kind));

        if is_due(&mut range.seconds_to_missiles, has_spent_a_kind) {
            own.loadout = range.loadout.clone();
        }

        let full = range.entry.loadout();
        let target = &mut self.combatants[1];
        let is_empty = [MissileKind::LongRange, MissileKind::ShortRange]
            .into_iter()
            .any(|kind| full.has(kind) && !target.loadout.has(kind));

        if !range.entry.is_ahead() && is_due(&mut range.seconds_to_target_missiles, is_empty) {
            target.loadout = full;
        }
    }
}

/// Counts down while something is spent, and says once it is to come back.
fn is_due(seconds: &mut f32, is_spent: bool) -> bool {
    *seconds = if is_spent { *seconds - STEP_SECONDS } else { SECONDS_TO_REFILL };

    *seconds <= 0.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::loadout::LoadoutRequest;
    use crate::picture::RadarMode;

    fn begun(has_targets: bool) -> Fight {
        let mut fight = Fight::range(Loadout::default(), has_targets, 1);
        fight.be_ready(Side::One);

        while !fight.is_live() {
            fight.step();
        }
        // The first brings the target, and the second sees it
        fight.step();
        fight.step();

        fight
    }

    fn run(fight: &mut Fight, seconds: f32) {
        for _ in 0..(seconds * STEPS_PER_SECOND as f32) as u32 {
            fight.step();
        }
    }

    #[test]
    fn the_radar_can_be_silent_with_nobody_to_find() {
        let mut fight = begun(false);
        assert_eq!(fight.view(Side::One).sensors.radar.mode, RadarMode::Search);

        fight.switch_radar(Side::One);
        run(&mut fight, 0.1);
        assert_eq!(fight.view(Side::One).sensors.radar.mode, RadarMode::Off);
    }

    #[test]
    fn a_target_comes_in_ahead_and_the_next_one_follows() {
        let mut fight = begun(true);
        assert!(fight.has_target());
        let away = fight.combatants[1].jet.position - fight.combatants[0].jet.position;
        assert!((away.length() - Entry::Ahead.ahead_meters()).abs() < 100.0, "{away}");
        assert!(fight.view(Side::One).foe.is_some());

        fight.combatants[1].health = 0.0;
        fight.step();
        assert!(!fight.has_target() && fight.outcome().is_none());
        assert!(fight.view(Side::One).foe.is_none());
        assert!(fight.take_events(Side::One).contains(&Event::TargetDowned));

        run(&mut fight, SECONDS_TO_NEXT + 0.1);
        fight.step();
        assert!(fight.has_target() && fight.view(Side::One).foe.is_some());
        assert_eq!(fight.combatants[1].health, FULL_HEALTH);
    }

    #[test]
    fn a_target_comes_in_as_it_is_asked_to() {
        let entries = [Entry::HeadOn, Entry::Behind, Entry::BehindWithHeat, Entry::Far, Entry::FarWithRadar];

        for entry in entries {
            let mut fight = Fight::range(Loadout::default(), true, 1).with_entry(entry);
            fight.be_ready(Side::One);
            while !fight.is_live() || !fight.has_target() {
                fight.step();
            }

            let [own, target] = [0, 1].map(|side| fight.combatants[side].jet);
            let away = target.position - own.position;
            let ahead = away.dot(own.velocity.normalize());
            assert!((ahead - entry.ahead_meters()).abs() < 150.0, "{entry:?} {ahead}");
            assert!(target.nose().dot(-away.normalize()) > 0.9, "{entry:?} looks elsewhere");

            let has = |kind| fight.combatants[1].loadout.has(kind);
            assert_eq!(has(MissileKind::ShortRange), entry == Entry::BehindWithHeat);
            assert_eq!(has(MissileKind::LongRange), entry == Entry::FarWithRadar);
        }
    }

    #[test]
    fn one_that_launches_from_afar_gives_way_to_the_next_once_it_is_near() {
        let mut fight = Fight::range(Loadout::default(), true, 1).with_entry(Entry::FarWithRadar);
        fight.be_ready(Side::One);
        while !fight.is_live() || !fight.has_target() {
            fight.step();
        }

        fight.combatants[1].jet.position =
            fight.combatants[0].jet.position + Vec3::X * (LEAST_FAR_METERS - 500.0);
        fight.step();
        assert!(!fight.has_target() && fight.outcome().is_none());
        assert!(!fight.take_events(Side::One).contains(&Event::TargetDowned));
        run(&mut fight, SECONDS_TO_NEXT + 0.1);
        assert!(fight.has_target());
    }

    #[test]
    fn only_blunt_weapons_hit_who_learns_to_dodge() {
        for (entry, is_hurt) in [(Entry::BehindWithHeat, false), (Entry::HeadOn, true)] {
            let mut fight = Fight::range(Loadout::default(), true, 1).with_entry(entry);
            let before = fight.combatants[0].jet.airframe;
            let (from, to) = (Vec3::Z * 20.0, Vec3::NEG_Z * 20.0);
            let random = &mut fight.random;
            let strike = fight.combatants[0].jet.airframe.shoot(from, to, 30.0, 1_050.0, random);
            fight.hit(
                Side::One,
                Side::Two,
                Weapon::Gun,
                &before,
                strike.expect("it goes through all of the jet"),
            );

            assert_eq!(fight.combatants[0].health < FULL_HEALTH, is_hurt, "{entry:?}");
            assert_eq!(fight.combatants[0].jet.airframe != before, is_hurt, "{entry:?}");
        }
    }

    #[test]
    fn without_targets_nobody_is_ever_there() {
        let mut fight = begun(false);
        run(&mut fight, 20.0);
        assert!(!fight.has_target() && fight.view(Side::One).foe.is_none());
        assert!(!fight.view(Side::One).you.is_tracked);
    }

    #[test]
    fn has_no_clock_and_fills_up_what_is_spent() {
        let mut fight = begun(false);
        let full = fight.view(Side::One).seconds;
        fight.combatants[0].rounds = 0;
        fight.combatants[0].decoys = 0;
        fight.combatants[0].loadout.take(MissileKind::ShortRange);
        fight.combatants[0].loadout.take(MissileKind::ShortRange);
        run(&mut fight, SECONDS_TO_REFILL + 0.1);

        let own = &fight.combatants[0];
        assert_eq!((own.rounds, own.decoys), (gun::ROUNDS, DECOYS));
        assert!(own.loadout.has(MissileKind::ShortRange));
        assert_eq!(fight.view(Side::One).seconds, full);
    }

    #[test]
    fn fills_up_a_rack_that_let_all_of_its_own_go() {
        let request = r#"{ "assignment": { "left-wing-1": "aam_short_range_3" } }"#;
        let racked: Loadout = serde_json::from_str::<LoadoutRequest>(request).unwrap().try_into().unwrap();
        let mut fight = begun(false);
        fight.range.as_mut().unwrap().loadout = racked.clone();
        fight.combatants[0].loadout = racked.clone();

        for _ in 0..3 {
            assert!(fight.combatants[0].loadout.take(MissileKind::ShortRange).is_some());
        }
        assert!(!fight.combatants[0].loadout.has(MissileKind::ShortRange));
        run(&mut fight, SECONDS_TO_REFILL + 0.1);
        assert_eq!(fight.combatants[0].loadout.stores(), racked.stores());
    }

    #[test]
    fn the_ground_still_ends_it() {
        let mut fight = begun(true);
        fight.combatants[0].jet.position.y = -1.0;
        fight.step();
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::Two), ending: Ending::Crashed }));
    }
}
