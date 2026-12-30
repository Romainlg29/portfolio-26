//! A fight among up to eight jets, each for itself or in teams. Whoever is lost stays out
//! of it, and the last team with a jet in the air wins. When the time is up first, it goes to
//! the team with the most jets left, and among those to the one that has taken the least.
use super::*;
use std::cmp::Ordering;

const GROUP_SECONDS: f32 = 600.0;
/// Between two of a team when it begins. They pass those of the other one at half of it.
const ABREAST_METERS: f32 = 1_600.0;
/// How much higher each of more than two teams begins than the one beside it.
const STEP_METERS: f32 = 300.0;

/// Who comes into a fight among many.
#[derive(Clone, Debug)]
pub struct Entrant {
    pub loadout: Loadout,
    /// Any number that those of one team share
    pub team: usize,
}

/// How one jet has done.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Standing {
    pub side: Side,
    /// The first jet of its team
    pub team: Side,
    /// How many of the others it brought down
    pub kills: u32,
    pub damage_taken: f32,
    /// How it was lost, or none for one that still flies
    pub fallen: Option<Ending>,
}

/// Where the next one of a team has its place beside the first, in turn on either side.
fn abreast(place: usize) -> f32 {
    let steps = place.div_ceil(2) as f32;

    if place.is_multiple_of(2) { steps } else { -steps }
}

impl Combatant {
    /// Goes for another one, with nothing kept of the lock on the last.
    pub(super) fn aim_at(&mut self, target: Side) {
        if target == self.target {
            return;
        }

        self.target = target;
        self.sight = self.sights[target as usize];
        self.lock = 0.0;
        self.lock_by = LockSensor::of(self.weapon);
        self.is_helmet_locked = false;
        self.picture.target_id = Some(target as u32);
        self.picture.selected_track_id = None;
    }

    fn damage_taken(&self) -> f32 {
        if self.fallen.is_some() { FULL_HEALTH } else { FULL_HEALTH - self.health }
    }
}

/// How the team that `side` leads does.
struct TeamStanding {
    team: Side,
    flying: usize,
    damage_taken: f32,
}

impl TeamStanding {
    /// The better one is the greater.
    fn rank(&self, other: &Self) -> Ordering {
        self.flying.cmp(&other.flying).then(other.damage_taken.total_cmp(&self.damage_taken))
    }
}

/// How much higher a team begins than the middle one. Two meet level, as in a duel, and more
/// would all meet at the same spot.
fn height(team: usize, count: usize) -> f32 {
    if count > 2 { (team as f32 - (count - 1) as f32 / 2.0) * STEP_METERS } else { 0.0 }
}

impl Fight {
    /// Teams of any size. None for fewer than two teams, or more jets than there is room for.
    pub fn among(battle: Battle, entrants: Vec<Entrant>, seed: u64) -> Option<Self> {
        let teams: Vec<usize> = entrants.iter().map(|entrant| entrant.team).collect();
        let leads: Vec<Side> = teams
            .iter()
            .filter_map(|team| Side::ALL.get(teams.iter().position(|other| other == team)?).copied())
            .collect();

        if entrants.len() > MOST_JETS || leads.iter().all(|lead| *lead == Side::One) {
            return None;
        }

        let terms = battle.terms();
        let mut order = leads.clone();
        order.sort_by_key(|lead| *lead as usize);
        order.dedup();

        let combatants = entrants
            .into_iter()
            .zip(Side::ALL)
            .zip(&leads)
            .map(|((entrant, side), lead)| {
                let team = order.iter().position(|other| other == lead).unwrap_or_default();
                let place = leads[..side as usize].iter().filter(|other| *other == lead).count();
                let mut combatant = Combatant::new(Side::One, entrant.loadout, terms);
                // All round the middle, and every nose towards it
                let turn = Quat::from_rotation_y(team as f32 / order.len() as f32 * std::f32::consts::TAU);
                combatant.jet.position.x += abreast(place) * ABREAST_METERS;
                combatant.jet.position.y += height(team, order.len());
                combatant.jet.position = turn * combatant.jet.position;
                combatant.jet.velocity = turn * combatant.jet.velocity;
                combatant.jet.attitude = turn;
                combatant.team = *lead;

                combatant
            })
            .collect();

        let mut fight = Self::of(battle, Default::default(), seed);
        fight.combatants = combatants;
        fight.is_group = true;

        for side in fight.sides() {
            // Whoever is across from it, or all would go for the same one
            let count = fight.combatants.len();
            let across = Side::ALL[(side as usize + count / 2) % count];
            let is_enemy = fight.enemies(side).any(|enemy| enemy == across);

            if let Some(enemy) = is_enemy.then_some(across).or_else(|| fight.enemies(side).next()) {
                fight.combatants[side as usize].target = enemy;
            }
        }

        Some(fight)
    }

