//! What hangs from a jet. The names are those of the site's `jet/hardpoints`, which
//! sends its assignment as it is.
use crate::jet::{Burden, EMPTY_MASS_KILOGRAMS, Hung};
use crate::rcs::GivenAway;
use glam::Vec3;
use serde::{Deserialize, Serialize, Serializer};
use std::collections::BTreeMap;
use std::fmt::{self, Display};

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
    pub(crate) const ON_WINGS: [Self; WING_HARDPOINTS] =
        [Self::LeftWing1, Self::LeftWing2, Self::RightWing1, Self::RightWing2];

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

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Store {
    AamLongRange,
    AamShortRange,
    GbuSmall,
    FuelTank,
    CruiseMissile,
}

impl Store {
    const ALL: [Self; 5] =
        [Self::AamLongRange, Self::AamShortRange, Self::GbuSmall, Self::FuelTank, Self::CruiseMissile];

    fn name(self) -> &'static str {
        match self {
            Self::AamLongRange => "aam_long_range",
            Self::AamShortRange => "aam_short_range",
            Self::GbuSmall => "gbu_small",
            Self::FuelTank => "fuel_tank",
            Self::CruiseMissile => "cruise_missile",
        }
    }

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

/// The racks there are: what hangs on one, and how many of it. As the site's `loads.ts`.
const RACKS: [(Store, u8); 5] = [
    (Store::AamLongRange, 2),
    (Store::AamShortRange, 2),
    (Store::AamShortRange, 3),
    (Store::GbuSmall, 2),
    (Store::GbuSmall, 3),
];

const RACK_DRAG_AREA_SQUARE_METERS: f32 = 0.01;

/// What hangs at a hardpoint: a store, or a rack of some of a kind. A rack stays when what
/// it held is gone. Its name is that of its store, then `_2` or `_3` for a rack, then `:1`
/// for what is left of one that is no longer full.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(try_from = "String")]
pub struct Load {
    store: Store,
    stations: u8,
    left: u8,
}

impl Load {
    fn new(store: Store, stations: u8) -> Self {
        Self { store, stations, left: stations }
    }

    /// All that can be asked for, each full.
    fn all() -> impl Iterator<Item = Self> {
        let single = Store::ALL.into_iter().map(|store| (store, 1));

        single.chain(RACKS).map(|(store, stations)| Self::new(store, stations))
    }

    fn is_rack(self) -> bool {
        self.stations > 1
    }

    fn rack_mass_kilograms(self) -> f32 {
        match self.stations {
            0 | 1 => 0.0,
            2 => 40.0,
            _ => 60.0,
        }
    }

    fn mass_kilograms(self) -> f32 {
        f32::from(self.left) * self.store.mass_kilograms() + self.rack_mass_kilograms()
    }

    fn drag_area_square_meters(self) -> f32 {
        let rack = if self.is_rack() { RACK_DRAG_AREA_SQUARE_METERS } else { 0.0 };

        f32::from(self.left) * self.store.drag_area_square_meters() + rack
    }

    fn fits_in_bay(self) -> bool {
        !self.is_rack() && self.store.fits_in_bay()
    }

    /// How many of it have left.
    pub(crate) fn gone(self) -> u8 {
        self.stations - self.left
    }

    /// The same once that many have left.
    pub(crate) fn without(self, gone: u8) -> Self {
        Self { left: self.stations.saturating_sub(gone), ..self }
    }

    /// How many missiles of a kind are still on it.
    pub(crate) fn missiles(self, kind: MissileKind) -> usize {
        if self.store == kind.store() { self.left as usize } else { 0 }
    }

    fn has(self, store: Store) -> bool {
        self.store == store && self.left > 0
    }

    /// Where a station of the rack is from where a single store would hang: the left, the
    /// right, then the one below. The last is emptied first. As `stationsOf` in `loads.ts`.
    fn station(self, index: u8) -> Vec3 {
        let aside = if self.stations == 2 { 0.19 } else { 0.24 };

        match index {
            _ if !self.is_rack() => Vec3::ZERO,
            0 => Vec3::new(-aside, -0.085, 0.0),
            1 => Vec3::new(aside, -0.085, 0.0),
            _ => Vec3::new(0.0, -0.17, 0.0),
        }
    }
}

