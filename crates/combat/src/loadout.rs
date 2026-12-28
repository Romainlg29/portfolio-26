//! What hangs from a jet. The names are those of the site's `jet/hardpoints`, which
//! sends its assignment as it is.
use crate::jet::{Burden, EMPTY_MASS_KILOGRAMS};
use glam::Vec3;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Copy, Debug, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize)]
pub enum Hardpoint {
    #[serde(rename = "bay-1")]
    Bay1,
    #[serde(rename = "bay-2")]
    Bay2,
    #[serde(rename = "bay-3")]
    Bay3,
    #[serde(rename = "bay-4")]
    Bay4,
    #[serde(rename = "bay-5")]
    Bay5,
    #[serde(rename = "bay-6")]
    Bay6,
    #[serde(rename = "left-wing-1")]
    LeftWing1,
    #[serde(rename = "left-wing-2")]
    LeftWing2,
    #[serde(rename = "right-wing-1")]
    RightWing1,
    #[serde(rename = "right-wing-2")]
    RightWing2,
}

impl Hardpoint {
    pub fn is_in_bay(self) -> bool {
        use Hardpoint::*;

        matches!(self, Bay1 | Bay2 | Bay3 | Bay4 | Bay5 | Bay6)
    }

    /// Where it is on the jet, in the jet's own frame, as the site's model has it:
    /// its nodes `HP_Bay_C_…` and `HP_Wing_…`.
    pub fn place(self) -> Vec3 {
        use Hardpoint::*;

        match self {
            Bay1 => Vec3::new(0.31, -0.34, -1.95),
            Bay2 => Vec3::new(0.0, -0.52, -2.05),
            Bay3 => Vec3::new(-0.31, -0.34, -1.95),
            Bay4 => Vec3::new(0.31, -0.34, 1.05),
            Bay5 => Vec3::new(0.0, -0.52, 0.95),
            Bay6 => Vec3::new(-0.31, -0.34, 1.05),
            LeftWing1 => Vec3::new(-2.6, -0.18, 1.2),
            LeftWing2 => Vec3::new(-4.1, -0.21, 2.7),
            RightWing1 => Vec3::new(2.6, -0.18, 1.2),
            RightWing2 => Vec3::new(4.1, -0.21, 2.7),
        }
    }
}

const WING_HARDPOINTS: usize = 4;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Store {
    AamLongRange,
    AamShortRange,
    GbuSmall,
    FuelTank,
    CruiseMissile,
}

impl Store {
    fn mass_kilograms(self) -> f32 {
        match self {
            Self::AamLongRange => 160.0,
            Self::AamShortRange => 90.0,
            Self::GbuSmall => 130.0,
            // Empty: what it holds is the jet's `fuel_kilograms`
            Self::FuelTank => 150.0,
            Self::CruiseMissile => 1000.0,
        }
    }

    /// Drag under a wing, as square metres of a plate.
    fn drag_area_square_meters(self) -> f32 {
        match self {
            Self::AamLongRange | Self::AamShortRange | Self::GbuSmall => 0.03,
            Self::FuelTank | Self::CruiseMissile => 0.12,
        }
    }

    fn fits_in_bay(self) -> bool {
        matches!(self, Self::AamLongRange | Self::AamShortRange | Self::GbuSmall)
    }
}

/// The two that fly at another jet.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub enum MissileKind {
    #[serde(rename = "aam_long_range")]
    LongRange,
    #[serde(rename = "aam_short_range")]
    ShortRange,
}

impl MissileKind {
    pub fn other(self) -> Self {
        match self {
            Self::LongRange => Self::ShortRange,
            Self::ShortRange => Self::LongRange,
        }
    }

    fn store(self) -> Store {
        match self {
            Self::LongRange => Store::AamLongRange,
            Self::ShortRange => Store::AamShortRange,
        }
    }
}

/// What a tank under a wing holds.
const TANK_FUEL_KILOGRAMS: f32 = 950.0;

const PYLON_MASS_KILOGRAMS: f32 = 110.0;
const PYLON_DRAG_AREA_SQUARE_METERS: f32 = 0.02;

/// As the page sends it.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadoutRequest {
    #[serde(default)]
    pub assignment: BTreeMap<Hardpoint, Store>,
    #[serde(default)]
    pub are_pylons_fitted: bool,
}

/// What a jet carries just now. Pylons stay once what they carried is gone.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Loadout {
    stores: BTreeMap<Hardpoint, Store>,
    pylons: usize,
}

impl Default for Loadout {
    /// The site's `air` load, all of it in the bay.
    fn default() -> Self {
        use Hardpoint::*;

        let stores = BTreeMap::from([
            (Bay1, Store::AamLongRange),
            (Bay2, Store::AamShortRange),
            (Bay3, Store::AamLongRange),
            (Bay4, Store::AamLongRange),
            (Bay5, Store::AamShortRange),
            (Bay6, Store::AamLongRange),
        ]);

        Self { stores, pylons: 0 }
    }
}

impl TryFrom<LoadoutRequest> for Loadout {
    type Error = Hardpoint;

