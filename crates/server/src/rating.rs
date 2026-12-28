//! How good a pilot is: Glicko-2, <http://www.glicko.net/glicko/glicko2.pdf>. Beside
//! the rating it keeps how sure that is, so a newcomer finds their place in a few
//! fights, and somebody who was away for months is no longer taken at their word.
use combat::fight::Side;
use serde::Serialize;
use std::f64::consts::PI;

const START: f64 = 1500.0;
const MOST_DEVIATION: f64 = 350.0;
const START_VOLATILITY: f64 = 0.06;
/// How much a surprising result changes the volatility.
const RESTRAINT: f64 = 0.5;
/// Between the paper's own scale and the one that people know from chess.
const SCALE: f64 = 173.7178;
const CLOSE_ENOUGH: f64 = 1e-6;
const MOST_ROUNDS: u32 = 100;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rating {
    pub rating: f64,
    /// It is within twice this, almost surely
    pub deviation: f64,
    #[serde(skip)]
    pub volatility: f64,
}

impl Default for Rating {
    fn default() -> Self {
        Self { rating: START, deviation: MOST_DEVIATION, volatility: START_VOLATILITY }
    }
}

/// How a fight went for one of the two.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Score {
    Won,
    Drawn,
    Lost,
}

impl Score {
    /// For the first of the two, by who has won if anybody has.
    pub fn of_first(winner: Option<Side>) -> Self {
        match winner {
            Some(Side::One) => Self::Won,
            Some(Side::Two) => Self::Lost,
            None => Self::Drawn,
        }
    }

    fn points(self) -> f64 {
        match self {
            Self::Won => 1.0,
            Self::Drawn => 0.5,
            Self::Lost => 0.0,
        }
    }

    pub fn reversed(self) -> Self {
        match self {
            Self::Won => Self::Lost,
            Self::Drawn => Self::Drawn,
            Self::Lost => Self::Won,
        }
    }
}

impl Rating {
    /// Less sure with every day without a fight.
    pub fn after_days(self, days: f64) -> Self {
        let spread = self.deviation / SCALE;
        let deviation = (spread * spread + self.volatility * self.volatility * days.max(0.0)).sqrt();

        Self { deviation: (deviation * SCALE).min(MOST_DEVIATION), ..self }
    }

    pub fn after_fight(self, other: Self, score: Score) -> Self {
        self.after_fights(&[(other, score)])
    }

    fn after_fights(self, fights: &[(Self, Score)]) -> Self {
        let level = (self.rating - START) / SCALE;
        let spread = self.deviation / SCALE;
        let (mut information, mut surprise) = (0.0, 0.0);

        for (other, score) in fights {
            let weight = weight(other.deviation / SCALE);
            let expected = 1.0 / (1.0 + (-weight * (level - (other.rating - START) / SCALE)).exp());
            information += weight * weight * expected * (1.0 - expected);
            surprise += weight * (score.points() - expected);
        }

        let variance = 1.0 / information;
        let volatility = self.volatility_after(spread, variance, variance * surprise);
        let before = spread * spread + volatility * volatility;
        let spread = 1.0 / (1.0 / before + 1.0 / variance).sqrt();

        Self {
            rating: START + SCALE * (level + spread * spread * surprise),
            deviation: (spread * SCALE).min(MOST_DEVIATION),
            volatility,
        }
    }

    /// Step 5 of the paper: the root of its `f`, by the Illinois method.
    fn volatility_after(self, spread: f64, variance: f64, change: f64) -> f64 {
        let start = (self.volatility * self.volatility).ln();
        let (change, spread) = (change * change, spread * spread);
        let miss = |x: f64| {
            let total = spread + variance + x.exp();

            x.exp() * (change - total) / (2.0 * total * total) - (x - start) / (RESTRAINT * RESTRAINT)
        };

        let mut low = start;
        let mut high = if change > spread + variance {
            (change - spread - variance).ln()
        } else {
            let mut steps = 1.0;

            while miss(start - steps * RESTRAINT) < 0.0 {
                steps += 1.0;
            }

            start - steps * RESTRAINT
        };
        let (mut miss_low, mut miss_high) = (miss(low), miss(high));

        for _ in 0..MOST_ROUNDS {
            if (high - low).abs() <= CLOSE_ENOUGH {
                break;
            }

            let middle = low + (low - high) * miss_low / (miss_high - miss_low);
            let miss_middle = miss(middle);

            if miss_middle * miss_high <= 0.0 {
                (low, miss_low) = (high, miss_high);
            } else {
                miss_low /= 2.0;
            }

            (high, miss_high) = (middle, miss_middle);
        }

        (low / 2.0).exp()
    }
}

/// How much the result against somebody counts, by how sure their own rating is.
fn weight(spread: f64) -> f64 {
    1.0 / (1.0 + 3.0 * spread * spread / (PI * PI)).sqrt()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rated(rating: f64, deviation: f64) -> Rating {
        Rating { rating, deviation, ..Rating::default() }
    }

    #[test]
    fn agrees_with_the_example_in_the_paper() {
        let after = rated(1500.0, 200.0).after_fights(&[
            (rated(1400.0, 30.0), Score::Won),
            (rated(1550.0, 100.0), Score::Lost),
            (rated(1700.0, 300.0), Score::Lost),
        ]);

        assert!((after.rating - 1464.06).abs() < 0.01, "{after:?}");
        assert!((after.deviation - 151.52).abs() < 0.01, "{after:?}");
        assert!((after.volatility - 0.05999).abs() < 0.00001, "{after:?}");
    }

    #[test]
    fn a_win_is_worth_more_against_somebody_better() {
        let own = rated(1500.0, 80.0);
        let gain = |other: f64| own.after_fight(rated(other, 80.0), Score::Won).rating - own.rating;

        assert!(gain(1800.0) > gain(1500.0) && gain(1500.0) > gain(1200.0) && gain(1200.0) > 0.0);
        assert_eq!(own.after_fight(own, Score::Drawn).rating.round(), 1500.0);
    }

    #[test]
    fn time_away_makes_it_less_sure() {
        let own = rated(1700.0, 60.0);

        assert_eq!(own.after_days(0.0).rating, 1700.0);
        assert!(own.after_days(100.0).deviation > 100.0);
        assert_eq!(own.after_days(1e6).deviation, MOST_DEVIATION);
    }

    #[test]
    fn stays_sound_however_lopsided() {
        let mut one = Rating::default();
        let mut other = Rating::default();

        for _ in 0..2000 {
            (one, other) = (one.after_fight(other, Score::Won), other.after_fight(one, Score::Lost));
            assert!(one.rating.is_finite() && one.deviation > 0.0 && one.volatility.is_finite(), "{one:?}");
        }

        assert!(one.rating > other.rating + 500.0);
    }
}
