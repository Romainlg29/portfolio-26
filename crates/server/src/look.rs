//! How a pilot has their jet painted, and how far they got in the dogfight's school. The
//! page says so and nobody checks it: it is there to be seen, and wins nothing.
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
    /// By its name on the wire.
    pub fn read(name: &str) -> Option<Self> {
        serde_json::from_value(name.into()).ok()
    }
}

/// What the school calls whoever has so many stars.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Rank {
    #[default]
    Cadet,
    Wingman,
    FlightLead,
    Ace,
    Legend,
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, Deserialize, Serialize)]
pub struct Look {
    pub paint: Paint,
    pub rank: Rank,
}
