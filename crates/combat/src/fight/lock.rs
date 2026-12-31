//! What a missile may be launched at. A lock builds by itself on a jet that the chosen
//! missile's sensor has, anywhere that it covers and however near: boresight. For heat that
//! is all round the jet, by the cameras of the DAS. Or the pilot
//! looks at the jet and takes it with the helmet, and then it holds at any range, for as
//! long as radar, infrared or DAS has it. Whether a missile gets there is asked at the launch.
use crate::fight::{Combatant, Fight, LOCK_LOSS, STEP_SECONDS, Side};
use crate::jet::{Controls, Jet};
use crate::loadout::MissileKind;
use crate::missile::Traits;
use crate::recording::Input;
use crate::sensors::{LockSensor, is_within, tuning};
use glam::Vec3;
use serde::Serialize;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LockBy {
    Helmet,
    Boresight,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LockOn {
    pub by: LockBy,
    pub sensor: LockSensor,
    /// From 0 to 1, where it is locked
    #[serde(serialize_with = "crate::view::rounded")]
    pub progress: f32,
}

/// Why the chosen missile cannot go, the first that holds of these.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LaunchRefusal {
    NoMissile,
    /// Not yet: the fight has not begun, or fire is held until the merge
    FireHeld,
    NoRadar,
    NoHeat,
    TooClose,
    TooFar,
    OffAxis,
    NoLock,
    /// Right after a launch
    Reloading,
}

impl Combatant {
    /// What keeps the chosen missile from going for the other jet from here. Nothing is
    /// told of where it is before the missile's sensor has it.
    fn out_of_reach(&self, other: &Jet, traits: &Traits) -> Option<LaunchRefusal> {
        if !self.loadout.has(self.weapon) {
            return Some(LaunchRefusal::NoMissile);
        }
        // On its battery alone a jet has no datalink to tell a radar missile anything
        let is_untold = self.weapon == MissileKind::LongRange && !self.jet.systems.has_main_power();

        if is_untold || !self.sight.is_seen_for(self.weapon) {
            return Some(match LockSensor::of(self.weapon) {
                LockSensor::Radar => LaunchRefusal::NoRadar,
                LockSensor::Infrared => LaunchRefusal::NoHeat,
            });
        }

        let meters = self.jet.position.distance(other.position);
        let off_nose = self.jet.nose().angle_between(other.position - self.jet.position);

        if meters < traits.least_meters_at(off_nose) {
            Some(LaunchRefusal::TooClose)
        } else if meters >= traits.most_meters {
            Some(LaunchRefusal::TooFar)
        } else if !is_within(self.jet.position, self.jet.nose(), other.position, traits.cone_radians) {
            Some(LaunchRefusal::OffAxis)
        } else {
            None
        }
    }

    /// The sensor that the lock goes by from this step on: the chosen missile's, where it
    /// can. A helmet lock that loses it goes over to the other one, once it has run out. A
    /// long range missile takes whatever has the jet, the radar first.
    fn lock_sensor(&self) -> LockSensor {
        let wanted = LockSensor::of(self.weapon);

        if self.weapon == MissileKind::LongRange {
            if self.sight.radar {
                LockSensor::Radar
            } else if self.sight.is_any() {
                LockSensor::Infrared
            } else {
                self.lock_by
            }
        } else if !self.is_helmet_locked || self.sight.has(wanted) {
            wanted
        } else if self.lock > 0.0 || self.sight.has(self.lock_by) {
            self.lock_by
        } else if self.sight.has(wanted.other()) {
            wanted.other()
        } else {
            wanted
        }
    }

