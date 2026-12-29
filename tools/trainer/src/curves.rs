//! The learning curves: a line in `curves.csv` for every round, and `curves.html`, which
//! draws them. The page needs nothing else, and loads again by itself while training runs.
use std::fmt::Write;
use std::fs;
use std::io::{self, Write as _};
use std::path::{Path, PathBuf};

/// The columns of the file, in order.
pub const COLUMNS: [&str; 41] = [
    "choices",
    "seconds",
    "win_share",
    "draw_share",
    "return",
    "fight_seconds",
    "entropy",
    "policy_loss",
    "value_loss",
    "explained_variance",
    "kl",
    "clip_fraction",
    "dogfight_rookie",
    "dogfight_veteran",
    "dogfight_ace",
    "bvr_rookie",
    "bvr_veteran",
    "bvr_ace",
    "two_on_two",
    "four_on_four",
    "free_for_all",
    "entropy_turn",
    "entropy_climb",
    "entropy_mark",
    "entropy_power",
    "entropy_pull",
    "entropy_launch",
    "entropy_decoys",
    "entropy_target",
    "entropy_missile",
    "entropy_gun",
    "new_ways_share",
    "reward_hull",
    "reward_place",
    "reward_missiles",
    "reward_decoys",
    "reward_kills",
    "reward_waiting",
    "reward_end",
    "against_start",
    "against_start_draws",
];

/// The numbers of one round. Those that were not measured in it are NaN, and left empty.
pub type Row = [f64; COLUMNS.len()];

/// One chart: its title, what to look for, and the columns in it.
const CHARTS: [(&str, &str, &[&str]); 15] = [
    (
        "Dogfight: share won in test fights",
        "The one that matters. A draw counts half. 0.5 is as good as the bot it faces.",
        &["dogfight_rookie", "dogfight_veteran", "dogfight_ace"],
    ),
    (
        "BVR: share won in test fights",
        "The same, beyond visual range.",
        &["bvr_rookie", "bvr_veteran", "bvr_ace"],
    ),
    (
        "Many jets: share won in test fights",
        "Against aces. 0.5 is as good as they are in teams, and 0.25 in the free-for-all of four.",
        &["two_on_two", "four_on_four", "free_for_all"],
    ),
    (
        "Return per fight",
        "The sum of the rewards. It mixes easy and hard opponents, so it is no score.",
        &["return"],
    ),
    (
        "In training: won and drawn",
        "Against the scripted bots and earlier selves. It hovers, as the opponents get better too.",
        &["win_share", "draw_share"],
    ),
    ("Entropy", "How undecided the policy is. It should fall slowly. A crash early on is bad.", &["entropy"]),
    (
        "Explained variance",
        "How much of the return the critic foresees. 1 is all of it, 0 is nothing.",
        &["explained_variance"],
    ),
    ("Value loss", "The critic's mean squared error.", &["value_loss"]),
    ("Policy loss", "PPO's clipped objective. Its size says little by itself.", &["policy_loss"]),
    (
        "KL and clip fraction",
        "How far each round moves the policy. Spikes mean steps that are too large.",
        &["kl", "clip_fraction"],
    ),
    (
        "Against where it began",
        "Duels with the model that the run started from. Above 0.5 it has learned something.",
        &["against_start", "against_start_draws"],
    ),
    (
        "Entropy by head",
        "A head that stays near its most is one that nothing is learned for.",
        &[
            "entropy_turn",
            "entropy_climb",
            "entropy_mark",
            "entropy_power",
            "entropy_pull",
            "entropy_launch",
            "entropy_decoys",
            "entropy_target",
            "entropy_missile",
            "entropy_gun",
        ],
    ),
    (
        "Choices with a way that older models lack",
        "Should settle. If it climbs while the wins fall, it is only trying them out.",
        &["new_ways_share"],
    ),
    (
        "Reward per fight, by what for",
        "Where the return comes from. Waiting far below 0 means fights that drag on.",
        &[
            "reward_hull",
            "reward_place",
            "reward_missiles",
            "reward_decoys",
            "reward_kills",
            "reward_waiting",
            "reward_end",
        ],
    ),
    ("Length of a fight, seconds", "Short can be quick kills, or flying into trouble.", &["fight_seconds"]),
];
const COLOURS: [&str; 10] = [
    "#2f7ed8", "#e8871e", "#2e9e5b", "#c0392b", "#8e44ad", "#16a5a5", "#b8860b", "#d94f8c", "#555555",
    "#7a5230",
];

const WIDTH: f64 = 560.0;
const HEIGHT: f64 = 260.0;
const LEFT: f64 = 52.0;
const RIGHT: f64 = 12.0;
const TOP: f64 = 50.0;
const BOTTOM: f64 = 24.0;

pub struct Curves {
    folder: PathBuf,
    rows: Vec<Row>,
}

impl Curves {
    /// Goes on with what the folder has, or begins anew.
    pub fn open(folder: &Path, is_resumed: bool) -> io::Result<Self> {
        fs::create_dir_all(folder)?;
        let file = folder.join("curves.csv");
        let rows = if is_resumed { read(&file) } else { Vec::new() };
        let mut curves = Self { folder: folder.to_owned(), rows: Vec::new() };
        fs::write(&file, COLUMNS.join(",") + "\n")?;

        for row in rows {
            curves.add(row)?;
        }

        Ok(curves)
    }

    /// Where the last run got to, in choices and seconds.
    pub fn reached(&self) -> (usize, f64) {
        self.rows.last().map_or((0, 0.0), |row| (row[0] as usize, row[1]))
    }

