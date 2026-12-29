//! How each lesson is flown. Its names, and what it says to the pilot, are the page's:
//! `school/lessons` there has the same goals and moves in the same order.
use super::course::{GatePlan, Step};
use super::judges::*;
use super::moment::Moment;
use super::{Goal, Lesson, LessonId, Move, Setting};
use crate::bot::Skill;
use crate::loadout::{Loadout, MissileKind};
use crate::training::Drill;

/// Well past dry thrust: the afterburner is lit.
const FULL_POWER: f32 = 1.05;
const LOW_METERS: f32 = 610.0;

pub(super) fn of(id: LessonId) -> Lesson {
    let clean = || Loadout::only(None);
    let armed = Loadout::default;
    // Only what flies by heat, so that it is what the jet has chosen
    let heat = || Loadout::only(Some(MissileKind::ShortRange));

    match id {
        LessonId::Gates => lesson(Drill::Free, clean(), gates()),
        LessonId::HardTurn => lesson(Drill::Free, clean(), hard_turn()),
        LessonId::OverTheTop => lesson(Drill::Free, clean(), over_the_top()),
        LessonId::GunPass => lesson(Drill::Drones, clean(), gun_pass()),
        LessonId::FirstCheckride => checkride(Skill::Rookie, 150.0),
        LessonId::BreakTurn => lesson(Drill::Chaser, clean(), break_turn()),
        LessonId::YoYos => lesson(Drill::Drones, clean(), yo_yos()),
        LessonId::TwoCircle => lesson(Drill::Rival, clean(), two_circle()),
        LessonId::OneCircle => lesson(Drill::Rival, clean(), one_circle()),
        LessonId::Flares => lesson(Drill::Heat, heat(), flares()),
        LessonId::SecondCheckride => checkride(Skill::Veteran, 180.0),
        LessonId::Scissors => lesson(Drill::Chaser, clean(), scissors()),
        LessonId::OverTheShoulder => lesson(Drill::Rival, heat(), over_the_shoulder()),
        LessonId::Notch => lesson(Drill::Radar, clean(), notch()),
        LessonId::LongShot => lesson(Drill::Far, armed(), long_shot()),
        LessonId::ThirdCheckride => checkride(Skill::Ace, 180.0),
        LessonId::Cobra => lesson(Drill::Free, clean(), cobra()),
        LessonId::Canyon => lesson(Drill::Free, clean(), canyon()),
        LessonId::GunsOnly => lesson(Drill::Duel, clean(), guns_only()),
        LessonId::FinalExam => by_network(checkride(Skill::Ace, 180.0)),
    }
}

fn lesson(drill: Drill, loadout: Loadout, goals: Vec<Goal>) -> Lesson {
    Lesson { setting: Setting::Playground { drill }, loadout, goals }
}

fn checkride(skill: Skill, par_seconds: f32) -> Lesson {
    let goals = vec![goal(par_seconds, [until_won()])];

    Lesson { setting: Setting::Train { skill, is_by_network: false }, loadout: Loadout::default(), goals }
}

/// The same fight, against the bot as free training has it.
fn by_network(mut lesson: Lesson) -> Lesson {
    if let Setting::Train { is_by_network, .. } = &mut lesson.setting {
        *is_by_network = true;
    }

    lesson
}

fn goal<const MOVES: usize>(par_seconds: f32, judges: [JudgeMaker; MOVES]) -> Goal {
    Goal { par_seconds, moves: judges.into_iter().map(Move::new).collect() }
}

/// A figure, some of whose moves can be spoilt.
fn figure<const MOVES: usize>(par_seconds: f32, moves: [Move; MOVES]) -> Goal {
    Goal { par_seconds, moves: moves.into() }
}

/// How far ahead, to the right and up each ring is from the one before.
fn rings<const RINGS: usize>(radius_meters: f32, lowest_meters: f32, steps: [[f32; 3]; RINGS]) -> GatePlan {
    let steps = steps.map(|[ahead, right, up]| Step { ahead, right, up }).into();

    GatePlan { steps, radius_meters, lowest_meters, hugs_ground: false }
}

