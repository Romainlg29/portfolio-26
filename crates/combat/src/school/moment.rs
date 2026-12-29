//! The pilot's jet and what is round it, as a lesson is judged by it. It holds only what the
//! pilot could know: what their sensors have, and what they were told of.
use crate::fight::{Event, Fight, Side, Weapon};
use crate::loadout::MissileKind;
use crate::view::View;
use glam::Vec3;
use libm::{asinf, cosf, sinf};
use std::collections::BTreeMap;

/// Out of sight for this long after it was near, a missile has gone by.
const GONE_STEPS: u32 = 60;
const NEAR_METERS: f32 = 5_000.0;
/// Farther off it coasts where no camera sees it, and may still come.
const LOST_STEPS: u32 = 60 * 25;
/// Where a radar is that only its bearing is known of.
const FAR_METERS: f32 = 20_000.0;

/// What has happened in a lesson so far.
#[derive(Clone, Copy, Debug, Default)]
pub struct Tally {
    pub downed: u32,
    /// Rounds and missiles that struck the other jet
    pub hits_on_foe: u32,
    pub launched: u32,
    /// Missiles that came for the pilot, and went by
    pub evaded: u32,
    pub chaff: u32,
}

/// The other jet, while it is seen.
#[derive(Clone, Copy, Debug)]
pub struct Foe {
    /// From the pilot's jet to it
    pub to: Vec3,
    pub velocity: Vec3,
}

/// A missile as it was seen last.
pub(super) struct Coming {
    seen_at: u32,
    meters: f32,
}

pub struct Moment {
    pub position: Vec3,
    /// Where the nose and the canopy point in the world
    pub nose: Vec3,
    pub up: Vec3,
    /// Which way it flies through the air, a level unit vector
    pub heading: Vec3,
    pub foe: Option<Foe>,
    /// To what is to be minded now: the nearest missile, else the other jet, or where its
    /// radar is heard from, or where it was seen last
    pub to_threat: Option<Vec3>,
    /// Through the air
    pub speed: f32,
    pub climb_radians: f32,
    pub load_factor: f32,
    pub angle_of_attack_radians: f32,
    pub stamina: f32,
    pub throttle: f32,
    pub meters_over_ground: f32,
    /// Towards a launch, from 0 to 1
    pub lock: f32,
    pub weapon: MissileKind,
    pub is_limiter_off: bool,
    pub tally: Tally,
    /// Missiles that come for the pilot. Not all launches are told: only what the sensors
    /// have is known of
    pub(super) coming: BTreeMap<u32, Coming>,
    /// The step up to which one that is gone has struck, and was not evaded
    pub(super) struck_until: u32,
    /// Where the other jet was seen last
    pub(super) last_seen: Option<Vec3>,
}

impl Moment {
    pub(super) fn new() -> Self {
        Self {
            position: Vec3::ZERO,
            nose: Vec3::NEG_Z,
            up: Vec3::Y,
            heading: Vec3::NEG_Z,
            foe: None,
            to_threat: None,
            speed: 0.0,
            climb_radians: 0.0,
            load_factor: 1.0,
            angle_of_attack_radians: 0.0,
            stamina: 1.0,
            throttle: 0.0,
            meters_over_ground: 0.0,
            lock: 0.0,
            weapon: MissileKind::ShortRange,
            is_limiter_off: false,
            tally: Tally::default(),
            coming: BTreeMap::new(),
            struck_until: 0,
            last_seen: None,
        }
    }

    /// How many missiles are on their way here.
    pub fn coming(&self) -> usize {
        self.coming.len()
    }

    pub(super) fn read(&mut self, fight: &Fight) {
        let view = fight.view(Side::One);
        let own = &view.you;
        let motion = own.motion;
        let wind = fight.winds().map(|winds| winds.steady(motion.position.y)).unwrap_or_default();
        let way = motion.velocity - wind;

        self.position = motion.position;
        self.nose = motion.attitude * Vec3::NEG_Z;
        self.up = motion.attitude * Vec3::Y;
        self.speed = way.length();
        self.climb_radians = asinf((way.y / self.speed.max(1.0)).clamp(-1.0, 1.0));
        // Straight up there is none: the last one stays
        self.heading = way.with_y(0.0).try_normalize().unwrap_or(self.heading);
        self.load_factor = own.load_factor;
        self.angle_of_attack_radians = own.angle_of_attack_radians;
        self.stamina = own.stamina;
        self.throttle = motion.throttle;
        self.meters_over_ground = motion.position.y - fight.ground_height(motion.position);
        self.lock = own.lock;
        self.weapon = own.weapon;
        self.is_limiter_off = fight.is_limiter_off(Side::One);
        self.foe = view
            .foe
            .as_ref()
            .map(|foe| Foe { to: foe.motion.position - motion.position, velocity: foe.motion.velocity });
        self.follow(&view);
        self.mind(&view);
    }

    fn mind(&mut self, view: &View) {
        if let Some(foe) = self.foe {
            self.last_seen = Some(self.position + foe.to);
        }

        let missiles = view.missiles.iter().filter(|missile| !missile.is_yours);
        let to_missile = missiles
            .map(|missile| missile.position - self.position)
            .min_by(|one, other| one.length_squared().total_cmp(&other.length_squared()));
        let to_radar = view.sensors.radar_warnings.first().filter(|_| self.foe.is_none()).map(|warning| {
            Vec3::new(sinf(warning.bearing_radians), 0.0, -cosf(warning.bearing_radians)) * FAR_METERS
        });

        self.to_threat =
            to_missile.or(to_radar).or_else(|| self.last_seen.map(|place| place - self.position));
    }

    fn follow(&mut self, view: &View) {
        for missile in view.missiles.iter().filter(|missile| !missile.is_yours) {
            let meters = missile.position.distance(self.position);

            self.coming.insert(missile.id, Coming { seen_at: view.step, meters });
        }

        // Lets go of those that were not seen for long enough to be gone
        let (tally, struck_until) = (&mut self.tally, self.struck_until);
        self.coming.retain(|_, Coming { seen_at, meters }| {
            let longest = if *meters < NEAR_METERS { GONE_STEPS } else { LOST_STEPS };
            let is_there = view.step.saturating_sub(*seen_at) < longest;

            if !is_there && *seen_at > struck_until {
                tally.evaded += 1;
            }

            is_there
        });
    }

    pub(super) fn hear(&mut self, event: &Event) {
        let tally = &mut self.tally;

        match event {
            Event::TargetDowned => tally.downed += 1,
            Event::Hit { on: Side::One, weapon, .. } if *weapon != Weapon::Gun => {
                let last = self.coming.values().map(|coming| coming.seen_at).max();

                self.struck_until = self.struck_until.max(last.unwrap_or_default());
            }
            Event::Hit { on, .. } if *on != Side::One => tally.hits_on_foe += 1,
            Event::Launched { by: Side::One, .. } => tally.launched += 1,
            Event::ChaffReleased { by: Side::One } => tally.chaff += 1,
            _ => {}
        }
    }
}