    pub fn is_group(&self) -> bool {
        self.is_group
    }

    /// Whether so many are at it that one is shot at from more than one way: three sides
    /// or more, or teams of four.
    pub fn is_melee(&self) -> bool {
        let of_team = |lead: Side| self.sides().filter(|side| self.team_of(*side) == lead).count();
        let teams: Vec<Side> = self.sides().filter(|side| self.team_of(*side) == *side).collect();

        self.is_group && (teams.len() >= 3 || teams.into_iter().map(of_team).any(|jets| jets >= 4))
    }

    pub fn sides(&self) -> impl Iterator<Item = Side> + use<> {
        Side::ALL.into_iter().take(self.combatants.len())
    }

    /// Those that are not lost, as they are now.
    pub(crate) fn flying(&self) -> impl Iterator<Item = Side> + Clone + use<> {
        let is_flying: [bool; MOST_JETS] = std::array::from_fn(|index| {
            self.combatants.get(index).is_some_and(|combatant| combatant.fallen.is_none())
        });

        Side::ALL.into_iter().filter(move |side| is_flying[*side as usize])
    }

    /// Those of other teams that are not lost.
    pub(super) fn enemies(&self, side: Side) -> impl Iterator<Item = Side> + Clone + use<> {
        let is_friend: [bool; MOST_JETS] = std::array::from_fn(|index| {
            index < self.combatants.len() && self.is_friend(side, Side::ALL[index])
        });

        self.flying().filter(move |other| !is_friend[*other as usize])
    }

    /// Whether both are of one team, as each is with itself.
    pub fn is_friend(&self, one: Side, two: Side) -> bool {
        self.team_of(one) == self.team_of(two)
    }

    /// The first jet of its team, by which an outcome names who has won.
    pub fn team_of(&self, side: Side) -> Side {
        self.combatants[side as usize].team
    }

    /// Whether it is lost, while the others go on.
    pub fn has_fallen(&self, side: Side) -> bool {
        self.combatants[side as usize].fallen.is_some()
    }

    /// Whether what its pilot presses does anything.
    pub(super) fn may_act(&self, side: Side) -> bool {
        self.is_live() && !self.has_fallen(side)
    }

    pub(super) fn fight_seconds(&self) -> f32 {
        if self.is_group { GROUP_SECONDS } else { self.battle.terms().fight_seconds }
    }

    /// Goes for the jet with that number. It has to be one of another team that there is a
    /// track of, or nothing happens.
    pub fn select(&mut self, side: Side, target: u32) {
        self.note(side, Input::Select { target });
        let is_known = |track: &crate::picture::Track| track.id == target;

        if self.may_act(side)
            && self.combatants[side as usize].picture.tracks.iter().any(is_known)
            && let Some(target) = Side::ALL.get(target as usize)
        {
            self.combatants[side as usize].aim_at(*target);
        }
    }

    /// Finds another target for one whose own is lost for good: the nearest that there is a
    /// track of, and one that is only known by its direction after those.
    pub(super) fn mind_target(&mut self, side: Side) {
        let you = &self.combatants[side as usize];

        if you.picture.target_id.is_some() {
            return;
        }

        let nearest = you.picture.tracks.iter().min_by(|one, two| {
            let [one, two] = [one, two].map(|track| track.range_meters.unwrap_or(f32::INFINITY));

            one.total_cmp(&two)
        });

        if let Some(target) = nearest.and_then(|track| Side::ALL.get(track.id as usize)) {
            self.combatants[side as usize].aim_at(*target);
        }
    }

    pub(super) fn give_up(&mut self, side: Side) {
        if self.outcome().is_some() || self.has_fallen(side) {
            return;
        }

        self.lose(side, Ending::Forfeited);

        if let Some(outcome) = self.last_one_flying(Ending::Forfeited) {
            self.phase = Phase::Over(outcome);
        }
    }