impl Display for Load {
    fn fmt(&self, out: &mut fmt::Formatter) -> fmt::Result {
        out.write_str(self.store.name())?;
        if self.is_rack() {
            write!(out, "_{}", self.stations)?;
        }
        if self.left < self.stations {
            write!(out, ":{}", self.left)?;
        }

        Ok(())
    }
}

impl Serialize for Load {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

impl TryFrom<String> for Load {
    type Error = String;

    /// Also reads what is left of a rack, as the page flies on with what a view says.
    fn try_from(name: String) -> Result<Self, String> {
        Self::all()
            .flat_map(|load| (0..=load.stations).map(move |left| Self { left, ..load }))
            .filter(|load| load.is_rack() || load.left == 1)
            .find(|load| load.to_string() == name)
            .ok_or_else(|| format!("nothing is called {name}"))
    }
}

/// Where a store leaves the jet: its hardpoint, and its place on the rack there.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Station {
    pub hardpoint: Hardpoint,
    offset: Vec3,
}

impl Station {
    pub fn is_in_bay(self) -> bool {
        self.hardpoint.is_in_bay()
    }

    /// In the jet's own frame.
    pub fn place(self) -> Vec3 {
        self.hardpoint.place() + self.offset
    }
}

impl From<Hardpoint> for Station {
    fn from(hardpoint: Hardpoint) -> Self {
        Self { hardpoint, offset: Vec3::ZERO }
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
    pub assignment: BTreeMap<Hardpoint, Load>,
    #[serde(default)]
    pub are_pylons_fitted: bool,
}

/// What a jet carries just now. Pylons stay once what they carried is gone.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Loadout {
    stores: BTreeMap<Hardpoint, Load>,
    pylons: usize,
}

