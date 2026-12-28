//! How large the jet is to a radar, its radar cross-section, by the direction it is seen
//! from. The numbers are those of `rcs/jet.csv`, whose format `rcs/README.md` tells.
// Until the sensors ask for it
#![allow(dead_code)]
use glam::Vec3;
use libm::{atan2f, hypotf, powf};
use std::cmp::Ordering;
use std::fmt;
use std::ops::RangeInclusive;
use std::sync::OnceLock;

const HEADER: [&str; 3] = ["azimuth_degrees", "elevation_degrees", "dbsm"];
const AZIMUTHS_DEGREES: RangeInclusive<f32> = -180.0..=360.0;
/// A file with no azimuth out of these gives the right side only.
const RIGHT_SIDE_DEGREES: RangeInclusive<f32> = 0.0..=180.0;
const ELEVATIONS_DEGREES: RangeInclusive<f32> = -90.0..=90.0;
const DBSM: RangeInclusive<f32> = -100.0..=100.0;
/// A grid of half a degree, all round.
const MOST_ROWS: usize = 721 * 361;
const FULL_TURN_DEGREES: f32 = 360.0;

/// What is wrong with a file. Lines are counted from 1, comments too.
#[derive(Clone, Debug, PartialEq)]
pub enum RcsError {
    NoHeader {
        line: usize,
    },
    MissingCell {
        line: usize,
        column: &'static str,
    },
    NotANumber {
        line: usize,
        column: &'static str,
        cell: String,
    },
    OutOfRange {
        line: usize,
        column: &'static str,
        value: f32,
    },
    Duplicate {
        line: usize,
        first_line: usize,
    },
    TooManyRows {
        line: usize,
    },
    NoRows,
    /// No line has it, so it is told by its direction.
    MissingSample {
        azimuth_degrees: f32,
        elevation_degrees: f32,
    },
    MoreThanOneTurn {
        from_degrees: f32,
        to_degrees: f32,
    },
}

impl fmt::Display for RcsError {
    fn fmt(&self, out: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::NoHeader { line } => write!(out, "line {line}: expected the header {}", HEADER.join(",")),
            Self::MissingCell { line, column } => write!(out, "line {line}: {column} is missing"),
            Self::NotANumber { line, column, cell } => {
                write!(out, "line {line}: {column} is not a number: {cell:?}")
            }
            Self::OutOfRange { line, column, value } => {
                write!(out, "line {line}: {column} is out of range: {value}")
            }
            Self::Duplicate { line, first_line } => {
                write!(out, "line {line}: the same direction as line {first_line}")
            }
            Self::TooManyRows { line } => write!(out, "line {line}: more than {MOST_ROWS} rows"),
            Self::NoRows => write!(out, "no rows"),
            Self::MissingSample { azimuth_degrees, elevation_degrees } => write!(
                out,
                "not a full grid: no row for azimuth {azimuth_degrees}, elevation {elevation_degrees}"
            ),
            Self::MoreThanOneTurn { from_degrees, to_degrees } => {
                write!(out, "azimuths go round more than once, from {from_degrees} to {to_degrees}")
            }
        }
    }
}

impl std::error::Error for RcsError {}

/// A row of the file.
struct Sample {
    line: usize,
    azimuth_degrees: f32,
    elevation_degrees: f32,
    dbsm: f32,
}

impl Sample {
    fn parse(line: usize, text: &str) -> Result<Self, RcsError> {
        let mut cells = text.split(',');
        let mut read = |column, range| read_cell(line, column, cells.next(), range);

        Ok(Self {
            line,
            azimuth_degrees: read(HEADER[0], AZIMUTHS_DEGREES)?,
            elevation_degrees: read(HEADER[1], ELEVATIONS_DEGREES)?,
            dbsm: read(HEADER[2], DBSM)?,
        })
    }

    /// Elevation by elevation, and from the least azimuth to the greatest in each.
    fn grid_order(&self, other: &Self) -> Ordering {
        self.elevation_degrees
            .total_cmp(&other.elevation_degrees)
            .then(self.azimuth_degrees.total_cmp(&other.azimuth_degrees))
    }
}

