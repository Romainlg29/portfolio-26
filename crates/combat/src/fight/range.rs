//! A fight to get skill in, not to win: one jet, a target that never shoots, or none at
//! all. There is no clock, what is spent comes back, and a target that is down is followed
//! by the next. Only the pilot's own mistakes end it.
use super::*;

/// How long until the next target is there, and until what is spent is back.
const SECONDS_TO_NEXT: f32 = 4.0;
const SECONDS_TO_REFILL: f32 = 5.0;
/// Where a target comes in: ahead, and flying the same way.
const TARGET_AHEAD_METERS: f32 = 2_500.0;
const TARGET_LOWEST_METERS: f32 = 2_500.0;
const TARGET_HIGHEST_METERS: f32 = 6_000.0;
/// Over what it comes to in its first seconds.
const TARGET_OVER_GROUND_METERS: f32 = 800.0;
const TARGET_LOOKS_AHEAD_SECONDS: f32 = 20.0;
/// Nearer to the end of the map than this, a target comes in the other way.
const TARGET_FROM_EDGE_METERS: f32 = 10_000.0;
/// So high that nothing aboard sees it, and nothing strikes it: where no target is.
const AWAY_METERS: f32 = 1_000_000.0;

pub(super) struct Range {
    /// What the jet began with, to fill it up by
    loadout: Loadout,
    has_targets: bool,
    /// Until the next target, or none while there is one
    seconds_to_target: Option<f32>,
    seconds_to_rounds: f32,
    seconds_to_decoys: f32,
    seconds_to_chaff: f32,
    seconds_to_missiles: f32,
    seconds_to_fuel: f32,
}

impl Range {
    pub fn has_targets(&self) -> bool {
        self.has_targets
    }
}

impl Fight {
    /// The pilot of side one flies alone, with targets as side two or without any.
    pub fn range(loadout: Loadout, has_targets: bool, seed: u64) -> Self {
        let mut fight = Self::new([loadout.clone(), Loadout::default()], seed);
        fight.range = Some(Range {
            loadout,
            has_targets,
            seconds_to_target: Some(0.0),
            seconds_to_rounds: SECONDS_TO_REFILL,
            seconds_to_decoys: SECONDS_TO_REFILL,
            seconds_to_chaff: SECONDS_TO_REFILL,
            seconds_to_missiles: SECONDS_TO_REFILL,
            seconds_to_fuel: SECONDS_TO_REFILL,
        });
        fight.remove_target();
        // There is no merge to wait for
        fight.is_fire_held = false;
        // There is nobody else to wait for
        fight.be_ready(Side::Two);

        fight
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
            combatant.picture = Picture::default();
        }
        self.combatants[0].lock = 0.0;
        self.combatants[0].is_helmet_locked = false;
    }

    /// A new jet ahead of the pilot's, within the arena.
    fn bring_target(&mut self) {
        let own = self.combatants[0].jet;
        let ahead = own.velocity.with_y(0.0).normalize_or(Vec3::NEG_Z);
        let mut place = own.position + ahead * TARGET_AHEAD_METERS;
        let from_middle = own.position.with_y(0.0);

        if place.with_y(0.0).length() > ARENA_METERS - TARGET_FROM_EDGE_METERS {
            place = own.position - from_middle.normalize_or(ahead) * TARGET_AHEAD_METERS;
        }

        let way = (place - own.position).with_y(0.0).normalize_or(ahead);
        let terms = self.battle.terms();
        let highest = self.ground.highest_ahead(place, way * terms.start_speed, TARGET_LOOKS_AHEAD_SECONDS);
        let lowest = TARGET_LOWEST_METERS.max(highest + TARGET_OVER_GROUND_METERS);
        place.y = own.position.y.clamp(lowest, TARGET_HIGHEST_METERS);

        let mut target = Combatant::new(Side::Two, Loadout::default(), terms);
        target.jet = Jet::new(place, Quat::from_rotation_arc(Vec3::NEG_Z, way), terms.start_speed);
        if let Some(winds) = self.winds() {
            target.jet.velocity += winds.steady(place.y);
        }
        target.is_ready = true;
        self.combatants[1] = target;
    }

    /// Follows a step of the flight, in place of a decision on who has won.
    pub(super) fn step_range(&mut self) -> Option<Outcome> {
        if let Some(ending) = self.fall_of(Side::One) {
            return Some(Outcome { winner: Some(Side::Two), ending });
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
    fn a_target_comes_in_ahead_and_the_next_one_follows() {
        let mut fight = begun(true);
        assert!(fight.has_target());
        let away = fight.combatants[1].jet.position - fight.combatants[0].jet.position;
        assert!((away.length() - TARGET_AHEAD_METERS).abs() < 100.0, "{away}");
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