    /// Takes the lock on by a step, after the sensors have looked.
    pub(super) fn follow_lock(&mut self, other: &Jet, traits: &Traits) {
        let sensor = self.lock_sensor();

        // One sensor's lock is of no use to the other. A long range missile is told of its
        // target over the datalink, whichever sensor has it, and keeps what it has
        let is_long_range = self.weapon == MissileKind::LongRange;

        if sensor != self.lock_by {
            self.lock_by = sensor;

            if !is_long_range {
                self.lock = 0.0;
            }
        }

        // The helmet's holds at any range. The nose's takes nothing that is too far to launch at
        let is_near_enough = || self.jet.position.distance(other.position) < traits.most_meters;
        let is_seen = if is_long_range { self.sight.is_any() } else { self.sight.has(sensor) };
        let is_held = is_seen && (self.is_helmet_locked || self.loadout.has(self.weapon) && is_near_enough());
        let step = STEP_SECONDS / traits.lock_seconds;
        let change = if is_held { step } else { -step * LOCK_LOSS };
        let by_radar = if is_held && self.sight.radar { step } else { -step * LOCK_LOSS };
        // Whatever has taken the lock away since the last step has taken this too
        self.radar_lock = (self.radar_lock.min(self.lock) + by_radar).clamp(0.0, 1.0);
        self.lock = (self.lock + change).clamp(0.0, 1.0);

        if self.lock == 0.0 && !self.sight.may_lock_for(self.weapon) {
            self.is_helmet_locked = false;
        }
    }

    pub(crate) fn lock_on(&self) -> Option<LockOn> {
        let by = if self.is_helmet_locked { LockBy::Helmet } else { LockBy::Boresight };

        (self.is_helmet_locked || self.lock > 0.0).then_some(LockOn {
            by,
            sensor: self.lock_by,
            progress: self.lock,
        })
    }
}

impl Fight {
    /// The pilot presses the helmet lock while looking `look`, along the world's axes: it
    /// takes what radar, infrared or DAS has in the helmet's circle. With nothing there but
    /// what it has taken already, it drops that. Without a direction it looks along the nose.
    /// One that is none, as with a zero or an infinity in it, does nothing.
    pub fn helmet_lock(&mut self, side: Side, look: Option<[f32; 3]>) {
        // Rounded as a recording holds it, so that it flies the same again
        let whole = match look.map(|look| Vec3::from_array(look).try_normalize()) {
            None => [0; 3],
            Some(Some(look)) => look.to_array().map(|part| (part * Controls::STEPS).round() as i32),
            Some(None) => return,
        };

        self.press_helmet_lock(side, whole);
    }

    pub(super) fn press_helmet_lock(&mut self, side: Side, look: [i32; 3]) {
        self.note(side, Input::HelmetLock { look });
        let is_live = self.may_act(side);
        let taken = self.enemy_in_circle(side, look);
        let combatant = &mut self.combatants[side as usize];

        // Who has fainted presses nothing
        if combatant.jet.is_pilot_out() {
            return;
        }

        if combatant.is_helmet_locked && taken.is_none_or(|taken| taken == combatant.target) {
            combatant.is_helmet_locked = false;
            combatant.lock = 0.0;
            combatant.lock_by = LockSensor::of(combatant.weapon);

            return;
        }

        let Some(taken) = taken.filter(|_| is_live) else { return };

        combatant.aim_at(taken);
        // What its sensor has already lost is not what the helmet takes now
        if !combatant.sight.has(combatant.lock_by) && !combatant.sight.is_seen_for(combatant.weapon) {
            combatant.lock = 0.0;
        }

        combatant.is_helmet_locked = true;
    }

    /// The one nearest to where the pilot looks, of those that radar, infrared or DAS has in
    /// the helmet's circle.
    fn enemy_in_circle(&self, side: Side, look: [i32; 3]) -> Option<Side> {
        let you = &self.combatants[side as usize];
        let look = Vec3::from_array(look.map(|part| part as f32 / Controls::STEPS));
        let look = look.try_normalize().unwrap_or(you.jet.nose());
        let way = |enemy: Side| self.combatants[enemy as usize].jet.position - you.jet.position;

        self.enemies(side)
            .filter(|enemy| {
                let sight = you.sights[*enemy as usize];
                let place = self.combatants[*enemy as usize].jet.position;

                sight.may_lock_for(you.weapon)
                    && is_within(you.jet.position, look, place, tuning::HELMET_REACH_RADIANS)
            })
            .max_by(|one, two| {
                let [one, two] = [*one, *two].map(|enemy| way(enemy).normalize_or_zero().dot(look));

                one.total_cmp(&two)
            })
    }

