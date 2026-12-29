//! The dogfight's school: what each lesson asks of the pilot, and how well it was flown. The
//! page follows a lesson by it step by step, and the server flies the recording again and
//! comes to the very same stars. What the page says of a lesson is its own affair.
mod course;
mod judges;
mod lessons;
mod moment;
mod run;

use crate::bot::{Network, Skill};
use crate::fight::STEPS_PER_SECOND;
use crate::loadout::{Hardpoint, Load, Loadout};
use crate::recording::{RULES, Recording};
use crate::training::{Drill, Training};
use glam::Vec3;
use serde::ser::SerializeStruct;
use serde::{Deserialize, Serialize, Serializer};
use std::collections::BTreeMap;
use std::sync::Arc;

pub use course::Course;
pub use judges::JudgeMaker;
pub(crate) use judges::{Test, count};
pub use moment::Moment;
pub use run::{Grade, Mark, Progress, Run};

/// As long as a recording goes on.
const MOST_SECONDS: u32 = 20 * 60;

/// Every lesson, in the order that they are taught.
#[derive(Clone, Copy, Debug, Deserialize, Eq, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum LessonId {
    Gates,
    HardTurn,
    OverTheTop,
    GunPass,
    FirstCheckride,
    BreakTurn,
    YoYos,
    TwoCircle,
    OneCircle,
    Flares,
    SecondCheckride,
    Scissors,
    OverTheShoulder,
    Notch,
    LongShot,
    ThirdCheckride,
    Cobra,
    Canyon,
    GunsOnly,
    FinalExam,
}

impl LessonId {
    pub const ALL: [Self; 20] = [
        Self::Gates,
        Self::HardTurn,
        Self::OverTheTop,
        Self::GunPass,
        Self::FirstCheckride,
        Self::BreakTurn,
        Self::YoYos,
        Self::TwoCircle,
        Self::OneCircle,
        Self::Flares,
        Self::SecondCheckride,
        Self::Scissors,
        Self::OverTheShoulder,
        Self::Notch,
        Self::LongShot,
        Self::ThirdCheckride,
        Self::Cobra,
        Self::Canyon,
        Self::GunsOnly,
        Self::FinalExam,
    ];

    pub fn lesson(self) -> Lesson {
        lessons::of(self)
    }

    /// The fight that it is flown in. Without a network, the trained bot flies as an ace does.
    pub fn begin(self, seed: u64, network: Option<&Arc<Network>>) -> Training {
        Training::lesson(self.lesson(), seed, network)
    }

    /// How a recording of it went, or none if it was not passed there. Only what the pilot did
    /// and the seed are taken from it: all else goes as it does in the lesson.
    pub fn score_in(self, recording: &Recording, network: Option<&Arc<Network>>) -> Option<Score> {
        if recording.header.rules != RULES {
            return None;
        }

        let training = self.begin(recording.header.seed, network);
        let run = training.fly_again(recording, MOST_SECONDS * STEPS_PER_SECOND)?;

        Some(Score { points: run.points(), stars: run.stars() })
    }
}

/// What a lesson has brought.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
pub struct Score {
    pub points: u32,
    /// From 1 to 3
    pub stars: u32,
}

/// What there is in the air: a target, or a bot that fights back.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Setting {
    Playground {
        drill: Drill,
    },
    Train {
        skill: Skill,
        /// Whether the bot flies by the network. All others of the school fly by script.
        #[serde(skip)]
        is_by_network: bool,
    },
}

#[derive(Serialize)]
pub struct Lesson {
    pub setting: Setting,
    #[serde(serialize_with = "as_the_page_has_it")]
    pub loadout: Loadout,
    pub goals: Vec<Goal>,
}

/// A few moves that count as one, against the clock.
pub struct Goal {
    /// Within this it is perfect
    pub par_seconds: f32,
    pub moves: Vec<Move>,
}

/// One thing to do with the jet.
pub struct Move {
    pub(crate) judge: JudgeMaker,
    /// What says that the figure is spoilt, and starts again from its first move
    pub(crate) is_spoilt: Option<Test>,
}