    fn lose(&mut self, side: Side, ending: Ending) {
        let combatant = &mut self.combatants[side as usize];
        combatant.fallen = Some(ending);
        combatant.release = None;
        combatant.controls = Controls::default();
        combatant.lock = 0.0;
        combatant.is_helmet_locked = false;
        combatant.sight = Sight::default();
        combatant.sights = Default::default();
        combatant.picture = Picture::default();
        let by = combatant.hit_by;

        self.tell_all(Event::Downed { side, ending, by });
    }

    /// Those that fly into each other are both lost, also two of one team.
    fn has_collided(&self, side: Side) -> bool {
        let place = self.combatants[side as usize].jet.position;

        self.flying().any(|other| {
            other != side && self.combatants[other as usize].jet.position.distance(place) < COLLISION_METERS
        })
    }

    pub(super) fn decide_group(&mut self) -> Option<Outcome> {
        let lost: Vec<(Side, Ending)> = self
            .flying()
            .filter_map(|side| {
                let collided = self.has_collided(side).then_some(Ending::Collided);

                Some((side, collided.or_else(|| self.fall_of(side))?))
            })
            .collect();

        for (side, ending) in &lost {
            self.lose(*side, *ending);
        }

        if let Some((_, ending)) = lost.first()
            && let Some(outcome) = self.last_one_flying(*ending)
        {
            return Some(outcome);
        }

        let is_time_up = matches!(self.phase, Phase::Live { seconds_left: 0.0 });

        is_time_up.then(|| Outcome { winner: self.best_team(), ending: Ending::TimeUp })
    }

    /// The end, if no more than one team still flies.
    fn last_one_flying(&self, ending: Ending) -> Option<Outcome> {
        let mut teams = self.flying().map(|side| self.team_of(side));
        let winner = teams.next();

        teams.all(|team| Some(team) == winner).then_some(Outcome { winner, ending })
    }

    /// Nobody, if two are as well off.
    fn best_team(&self) -> Option<Side> {
        let mut teams: Vec<TeamStanding> = self
            .sides()
            .filter(|side| self.team_of(*side) == *side)
            .map(|team| {
                let members = || self.combatants.iter().filter(|combatant| combatant.team == team);

                TeamStanding {
                    team,
                    flying: members().filter(|combatant| combatant.fallen.is_none()).count(),
                    damage_taken: members().map(Combatant::damage_taken).sum(),
                }
            })
            .collect();
        teams.sort_by(|one, two| two.rank(one));

        match &teams[..] {
            [first, second, ..] if first.rank(second) == Ordering::Equal => None,
            [first, ..] => Some(first.team),
            [] => None,
        }
    }

    /// Who hit that jet last, if anybody has.
    pub fn hit_by(&self, side: Side) -> Option<Side> {
        self.combatants[side as usize].hit_by
    }