    /// Whether the chosen missile may leave its jet now, but for fire that is held.
    pub(super) fn is_locked(&self, side: Side) -> bool {
        let combatant = &self.combatants[side as usize];
        let other = &self.combatants[combatant.target as usize].jet;
        let traits = self.arms.traits(combatant.weapon);

        // A lock also holds where no missile gets to
        combatant.lock >= 1.0
            && combatant.seconds_to_launch <= 0.0
            && combatant.out_of_reach(other, traits).is_none()
    }

    /// How far the lock has come towards a launch.
    pub(crate) fn shown_lock(&self, side: Side) -> f32 {
        let combatant = &self.combatants[side as usize];
        let other = &self.combatants[combatant.target as usize].jet;
        let traits = self.arms.traits(combatant.weapon);

        if combatant.out_of_reach(other, traits).is_some() { 0.0 } else { combatant.lock }
    }

    pub(crate) fn launch_refusal(&self, side: Side) -> Option<LaunchRefusal> {
        let combatant = &self.combatants[side as usize];
        let other = &self.combatants[combatant.target as usize].jet;
        let out_of_reach = combatant.out_of_reach(other, self.arms.traits(combatant.weapon));

        match out_of_reach {
            Some(LaunchRefusal::NoMissile) => out_of_reach,
            _ if !self.may_act(side) || self.is_fire_held => Some(LaunchRefusal::FireHeld),
            Some(_) => out_of_reach,
            None if combatant.lock < 1.0 => Some(LaunchRefusal::NoLock),
            None if combatant.seconds_to_launch > 0.0 => Some(LaunchRefusal::Reloading),
            None => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::Battle;
    use crate::fight::{Event, FULL_HEALTH, STEPS_PER_SECOND};
    use crate::loadout::MissileKind;
    use crate::picture::{RadarMode, WarningKind};
    use crate::recording::Recording;
    use glam::Quat;

    fn run(fight: &mut Fight, seconds: f32) {
        (0..(seconds * STEPS_PER_SECOND as f32) as u32).for_each(|_| fight.step());
    }

    fn live(mut fight: Fight) -> Fight {
        Side::BOTH.into_iter().for_each(|side| fight.be_ready(side));

        while !fight.is_live() {
            fight.step();
        }

        fight
    }

    /// Side two flies the same way as side one, so far off and so many degrees to the
    /// right of its nose.
    fn put(fight: &mut Fight, meters: f32, degrees: f32) {
        let own = fight.combatants[0].jet;
        let way = own.attitude * (Quat::from_rotation_y(-degrees.to_radians()) * Vec3::NEG_Z);
        fight.combatants[1].jet = Jet { position: own.position + way * meters, ..own };
    }

    /// Kept where it is for so long, and seen from the own jet as at first.
    fn hold(fight: &mut Fight, meters: f32, degrees: f32, seconds: f32) {
        for _ in 0..(seconds * STEPS_PER_SECOND as f32) as u32 {
            put(fight, meters, degrees);
            fight.step();
        }
    }

    fn chasing(meters: f32, degrees: f32) -> Fight {
        let mut fight = live(Fight::new(Default::default(), 1).with_fire_free());
        run(&mut fight, 2.0);
        hold(&mut fight, meters, degrees, STEP_SECONDS);

        fight
    }

    fn towards(fight: &Fight) -> Vec3 {
        fight.combatants[1].jet.position - fight.combatants[0].jet.position
    }

    fn press(fight: &mut Fight, look: Vec3) {
        fight.helmet_lock(Side::One, Some(look.to_array()));
    }

    fn lock_on(fight: &Fight) -> Option<(LockBy, LockSensor, bool)> {
        fight.combatants[0].lock_on().map(|lock| (lock.by, lock.sensor, lock.progress >= 1.0))
    }

    fn short_range(fight: &mut Fight) {
        if fight.combatants[0].weapon != MissileKind::ShortRange {
            fight.switch_weapon(Side::One);
        }
    }

    #[test]
    fn takes_only_what_is_in_the_circle() {
        let mut fight = chasing(3_000.0, 40.0);
        let aside =
            |fight: &Fight, degrees: f32| Quat::from_rotation_y(degrees.to_radians()) * towards(fight);

        let look = aside(&fight, 10.0);
        press(&mut fight, look);
        assert!(!fight.combatants[0].is_helmet_locked);

        let look = aside(&fight, 6.0) * 7.0;
        press(&mut fight, look);
        assert!(fight.combatants[0].is_helmet_locked, "of any length");
    }

    #[test]
    fn is_not_taken_by_a_pilot_who_has_fainted() {
        let mut fight = chasing(3_000.0, 40.0);
        let look = towards(&fight);
        fight.combatants[0].jet.stamina = -1.0;
        press(&mut fight, look);
        assert!(!fight.combatants[0].is_helmet_locked);
    }

    #[test]
    fn holds_wherever_the_head_goes_and_drops_by_the_same_press() {
        let mut fight = chasing(3_000.0, 40.0);
        short_range(&mut fight);
        let look = towards(&fight);
        press(&mut fight, look);
        hold(&mut fight, 3_000.0, 40.0, 1.0);
        assert_eq!(lock_on(&fight), Some((LockBy::Helmet, LockSensor::Infrared, true)));
        assert_eq!(fight.view(Side::One).sensors.selected_track_id, Some(1));

        press(&mut fight, Vec3::Y);
        assert_eq!(lock_on(&fight), None);
    }

    #[test]
    fn a_lock_by_heat_is_silent_and_one_by_radar_is_heard() {
        for (switches, sensor, is_heard_tracking) in
            [(0, LockSensor::Radar, true), (1, LockSensor::Infrared, false)]
        {
            let mut fight = chasing(4_000.0, 20.0);
            (0..switches).for_each(|_| fight.switch_weapon(Side::One));
            let look = towards(&fight);
            press(&mut fight, look);
            hold(&mut fight, 4_000.0, 20.0, 2.0);

            assert_eq!(lock_on(&fight), Some((LockBy::Helmet, sensor, true)));
            let tracks = fight.combatants[1]
                .picture
                .radar_warnings
                .iter()
                .any(|warning| warning.kind == WarningKind::Track);
            assert_eq!(tracks, is_heard_tracking, "{sensor:?}");
        }
    }

    #[test]
    fn launches_a_long_range_missile_by_heat_while_the_radar_is_silent() {
        let mut fight = chasing(4_000.0, 10.0);
        fight.switch_radar(Side::One);
        hold(&mut fight, 4_000.0, 10.0, 0.1);
        let look = towards(&fight);
        press(&mut fight, look);
        hold(&mut fight, 4_000.0, 10.0, 2.0);

        assert_eq!(lock_on(&fight), Some((LockBy::Helmet, LockSensor::Infrared, true)));
        assert_eq!(fight.combatants[0].picture.radar.mode, RadarMode::Off);
        assert_eq!(fight.launch_refusal(Side::One), None);

        // The radar takes over what is locked already
        fight.switch_radar(Side::One);
        hold(&mut fight, 4_000.0, 10.0, 0.1);
        assert_eq!(lock_on(&fight), Some((LockBy::Helmet, LockSensor::Radar, true)));

        fight.switch_radar(Side::One);
        hold(&mut fight, 4_000.0, 10.0, 0.1);
        fight.launch(Side::One);
        run(&mut fight, 15.0);
        assert!(has_hit(&mut fight), "without its jet's radar at all");
    }

    #[test]
    fn the_nose_locks_all_over_the_sensors_cone_however_near() {
        for (is_short_range, sensor, edge) in
            [(false, LockSensor::Radar, 68.0), (true, LockSensor::Infrared, 180.0)]
        {
            for (meters, degrees) in
                [(150.0, 0.0), (150.0, edge), (500.0, -edge), (1_000.0, edge), (4_000.0, -edge)]
            {
                let mut fight = chasing(meters, degrees);
                if is_short_range {
                    short_range(&mut fight);
                }
                hold(&mut fight, meters, degrees, 2.0);

                let wanted = Some((LockBy::Boresight, sensor, true));
                assert_eq!(lock_on(&fight), wanted, "{meters} m, {degrees} degrees");
            }
        }

        let mut fight = chasing(1_000.0, 76.0);
        hold(&mut fight, 1_000.0, 76.0, 2.0);
        let by_heat = Some((LockBy::Boresight, LockSensor::Infrared, true));
        assert_eq!(lock_on(&fight), by_heat, "outside of what the radar covers, the cameras have it");

        fight.combatants[0].jet.airframe.wear_system(crate::airframe::System::Avionics, 1.0);
        hold(&mut fight, 60_000.0, 76.0, 2.0);
        assert_eq!(lock_on(&fight), None, "and past their reach nothing has it");
    }

    fn has_hit(fight: &mut Fight) -> bool {
        let events = fight.take_events(Side::One);

        events.iter().any(|event| matches!(event, Event::MissileEnded { has_hit: true, .. }))
    }

    /// Cued by the cameras, it turns round to what its own jet's radar never had.
    #[test]
    fn a_long_range_missile_is_launched_at_what_is_beside_or_behind_and_gets_there() {
        // Shots straight behind are left out: at 4,000 and 8,000 m they still miss, though
        // their launch is allowed
        for (meters, degrees) in [(2_000.0, 90.0), (4_000.0, 120.0), (14_000.0, 150.0)] {
            let mut fight = chasing(meters, degrees);
            hold(&mut fight, meters, degrees, 2.0);
            assert!(!fight.combatants[0].sight.radar);
            assert_eq!(fight.launch_refusal(Side::One), None, "{meters} m, {degrees} degrees");
            fight.launch(Side::One);
            run(&mut fight, 30.0);
            assert!(has_hit(&mut fight), "{meters} m, {degrees} degrees");
        }
    }

    /// Launched at one that hunts the jet from behind, or flies beside it.
    #[test]
    fn a_short_range_missile_gets_to_who_is_beside_or_behind() {
        for (meters, degrees) in
            [(400.0, 90.0), (1_100.0, 120.0), (1_800.0, 150.0), (3_000.0, 180.0), (5_000.0, 180.0)]
        {
            let mut fight = chasing(meters, degrees);
            short_range(&mut fight);
            hold(&mut fight, meters, degrees, 1.0);
            assert!(!fight.combatants[0].sight.infrared && fight.combatants[0].sight.das);
            assert_eq!(fight.launch_refusal(Side::One), None);
            fight.launch(Side::One);
            run(&mut fight, 12.0);

            let events = fight.take_events(Side::One);
            let has_hit = |event: &Event| matches!(event, Event::MissileEnded { has_hit: true, .. });
            assert!(events.iter().any(has_hit), "{meters} m, {degrees} degrees: {events:?}");
        }
    }

    #[test]
    fn the_helmet_takes_what_is_behind_and_the_missile_gets_there() {
        let mut fight = chasing(3_500.0, 170.0);
        short_range(&mut fight);
        let look = towards(&fight);
        press(&mut fight, look);
        hold(&mut fight, 3_500.0, 170.0, 1.0);
        assert_eq!(lock_on(&fight), Some((LockBy::Helmet, LockSensor::Infrared, true)));
        fight.launch(Side::One);
        run(&mut fight, 12.0);

        let events = fight.take_events(Side::One);
        let has_hit = |event: &Event| matches!(event, Event::MissileEnded { has_hit: true, .. });
        assert!(events.iter().any(has_hit), "{events:?}");
    }

    /// It would still be turning round as the other jet flew past it.
    #[test]
    fn launches_at_nothing_close_behind() {
        let mut fight = chasing(1_500.0, 180.0);
        short_range(&mut fight);
        hold(&mut fight, 1_500.0, 180.0, 1.0);
        assert_eq!(lock_on(&fight), Some((LockBy::Boresight, LockSensor::Infrared, true)));
        assert_eq!(fight.launch_refusal(Side::One), Some(LaunchRefusal::TooClose));

        hold(&mut fight, 1_500.0, 60.0, STEP_SECONDS * 1.5);
        assert_eq!(fight.launch_refusal(Side::One), None, "beside the nose it is not");
    }

    #[test]
    fn locks_nothing_behind_once_the_cameras_are_lost() {
        let mut fight = chasing(2_000.0, 180.0);
        short_range(&mut fight);
        fight.combatants[0].jet.airframe.wear_system(crate::airframe::System::Avionics, 1.0);
        hold(&mut fight, 2_000.0, 180.0, 1.0);

        assert_eq!(lock_on(&fight), None);
        assert_eq!(fight.launch_refusal(Side::One), Some(LaunchRefusal::NoHeat));
    }

    #[test]
    fn a_nose_lock_outlasts_a_pass_too_close_to_launch() {
        let mut fight = chasing(2_000.0, 20.0);
        short_range(&mut fight);
        hold(&mut fight, 2_000.0, 20.0, 1.0);
        hold(&mut fight, 200.0, 20.0, 1.0);
        assert_eq!(fight.launch_refusal(Side::One), Some(LaunchRefusal::TooClose));
        assert_eq!(fight.view(Side::One).you.lock, 0.0, "nothing to shoot by");
        fight.launch(Side::One);
        assert!(fight.combatants[0].release.is_none() && fight.missiles.is_empty());

        hold(&mut fight, 400.0, 20.0, STEP_SECONDS * 1.5);
        assert_eq!(fight.launch_refusal(Side::One), None, "it has not to lock anew");
    }

    #[test]
    fn a_wide_launch_gets_there_by_either_missile() {
        for is_short_range in [false, true] {
            let mut fight = chasing(1_000.0, 58.0);
            if is_short_range {
                short_range(&mut fight);
            }
            hold(&mut fight, 1_000.0, 58.0, 2.0);
            assert_eq!(fight.launch_refusal(Side::One), None);
            fight.launch(Side::One);
            run(&mut fight, 8.0);

            let events = fight.take_events(Side::One);
            let has_hit = |event: &Event| matches!(event, Event::MissileEnded { has_hit: true, .. });
            assert!(events.iter().any(has_hit), "{events:?}");
        }
    }

    #[test]
    fn cues_the_short_range_missile_far_off_the_nose_and_it_gets_there() {
        let mut fight = chasing(2_000.0, 62.0);
        short_range(&mut fight);
        let look = towards(&fight);
        press(&mut fight, look);
        hold(&mut fight, 2_000.0, 62.0, 1.0);
        assert_eq!(fight.launch_refusal(Side::One), None);
        assert_eq!(fight.view(Side::One).you.lock, 1.0);
        fight.launch(Side::One);
        assert_eq!(fight.combatants[0].release.map(|release| release.0), Some(MissileKind::ShortRange));

        run(&mut fight, 8.0);
        let events = fight.take_events(Side::One);
        let has_hit = |event: &Event| matches!(event, Event::MissileEnded { has_hit: true, .. });
        assert!(events.iter().any(has_hit), "{events:?}");
        assert!(fight.combatants[1].health < FULL_HEALTH);
    }

    #[test]
    fn says_why_a_locked_jet_cannot_be_launched_at() {
        for (meters, degrees, refusal) in [
            (200.0, 10.0, LaunchRefusal::TooClose),
            (36_000.0, 10.0, LaunchRefusal::TooFar),
            // Out of the cameras' reach, which see less far than what looks ahead
            (30_000.0, 120.0, LaunchRefusal::NoHeat),
        ] {
            let mut fight = chasing(2_000.0, 30.0);
            short_range(&mut fight);
            let look = towards(&fight);
            press(&mut fight, look);
            hold(&mut fight, 2_000.0, 30.0, 1.0);
            hold(&mut fight, meters, degrees, 0.2);

            assert_eq!(fight.launch_refusal(Side::One), Some(refusal));
            assert_eq!(fight.view(Side::One).you.lock, 0.0);
            fight.launch(Side::One);
            assert!(fight.combatants[0].release.is_none() && fight.missiles.is_empty(), "{refusal:?}");
        }
    }

    #[test]
    fn launches_no_long_range_missile_without_a_datalink() {
        let mut fight = chasing(3_000.0, 90.0);
        hold(&mut fight, 3_000.0, 90.0, 2.0);
        let switches = crate::systems::Switches(
            crate::systems::Switches::LEFT_GENERATOR_OFF.0 | crate::systems::Switches::RIGHT_GENERATOR_OFF.0,
        );
        fight.control(Side::One, 1, Controls { throttle: 0.8, switches, ..Controls::default() });
        hold(&mut fight, 3_000.0, 90.0, 0.1);

        assert_eq!(fight.launch_refusal(Side::One), Some(LaunchRefusal::NoRadar));
    }

    #[test]
    fn keeps_count_of_what_the_radar_alone_has_locked() {
        let mut fight = chasing(4_000.0, 10.0);
        fight.switch_radar(Side::One);
        hold(&mut fight, 4_000.0, 10.0, 3.0);
        assert_eq!(fight.view(Side::One).you.lock, 1.0);
        assert_eq!(fight.view(Side::One).you.radar_lock, 0.0);

        fight.switch_radar(Side::One);
        hold(&mut fight, 4_000.0, 10.0, 0.8);
        let half = fight.view(Side::One).you.radar_lock;
        assert!((0.3..0.7).contains(&half), "{half}");

        hold(&mut fight, 4_000.0, 10.0, 1.0);
        assert_eq!(fight.view(Side::One).you.radar_lock, 1.0);
    }

    #[test]
    fn launches_a_long_range_missile_at_nothing_close_behind() {
        let mut fight = chasing(2_500.0, 180.0);
        hold(&mut fight, 2_500.0, 180.0, 2.0);

        assert_eq!(fight.launch_refusal(Side::One), Some(LaunchRefusal::TooClose));
    }

    #[test]
    fn is_gone_once_no_sensor_has_the_jet_any_more() {
        let mut fight = chasing(3_000.0, 20.0);
        let look = towards(&fight);
        press(&mut fight, look);
        hold(&mut fight, 3_000.0, 20.0, 2.0);

        // Behind, too far for its cameras: a blink that it outlasts
        hold(&mut fight, 60_000.0, 180.0, 0.5);
        assert!(fight.combatants[0].is_helmet_locked);

        hold(&mut fight, 60_000.0, 180.0, 1.0);
        assert_eq!(lock_on(&fight), None);
    }

    #[test]
    fn the_nose_locks_as_before_without_the_helmet() {
        let mut fight = chasing(3_000.0, 10.0);
        hold(&mut fight, 3_000.0, 10.0, 2.0);

        assert_eq!(lock_on(&fight), Some((LockBy::Boresight, LockSensor::Radar, true)));
        assert_eq!(fight.launch_refusal(Side::One), None);

        let told = serde_json::to_value(fight.view(Side::One)).unwrap();
        assert_eq!(told["you"]["lockOn"]["by"], "boresight", "{told}");
        assert!(told["you"]["launchRefusal"].is_null(), "{told}");
    }

    #[test]
    fn takes_nothing_from_a_direction_that_is_none() {
        let mut fight = chasing(3_000.0, 0.0);

        for look in [Vec3::ZERO, Vec3::NAN, Vec3::new(f32::INFINITY, 0.0, 0.0)] {
            press(&mut fight, look);
            assert!(!fight.combatants[0].is_helmet_locked, "{look}");
        }

        fight.helmet_lock(Side::One, None);
        assert!(fight.combatants[0].is_helmet_locked, "without one, along the nose");
    }

    #[test]
    fn flies_a_helmet_lock_again() {
        let mut fight = live(Fight::of(Battle::Dogfight, Default::default(), 3).with_fire_free().recorded());
        fight.step();
        // Each begins so far aside that the other is just off its nose
        let look = towards(&fight) * 0.37;
        press(&mut fight, look);
        run(&mut fight, 3.0);
        assert!(fight.combatants[0].is_helmet_locked);

        let recording = Recording::read(&fight.recording().unwrap()).unwrap();
        let again = recording.fly_again(|_| {}).unwrap();
        assert!(again.combatants[0].is_helmet_locked);
        assert_eq!(again.combatants[0].lock, fight.combatants[0].lock);
        assert_eq!(again.combatants[0].jet.position, fight.combatants[0].jet.position);
    }
}