    pub fn add(&mut self, row: Row) -> io::Result<()> {
        let line: Vec<String> = row
            .iter()
            .map(|value| if value.is_finite() { value.to_string() } else { String::new() })
            .collect();
        let mut file = fs::OpenOptions::new().append(true).open(self.folder.join("curves.csv"))?;
        writeln!(file, "{}", line.join(","))?;
        self.rows.push(row);

        Ok(())
    }

    pub fn draw(&self) -> io::Result<()> {
        fs::write(self.folder.join("curves.html"), page(&self.rows))
    }
}

fn read(file: &Path) -> Vec<Row> {
    let text = fs::read_to_string(file).unwrap_or_default();

    text.lines()
        .skip(1)
        .filter_map(|line| {
            let mut values: Vec<f64> = line.split(',').map(|word| word.parse().unwrap_or(f64::NAN)).collect();
            // A run from before there were as many columns goes on with the rest left empty
            values.resize(COLUMNS.len(), f64::NAN);

            Row::try_from(values).ok()
        })
        .collect()
}

pub fn page(rows: &[Row]) -> String {
    let mut page = String::from(
        "<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=30><title>Learning curves</title>\
         <style>body{font:14px system-ui,sans-serif;margin:20px;background:#fff;color:#1a1a1a}\
         main{display:flex;flex-wrap:wrap;gap:20px}section{width:560px}h2{font-size:15px;margin:0}\
         p{margin:2px 0 6px;color:#555;min-height:34px}svg text{font-size:11px;fill:#555}</style>\
         <h1>Learning curves</h1><main>",
    );

    for (title, about, columns) in CHARTS {
        let _ = write!(page, "<section><h2>{title}</h2><p>{about}</p>{}</section>", chart(rows, columns));
    }

    page + "</main>\n"
}

/// The points of one column, against the choices made.
fn series(rows: &[Row], name: &str) -> Vec<(f64, f64)> {
    let Some(column) = COLUMNS.iter().position(|column| *column == name) else { return Vec::new() };

    rows.iter().map(|row| (row[0], row[column])).filter(|(_, value)| value.is_finite()).collect()
}

/// Each point as the mean of those about it, to see through the noise.
fn smoothed(points: &[(f64, f64)]) -> Vec<(f64, f64)> {
    let reach = points.len() / 100;

    (0..points.len())
        .map(|place| {
            let about = &points[place.saturating_sub(reach)..(place + reach + 1).min(points.len())];

            (points[place].0, about.iter().map(|point| point.1).sum::<f64>() / about.len() as f64)
        })
        .collect()
}

fn chart(rows: &[Row], columns: &[&str]) -> String {
    let lines: Vec<_> = columns.iter().map(|name| (name, smoothed(&series(rows, name)))).collect();
    let values = lines.iter().flat_map(|(_, points)| points.iter().map(|point| point.1));
    let (mut low, mut high) =
        values.fold((0.0_f64, f64::MIN), |(low, high), value| (low.min(value), high.max(value)));

    if high <= low {
        (low, high) = (low, low + 1.0);
    }

    // Shares are drawn on the same scale, to compare the charts
    if columns.iter().all(|name| {
        name.starts_with("dogfight")
            || name.starts_with("bvr")
            || name.contains("_on_")
            || *name == "free_for_all"
    }) {
        (low, high) = (0.0, 1.0);
    }

    let most = rows.last().map_or(1.0, |row| row[0]).max(1.0);
    let x = |choices: f64| LEFT + choices / most * (WIDTH - LEFT - RIGHT);
    let y = |value: f64| TOP + (high - value) / (high - low) * (HEIGHT - TOP - BOTTOM);
    let mut svg = format!("<svg width={WIDTH} height={HEIGHT}>");

    for step in 0..=4 {
        let value = low + (high - low) * f64::from(step) / 4.0;
        let at = y(value);
        let _ = write!(
            svg,
            "<line x1={LEFT} x2={} y1={at:.1} y2={at:.1} stroke=\"#e4e4e4\"/><text x={} y={:.1} text-anchor=end>{value:.2}</text>",
            WIDTH - RIGHT,
            LEFT - 6.0,
            at + 4.0,
        );
    }

    let _ = write!(
        svg,
        "<text x={LEFT} y={0}>0</text><text x={1} y={0} text-anchor=end>{2:.1} M choices</text>",
        HEIGHT - 6.0,
        WIDTH - RIGHT,
        most / 1e6,
    );

    for (place, (name, points)) in lines.iter().enumerate() {
        let colour = COLOURS[place % COLOURS.len()];
        let path: Vec<String> =
            points.iter().map(|&(choices, value)| format!("{:.1},{:.1}", x(choices), y(value))).collect();
        let _ = write!(
            svg,
            "<polyline fill=none stroke=\"{colour}\" stroke-width=1.8 points=\"{}\"/>\
             <text x={} y={} style=\"fill:{colour};font-weight:600\">{name}</text>",
            path.join(" "),
            LEFT + (place % 3) as f64 * 165.0,
            10.0 + (place / 3) as f64 * 12.0,
        );
    }

    svg + "</svg>"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_its_rows_and_draws_only_what_was_measured() {
        let folder = std::env::temp_dir().join(format!("curves-{}", std::process::id()));
        let mut row = [f64::NAN; COLUMNS.len()];
        row[0] = 1000.0;
        row[1] = 2.0;
        row[6] = 8.0;
        Curves::open(&folder, false).unwrap().add(row).unwrap();
        let curves = Curves::open(&folder, true).unwrap();

        assert_eq!(curves.reached(), (1000, 2.0));
        assert!(series(&curves.rows, "dogfight_ace").is_empty());
        assert_eq!(series(&curves.rows, "entropy"), [(1000.0, 8.0)]);
        assert!(!page(&curves.rows).contains("NaN"));
        fs::remove_dir_all(folder).unwrap();
    }
}