fn read_cell(
    line: usize,
    column: &'static str,
    cell: Option<&str>,
    range: RangeInclusive<f32>,
) -> Result<f32, RcsError> {
    let cell = cell.map(str::trim).filter(|cell| !cell.is_empty());
    let cell = cell.ok_or(RcsError::MissingCell { line, column })?;
    let value = cell.parse::<f32>().ok().filter(|value| !value.is_nan());
    let value = value.ok_or_else(|| RcsError::NotANumber { line, column, cell: cell.to_owned() })?;

    if !range.contains(&value) {
        return Err(RcsError::OutOfRange { line, column, value });
    }

    // So that -0 is the same direction as 0
    Ok(value + 0.0)
}

fn is_header(text: &str) -> bool {
    let mut cells = text.split(',').map(str::trim);

    HEADER.iter().all(|column| cells.next() == Some(column))
}

fn read_samples(text: &str) -> Result<Vec<Sample>, RcsError> {
    let mut lines = text
        .lines()
        .enumerate()
        .map(|(at, text)| (at + 1, text.trim()))
        .filter(|(_, text)| !text.is_empty() && !text.starts_with('#'));
    let (line, header) = lines.next().ok_or(RcsError::NoRows)?;

    if !is_header(header) {
        return Err(RcsError::NoHeader { line });
    }

    let mut samples = Vec::new();

    for (line, text) in lines {
        if samples.len() == MOST_ROWS {
            return Err(RcsError::TooManyRows { line });
        }

        samples.push(Sample::parse(line, text)?);
    }

    if samples.is_empty() { Err(RcsError::NoRows) } else { Ok(samples) }
}

/// Every value there is, once, from the least to the greatest.
fn axis(values: impl Iterator<Item = f32>) -> Vec<f32> {
    let mut axis: Vec<f32> = values.collect();

    axis.sort_unstable_by(f32::total_cmp);
    axis.dedup();
    axis
}

/// Whether samples in the grid's order have one for each azimuth at each elevation.
fn check_grid(samples: &[Sample], azimuths: &[f32], elevations: &[f32]) -> Result<(), RcsError> {
    let twice = samples.windows(2).find(|pair| pair[0].grid_order(&pair[1]).is_eq());

    if let Some([first, second]) = twice {
        return Err(RcsError::Duplicate { line: second.line, first_line: first.line });
    }

    let mut samples = samples.iter();

    for &elevation_degrees in elevations {
        for &azimuth_degrees in azimuths {
            let is_there = samples.next().is_some_and(|sample| {
                sample.azimuth_degrees == azimuth_degrees && sample.elevation_degrees == elevation_degrees
            });

            if !is_there {
                return Err(RcsError::MissingSample { azimuth_degrees, elevation_degrees });
            }
        }
    }

    Ok(())
}

/// A place on an axis: the samples on both sides of it, and how far it is to the second.
struct Place {
    low: usize,
    high: usize,
    share: f32,
}

impl Place {
    /// Past an end of the axis, it is that end.
    fn find(axis: &[f32], value: f32) -> Self {
        let above = axis.partition_point(|&sample| sample <= value);
        let (low, high) = (above.saturating_sub(1), above.min(axis.len() - 1));
        let share = if low < high { (value - axis[low]) / (axis[high] - axis[low]) } else { 0.0 };

        Self { low, high, share }
    }

    fn mix(&self, read: impl Fn(usize) -> f32) -> f32 {
        read(self.low) * (1.0 - self.share) + read(self.high) * self.share
    }
}

pub struct Rcs {
    /// Both from the least to the greatest. Unless the jet is symmetric, the azimuths are
    /// a whole turn, whose last is the first again.
    azimuths_degrees: Vec<f32>,
    elevations_degrees: Vec<f32>,
    /// Elevation by elevation, a value for each azimuth.
    dbsm: Vec<f32>,
    is_symmetric: bool,
}

impl Rcs {
    /// The jet's own, read when it is first asked for.
    pub fn get() -> &'static Self {
        static RCS: OnceLock<Rcs> = OnceLock::new();

