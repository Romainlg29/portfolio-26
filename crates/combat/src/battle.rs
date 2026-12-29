//! What kind of fight it is: from how far off it begins, how long it lasts, and whether
//! anybody may fire before the jets have passed each other, and with what.
use crate::ground::MAP_METERS;
use crate::jet::FIGHT_FUEL_KILOGRAMS;
use crate::loadout::Loadout;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Battle {
    /// Within sight, with fire held until the merge
    #[default]
    Dogfight,
    /// Beyond visual range: whoever finds the other one first may fire first
    Bvr,
    /// As a dogfight, in clean jets with nothing but their guns
    Guns,
}

/// The rules in which one battle differs from another.
#[derive(Debug, PartialEq)]
pub struct Terms {
    /// How far from the middle the arena reaches
    pub arena_meters: f32,
    /// Half of what lies between the jets when it begins
    pub start_meters_from_middle: f32,
    pub start_altitude_meters: f32,
    pub start_speed: f32,
    /// Inside the jet, without its tanks. It takes off with some 4,700
    pub fuel_kilograms: f32,
    pub fight_seconds: f32,
    /// Nobody fires until the jets have passed each other
    pub is_fire_held: bool,
    /// Nothing hangs from any jet, whatever its pilot asked for
    pub is_guns_only: bool,
}

impl Terms {
    /// What a jet carries of what its pilot asked for.
    pub fn allowed(&self, loadout: Loadout) -> Loadout {
        if self.is_guns_only { Loadout::only(None) } else { loadout }
    }
}

const DOGFIGHT: Terms = Terms {
    arena_meters: MAP_METERS,
    start_meters_from_middle: 5_500.0,
    start_altitude_meters: 4_500.0,
    start_speed: 260.0,
    fuel_kilograms: FIGHT_FUEL_KILOGRAMS,
    fight_seconds: 300.0,
    is_fire_held: true,
    is_guns_only: false,
};

/// The jets begin 80 km apart, over the coast on either side of the gulf.
const BVR: Terms = Terms {
    arena_meters: MAP_METERS,
    start_meters_from_middle: 40_000.0,
    start_altitude_meters: 9_000.0,
    start_speed: 300.0,
    fuel_kilograms: 4_200.0,
    fight_seconds: 600.0,
    is_fire_held: false,
    is_guns_only: false,
};

/// They begin nearer, as nothing can be done before the merge.
const GUNS: Terms = Terms { start_meters_from_middle: 3_000.0, is_guns_only: true, ..DOGFIGHT };

impl Battle {
    pub fn terms(self) -> &'static Terms {
        match self {
            Self::Dogfight => &DOGFIGHT,
            Self::Bvr => &BVR,
            Self::Guns => &GUNS,
        }
    }
}
