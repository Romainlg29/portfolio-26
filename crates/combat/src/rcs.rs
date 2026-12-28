//! How large the jet is to a radar, its radar cross-section, by the side that it shows and
//! by what gives it away. `rcs/README.md` tells where `rcs/jet.rcs` comes from.
use aeronautic_radar_cross_section::{RadarCrossSection, from_gltf};
use glam::Vec3;
use std::sync::OnceLock;

static FILE: &[u8] = include_bytes!("../rcs/jet.rcs");

/// What a wing leaves when it breaks off. No capture has a torn jet, so this is a guess.
const STUMP_SQUARE_METERS: f32 = 1.0;

/// What makes the jet larger to a radar than it is by itself.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct GivenAway {
    /// Of all the pylons that the wings can have, from 0 to 1
    pub pylon_share: f32,
    pub is_bay_open: bool,
    /// Whether a wing broke off
    pub is_torn: bool,
}

pub struct Rcs {
    file: RadarCrossSection<'static>,
    band: usize,
    clean: usize,
    pylons: usize,
    bay_open: usize,
}

impl Rcs {
    pub fn get() -> &'static Self {
        static RCS: OnceLock<Rcs> = OnceLock::new();

        RCS.get_or_init(|| Self::read(FILE).expect("rcs/jet.rcs has the X band and every state"))
    }

    fn read(bytes: &'static [u8]) -> Option<Self> {
        let file = RadarCrossSection::parse(bytes).ok()?;

        Some(Self {
            band: file.band("X")?,
            clean: file.state("clean")?,
            pylons: file.state("pylons")?,
            bay_open: file.state("bay open")?,
            file,
        })
    }

    /// Seen from a side of the jet, in its own frame: x to the right, y up, nose to -z.
    /// Of any length but zero.
    pub fn square_meters(&self, towards: Vec3, given_away: GivenAway) -> f32 {
        let GivenAway { pylon_share, is_bay_open, is_torn } = given_away;
        let of = |state| self.file.look(state, self.band, from_gltf(towards.to_array())).square_meters;
        let clean = of(self.clean);
        // What comes back from parts far from each other adds up, as their phases are any
        let pylons = if pylon_share > 0.0 { pylon_share * (of(self.pylons) - clean) } else { 0.0 };
        let bay = if is_bay_open { of(self.bay_open) - clean } else { 0.0 };
        let stump = if is_torn { STUMP_SQUARE_METERS } else { 0.0 };

        // A door may also hide what shines behind it, but nothing gives back less than nothing
        (clean + pylons + bay).max(0.0) + stump
    }
}
