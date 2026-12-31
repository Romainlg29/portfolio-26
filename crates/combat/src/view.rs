//! What one pilot is told of the fight, some twenty times a second. The other jet is
//! only in it while something aboard sees it.
use crate::airframe::{Airframe, PARTS, SYSTEMS};
use crate::fight::{Combatant, Ending, Fight, LaunchRefusal, LockOn, Phase, Side};
use crate::jet::{Jet, Surfaces};
use crate::loadout::{Hardpoint, Load, MissileKind};
use crate::overspeed::{Exposed, Rush};
use crate::picture::{Picture, Track};
use crate::sensors::{Sight, tuning};
use crate::sky::Sky;
use crate::systems::Systems;
use glam::{Quat, Vec3};
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::collections::BTreeMap;

/// Nearer than this a pilot sees where a missile is, and not only whence it comes.
const MISSILE_SEEN_METERS: f32 = 8_000.0;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    /// Counts the steps of the fight, sixty a second
    pub step: u32,
    pub phase: PhaseName,
    /// Until the phase is over, or, while it waits, since it began
    #[serde(serialize_with = "rounded")]
    pub seconds: f32,
    /// Nobody may fire until the jets have passed each other
    pub is_fire_held: bool,
    /// The same for both, and all along
    pub sky: Sky,
    /// What `Winds::new` works the wind out from, with the sky and the step. None where the
    /// air stands still
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wind_seed: Option<u32>,
    pub you: OwnJet,
    /// The jet that its pilot goes for, while a sensor also knows how far off it is
    pub foe: Option<SeenJet>,
    /// Among many: all other jets that a sensor has so, and those of the own team
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub others: Vec<OtherJet>,
    /// Among many: how the own jet was lost, while the others go on
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fallen: Option<Ending>,
    pub missiles: Vec<SeenMissile>,
    pub sensors: Picture,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PhaseName {
    Waiting,
    Countdown,
    Live,
    Over,
}

/// Where a jet is, and how it moves.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Motion {
    #[serde(serialize_with = "rounded_vector")]
    pub position: Vec3,
    /// Metres a second
    #[serde(serialize_with = "rounded_vector")]
    pub velocity: Vec3,
    /// x, y, z, w
    #[serde(serialize_with = "rounded_attitude")]
    pub attitude: Quat,
    /// What its engines have reached, to 1.1
    #[serde(serialize_with = "rounded")]
    pub throttle: f32,
    /// Where its elevons, its split rudders and its airbrake are
    #[serde(serialize_with = "rounded_surfaces")]
    pub surfaces: Surfaces,
}

impl From<&Jet> for Motion {
    fn from(jet: &Jet) -> Self {
        Self {
            position: jet.position,
            velocity: jet.velocity,
            attitude: jet.attitude,
            throttle: jet.throttle,
            surfaces: jet.surfaces,
        }
    }
}

impl Motion {
    pub(crate) fn rush(&self) -> Rush {
        Rush::new(self.velocity.length(), self.position.y)
    }

    pub(crate) fn overspeeds(&self, systems: &Systems) -> Vec<Exposed> {
        self.rush().too_fast_for(systems)
    }
}

/// What a jet suffers from besides the parts of its airframe.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Damage {
    /// How whole each is, from 1 to 0, in the order of `System::ALL`
    #[serde(serialize_with = "rounded_shares")]
    pub systems: [f32; SYSTEMS],
    /// How hard it burns, from 0 to 1: the left engine, the right one, the body's tank
    #[serde(serialize_with = "rounded_shares")]
    pub fires: [f32; 3],
    /// How fast fuel runs out, from 0 to 1: the left wing's tank, the right one's, the body's
    #[serde(serialize_with = "rounded_shares")]
    pub leaks: [f32; 3],
    /// What is left of each engine's oil, from 1 to 0
    #[serde(serialize_with = "rounded_shares", skip_serializing_if = "has_all_oil")]
    pub oil: [f32; 2],
}

