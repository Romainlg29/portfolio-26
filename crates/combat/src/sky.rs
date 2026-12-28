//! What a fight is flown under: by day or at night, and in fair weather or in a storm. It
//! decides how far eyes and heat carry. Radar minds none of it.
use glam::Vec3;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Sky {
    #[default]
    Day,
    Night,
    Storm,
    NightStorm,
}

/// The storm's cloud: one deck over all of the map. Above it the sky is clear, and below
/// it rains. The page draws it between the same heights.
pub const DECK_BASE_METERS: f32 = 5_200.0;
pub const DECK_TOP_METERS: f32 = 8_000.0;
/// No light and no heat comes through more cloud than this.
const OPAQUE_METERS: f32 = 500.0;
/// Of how far heat is seen, what is left in the rain.
const RAIN_HEAT_SHARE: f32 = 0.5;

const EYES_METERS: f32 = 5_000.0;
const EYES_IN_RAIN_METERS: f32 = 3_000.0;
/// Of a jet that shows no flame.
const EYES_AT_NIGHT_METERS: f32 = 1_500.0;

impl Sky {
    /// In the order that a page counts them.
    pub const ALL: [Self; 4] = [Self::Day, Self::Night, Self::Storm, Self::NightStorm];

    pub fn is_dark(self) -> bool {
        matches!(self, Self::Night | Self::NightStorm)
    }

    pub fn is_stormy(self) -> bool {
        matches!(self, Self::Storm | Self::NightStorm)
    }

    /// Whether light and heat get from one place to another, for all the cloud between.
    pub fn is_clear(self, from: Vec3, to: Vec3) -> bool {
        !self.is_stormy() || meters_in_deck(from, to) < OPAQUE_METERS
    }

    fn has_rain_between(self, from: Vec3, to: Vec3) -> bool {
        self.is_stormy() && from.y.min(to.y) < DECK_BASE_METERS
    }

    /// Of how far heat is seen in fair weather, what is left between two places.
    pub fn heat_share(self, from: Vec3, to: Vec3) -> f32 {
        if self.has_rain_between(from, to) { RAIN_HEAT_SHARE } else { 1.0 }
    }

    /// How far off a pilot sees a jet. A flame shows at night as far as a jet does by day.
    pub fn eyes_meters(self, from: Vec3, to: Vec3, has_flame: bool) -> f32 {
        let in_air = if self.has_rain_between(from, to) { EYES_IN_RAIN_METERS } else { EYES_METERS };

        if self.is_dark() && !has_flame { EYES_AT_NIGHT_METERS } else { in_air }
    }
}

/// How much of the straight line between two places lies in the deck.
fn meters_in_deck(from: Vec3, to: Vec3) -> f32 {
    let (low, high) = (from.y.min(to.y), from.y.max(to.y));
    let inside = high.min(DECK_TOP_METERS) - low.max(DECK_BASE_METERS);

    if inside < 0.0 {
        return 0.0;
    }

    let meters = from.distance(to);

    // Level, all of it is in there
    if high - low < 1.0 { meters } else { meters * (inside / (high - low)) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(altitude: f32, north: f32) -> Vec3 {
        Vec3::new(0.0, altitude, -north)
    }

    #[test]
    fn only_a_storm_hides_what_is_behind_its_deck() {
        let (above, below) = (at(9_000.0, 0.0), at(4_000.0, 3_000.0));

        assert!(!Sky::Storm.is_clear(above, below) && !Sky::NightStorm.is_clear(below, above));
        assert!(Sky::Day.is_clear(above, below) && Sky::Night.is_clear(above, below));
        assert!(Sky::Storm.is_clear(above, at(9_500.0, 40_000.0)), "both over it");
        assert!(Sky::Storm.is_clear(below, at(3_000.0, 9_000.0)), "both under it");
    }

    #[test]
    fn two_in_the_deck_see_each_other_only_close_by() {
        let middle = at(6_500.0, 0.0);

        assert!(Sky::Storm.is_clear(middle, at(6_500.0, 400.0)));
        assert!(!Sky::Storm.is_clear(middle, at(6_500.0, 600.0)));
        assert!(Sky::Storm.is_clear(at(DECK_BASE_METERS + 100.0, 0.0), at(4_000.0, 0.0)), "just inside");
    }

    #[test]
    fn a_flame_gives_a_jet_away_at_night() {
        let (from, to) = (at(9_000.0, 0.0), at(9_000.0, 1.0));

        assert!(Sky::Night.eyes_meters(from, to, false) < Sky::Day.eyes_meters(from, to, false));
        assert_eq!(Sky::Night.eyes_meters(from, to, true), Sky::Day.eyes_meters(from, to, true));
    }

    #[test]
    fn rain_falls_only_under_the_deck() {
        let (above, below) = (at(9_000.0, 0.0), at(2_000.0, 0.0));

        assert_eq!(Sky::Storm.heat_share(above, above), 1.0);
        assert!(Sky::Storm.heat_share(below, below) < 1.0);
        assert!(Sky::Storm.eyes_meters(below, below, true) < Sky::Day.eyes_meters(below, below, true));
        assert_eq!(Sky::Night.heat_share(below, below), 1.0);
    }
}
