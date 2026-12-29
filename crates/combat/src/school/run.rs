//! One lesson as it is flown: what is to be done now, and what it has brought.
use super::course::Course;
use super::judges::{Judge, JudgeMaker};
use super::moment::Moment;
use super::{Goal, Lesson, Move};
use crate::fight::{Ending, Event, Fight, Outcome, STEP_SECONDS, Side};
use crate::view::rounded;
use serde::Serialize;

const MOST_POINTS: f32 = 1_000.0;
const LEAST_POINTS: f32 = 300.0;
/// Each perfect goal after another is worth so much more.
const STREAK_STEP: f32 = 0.25;
const MOST_TIMES: f32 = 2.0;
/// Of all there is to get, for the third star and the second.
const THREE_STARS: f32 = 0.85;
const TWO_STARS: f32 = 0.5;

/// How well one goal was flown.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum Grade {
    Perfect,
    Good,
    Done,
}

/// How a goal went.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Mark {
    pub grade: Grade,
    pub points: u32,
    /// How many times its points a perfect goal is worth, by the streak that it is in
    pub times: f32,
    #[serde(serialize_with = "rounded")]
    pub seconds: f32,
}

impl Mark {
    /// `streak` is how many perfect goals in a row came right before.
    fn of(seconds: f32, par_seconds: f32, streak: u32) -> Self {
        let grade = if seconds <= par_seconds {
            Grade::Perfect
        } else if seconds <= par_seconds * 2.0 {
            Grade::Good
        } else {
            Grade::Done
        };
        let streak = if grade == Grade::Perfect { streak } else { 0 };
        let times = (1.0 + streak as f32 * STREAK_STEP).min(MOST_TIMES);
        let late = ((seconds - par_seconds) / (par_seconds * 2.0)).clamp(0.0, 1.0);
        let points = (MOST_POINTS - (MOST_POINTS - LEAST_POINTS) * late) * times;

        Self { grade, points: libm::roundf(points / 10.0) as u32 * 10, times, seconds }
    }
}

/// All the points of a lesson with so many goals, flown without a flaw.
fn most_points(goals: usize) -> u32 {
    (0..goals).map(|streak| Mark::of(0.0, 1.0, streak as u32).points).sum()
}

pub struct Run {
    lesson: Lesson,
    moment: Moment,
    marks: Vec<Mark>,
    /// The number of the move in the goal that is on
    at_move: usize,
    /// Into that goal
    steps: u32,
    /// How much of the move is done, from 0 to 1
    share: f32,
    judging: Option<Judging>,
}

enum Judging {
    By(Judge),
    Through(Course),
}

impl Judging {
    fn begin(maker: &JudgeMaker, moment: &Moment) -> Self {
        match maker {
            JudgeMaker::By(make) => Self::By(make(moment)),
            JudgeMaker::Gates(plan) => Self::Through(Course::planned(plan.clone(), moment)),
            JudgeMaker::Rings { places, radius_meters } => {
                Self::Through(Course::fixed(places, *radius_meters, moment))
            }
        }
    }

    fn advance(&mut self, moment: &Moment) -> f32 {
        match self {
            Self::By(judge) => judge(moment),
            Self::Through(course) => course.advance(moment),
        }
    }
}

/// What the page is told of a lesson that is on.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress<'a> {
    marks: &'a [Mark],
    #[serde(rename = "move")]
    at_move: usize,
    #[serde(serialize_with = "rounded")]
    share: f32,
    /// Into the goal that is on
    #[serde(serialize_with = "rounded")]
    seconds: f32,
    /// None until it is passed
    stars: Option<u32>,
    /// The rings that are flown through now, if there are any
    course: Option<&'a Course>,
}

impl Run {
    pub fn new(lesson: Lesson) -> Self {
        Self {
            lesson,
            moment: Moment::new(),
            marks: Vec::new(),
            at_move: 0,
            steps: 0,
            share: 0.0,
            judging: None,
        }
    }

