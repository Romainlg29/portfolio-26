//! How a pilot has their jet painted, and how far they got in the dogfight's school. The page
//! only chooses among the paints that its pilot has earned by the stars in the records.
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Paint {
    #[default]
    Grey,
    Ocean,
    Desert,
    Aggressor,
    Gold,
}

impl Paint {
    /// Which rank it comes with. `useLook.ts` in the page has the same.
    fn rank(self) -> Rank {
        match self {
            Self::Grey => Rank::Cadet,
            Self::Ocean => Rank::Wingman,
            Self::Desert => Rank::FlightLead,
            Self::Aggressor => Rank::Ace,
            Self::Gold => Rank::Legend,
        }
    }

    /// By its name on the wire.
    pub fn read(name: &str) -> Option<Self> {
        serde_json::from_value(name.into()).ok()
    }
}

/// What the school calls whoever has so many stars.
#[derive(Clone, Copy, Debug, Default, Eq, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Rank {
    #[default]
    Cadet,
    Wingman,
    FlightLead,
    Ace,
    Legend,
}

impl Rank {
    /// `useRecords.ts` in the page has the same.
    pub fn of(stars: u32) -> Self {
        match stars {
            0..8 => Self::Cadet,
            8..20 => Self::Wingman,
            20..36 => Self::FlightLead,
            36..52 => Self::Ace,
            _ => Self::Legend,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Serialize)]
pub struct Look {
    pub paint: Paint,
    pub rank: Rank,
}

impl Look {
    /// In the paint that was chosen, or a plain one if it is still to be earned.
    pub fn earned(paint: Paint, rank: Rank) -> Self {
        Self { paint: if paint.rank() <= rank { paint } else { Paint::Grey }, rank }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nobody_wears_what_they_have_not_earned() {
        assert_eq!(Rank::of(19), Rank::Wingman);
        assert_eq!(Look::earned(Paint::Ocean, Rank::of(8)).paint, Paint::Ocean);
        assert_eq!(Look::earned(Paint::Gold, Rank::of(51)), Look { paint: Paint::Grey, rank: Rank::Ace });
    }
}
