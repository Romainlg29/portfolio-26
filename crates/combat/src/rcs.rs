//! How large the jet is to a radar, its radar cross-section, by the side that it shows and
//! by what gives it away. `rcs/README.md` tells where `rcs/jet.rcs` comes from.
use aeronautic_radar_cross_section::{RadarCrossSection, from_gltf};
use glam::Vec3;
use std::sync::OnceLock;

static FILE: &[u8] = include_bytes!("../rcs/jet.rcs");

/// What a wing leaves when it breaks off. No capture has a torn jet, so this is a guess.
const STUMP_SQUARE_METERS: f32 = 1.0;

/// What makes the jet larger to a radar than it is by itself. The shares are of the four
/// pylons that the wings can have, from 0 to 1.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct GivenAway {
    pub pylon_share: f32,
    /// With one missile or small bomb
    pub single_share: f32,
    /// With a rack, also an empty one: its arms face ahead, and are most of what is seen
    pub rack_share: f32,
    /// With a tank or a cruise missile
    pub heavy_share: f32,
    pub is_bay_open: bool,
    /// Whether a wing broke off
    pub is_torn: bool,
}

pub struct Rcs {
    file: RadarCrossSection<'static>,
    band: usize,
    clean: usize,
    pylons: usize,
    singles: usize,
    racks: usize,
    heavy: usize,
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
            singles: file.state("singles")?,
            racks: file.state("racks")?,
            heavy: file.state("heavy")?,
            bay_open: file.state("bay open")?,
            file,
        })
    }

    /// Seen from a side of the jet, in its own frame: x to the right, y up, nose to -z.
    /// Of any length but zero.
    ///
    /// What comes back from parts far from each other adds up, as their phases are any. So
    /// each captured state counts for what it has more than the one it was made from.
    pub fn square_meters(&self, towards: Vec3, given_away: GivenAway) -> f32 {
        let GivenAway { pylon_share, single_share, rack_share, heavy_share, is_bay_open, is_torn } =
            given_away;
        let towards = from_gltf(towards.to_array());
        let of = |state| self.file.look(state, self.band, towards).square_meters;
        let more = |share: f32, state, than| if share > 0.0 { share * (of(state) - of(than)) } else { 0.0 };

        let whole = of(self.clean)
            + more(pylon_share, self.pylons, self.clean)
            + more(single_share, self.singles, self.pylons)
            + more(rack_share, self.racks, self.pylons)
            + more(heavy_share, self.heavy, self.pylons)
            + more(if is_bay_open { 1.0 } else { 0.0 }, self.bay_open, self.clean);

        // A part may also hide what shines behind it, but no more than there is
        whole.max(0.0) + if is_torn { STUMP_SQUARE_METERS } else { 0.0 }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CLEAN: GivenAway = GivenAway {
        pylon_share: 0.0,
        single_share: 0.0,
        rack_share: 0.0,
        heavy_share: 0.0,
        is_bay_open: false,
        is_torn: false,
    };
    const PYLONS: GivenAway = GivenAway { pylon_share: 1.0, ..CLEAN };

    fn seen(towards: Vec3, given_away: GivenAway) -> f32 {
        Rcs::get().square_meters(towards, given_away)
    }

    /// Over 30 degrees around a side, for no single glint to count for much.
    fn around(side: Vec3, given_away: GivenAway) -> f32 {
        let across = side.any_orthonormal_vector();
        let ring = (0..12).map(|step| {
            let turn = glam::Quat::from_axis_angle(side, step as f32 * 30.0_f32.to_radians());
            let tilt = 5.0 + 5.0 * (step % 3) as f32;

            seen(turn * glam::Quat::from_axis_angle(across, tilt.to_radians()) * side, given_away)
        });

        ring.sum::<f32>() / 12.0
    }

    #[test]
    fn is_faint_from_ahead_and_bright_from_elsewhere() {
        let ahead = around(Vec3::NEG_Z, CLEAN);

        for (name, side) in [
            ("right", Vec3::X),
            ("left", Vec3::NEG_X),
            ("rear", Vec3::Z),
            ("below", Vec3::NEG_Y),
            ("above", Vec3::Y),
        ] {
            assert!(around(side, CLEAN) > 5.0 * ahead, "{name}: {} and {ahead}", around(side, CLEAN));
        }
        assert!(ahead < 0.3, "{ahead}");
    }

    /// Over 30 degrees around the right side, or around the left one as a mirror has it.
    fn abeam(across: f32, given_away: GivenAway) -> f32 {
        let looks = (0..900).map(|step| {
            // Evenly over the cone, by the golden angle
            let (turn, along) = (step as f32 * 2.399_963, 1.0 - 0.134 * (step as f32 + 0.5) / 900.0);
            let off = (1.0 - along * along).sqrt();

            seen(Vec3::new(across * along, off * turn.cos(), off * turn.sin()), given_away)
        });

        looks.sum::<f32>() / 900.0
    }

    #[test]
    fn is_much_the_same_from_the_left_and_the_right() {
        for given_away in [CLEAN, PYLONS] {
            let (left, right) = (abeam(-1.0, given_away), abeam(1.0, given_away));

            // The model's sides differ a little, and each was captured
            assert!((left / right - 1.0).abs() < 0.15, "{left} and {right}");
        }
    }

    #[test]
    fn is_the_same_from_any_distance() {
        let towards = Vec3::new(0.4, -0.2, -0.7);

        assert_eq!(seen(towards, CLEAN), seen(towards * 60_000.0, CLEAN));
    }

    #[test]
    fn the_bay_shows_from_ahead_and_below_and_not_from_above() {
        let open = GivenAway { is_bay_open: true, ..CLEAN };

        assert!(around(Vec3::NEG_Z, open) > 5.0 * around(Vec3::NEG_Z, CLEAN));
        assert!(around(Vec3::NEG_Y, open) > around(Vec3::NEG_Y, CLEAN));

        let [above, above_open] = [CLEAN, open].map(|given_away| around(Vec3::Y, given_away));
        assert!((above_open / above - 1.0).abs() < 0.05, "{above} and {above_open}");
    }

    #[test]
    fn what_hangs_under_the_wings_adds_up() {
        let side = Vec3::X;
        let half = GivenAway { pylon_share: 0.5, ..CLEAN };
        let middle = f32::midpoint(seen(side, CLEAN), seen(side, PYLONS));

        assert!((seen(side, half) / middle - 1.0).abs() < 1e-4);
        assert!(seen(side, PYLONS) > seen(side, CLEAN));
        for more in [GivenAway { rack_share: 1.0, ..PYLONS }, GivenAway { heavy_share: 1.0, ..PYLONS }] {
            assert!(around(Vec3::NEG_Z, more) > around(Vec3::NEG_Z, PYLONS), "{more:?}");
        }
    }

    #[test]
    fn a_torn_wing_gives_it_away_from_all_sides() {
        let torn = GivenAway { is_torn: true, ..CLEAN };

        assert_eq!(seen(Vec3::NEG_Z, torn), seen(Vec3::NEG_Z, CLEAN) + STUMP_SQUARE_METERS);
    }

    /// Whatever hides what: a radar never finds less than nothing.
    #[test]
    fn is_never_less_than_nothing() {
        let all =
            GivenAway { pylon_share: 1.0, single_share: 0.5, heavy_share: 0.5, is_bay_open: true, ..CLEAN };

        for step in 0..2_000 {
            let (up, turn) = (step as f32 / 1_000.0 - 1.0, step as f32 * 2.4);
            let towards = glam::Quat::from_rotation_y(turn) * Vec3::NEG_Z * (1.0 - up * up).max(0.0).sqrt();
            let square_meters = seen(towards + Vec3::Y * up, all);

            assert!(square_meters.is_finite() && square_meters >= 0.0);
        }
    }
}