    /// How each of them has done so far.
    pub fn standings(&self) -> Vec<Standing> {
        self.sides()
            .map(|side| {
                let Combatant { team, fallen, .. } = self.combatants[side as usize];
                let is_kill = |lost: &&Combatant| {
                    lost.fallen.is_some() && lost.hit_by == Some(side) && lost.team != team
                };

                Standing {
                    side,
                    team,
                    kills: self.combatants.iter().filter(is_kill).count() as u32,
                    damage_taken: self.combatants[side as usize].damage_taken(),
                    fallen,
                }
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bot::{Bot, Skill};
    use crate::picture::WarningKind;
    use crate::recording::Recording;

    fn among(teams: &[usize]) -> Fight {
        let entrants = teams.iter().map(|team| Entrant { loadout: Loadout::default(), team: *team });

        Fight::among(Battle::Dogfight, entrants.collect(), 3).unwrap()
    }

    #[test]
    fn a_melee_is_three_sides_or_teams_of_four() {
        assert!(!among(&[0, 1]).is_melee());
        assert!(!among(&[0, 0, 1, 1]).is_melee());
        assert!(!among(&[0, 0, 0, 1, 1, 1]).is_melee());
        assert!(among(&[0, 1, 2]).is_melee());
        assert!(among(&[0, 0, 0, 0, 1, 1, 1, 1]).is_melee());
    }

    fn begin(mut fight: Fight) -> Fight {
        fight.sides().for_each(|side| fight.be_ready(side));

        while !fight.is_live() {
            fight.step();
        }

        fight
    }

    fn live(teams: &[usize]) -> Fight {
        begin(among(teams).with_fire_free())
    }

    fn run(fight: &mut Fight, seconds: f32) {
        (0..(seconds * STEPS_PER_SECOND as f32) as u32).for_each(|_| fight.step());
    }

    /// Has the others fly the same way as side one, so far ahead and so far to the right.
    fn put_ahead(fight: &mut Fight, places: &[(usize, f32, f32)]) {
        let own = fight.combatants[0].jet;

        for (index, ahead, right) in places {
            let place = own.position + own.nose() * *ahead + own.attitude * Vec3::X * *right;
            fight.combatants[*index].jet = Jet { position: place, ..own };
        }
    }

    fn ids(fight: &Fight, side: Side) -> Vec<u32> {
        fight.view(side).sensors.tracks.iter().map(|track| track.id).collect()
    }

    fn play(teams: &[usize], seed: u64) -> Fight {
        let entrants = teams.iter().map(|team| Entrant { loadout: Loadout::default(), team: *team });
        let fight = Fight::among(Battle::Dogfight, entrants.collect(), seed).unwrap();
        let mut fight = fight.in_wind().recorded();
        let mut bots: Vec<Bot> =
            fight.sides().map(|side| Bot::new(side, Skill::Ace, seed * 8 + side as u64)).collect();

        while fight.outcome().is_none() {
            bots.iter_mut().for_each(|bot| bot.act(&mut fight));
            fight.step();
        }

        fight
    }

    #[test]
    fn needs_two_teams_and_no_more_jets_than_there_is_room_for() {
        let is_fight = |teams: &[usize]| {
            let entrants = teams.iter().map(|team| Entrant { loadout: Loadout::default(), team: *team });

            Fight::among(Battle::Bvr, entrants.collect(), 1).is_some()
        };

        assert!(is_fight(&[7, 9]) && is_fight(&[0, 1, 2, 3, 4, 5, 6, 7]) && is_fight(&[0, 0, 0, 1]));
        assert!(
            !is_fight(&[])
                && !is_fight(&[1])
                && !is_fight(&[4, 4])
                && !is_fight(&[0, 1, 2, 3, 4, 5, 6, 7, 8])
        );
    }

    #[test]
    fn nobody_begins_near_another_or_with_an_edge() {
        for teams in [
            &[0, 1, 2, 3, 4, 5, 6, 7][..],
            &[0, 0, 0, 0, 1, 1, 1, 1],
            &[0, 1, 0, 1, 0, 1],
            &[0, 0, 1],
            &[0, 0, 0, 1, 1],
            &[0, 0, 1, 1, 2, 2, 3, 3],
        ] {
            let mut fight = begin(among(teams));
            let mut nearest = f32::INFINITY;

            // Straight on, until all have passed the middle
            for _ in 0..STEPS_PER_SECOND * 30 {
                fight.step();
                for one in fight.flying() {
                    for two in fight.flying().filter(|two| *two != one) {
                        let [one, two] = [one, two].map(|side| fight.combatants[side as usize].jet.position);
                        nearest = nearest.min(one.distance(two));
                    }
                }
            }

            assert!(nearest > 200.0 && fight.is_live(), "{teams:?}: {nearest}");
        }
    }

    #[test]
    fn goes_on_until_one_team_is_left() {
        let mut fight = live(&[0, 1, 2]);
        fight.combatants[1].health = 0.0;
        fight.combatants[1].hit_by = Some(Side::Three);
        fight.step();
        assert!(fight.is_live() && fight.has_fallen(Side::Two));
        let downed = Event::Downed { side: Side::Two, ending: Ending::ShotDown, by: Some(Side::Three) };
        assert!(fight.take_events(Side::One).contains(&downed));

        let place = fight.combatants[1].jet.position;
        run(&mut fight, 1.0);
        assert_eq!(fight.combatants[1].jet.position, place);
        assert_eq!(fight.view(Side::Two).fallen, Some(Ending::ShotDown));
        assert_eq!(fight.view(Side::Two).others.len(), 2, "whoever is lost watches the others");

        fight.combatants[0].health = 0.0;
        fight.step();
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::Three), ending: Ending::ShotDown }));
        assert_eq!(fight.standings()[2].kills, 1);
    }

    #[test]
    fn a_team_wins_by_the_name_of_its_first_jet() {
        let mut fight = live(&[5, 2, 5, 2]);
        assert!(fight.is_friend(Side::One, Side::Three) && !fight.is_friend(Side::One, Side::Two));
        fight.forfeit(Side::Two);
        fight.forfeit(Side::One);
        assert!(fight.is_live());
        fight.forfeit(Side::Four);
        assert_eq!(fight.outcome(), Some(Outcome { winner: Some(Side::One), ending: Ending::Forfeited }));
    }

    #[test]
    fn the_time_goes_to_the_most_jets_then_to_the_least_damage() {
        let end = |healths: [f32; 4], teams: &[usize]| {
            let mut fight = live(teams);
            for (combatant, health) in fight.combatants.iter_mut().zip(healths) {
                combatant.health = health;
            }
            fight.phase = Phase::Live { seconds_left: STEP_SECONDS };
            fight.step();
            fight.outcome().unwrap().winner
        };

        let pairs = [0, 0, 1, 1];
        assert_eq!(end([10.0, 10.0, 100.0, 0.0], &pairs), Some(Side::One), "two are more than one");
        assert_eq!(end([50.0, 100.0, 90.0, 90.0], &pairs), Some(Side::Three));
        assert_eq!(end([80.0, 100.0, 90.0, 90.0], &pairs), None);
        assert_eq!(end([80.0, 20.0, 90.0, 30.0], &[0, 1, 2, 3]), Some(Side::Three));
        assert_eq!(live(&pairs).fight_seconds(), 600.0);
    }

    #[test]
    fn a_pilot_goes_for_whom_they_select() {
        let mut fight = live(&[0, 1, 2, 0]);
        put_ahead(&mut fight, &[(1, 3_000.0, 0.0), (2, 4_000.0, 300.0), (3, 2_000.0, -300.0)]);
        run(&mut fight, 1.0);
        assert_eq!(ids(&fight, Side::One), [1, 2], "those of the own team are no targets");

        let first = fight.view(Side::One).sensors.target_id.unwrap();
        let second = 3 - first;
        assert!(fight.combatants[0].lock > 0.0);
        fight.select(Side::One, 3);
        fight.select(Side::One, 0);
        fight.select(Side::One, 70);
        assert_eq!(fight.view(Side::One).sensors.target_id, Some(first));

        fight.select(Side::One, second);
        assert_eq!(fight.combatants[0].lock, 0.0);
        fight.step();
        let view = fight.view(Side::One);
        assert_eq!(view.sensors.target_id, Some(second));
        let others: Vec<_> = view.others.iter().map(|other| (other.id, other.is_friend)).collect();
        assert_eq!(others, [(first, false), (3, true)]);

        run(&mut fight, 2.0);
        assert_eq!(fight.view(Side::One).sensors.target_id, Some(second), "nothing else is chosen");
        fight.combatants[second as usize].health = 0.0;
        run(&mut fight, 0.1);
        assert_eq!(fight.view(Side::One).sensors.target_id, Some(first), "until it is lost");
    }

    #[test]
    fn the_helmet_goes_over_to_another_one_that_is_looked_at() {
        let mut fight = live(&[0, 1, 2]);
        let places = [(1, 4_000.0, -1_500.0), (2, 4_000.0, 1_500.0)];
        put_ahead(&mut fight, &places);
        run(&mut fight, 0.1);
        let press = |fight: &mut Fight, at: usize| {
            put_ahead(fight, &places);
            let way = fight.combatants[at].jet.position - fight.combatants[0].jet.position;
            fight.helmet_lock(Side::One, Some(way.to_array()));

            (fight.combatants[0].target as usize, fight.combatants[0].is_helmet_locked)
        };

        assert_eq!(press(&mut fight, 1), (1, true));
        fight.combatants[0].lock = 1.0;
        assert_eq!(press(&mut fight, 2), (2, true));
        assert_eq!(fight.combatants[0].lock, 0.0, "the other has a lock of its own to build");
        assert_eq!(press(&mut fight, 2), (2, false), "the same press drops it");
    }

    #[test]
    fn a_missile_stays_with_the_one_it_was_launched_at() {
        let mut fight = live(&[0, 1, 2]);
        fight.switch_weapon(Side::One);
        put_ahead(&mut fight, &[(1, 2_000.0, 0.0), (2, 2_000.0, 500.0)]);
        run(&mut fight, 0.1);
        fight.select(Side::One, 1);
        run(&mut fight, 1.0);
        fight.launch(Side::One);
        run(&mut fight, 0.5);
        assert_eq!(fight.missiles.len(), 1);

        fight.select(Side::One, 2);
        fight.step();
        let view = fight.view(Side::One);
        assert_eq!((view.sensors.target_id, view.missiles[0].target), (Some(2), Some(1)));
        run(&mut fight, 8.0);
        assert!(fight.combatants[1].damage_taken() > 0.0);
        assert_eq!(fight.combatants[2].damage_taken(), 0.0);
        assert_eq!(fight.combatants[1].hit_by, Some(Side::One));
    }

    #[test]
    fn only_the_one_a_radar_follows_hears_a_lock() {
        let mut fight = live(&[0, 1, 2]);
        put_ahead(&mut fight, &[(1, 4_000.0, 0.0), (2, 4_000.0, 400.0)]);
        run(&mut fight, 0.1);
        fight.select(Side::One, 1);
        run(&mut fight, 1.0);
        let hears_lock = |side| {
            let warnings = fight.view(side).sensors.radar_warnings;

            warnings.iter().any(|warning| warning.kind == WarningKind::Track)
        };

        assert!(hears_lock(Side::Two) && !hears_lock(Side::Three));
    }

    #[test]
    fn a_gun_run_goes_by_those_of_the_own_team() {
        let after = |teams: &[usize]| {
            let mut fight = live(teams);
            run(&mut fight, 2.0);
            put_ahead(&mut fight, &[(1, 400.0, 0.0)]);
            fight.control(Side::One, 1, Controls { is_firing: true, throttle: 0.8, ..Controls::default() });
            run(&mut fight, 1.5);
            fight.combatants[1].damage_taken()
        };

        assert!(after(&[0, 1, 2]) > 0.0);
        assert_eq!(after(&[0, 0, 2]), 0.0);
    }

    #[test]
    fn each_begins_with_its_own_target_across_the_middle() {
        for teams in [&[0, 1, 2, 3, 4, 5, 6, 7][..], &[0, 0, 0, 0, 1, 1, 1, 1]] {
            let fight = among(teams);
            let targets: std::collections::HashSet<usize> =
                fight.sides().map(|side| fight.combatants[side as usize].target as usize).collect();

            assert_eq!(targets.len(), teams.len(), "{teams:?}");
        }
    }

    #[test]
    fn fire_is_free_after_a_while_though_nobody_passes() {
        let mut fight = begin(among(&[0, 1, 2]));

        for (place, combatant) in fight.combatants.iter_mut().enumerate() {
            combatant.jet.position.x = place as f32 * 20_000.0;
        }
        (0..19 * STEPS_PER_SECOND).for_each(|_| fight.step());
        assert!(fight.is_fire_held());
        (0..2 * STEPS_PER_SECOND).for_each(|_| fight.step());
        assert!(!fight.is_fire_held());
    }

    #[test]
    fn bots_finish_it_and_it_flies_again_to_the_last_bit() {
        for teams in [&[0, 1, 2, 3, 4, 5, 6, 7][..], &[0, 0, 0, 1, 1, 1]] {
            let fight = play(teams, 5);
            let bytes = fight.recording().unwrap();
            let recording = Recording::read(&bytes).unwrap();
            let again = recording.fly_again(|_| {}).unwrap();

            assert_eq!((again.outcome(), again.steps()), (fight.outcome(), fight.steps()));
            assert_eq!(again.standings(), fight.standings());
            assert!(fight.standings().iter().any(|standing| standing.kills > 0), "{:?}", fight.standings());

            let last = recording.frames() - 1;

            // Who is lost is told of as lost, and each turned as it says itself
            for (side, standing) in fight.sides().zip(fight.standings()) {
                let you = recording.view(last, side).unwrap();
                assert_eq!(you.fallen, standing.fallen, "{teams:?}, {side:?}");
                let turn = recording.turns_at(last)[side as usize];
                assert_eq!((turn.rates, turn.load_factor), (you.you.rates, you.you.load_factor));
            }
            let shown = recording.view(0, Side::Two).unwrap();
            assert_eq!(shown.others.len(), teams.len() - 1);
            assert_eq!(
                shown.others.iter().filter(|other| other.is_friend).count(),
                teams.iter().filter(|team| **team == teams[1]).count() - 1
            );
            assert!(Recording::read(&bytes[..bytes.len() - 9]).is_none());
        }
    }
}