impl Default for Loadout {
    /// The site's `air` load, all of it in the bay.
    fn default() -> Self {
        use Hardpoint::*;

        let stores = BTreeMap::from([
            (Bay1, Load::new(Store::AamLongRange, 1)),
            (Bay2, Load::new(Store::AamShortRange, 1)),
            (Bay3, Load::new(Store::AamLongRange, 1)),
            (Bay4, Load::new(Store::AamLongRange, 1)),
            (Bay5, Load::new(Store::AamShortRange, 1)),
            (Bay6, Load::new(Store::AamLongRange, 1)),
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
    /// Whether a jet can really have it on, as anything can be written in a recording.
    pub fn is_sound(&self) -> bool {
        let assignment = self.stores.clone();
        let of = |are_pylons_fitted| {
            Self::try_from(LoadoutRequest { assignment: assignment.clone(), are_pylons_fitted })
        };

        [false, true]
            .into_iter()
            .filter_map(|is_fitted| of(is_fitted).ok())
            .any(|load| load.pylons == self.pylons)
    }

    /// The missiles of one kind out of the `air` load, or none at all.
    pub fn only(kind: Option<MissileKind>) -> Self {
        let mut loadout = Self::default();
        loadout.stores.retain(|_, load| kind.is_some_and(|kind| load.store == kind.store()));

        loadout
    }

    /// What the jet it hangs on weighs and drags, but for its fuel, of which so much fits
    /// inside of it.
    pub fn burden(&self, internal_fuel_kilograms: f32) -> Burden {
        let under_wings = || self.stores.iter().filter(|(hardpoint, _)| !hardpoint.is_in_bay());
        let loads = under_wings()
            .map(|(hardpoint, load)| Hung::at(hardpoint.place().x, load.mass_kilograms()))
            .sum::<Hung>();
        let tanks = under_wings()
            .filter(|(_, load)| load.has(Store::FuelTank))
            .map(|(hardpoint, _)| Hung::at(hardpoint.place().x, TANK_FUEL_KILOGRAMS))
            .sum();

        Burden {
            mass_kilograms: EMPTY_MASS_KILOGRAMS + self.mass_kilograms(),
            drag_area_square_meters: self.drag_area_square_meters(),
            internal_fuel_kilograms,
            hung: loads + self.hung_pylons(),
            tanks,
        }
    }

    /// Either all of them are there, or those that something hangs from.
    fn hung_pylons(&self) -> Hung {
        let each = PYLON_MASS_KILOGRAMS * self.pylons as f32 / WING_HARDPOINTS as f32;

        Hardpoint::ON_WINGS.into_iter().map(|hardpoint| Hung::at(hardpoint.place().x, each)).sum()
    }

    /// In the tanks under its wings, which are emptied first and then stay on.
    pub fn fuel_kilograms(&self) -> f32 {
        self.stores.values().filter(|load| load.has(Store::FuelTank)).count() as f32 * TANK_FUEL_KILOGRAMS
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

    /// What a radar sees of it with the bay closed: the pylons and the racks, which stay,
    /// and what else hangs there.
    pub fn given_away(&self) -> GivenAway {
        let share = |count: usize| count as f32 / WING_HARDPOINTS as f32;
        let wing = self.wing_stores();
        let of = |is_such: fn(Load) -> bool| share(wing.values().filter(|load| is_such(**load)).count());

        GivenAway {
            pylon_share: share(self.pylons),
            single_share: of(|load| !load.is_rack() && load.store.fits_in_bay()),
            rack_share: of(Load::is_rack),
            heavy_share: of(|load| !load.store.fits_in_bay()),
            ..Default::default()
        }
    }

    /// Lets go of what hangs at a hardpoint that is no more, a rack with all that is on it.
    pub fn lose(&mut self, hardpoint: Hardpoint) {
        self.stores.remove(&hardpoint);
    }

    pub fn wing_stores(&self) -> BTreeMap<Hardpoint, Load> {
        self.stores
            .iter()
            .filter(|(place, _)| !place.is_in_bay())
            .map(|(place, store)| (*place, *store))
            .collect()
    }

    pub fn has(&self, kind: MissileKind) -> bool {
        self.stores.values().any(|load| load.has(kind.store()))
    }

    /// Lets one go, from under a wing before the bay has to open. Its rack stays, with
    /// what is left on it.
    pub fn take(&mut self, kind: MissileKind) -> Option<Station> {
        let (&hardpoint, load) = self.stores.iter_mut().rev().find(|(_, load)| load.has(kind.store()))?;
        load.left -= 1;
        let station = Station { hardpoint, offset: load.station(load.left) };

        if !load.is_rack() {
            self.stores.remove(&hardpoint);
        }

        Some(station)
    }

    /// How many hardpoints hold less than they do of a full one.
    pub(crate) fn missing_of(&self, full: &Self) -> usize {
        full.stores.iter().filter(|(hardpoint, load)| self.stores.get(hardpoint) != Some(load)).count()
    }

    /// Hangs up again what one hardpoint has lost of a full one, if any has.
    pub(crate) fn hang_one_of(&mut self, full: &Self) {
        let missing = full.stores.iter().find(|(hardpoint, load)| self.stores.get(hardpoint) != Some(load));

        if let Some((hardpoint, load)) = missing {
            self.stores.insert(*hardpoint, *load);
        }
    }

    pub fn stores(&self) -> &BTreeMap<Hardpoint, Load> {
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
        assert_eq!(loadout.given_away().pylon_share, 0.25);
        assert_eq!(
            read(r#"{ "assignment": { "bay-1": "aam_long_range" } }"#).unwrap().given_away().pylon_share,
            0.0
        );
        assert_eq!(read(r#"{ "arePylonsFitted": true }"#).unwrap().given_away().pylon_share, 1.0);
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

        assert_eq!(loadout.take(MissileKind::ShortRange), Some(Hardpoint::RightWing2.into()));
        assert_eq!(loadout.given_away().pylon_share, 0.25);
        assert_eq!(loadout.take(MissileKind::ShortRange), Some(Hardpoint::Bay1.into()));
        assert_eq!(loadout.take(MissileKind::ShortRange), None);
    }
    const RACKED: &str = r#"{ "assignment": {
        "bay-1": "aam_short_range", "left-wing-1": "aam_short_range_3", "right-wing-1": "aam_long_range_2"
    } }"#;

    #[test]
    fn weighs_a_rack_with_what_is_left_on_it() {
        let mut loadout = read(RACKED).unwrap();
        let pylons = 2.0 * PYLON_MASS_KILOGRAMS;
        assert_eq!(loadout.mass_kilograms(), 90.0 + (3.0 * 90.0 + 60.0) + (2.0 * 160.0 + 40.0) + pylons);

        let drag = loadout.drag_area_square_meters();
        loadout.take(MissileKind::LongRange);
        assert_eq!(loadout.mass_kilograms(), 90.0 + 330.0 + 200.0 + pylons);
        assert!(loadout.drag_area_square_meters() < drag);
    }

    #[test]
    fn lets_go_of_a_rack_one_by_one_from_places_of_their_own() {
        let mut loadout = read(RACKED).unwrap();
        let mut places = Vec::new();

        for left in ["aam_short_range_3:2", "aam_short_range_3:1", "aam_short_range_3:0"] {
            let station = loadout.take(MissileKind::ShortRange).unwrap();
            assert_eq!(station.hardpoint, Hardpoint::LeftWing1);
            assert_eq!(loadout.wing_stores()[&Hardpoint::LeftWing1].to_string(), left);
            assert!(!places.contains(&station.place()));
            places.push(station.place());
        }
        assert!(places.iter().all(|place| places[0].y <= place.y), "the lowest goes first: {places:?}");

        assert_eq!(loadout.take(MissileKind::ShortRange), Some(Hardpoint::Bay1.into()));
        assert!(!loadout.has(MissileKind::ShortRange) && loadout.has(MissileKind::LongRange));
        assert_eq!(loadout.given_away().pylon_share, 0.5, "the empty rack is still there");
    }

    #[test]
    fn a_radar_sees_each_kind_of_load_that_is_under_the_wings() {
        let loadout = read(
            r#"{ "assignment": { "bay-1": "gbu_small", "left-wing-1": "cruise_missile",
                "left-wing-2": "aam_short_range_3", "right-wing-1": "gbu_small" } }"#,
        );
        let expected = GivenAway {
            pylon_share: 0.75,
            single_share: 0.25,
            rack_share: 0.25,
            heavy_share: 0.25,
            ..Default::default()
        };

        assert_eq!(loadout.unwrap().given_away(), expected);
        assert_eq!(Loadout::default().given_away(), GivenAway::default());
    }

    #[test]
    fn loses_a_rack_with_all_that_is_on_it() {
        let mut loadout = read(RACKED).unwrap();
        loadout.lose(Hardpoint::LeftWing1);
        assert!(loadout.wing_stores().keys().eq([&Hardpoint::RightWing1]));
    }

    #[test]
    fn has_racks_under_the_wings_only() {
        for (store, count) in RACKS {
            let hung = |place| format!(r#"{{ "assignment": {{ "{place}": "{}_{count}" }} }}"#, store.name());
            assert_eq!(read(&hung("bay-3")).unwrap_err(), Hardpoint::Bay3);
            assert!(read(&hung("right-wing-1")).is_ok());
        }
    }

    #[test]
    fn reads_back_every_name_it_says_and_no_other() {
        for load in Load::all().flat_map(|load| (0..load.stations).map(move |gone| (load, gone))) {
            let (full, gone) = load;
            let load = Load { left: full.left - gone, ..full };
            assert_eq!(Load::try_from(load.to_string()), Ok(load));
        }
        for name in ["aam_long_range_3", "fuel_tank_2", "gbu_small_1", "gbu_small:0", "gbu_small_2:3", ""] {
            assert!(Load::try_from(name.to_owned()).is_err(), "{name}");
        }
    }
}