    pub fn marks(&self) -> &[Mark] {
        &self.marks
    }

    pub fn points(&self) -> u32 {
        self.marks.iter().map(|mark| mark.points).sum()
    }

    pub fn stars(&self) -> u32 {
        let share = self.points() as f32 / most_points(self.lesson.goals.len()) as f32;

        if share >= THREE_STARS {
            3
        } else if share >= TWO_STARS {
            2
        } else {
            1
        }
    }

    /// For all goals so far.
    pub fn seconds(&self) -> f32 {
        self.marks.iter().map(|mark| mark.seconds).sum()
    }

    /// Whether all goals are flown.
    pub fn is_passed(&self) -> bool {
        self.goal().is_none()
    }

    pub fn progress(&self) -> Progress<'_> {
        Progress {
            marks: &self.marks,
            at_move: self.at_move,
            share: self.share,
            seconds: self.steps as f32 * STEP_SECONDS,
            stars: self.is_passed().then(|| self.stars()),
            course: match &self.judging {
                Some(Judging::Through(course)) => Some(course),
                _ => None,
            },
        }
    }

    fn goal(&self) -> Option<&Goal> {
        self.lesson.goals.get(self.marks.len())
    }

    /// Takes in the step that was just flown, and what was heard of it.
    pub(crate) fn follow(&mut self, fight: &Fight, events: &[Event]) {
        // Read also while nothing counts yet, so that nobody is judged by how it was before
        self.moment.read(fight);
        events.iter().for_each(|event| self.moment.hear(event));

        if fight.is_live() {
            self.advance();
        }
        // The fight itself is won, which is all that a checkride asks
        if let Some(Outcome { winner: Some(Side::One), ending }) = fight.outcome()
            && ending != Ending::Forfeited
            && !self.is_passed()
        {
            self.finish_goal();
        }
    }

    fn advance(&mut self) {
        let Some(goal) = self.lesson.goals.get(self.marks.len()) else { return };
        let Move { judge, is_spoilt } = &goal.moves[self.at_move];
        let judging = self.judging.get_or_insert_with(|| Judging::begin(judge, &self.moment));

        self.steps += 1;
        self.share = judging.advance(&self.moment);

        if self.share >= 1.0 {
            if self.at_move + 1 < goal.moves.len() {
                self.go_to_move(self.at_move + 1);
            } else {
                self.finish_goal();
            }
        } else if is_spoilt.as_ref().is_some_and(|is_spoilt| is_spoilt(&self.moment)) {
            // Back to the first move of the goal, while its clock runs on
            self.go_to_move(0);
        }
    }

    fn go_to_move(&mut self, at_move: usize) {
        self.at_move = at_move;
        self.judging = None;
        self.share = 0.0;
    }

    fn finish_goal(&mut self) {
        let Some(goal) = self.goal() else { return };
        let streak = self.marks.iter().rev().take_while(|mark| mark.grade == Grade::Perfect).count();
        let mark = Mark::of(self.steps as f32 * STEP_SECONDS, goal.par_seconds, streak as u32);

        self.marks.push(mark);
        self.steps = 0;
        self.go_to_move(0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn points_are_fewer_the_later_and_never_none() {
        assert_eq!(Mark::of(5.0, 10.0, 0).points, 1_000);
        assert_eq!(Mark::of(20.0, 10.0, 4).points, 650);
        assert_eq!(Mark::of(500.0, 10.0, 0).points, 300);
    }

    #[test]
    fn points_grow_with_each_perfect_goal_after_another() {
        let points = [0, 1, 2, 9].map(|streak| Mark::of(1.0, 10.0, streak).points);
        assert_eq!(points, [1_000, 1_250, 1_500, 2_000]);
        assert_eq!(most_points(4), 1_000 + 1_250 + 1_500 + 1_750);
    }
}