/// The same, but each as high over the ground as the lowest may be.
fn low_rings<const RINGS: usize>(
    radius_meters: f32,
    over_ground_meters: f32,
    steps: [[f32; 2]; RINGS],
) -> GatePlan {
    let steps = steps.map(|[ahead, right]| [ahead, right, 0.0]);

    GatePlan { hugs_ground: true, ..rings(radius_meters, over_ground_meters, steps) }
}

fn downed(moment: &Moment) -> u32 {
    moment.tally.downed
}

fn launched(moment: &Moment) -> u32 {
    moment.tally.launched
}

fn evaded(moment: &Moment) -> u32 {
    moment.tally.evaded
}

fn is_missile_coming(moment: &Moment) -> bool {
    moment.coming() > 0
}

fn has_locked(kind: MissileKind) -> impl Fn(&Moment) -> bool + Clone {
    move |moment| moment.lock >= 1.0 && moment.weapon == kind
}

fn gates() -> Vec<Goal> {
    let easy = rings(
        170.0,
        700.0,
        [
            [1_900.0, 0.0, 0.0],
            [1_700.0, 350.0, 80.0],
            [1_700.0, 500.0, 120.0],
            [1_700.0, -100.0, 0.0],
            [1_700.0, -700.0, -150.0],
        ],
    );
    let tight = rings(
        110.0,
        600.0,
        [
            [1_800.0, 300.0, 0.0],
            [1_300.0, 700.0, 250.0],
            [1_300.0, -200.0, 400.0],
            [1_300.0, -800.0, 0.0],
            [1_300.0, -300.0, -450.0],
            [1_300.0, 600.0, -300.0],
        ],
    );

    vec![
        goal(6.0, [once(|moment| moment.throttle >= FULL_POWER)]),
        goal(40.0, [JudgeMaker::Gates(easy)]),
        goal(42.0, [JudgeMaker::Gates(tight)]),
    ]
}

fn hard_turn() -> Vec<Goal> {
    vec![
        goal(20.0, [once(|moment| moment.up.y.abs() < 0.4), turn_by(170.0, is_pulling(4.0))]),
        goal(9.0, [hold_for(4.0, is_pulling(7.0))]),
        goal(14.0, [once(|moment| moment.stamina >= 0.85 && moment.load_factor < 3.0)]),
        goal(30.0, [turn_by(350.0, is_pulling(4.5))]),
    ]
}

fn over_the_top() -> Vec<Goal> {
    // Whoever pulls on instead of levelling out has flown a loop, and lost the height
    const MAY_SINK_METERS: f32 = 400.0;

    let half_a_loop = || [Move::new(once(climbs_steeply)), Move::new(once(is_inverted)).unless(is_level)];
    let [up, over] = half_a_loop();
    let [climb, back] = half_a_loop();

    vec![
        figure(34.0, [up, over, Move::new(once(dives_steeply)).unless(is_level), Move::new(once(is_level))]),
        figure(
            26.0,
            [climb, back, Move::new(once_not_below(MAY_SINK_METERS, is_level)).unless(dives_steeply)],
        ),
        figure(
            26.0,
            [
                Move::new(once(is_inverted)),
                Move::new(once(dives_steeply)).unless(is_upright_again),
                Move::new(once(is_level)),
            ],
        ),
    ]
}

fn gun_pass() -> Vec<Goal> {
    vec![
        goal(32.0, [once(is_within(1_300.0)), hold_for(1.5, is_on_foe(1_400.0, 14.0))]),
        goal(25.0, [count(3, hits_of)]),
        goal(30.0, [once(|moment| moment.tally.downed >= 1)]),
        goal(60.0, [once(|moment| moment.tally.downed >= 2)]),
    ]
}

fn break_turn() -> Vec<Goal> {
    vec![
        goal(14.0, [turn_by(100.0, is_pulling(6.0))]),
        goal(16.0, [hold_for(5.0, is_shaken)]),
        goal(60.0, [once(is_on_foe(1_800.0, 15.0))]),
    ]
}

fn yo_yos() -> Vec<Goal> {
    let on_foe = || hold_for(1.0, is_on_foe(2_500.0, 14.0));

    vec![
        goal(32.0, [once(is_within(1_500.0))]),
        goal(40.0, [once(is_over_foe(300.0, 4_000.0)), on_foe()]),
        goal(45.0, [once(is_under_foe(300.0, 4_000.0)), on_foe()]),
        goal(35.0, [count(3, hits_of)]),
    ]
}