    /// The first hardpoint that cannot hold what hangs there, if there is one.
    fn try_from(request: LoadoutRequest) -> Result<Self, Hardpoint> {
        let LoadoutRequest { assignment: stores, are_pylons_fitted } = request;

        if let Some((hardpoint, _)) =
            stores.iter().find(|(hardpoint, store)| hardpoint.is_in_bay() && !store.fits_in_bay())
        {
            return Err(*hardpoint);
        }

        let loaded_wings = stores.keys().filter(|hardpoint| !hardpoint.is_in_bay()).count();
        let pylons = if are_pylons_fitted { WING_HARDPOINTS } else { loaded_wings };

        Ok(Self { stores, pylons })
    }
}

impl Loadout {
    /// What the jet it hangs on weighs and drags, but for its fuel.
    pub fn burden(&self) -> Burden {
        Burden {
            mass_kilograms: EMPTY_MASS_KILOGRAMS + self.mass_kilograms(),
            drag_area_square_meters: self.drag_area_square_meters(),
        }
    }

    /// In the tanks under its wings, which are emptied first and then stay on.
    pub fn fuel_kilograms(&self) -> f32 {
        self.stores.values().filter(|store| **store == Store::FuelTank).count() as f32 * TANK_FUEL_KILOGRAMS
    }

    fn mass_kilograms(&self) -> f32 {
        let stores: f32 = self.stores.values().map(|store| store.mass_kilograms()).sum();

        stores + self.pylons as f32 * PYLON_MASS_KILOGRAMS
    }

    fn drag_area_square_meters(&self) -> f32 {
        let under_wings: f32 = self
            .stores
            .iter()
            .filter(|(hardpoint, _)| !hardpoint.is_in_bay())
            .map(|(_, store)| store.drag_area_square_meters())
            .sum();

        under_wings + self.pylons as f32 * PYLON_DRAG_AREA_SQUARE_METERS
    }

    /// Of the pylons that the wings can have, how many it has: from 0 to 1.
    pub fn pylon_share(&self) -> f32 {
        self.pylons as f32 / WING_HARDPOINTS as f32
    }

    /// Lets go of what hangs at a hardpoint that is no more.
    pub fn lose(&mut self, hardpoint: Hardpoint) {
        self.stores.remove(&hardpoint);
    }

    pub fn wing_stores(&self) -> BTreeMap<Hardpoint, Store> {
        self.stores
            .iter()
            .filter(|(place, _)| !place.is_in_bay())
            .map(|(place, store)| (*place, *store))
            .collect()
    }

    pub fn has(&self, kind: MissileKind) -> bool {
        self.stores.values().any(|store| *store == kind.store())
    }

    /// Lets one go, from under a wing before the bay has to open.
    pub fn take(&mut self, kind: MissileKind) -> Option<Hardpoint> {
        let hardpoint = *self.stores.iter().rev().find(|(_, store)| **store == kind.store())?.0;
        self.stores.remove(&hardpoint);

        Some(hardpoint)
    }

    pub fn stores(&self) -> &BTreeMap<Hardpoint, Store> {
        &self.stores
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(json: &str) -> Result<Loadout, Hardpoint> {
        serde_json::from_str::<LoadoutRequest>(json).unwrap().try_into()
    }

    #[test]
    fn takes_what_the_site_saves() {
        let loadout = read(
            r#"{ "assignment": { "bay-1": "aam_long_range", "left-wing-1": "fuel_tank" }, "arePylonsFitted": false }"#,
        )
        .unwrap();

        assert_eq!(loadout.mass_kilograms(), 160.0 + 150.0 + 110.0);
        assert_eq!(loadout.fuel_kilograms(), 950.0);
        assert_eq!(loadout.pylon_share(), 0.25);
        assert_eq!(read(r#"{ "assignment": { "bay-1": "aam_long_range" } }"#).unwrap().pylon_share(), 0.0);
        assert_eq!(read(r#"{ "arePylonsFitted": true }"#).unwrap().pylon_share(), 1.0);
    }

    #[test]
    fn refuses_what_does_not_fit() {
        assert_eq!(read(r#"{ "assignment": { "bay-2": "cruise_missile" } }"#).unwrap_err(), Hardpoint::Bay2);
        assert!(
            serde_json::from_str::<LoadoutRequest>(r#"{ "assignment": { "bay-9": "gbu_small" } }"#).is_err()
        );
        assert!(serde_json::from_str::<LoadoutRequest>(r#"{ "assignment": { "bay-1": "laser" } }"#).is_err());
    }

    #[test]
    fn empties_the_wings_first_and_keeps_their_pylons() {
        let mut loadout =
            read(r#"{ "assignment": { "bay-1": "aam_short_range", "right-wing-2": "aam_short_range" } }"#)
                .unwrap();

        assert_eq!(loadout.take(MissileKind::ShortRange), Some(Hardpoint::RightWing2));
        assert_eq!(loadout.pylon_share(), 0.25);
        assert_eq!(loadout.take(MissileKind::ShortRange), Some(Hardpoint::Bay1));
        assert_eq!(loadout.take(MissileKind::ShortRange), None);
    }
}