impl Move {
    pub(crate) fn new(judge: JudgeMaker) -> Self {
        Self { judge, is_spoilt: None }
    }

    pub(crate) fn unless(self, is_spoilt: impl Fn(&Moment) -> bool + 'static) -> Self {
        Self { is_spoilt: Some(Box::new(is_spoilt)), ..self }
    }
}

impl Goal {
    /// Where its first ring is, if they stay where they are.
    fn first_place(&self) -> Option<Vec3> {
        match &self.moves.first()?.judge {
            JudgeMaker::Rings { places, .. } => places.first().copied(),
            _ => None,
        }
    }
}

impl Serialize for Goal {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut goal = serializer.serialize_struct("Goal", 3)?;
        goal.serialize_field("parSeconds", &self.par_seconds)?;
        goal.serialize_field("moves", &self.moves.len())?;
        goal.serialize_field("firstPlace", &self.first_place().map(|place| place.to_array()))?;

        goal.end()
    }
}

/// As `LoadoutRequest` reads it.
fn as_the_page_has_it<S: Serializer>(loadout: &Loadout, serializer: S) -> Result<S::Ok, S::Error> {
    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    struct Hung<'a> {
        assignment: &'a BTreeMap<Hardpoint, Load>,
        are_pylons_fitted: bool,
    }

    Hung { assignment: loadout.stores(), are_pylons_fitted: false }.serialize(serializer)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fight::{STEP_SECONDS, Side};
    use crate::jet::Controls;

    #[test]
    fn every_lesson_has_goals_and_a_name() {
        let names: Vec<String> = LessonId::ALL.iter().map(|id| serde_json::to_string(id).unwrap()).collect();
        assert_eq!((&*names[1], &*names[6], &*names[19]), ("\"hard-turn\"", "\"yo-yos\"", "\"final-exam\""));

        for id in LessonId::ALL {
            let Lesson { goals, .. } = id.lesson();
            assert!(!goals.is_empty() && goals.iter().all(|goal| !goal.moves.is_empty()), "{id:?}");
        }
    }

    /// By the seconds since it all began, and how many goals are flown.
    fn fly(id: LessonId, seconds: u32, controls: impl Fn(f32, usize) -> Controls) -> (Training, Recording) {
        let mut training = id.begin(7, None);
        training.fight.be_ready(Side::One);

        for step in 0..seconds * STEPS_PER_SECOND {
            let goals = training.run().unwrap().marks().len();
            training.fight.control(Side::One, step, controls(step as f32 * STEP_SECONDS, goals));
            training.step();
        }
        let recording = Recording::read(&training.fight.recording().unwrap()).unwrap();

        (training, recording)
    }

    #[test]
    fn whoever_only_flies_along_has_passed_nothing() {
        for id in LessonId::ALL {
            let straight = |_, _| Controls { throttle: 0.8, ..Controls::default() };
            assert_eq!(id.score_in(&fly(id, 25, straight).1, None), None, "{id:?}");
        }
    }

    #[test]
    fn comes_to_the_same_score_when_it_is_flown_again() {
        // On edge and pulling, and easing off for the third goal: that is all it takes
        let turn = |seconds: f32, goals: usize| Controls {
            roll: if (5.0..5.6).contains(&seconds) { 1.0 } else { 0.0 },
            pitch: if seconds < 6.0 || goals == 2 { 0.0 } else { 1.0 },
            throttle: 1.1,
            ..Controls::default()
        };
        let (training, recording) = fly(LessonId::HardTurn, 100, turn);
        let run = training.run().unwrap();
        assert!(run.is_passed(), "{:?}", run.marks());

        let score = LessonId::HardTurn.score_in(&recording, None).expect("it was passed");
        assert_eq!(score, Score { points: run.points(), stars: run.stars() });
        assert_eq!(LessonId::Gates.score_in(&recording, None), None, "it is another lesson's");
    }

    #[test]
    fn takes_none_that_was_flown_by_other_rules() {
        let (_, mut recording) = fly(LessonId::HardTurn, 6, |_, _| Controls::default());
        recording.header.rules = "others".into();
        assert_eq!(LessonId::HardTurn.score_in(&recording, None), None);
    }
}