fn merge() -> Goal {
    goal(24.0, [once(has_passed(1_500.0))])
}

fn two_circle() -> Vec<Goal> {
    vec![
        merge(),
        goal(24.0, [turn_to(Way::Left, 180.0, is_pulling(4.0))]),
        goal(45.0, [hold_for(1.0, is_on_foe(3_000.0, 15.0))]),
        goal(45.0, [count(3, hits_of)]),
    ]
}

fn one_circle() -> Vec<Goal> {
    vec![
        merge(),
        goal(24.0, [turn_to(Way::Right, 150.0, is_pulling(3.0))]),
        goal(30.0, [once(is_on_foe(3_500.0, 12.0))]),
        goal(45.0, [count(3, hits_of)]),
    ]
}

fn flares() -> Vec<Goal> {
    vec![
        goal(45.0, [once(is_missile_coming), count(1, evaded)]),
        goal(40.0, [count(1, evaded)]),
        goal(60.0, [once(has_locked(MissileKind::ShortRange)), count(1, hits_of)]),
    ]
}

fn scissors() -> Vec<Goal> {
    vec![
        goal(26.0, [reverse(3, 2.5)]),
        goal(25.0, [hold_for(0.5, is_foe_ahead(2_500.0))]),
        goal(24.0, [roll_by(720.0, |moment| moment.load_factor > 1.4)]),
        goal(50.0, [count(3, hits_of)]),
    ]
}

fn over_the_shoulder() -> Vec<Goal> {
    let has_locked = has_locked(MissileKind::ShortRange);

    vec![
        merge(),
        goal(12.0, [once(move |moment| has_locked(moment) && is_foe_behind(moment))]),
        goal(8.0, [count(1, launched)]),
        goal(30.0, [count(1, downed)]),
    ]
}

fn notch() -> Vec<Goal> {
    vec![
        goal(50.0, [hold_for(6.0, is_off_path(70.0, 110.0))]),
        goal(40.0, [once(is_missile_coming), count(3, |moment| moment.tally.chaff)]),
        goal(50.0, [count(1, evaded)]),
    ]
}

fn long_shot() -> Vec<Goal> {
    vec![
        goal(25.0, [once(has_locked(MissileKind::LongRange))]),
        goal(8.0, [count(1, launched)]),
        goal(20.0, [hold_for(6.0, is_off_path(25.0, 62.0))]),
        goal(40.0, [count(1, downed)]),
    ]
}

fn cobra() -> Vec<Goal> {
    // So far off the way that it flies
    let stands_at = |degrees: f32| once(move |moment| moment.angle_of_attack_radians >= degrees.to_radians());
    // The air holds it again
    let is_flying_again = |moment: &Moment| {
        is_level(moment) && moment.speed > 95.0 && moment.angle_of_attack_radians < 20.0_f32.to_radians()
    };

    vec![
        goal(8.0, [once(|moment| moment.is_limiter_off)]),
        goal(35.0, [stands_at(60.0), once(is_flying_again)]),
        goal(40.0, [stands_at(90.0), once(is_flying_again)]),
    ]
}

fn canyon() -> Vec<Goal> {
    let low = low_rings(
        150.0,
        330.0,
        [[2_600.0, 0.0], [1_800.0, 200.0], [1_800.0, 400.0], [1_800.0, -200.0], [1_800.0, -400.0]],
    );
    let lower = low_rings(
        120.0,
        210.0,
        [
            [2_600.0, 200.0],
            [1_700.0, 400.0],
            [1_700.0, -300.0],
            [1_700.0, -500.0],
            [1_700.0, 300.0],
            [1_700.0, 400.0],
        ],
    );

    vec![
        goal(45.0, [once(|moment| moment.meters_over_ground < LOW_METERS)]),
        goal(50.0, [JudgeMaker::Gates(low)]),
        goal(60.0, [JudgeMaker::Gates(lower)]),
    ]
}

fn guns_only() -> Vec<Goal> {
    vec![
        merge(),
        goal(70.0, [once(is_on_foe(1_200.0, 12.0))]),
        goal(50.0, [count(3, hits_of)]),
        goal(80.0, [count(1, downed)]),
    ]
}