fn has_all_oil(oil: &[f32; 2]) -> bool {
    *oil == [1.0; 2]
}

impl Damage {
    /// None for a jet that is whole inside, which goes without saying.
    fn of(combatant: &Combatant) -> Option<Self> {
        let airframe = &combatant.jet.airframe;
        let leaks = combatant.tanks.leaks(&combatant.jet);

        let oil = combatant.innards.oil;

        Self { systems: airframe.1, fires: combatant.tanks.fires, leaks, oil }.unless_whole()
    }

    pub(crate) fn unless_whole(self) -> Option<Self> {
        let is_whole =
            self.systems == Airframe::default().1 && self.fires == [0.0; 3] && self.oil == [1.0; 2];

        (!is_whole).then_some(self)
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnJet {
    #[serde(flatten)]
    pub motion: Motion,
    /// Nose up, right wing down and nose right, radians a second
    #[serde(serialize_with = "rounded_vector")]
    pub rates: Vec3,
    #[serde(serialize_with = "rounded")]
    pub load_factor: f32,
    #[serde(serialize_with = "rounded")]
    pub angle_of_attack_radians: f32,
    #[serde(serialize_with = "rounded")]
    pub fuel_kilograms: f32,
    /// What is left of the pilot, from 1, rested, to 0, spent by pulling hard. Below that
    /// they have fainted
    #[serde(serialize_with = "rounded")]
    pub stamina: f32,
    /// The number of the last controls that went into it
    pub acknowledged: u32,
    #[serde(serialize_with = "rounded")]
    pub health: f32,
    /// How whole each part is, from 1 to 0, in the order of `Part::ALL`
    #[serde(serialize_with = "rounded_shares")]
    pub airframe: [f32; PARTS],
    #[serde(skip_serializing_if = "Option::is_none")]
    pub damage: Option<Damage>,
    /// How its systems do, once its pilot has touched a switch that moves them
    #[serde(skip_serializing_if = "Option::is_none")]
    pub systems: Option<Systems>,
    /// What of it goes too fast, or all but: first a warning, and then it wears
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub overspeeds: Vec<Exposed>,
    pub rounds: u32,
    /// Flares
    pub decoys: u32,
    pub chaff: u32,
    pub stores: BTreeMap<Hardpoint, Load>,
    pub weapon: MissileKind,
    /// Its bay stands open, to launch from it
    pub is_bay_open: bool,
    /// How far the lock has come, from 0 to 1. At 1 the missile can be launched: with
    /// a helmet lock it stays 0 while the missile cannot get there
    #[serde(serialize_with = "rounded")]
    pub lock: f32,
    /// How far the radar alone has built it, for bots. No page is told
    #[serde(skip)]
    pub radar_lock: f32,
    /// What is locked or being locked, and by what
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lock_on: Option<LockOn>,
    /// Why the chosen missile cannot be launched now
    #[serde(skip_serializing_if = "Option::is_none")]
    pub launch_refusal: Option<LaunchRefusal>,
    /// The radius of the helmet's circle on the visor, and 0 where there is none
    #[serde(serialize_with = "rounded")]
    pub helmet_radians: f32,
    pub is_firing: bool,
    /// The other radar follows it, or a missile's own does
    pub is_tracked: bool,
    /// How long it has been outside of the arena
    #[serde(serialize_with = "rounded")]
    pub seconds_outside: f32,
    /// How long the crew of the airfield that it stands on still needs, and 0 once all is
    /// filled, armed and mended
    #[serde(serialize_with = "rounded_if_any", skip_serializing_if = "Option::is_none")]
    pub service_seconds: Option<f32>,
}

/// What others see of a jet's systems: a nozzle with no fire in it, and wheels.
#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeenSystems {
    /// How fast each turns, from 0 to 1
    #[serde(serialize_with = "rounded_shares")]
    pub engines: [f32; 2],
    #[serde(serialize_with = "rounded")]
    pub gear: f32,
    /// A bit for each leg that is gone, then one for each tyre that has burst
    #[serde(skip_serializing_if = "is_none_broken")]
    pub broken: u8,
}

fn is_none_broken(broken: &u8) -> bool {
    *broken == 0
}

impl SeenSystems {
    /// None where there is nothing to see.
    pub(crate) fn of(systems: &Systems) -> Option<Self> {
        let Systems { engines, gear, .. } = *systems;

        let broken = systems.broken();

        (engines != [1.0; 2] || gear > 0.0 || broken > 0).then_some(Self { engines, gear, broken })
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeenJet {
    #[serde(flatten)]
    pub motion: Motion,
    #[serde(serialize_with = "rounded")]
    pub health: f32,
    /// How whole each part is, from 1 to 0, in the order of `Part::ALL`
    #[serde(serialize_with = "rounded_shares")]
    pub airframe: [f32; PARTS],
    #[serde(skip_serializing_if = "Option::is_none")]
    pub damage: Option<Damage>,
    #[serde(rename = "systems", skip_serializing_if = "Option::is_none")]
    pub seen_systems: Option<SeenSystems>,
    pub is_firing: bool,
    /// Its bay stands open, to launch from it
    pub is_bay_open: bool,
    /// What hangs under its wings, for all to see
    pub wing_stores: BTreeMap<Hardpoint, Load>,
    pub seen_by: Sight,
}

/// Beside the one that the pilot goes for.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OtherJet {
    /// The number of its side, as its track has it
    pub id: u32,
    pub is_friend: bool,
    #[serde(flatten)]
    pub jet: SeenJet,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeenMissile {
    pub id: u32,
    pub kind: MissileKind,
    pub is_yours: bool,
    /// Of the own team, and not one's own
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub is_friend: bool,
    /// Whether it still has its target. Of the other's one only sees that it comes
    pub is_guided: Option<bool>,
    /// The number of the jet it was launched at. Only told of one's own
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<u32>,
    /// Its motor runs, and leaves smoke
    pub is_burning: bool,
    #[serde(serialize_with = "rounded_vector")]
    pub position: Vec3,
    #[serde(serialize_with = "rounded_vector")]
    pub velocity: Vec3,
}

impl View {
    /// What is known of the jet that the pilot goes for.
    pub fn target_track(&self) -> Option<&Track> {
        self.sensors.tracks.iter().find(|track| Some(track.id) == self.sensors.target_id)
    }
}

impl Fight {
    pub fn view(&self, side: Side) -> View {
        let you = &self.combatants[side as usize];
        let (phase, seconds) = match self.phase() {
            Phase::Waiting { seconds } => (PhaseName::Waiting, seconds),
            Phase::Countdown { seconds_left } => (PhaseName::Countdown, seconds_left),
            Phase::Live { seconds_left } => (PhaseName::Live, seconds_left),
            Phase::Over(_) => (PhaseName::Over, 0.0),
        };
        let missiles = self
            .missiles
            .iter()
            .filter(|missile| {
                missile.by == side
                    || self.is_friend(missile.by, side)
                    || you.picture.has_in_sight(missile.id)
                        && missile.position.distance(you.jet.position) < MISSILE_SEEN_METERS
            })
            .map(|missile| SeenMissile {
                id: missile.id,
                kind: missile.kind,
                is_yours: missile.by == side,
                is_friend: missile.by != side && self.is_friend(missile.by, side),
                is_guided: (missile.by == side).then_some(missile.is_guided),
                target: (missile.by == side).then_some(missile.target as u32),
                is_burning: missile.is_burning(),
                position: missile.position,
                velocity: missile.velocity,
            })
            .collect();

        View {
            step: self.steps(),
            phase,
            seconds,
            is_fire_held: self.is_fire_held(),
            sky: self.sky(),
            wind_seed: self.winds().map(|winds| winds.seed()),
            you: self.own_jet(side),
            foe: you.sight.has_range.then(|| self.seen_jet(you.target, you.sight)),
            others: self.other_jets(side),
            fallen: you.fallen,
            missiles,
            sensors: you.picture.clone(),
        }
    }

    /// What somebody sees who flies none of the jets, and only watches: all of them, and every
    /// missile. As its first jet is among the others too, `you` stands for nothing.
    pub fn view_from_outside(&self) -> View {
        let others = self.flying().map(|side| OtherJet {
            id: side as u32,
            is_friend: false,
            jet: self.seen_jet(side, Sight::default()),
        });
        let missiles = self.missiles.iter().map(|missile| SeenMissile {
            id: missile.id,
            kind: missile.kind,
            is_yours: false,
            is_friend: false,
            is_guided: None,
            target: None,
            is_burning: missile.is_burning(),
            position: missile.position,
            velocity: missile.velocity,
        });

        View {
            foe: None,
            others: others.collect(),
            fallen: Some(Ending::Forfeited),
            missiles: missiles.collect(),
            sensors: Picture::default(),
            ..self.view(Side::One)
        }
    }

    fn seen_jet(&self, side: Side, seen_by: Sight) -> SeenJet {
        let combatant = &self.combatants[side as usize];

        SeenJet {
            motion: (&combatant.jet).into(),
            health: combatant.health,
            airframe: combatant.jet.airframe.0,
            damage: Damage::of(combatant),
            seen_systems: SeenSystems::of(&combatant.jet.systems),
            is_firing: self.is_firing(side),
            is_bay_open: combatant.is_bay_open(),
            wing_stores: combatant.loadout.wing_stores(),
            seen_by,
        }
    }

    /// Those of one team tell each other where they are, and whoever is lost only watches.
    fn other_jets(&self, side: Side) -> Vec<OtherJet> {
        let you = &self.combatants[side as usize];

        self.flying()
            .filter(|other| *other != side)
            .filter_map(|other| {
                let is_friend = self.is_friend(side, other);
                let sight = you.sights[other as usize];
                let is_target = other == you.target && sight.has_range;
                let is_told = is_friend || you.fallen.is_some() || sight.has_range;

                (is_told && !is_target).then(|| OtherJet {
                    id: other as u32,
                    is_friend,
                    jet: self.seen_jet(other, sight),
                })
            })
            .collect()
    }
}

impl OwnJet {
    /// What it still has to fly with.
    pub fn frame(&self) -> Airframe {
        Airframe(self.airframe, self.damage.map_or(Airframe::default().1, |damage| damage.systems))
    }
}

impl Fight {
    fn own_jet(&self, side: Side) -> OwnJet {
        let you = &self.combatants[side as usize];

        OwnJet {
            lock: self.shown_lock(side),
            radar_lock: you.radar_lock.min(you.lock),
            lock_on: you.lock_on(),
            launch_refusal: self.launch_refusal(side),
            helmet_radians: tuning::HELMET_REACH_RADIANS,
            service_seconds: you.service_seconds(self.battle().terms()),
            ..own_jet(you, self.is_firing(side))
        }
    }
}

fn own_jet(you: &Combatant, is_firing: bool) -> OwnJet {
    OwnJet {
        motion: (&you.jet).into(),
        rates: Vec3::new(you.jet.pitch_rate, you.jet.roll_rate, you.jet.yaw_rate),
        load_factor: you.jet.load_factor,
        angle_of_attack_radians: you.jet.angle_of_attack_radians,
        fuel_kilograms: you.jet.fuel_kilograms,
        stamina: you.jet.stamina,
        acknowledged: you.acknowledged,
        health: you.health,
        airframe: you.jet.airframe.0,
        damage: Damage::of(you),
        systems: (!you.jet.systems.is_untouched()).then_some(you.jet.systems),
        overspeeds: Motion::from(&you.jet).overspeeds(&you.jet.systems),
        rounds: you.rounds,
        decoys: you.decoys,
        chaff: you.chaff,
        stores: you.loadout.stores().clone(),
        weapon: you.weapon,
        is_bay_open: you.is_bay_open(),
        lock: 0.0,
        radar_lock: 0.0,
        lock_on: None,
        launch_refusal: None,
        helmet_radians: 0.0,
        is_firing,
        is_tracked: you.picture.is_tracked(),
        seconds_outside: you.seconds_outside,
        service_seconds: None,
    }
}

/// Four digits are a tenth of a millimetre, and half of what a float would take up.
pub(crate) fn round(value: f32) -> f64 {
    (f64::from(value) * 1e4).round() / 1e4
}

pub(crate) fn rounded<S: Serializer>(value: &f32, serializer: S) -> Result<S::Ok, S::Error> {
    round(*value).serialize(serializer)
}

fn rounded_if_any<S: Serializer>(value: &Option<f32>, serializer: S) -> Result<S::Ok, S::Error> {
    value.map(round).serialize(serializer)
}

fn rounded_shares<S: Serializer, const COUNT: usize>(
    shares: &[f32; COUNT],
    serializer: S,
) -> Result<S::Ok, S::Error> {
    serializer.collect_seq(shares.map(round))
}

/// Nose up, right wing down, nose right and airbrake.
fn rounded_surfaces<S: Serializer>(surfaces: &Surfaces, serializer: S) -> Result<S::Ok, S::Error> {
    surfaces.to_array().map(|share| (f64::from(share) * 1e3).round() / 1e3).serialize(serializer)
}

pub(crate) fn rounded_vector<S: Serializer>(vector: &Vec3, serializer: S) -> Result<S::Ok, S::Error> {
    vector.to_array().map(round).serialize(serializer)
}

pub(crate) fn read_vector<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec3, D::Error> {
    <[f32; 3]>::deserialize(deserializer).map(Vec3::from_array)
}

fn rounded_attitude<S: Serializer>(attitude: &Quat, serializer: S) -> Result<S::Ok, S::Error> {
    attitude.to_array().map(round).serialize(serializer)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::battle::Battle;
    use crate::fight::{Entrant, Event};

    #[test]
    fn keeps_a_jet_that_nobody_sees_to_itself() {
        let mut fight = Fight::new(Default::default(), 1);
        let hidden = serde_json::to_value(fight.view(Side::One)).unwrap();
        assert!(hidden["foe"].is_null(), "{hidden}");

        Side::BOTH.into_iter().for_each(|side| fight.be_ready(side));

        while fight.view(Side::One).foe.is_none() {
            fight.step();
            assert!(fight.outcome().is_none());
        }

        let seen = serde_json::to_value(fight.view(Side::One)).unwrap();
        assert_eq!(seen["foe"]["seenBy"]["radar"], true, "{seen}");
        assert_eq!(seen["foe"]["wingStores"], serde_json::json!({}), "its bay is its own affair: {seen}");
        assert_eq!(seen["you"]["isTracked"], true, "both noses point at each other: {seen}");
        assert_eq!(seen["you"]["stores"]["bay-1"], "aam_long_range");
        assert!(seen.to_string().len() < 1600, "{}", seen.to_string().len());
    }

    #[test]
    fn whoever_watches_from_outside_sees_all_there_is() {
        let entrants = (0..4).map(|team| Entrant { loadout: Default::default(), team }).collect();
        let mut fight = Fight::among(Battle::Dogfight, entrants, 1).unwrap();
        fight.sides().for_each(|side| fight.be_ready(side));

        while fight.view(Side::One).phase != PhaseName::Live {
            fight.step();
        }

        let ids = |fight: &Fight| -> Vec<u32> {
            fight.view_from_outside().others.iter().map(|other| other.id).collect()
        };
        assert_eq!(ids(&fight), [0, 1, 2, 3]);

        fight.forfeit(Side::One);
        fight.release_decoy(Side::Three);
        assert_eq!(ids(&fight), [1, 2, 3], "one that is lost is no more to be seen");
        let events = fight.take_all_events();
        assert!(
            matches!(
                events[..],
                [Event::Downed { side: Side::One, .. }, Event::DecoyReleased { by: Side::Three }]
            ),
            "{events:?}"
        );
        assert!(fight.take_all_events().is_empty());
    }
}