        RCS.get_or_init(|| {
            Self::parse(include_str!("../rcs/jet.csv")).unwrap_or_else(|error| panic!("rcs/jet.csv: {error}"))
        })
    }

    pub fn parse(text: &str) -> Result<Self, RcsError> {
        let mut samples = read_samples(text)?;
        // A stable sort, so that the second of two duplicates is the later line
        samples.sort_by(Sample::grid_order);

        let azimuths = axis(samples.iter().map(|sample| sample.azimuth_degrees));
        let elevations = axis(samples.iter().map(|sample| sample.elevation_degrees));
        let (first, last) = (azimuths[0], azimuths[azimuths.len() - 1]);

        check_grid(&samples, &azimuths, &elevations)?;

        if last - first > FULL_TURN_DEGREES {
            return Err(RcsError::MoreThanOneTurn { from_degrees: first, to_degrees: last });
        }

        let rcs = Self {
            is_symmetric: azimuths.iter().all(|azimuth| RIGHT_SIDE_DEGREES.contains(azimuth)),
            azimuths_degrees: azimuths,
            elevations_degrees: elevations,
            dbsm: samples.iter().map(|sample| sample.dbsm).collect(),
        };
        let is_open = !rcs.is_symmetric && last - first < FULL_TURN_DEGREES;

        Ok(if is_open { rcs.closed() } else { rcs })
    }

    /// The same with its first azimuth once more at the end, a turn later.
    fn closed(mut self) -> Self {
        let columns = self.azimuths_degrees.len();

        self.dbsm =
            self.dbsm.chunks_exact(columns).flat_map(|row| row.iter().chain(row.first())).copied().collect();
        self.azimuths_degrees.push(self.azimuths_degrees[0] + FULL_TURN_DEGREES);
        self
    }

    /// The jet's size to a radar that is in this direction from it, in the jet's own axes.
    /// It may be of any length. Without a direction, it is as seen from the nose.
    pub fn square_meters(&self, towards_radar: Vec3) -> f32 {
        let towards = towards_radar.normalize_or(Vec3::NEG_Z);
        // Not -z, whose -0 would be the tail for a radar straight above
        let azimuth = atan2f(towards.x, 0.0 - towards.z).to_degrees();
        let elevation = atan2f(towards.y, hypotf(towards.x, towards.z)).to_degrees();

        powf(10.0, self.dbsm(azimuth, elevation) / 10.0)
    }

    /// Straight between the four samples round a direction, in decibels.
    fn dbsm(&self, azimuth_degrees: f32, elevation_degrees: f32) -> f32 {
        let column = Place::find(&self.azimuths_degrees, self.on_axis(azimuth_degrees));
        let row = Place::find(&self.elevations_degrees, elevation_degrees);
        let columns = self.azimuths_degrees.len();

        row.mix(|row| column.mix(|column| self.dbsm[row * columns + column]))
    }

    /// The same azimuth, from -180 to 180, as the file counts it.
    fn on_axis(&self, azimuth_degrees: f32) -> f32 {
        if self.is_symmetric {
            return azimuth_degrees.abs();
        }

        let first = self.azimuths_degrees[0];

        first + (azimuth_degrees - first).rem_euclid(FULL_TURN_DEGREES)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use libm::{cosf, sinf};

    const RIGHT: Vec3 = Vec3::X;
    const NOSE: Vec3 = Vec3::NEG_Z;
    const TAIL: Vec3 = Vec3::Z;

    fn file(rows: &[&str]) -> String {
        format!("# a comment\n{}\n{}\n", HEADER.join(","), rows.join("\n"))
    }

    fn read(rows: &[&str]) -> Rcs {
        Rcs::parse(&file(rows)).unwrap()
    }

    fn error(rows: &[&str]) -> RcsError {
        Rcs::parse(&file(rows)).err().expect("a broken file")
    }

    fn towards(azimuth_degrees: f32, elevation_degrees: f32) -> Vec3 {
        let (azimuth, elevation) = (azimuth_degrees.to_radians(), elevation_degrees.to_radians());
        let level = cosf(elevation);

        Vec3::new(sinf(azimuth) * level, sinf(elevation), -cosf(azimuth) * level)
    }

    fn assert_near(value: f32, expected: f32) {
        assert!((value - expected).abs() < 0.001 * expected.abs().max(1.0), "{value}, not {expected}");
    }

    #[test]
    fn is_faint_from_the_nose_and_bright_from_the_side() {
        let rcs = Rcs::get();
        let (nose, side, tail) = (rcs.square_meters(NOSE), rcs.square_meters(RIGHT), rcs.square_meters(TAIL));

        assert!(nose < tail && tail < side, "{nose}, {tail}, {side}");
        assert!(rcs.square_meters(Vec3::Y) > tail);
        assert!(rcs.square_meters(Vec3::NEG_Y) > tail);
    }

    #[test]
    fn is_the_same_from_the_left_and_the_right_of_a_symmetric_jet() {
        let rcs = read(&["0,0,-13", "90,0,9", "180,0,-3"]);

        for azimuth in 0..=180 {
            let right = towards(azimuth as f32, 10.0);
            let left = right.with_x(-right.x);

            assert_eq!(rcs.square_meters(left), rcs.square_meters(right), "at {azimuth}");
        }
    }

    #[test]
    fn tells_left_from_right_and_above_from_below() {
        let rcs = read(&[
            "0,-90,0",
            "90,-90,0",
            "180,-90,0",
            "270,-90,0",
            "0,0,1",
            "90,0,2",
            "180,0,3",
            "270,0,4",
            "0,90,5",
            "90,90,5",
            "180,90,5",
            "270,90,5",
        ]);
        let seen = [Vec3::NEG_Y, NOSE, RIGHT, TAIL, Vec3::NEG_X, Vec3::Y];

        for (dbsm, direction) in seen.into_iter().enumerate() {
            assert_near(rcs.square_meters(direction), powf(10.0, dbsm as f32 / 10.0));
        }
    }

    #[test]
    fn goes_straight_from_one_sample_to_the_next_in_decibels() {
        let rcs = read(&["0,0,0", "40,0,10", "180,0,10", "0,30,20", "40,30,30", "180,30,30"]);

        assert_near(rcs.dbsm(10.0, 0.0), 2.5);
        assert_near(rcs.dbsm(0.0, 15.0), 10.0);
        assert_near(rcs.dbsm(10.0, 15.0), 12.5);
        assert_near(rcs.square_meters(towards(20.0, 0.0)), powf(10.0, 0.5));
    }

    #[test]
    fn keeps_the_last_elevation_past_it() {
        let rcs = read(&["0,-30,1", "180,-30,1", "0,30,2", "180,30,2"]);

        assert_eq!(rcs.dbsm(0.0, -90.0), 1.0);
        assert_eq!(rcs.dbsm(0.0, 90.0), 2.0);
    }

    #[test]
    fn goes_on_across_the_tail_and_the_nose() {
        let rows = ["-170,0,10", "-10,0,2", "10,0,4", "170,0,20"];
        let same_rows = ["190,0,10", "350,0,2", "10,0,4", "170,0,20"];

        for rcs in [read(&rows), read(&same_rows)] {
            assert_near(rcs.dbsm(180.0, 0.0), 15.0);
            assert_near(rcs.dbsm(-180.0, 0.0), 15.0);
            assert_near(rcs.dbsm(175.0, 0.0), 17.5);
            assert_near(rcs.dbsm(-175.0, 0.0), 12.5);
            assert_near(rcs.dbsm(0.0, 0.0), 3.0);
        }
    }

    #[test]
    fn takes_a_whole_turn_with_both_its_ends() {
        for rows in [
            ["-180,0,3", "-90,0,4", "0,0,1", "90,0,2", "180,0,3"],
            ["0,0,1", "90,0,2", "180,0,3", "270,0,4", "360,0,1"],
        ] {
            let rcs = read(&rows);

            assert_near(rcs.dbsm(180.0, 0.0), 3.0);
            assert_near(rcs.dbsm(-180.0, 0.0), 3.0);
            assert_near(rcs.dbsm(-45.0, 0.0), 2.5);
            assert_near(rcs.dbsm(135.0, 0.0), 2.5);
        }
    }

    #[test]
    fn takes_a_direction_of_any_length_and_even_none() {
        let rcs = Rcs::get();
        let nose = rcs.square_meters(NOSE);

        assert_near(rcs.square_meters(RIGHT * 12_000.0), rcs.square_meters(RIGHT));

        for nowhere in [Vec3::ZERO, -Vec3::ZERO, Vec3::NAN, Vec3::INFINITY, Vec3::new(0.0, f32::NAN, 1.0)] {
            assert_eq!(rcs.square_meters(nowhere), nose, "{nowhere}");
        }
    }

    #[test]
    fn takes_rows_in_any_order_and_leaves_out_what_it_does_not_know() {
        let ordered = read(&["0,0,1", "90,0,2", "180,0,3", "0,45,4", "90,45,5", "180,45,6"]);
        let shuffled = read(&[
            "90,45,5,HH,9.4",
            "# again",
            "180,0,3",
            "",
            "0,45,4",
            " 0 , 0 , 1 ",
            "180,45,6",
            "90,0,2,x",
        ]);

        assert_eq!(shuffled.dbsm, ordered.dbsm);
        assert_eq!(shuffled.azimuths_degrees, ordered.azimuths_degrees);
        assert_eq!(shuffled.elevations_degrees, ordered.elevations_degrees);
    }

    /// The first row of `file` is on line 3.
    #[test]
    fn tells_the_line_of_a_broken_row() {
        let not_a_number =
            |line, cell: &str| RcsError::NotANumber { line, column: "dbsm", cell: cell.to_owned() };

        assert_eq!(error(&["0,0,1", "90,0"]), RcsError::MissingCell { line: 4, column: "dbsm" });
        assert_eq!(error(&["0,,1"]), RcsError::MissingCell { line: 3, column: "elevation_degrees" });
        assert_eq!(error(&["0,0,1", "", "90,0,bright"]), not_a_number(5, "bright"));
        assert_eq!(error(&["0,0,NaN"]), not_a_number(3, "NaN"));
        assert_eq!(
            error(&["0,0,1", "0,91,1"]),
            RcsError::OutOfRange { line: 4, column: "elevation_degrees", value: 91.0 }
        );
        assert_eq!(
            error(&["0,0,-inf"]),
            RcsError::OutOfRange { line: 3, column: "dbsm", value: f32::NEG_INFINITY }
        );
        assert_eq!(error(&["90,0,1", "0,0,1", "90,0,2"]), RcsError::Duplicate { line: 5, first_line: 3 });
        assert_eq!(error(&["0,0,1", "-0,0,1"]), RcsError::Duplicate { line: 4, first_line: 3 });
        assert_eq!(error(&["0,0,1", "90,0,x"]).to_string(), "line 4: dbsm is not a number: \"x\"");
    }

    #[test]
    fn refuses_a_file_that_is_not_a_table_of_every_direction() {
        assert_eq!(Rcs::parse("").err(), Some(RcsError::NoRows));
        assert_eq!(error(&[]), RcsError::NoRows);
        assert_eq!(Rcs::parse("# no header\n0,0,1\n").err(), Some(RcsError::NoHeader { line: 2 }));
        assert_eq!(
            error(&["0,0,1", "90,0,1", "0,45,1"]),
            RcsError::MissingSample { azimuth_degrees: 90.0, elevation_degrees: 45.0 }
        );
        assert_eq!(
            error(&["-90,0,1", "0,0,1", "300,0,1"]),
            RcsError::MoreThanOneTurn { from_degrees: -90.0, to_degrees: 300.0 }
        );
    }

    #[test]
    fn refuses_more_rows_than_a_grid_of_half_a_degree() {
        let rows = vec!["0,0,1"; MOST_ROWS + 1];

        assert_eq!(error(&rows), RcsError::TooManyRows { line: MOST_ROWS + 3 });
    }

    #[test]
    fn takes_a_grid_of_one_degree() {
        let dbsm = |azimuth: i32, elevation: i32| (azimuth + elevation) as f32 / 10.0;
        let rows: Vec<String> = (-180..=180)
            .flat_map(|azimuth| (-90..=90).map(move |elevation| (azimuth, elevation)))
            .map(|(azimuth, elevation)| format!("{azimuth},{elevation},{}", dbsm(azimuth, elevation)))
            .collect();
        let rcs = read(&rows.iter().map(String::as_str).collect::<Vec<_>>());

        assert_eq!(rcs.dbsm.len(), 361 * 181);
        assert_near(rcs.dbsm(-77.0, 33.0), dbsm(-77, 33));
        assert_near(rcs.dbsm(120.5, -45.5), 7.5);
    }
}
