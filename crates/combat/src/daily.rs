//! One short task a day, the same for everybody: the day alone says what it is, under what
//! sky and in what wind. The page flies it, and the server flies it again to know its time.
use crate::drone::Drone;
use crate::fight::{Event, Fight, STEP_SECONDS, STEPS_PER_SECOND, Side};
use crate::ground::Ground;
use crate::loadout::Loadout;
use crate::random::Random;
use crate::recording::{RULES, Recording};
use crate::sky::Sky;
use glam::{Quat, Vec3};
use serde::{Serialize, Serializer};

/// Whoever takes longer has lost their way, or left it on overnight.
const MOST_SECONDS: u32 = 10 * 60;
/// The page is a few steps ahead of the word it goes by, and so is the ring it draws.
const RING_SLACK_METERS: f32 = 6.0;
const HIGHEST_METERS: f32 = 8_000.0;
/// How near the edge of the map a course comes before it turns back to the middle.
const FROM_MIDDLE_METERS: f32 = 60_000.0;
/// Steeper than this no way leads from one ring to the next.
const MOST_SLOPE: f32 = 0.32;
/// At how many places between two rings the ground is looked at.
const WAY_SAMPLES: u8 = 12;
/// How fast one flies through a course who flies it well.
const PAR_SPEED: f32 = 235.0;
const PAR_SECONDS_TO_DRONE: f32 = 45.0;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Task {
    /// Rings to be flown through one after the other
    Rings {
        #[serde(serialize_with = "as_numbers")]
        places: Vec<Vec3>,
        radius_meters: f32,
        is_low: bool,
    },
    /// Drones to be brought down with the gun
    Drones { count: u32 },
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Daily {
    pub task: Task,
    pub sky: Sky,
    /// Who needs no longer has flown it perfectly
    pub par_seconds: f32,
    #[serde(skip)]
    seed: u64,
}

fn as_numbers<S: Serializer>(places: &[Vec3], serializer: S) -> Result<S::Ok, S::Error> {
    serializer.collect_seq(places.iter().map(Vec3::to_array))
}

/// How a course goes.
struct Course {
    rings: u32,
    radius_meters: f32,
    /// How far apart, at least and at most
    apart_meters: [f32; 2],
    most_turn_radians: f32,
    /// How far over the ground, and whether that is all that says how high
    over_ground_meters: f32,
    is_low: bool,
}

const HIGH: Course = Course {
    rings: 12,
    radius_meters: 110.0,
    apart_meters: [1_900.0, 3_200.0],
    most_turn_radians: 1.1,
    over_ground_meters: 900.0,
    is_low: false,
};
const LOW: Course = Course {
    rings: 12,
    radius_meters: 130.0,
    apart_meters: [2_200.0, 3_400.0],
    most_turn_radians: 0.65,
    over_ground_meters: 320.0,
    is_low: true,
};

impl Daily {
    /// `day` counts since the first of January 1970, in UTC
    pub fn of(day: u32) -> Self {
        // Far from those that a training fight is drawn
        let seed = (1 << 40) + u64::from(day);
        let mut random = Random::new(seed);
        let sky = match (random.share() * 6.0) as u32 {
            0 => Sky::Storm,
            1 => Sky::Night,
            _ => Sky::Day,
        };
        let kind = day % 3;

        if kind == 2 {
            let count = 2 + (random.share() * 2.0) as u32;

            return Self {
                task: Task::Drones { count },
                sky,
                par_seconds: PAR_SECONDS_TO_DRONE * count as f32,
                seed,
            };
        }

        let course = if kind == 0 { &HIGH } else { &LOW };
        // Nobody sees a hill come at night
        let sky = if course.is_low { Sky::Day } else { sky };
        let own = begin(seed, sky, false).view(Side::One).you.motion;
        let places = lay(course, own.position, own.velocity, &mut random);
        let starts = std::iter::once(&own.position).chain(&places);
        let meters: f32 = starts.zip(&places).map(|(from, place)| from.distance(*place)).sum();
        let task = Task::Rings { places, radius_meters: course.radius_meters, is_low: course.is_low };

        Self { task, sky, par_seconds: (meters / PAR_SPEED).round(), seed }
    }

    /// The flight as it begins, and who flies in it beside the pilot.
    pub fn begin(&self) -> (Fight, Option<Drone>) {
        let has_drones = matches!(self.task, Task::Drones { .. });

        (begin(self.seed, self.sky, has_drones), has_drones.then(|| Drone::new(Side::Two)))
    }

    /// How long the task took in a recording, or none if it was not done there. Only what the
    /// pilot did is taken from it: all else goes as it does on that day.
    pub fn seconds_in(&self, recording: &Recording) -> Option<f32> {
        if recording.header.rules != RULES {
            return None;
        }

        let (mut fight, mut drone) = self.begin();
        let mut inputs = recording.inputs_of(Side::One).peekable();
        let mut judge = Judge::new(self);
        let last = recording.header.steps.min(MOST_SECONDS * STEPS_PER_SECOND);

        for step in 0..=last {
            while let Some((_, input)) = inputs.next_if(|(at, _)| *at <= step) {
                fight.put_in(Side::One, input);
            }
            if let Some(drone) = drone.as_mut().filter(|_| fight.has_target()) {
                drone.act(&mut fight);
            }
            fight.step();
            if judge.is_done(&mut fight) {
                return Some(judge.live_steps as f32 * STEP_SECONDS);
            }
            if fight.outcome().is_some() {
                return None;
            }
        }

        None
    }
}

fn begin(seed: u64, sky: Sky, has_drones: bool) -> Fight {
    Fight::range(Loadout::only(None), has_drones, seed).under(sky).in_wind().recorded()
}

/// Follows a flight, step by step.
struct Judge<'a> {
    task: &'a Task,
    live_steps: u32,
    done: u32,
    before: Option<Vec3>,
}

impl<'a> Judge<'a> {
    fn new(daily: &'a Daily) -> Self {
        Self { task: &daily.task, live_steps: 0, done: 0, before: None }
    }

    /// Takes in the step that was just flown. Returns whether the task is done by it.
    fn is_done(&mut self, fight: &mut Fight) -> bool {
        if !fight.is_live() {
            return false;
        }

        self.live_steps += 1;

        match self.task {
            Task::Drones { count } => {
                let events = fight.take_events(Side::One);
                self.done +=
                    events.iter().filter(|event| matches!(event, Event::TargetDowned)).count() as u32;

                self.done >= *count
            }
            Task::Rings { places, radius_meters, .. } => {
                let now = fight.position_of(Side::One);
                let from = self.before.replace(now).unwrap_or(now);

                if let Some(place) = places.get(self.done as usize)
                    && distance_to_way(*place, from, now) <= radius_meters + RING_SLACK_METERS
                {
                    self.done += 1;
                }

                self.done as usize >= places.len()
            }
        }
    }
}

/// How near a straight way comes to a place.
fn distance_to_way(place: Vec3, from: Vec3, to: Vec3) -> f32 {
    let way = to - from;
    let share = ((place - from).dot(way) / way.length_squared().max(1e-6)).clamp(0.0, 1.0);

    place.distance(from + way * share)
}

/// Puts the rings one after the other, each some way on from the last and round a turn.
fn lay(course: &Course, start: Vec3, velocity: Vec3, random: &mut Random) -> Vec<Vec3> {
    let mut from = start;
    let mut way = velocity.with_y(0.0).normalize_or(Vec3::NEG_Z);

    (0..course.rings)
        .map(|_| {
            let [least, most] = course.apart_meters;
            let apart = least + (most - least) * random.share();
            let mut turn = random.either_way() * course.most_turn_radians;
            let middle = -from.with_y(0.0);

            // Always the way that leads back, once it is far out
            if middle.length() > FROM_MIDDLE_METERS {
                turn = turn.abs() * way.cross(middle).y.signum();
            }

            way = Quat::from_rotation_y(turn) * way;

            let mut place = from + way * apart;
            let climb = random.either_way() * apart * MOST_SLOPE;
            let lowest = lowest_at(place, from, course.over_ground_meters);

            place.y = if course.is_low {
                lowest.max(from.y - apart * MOST_SLOPE)
            } else {
                (from.y + climb).min(HIGHEST_METERS).max(lowest)
            };
            from = place;

            place
        })
        .collect()
}

/// How low a ring can be for a straight way there to clear the ground.
fn lowest_at(place: Vec3, from: Vec3, over: f32) -> f32 {
    let ground = Ground::get();

    (1..=WAY_SAMPLES)
        .map(|sample| {
            let share = f32::from(sample) / f32::from(WAY_SAMPLES);
            let at = from.lerp(place, share);
            // Halfway there half of it will do
            let wanted = ground.height(at.x, at.z) + over * if sample == WAY_SAMPLES { 1.0 } else { 0.5 };

            (wanted - from.y * (1.0 - share)) / share
        })
        .fold(over, f32::max)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jet::Controls;

    #[test]
    fn a_day_is_the_same_for_all_and_no_two_are_alike() {
        let places = |day| match Daily::of(day).task {
            Task::Rings { places, .. } => places,
            Task::Drones { .. } => Vec::new(),
        };

        assert_eq!(places(20_451), places(20_451));
        assert_ne!(places(20_451), places(20_454));
        assert!(matches!(Daily::of(20_450).task, Task::Drones { .. }), "each third day");
    }

    #[test]
    fn every_course_can_be_flown() {
        for day in 20_400..20_800 {
            let daily = Daily::of(day);
            let Task::Rings { places, .. } = &daily.task else { continue };
            let mut from = daily.begin().0.position_of(Side::One);
            assert!((80.0..180.0).contains(&daily.par_seconds), "day {day}: {} s", daily.par_seconds);

            for place in places {
                let level = (*place - from).with_y(0.0).length();
                let slope = (place.y - from.y) / level;
                assert!(Ground::get().is_clear(from, *place), "day {day}: a hill is in the way to {place}");
                assert!(slope.abs() < 0.8, "day {day}: {slope}");
                assert!(place.with_y(0.0).length() < 90_000.0, "day {day}");
                from = *place;
            }
        }
    }

    fn fly(daily: &Daily, seconds: u32) -> Recording {
        let (mut fight, mut drone) = daily.begin();
        fight.be_ready(Side::One);

        for step in 0..seconds * STEPS_PER_SECOND {
            if let Some(drone) = drone.as_mut().filter(|_| fight.has_target()) {
                drone.act(&mut fight);
            }
            fight.control(Side::One, step, Controls { throttle: 0.9, ..Controls::default() });
            fight.step();
        }

        Recording::read(&fight.recording().unwrap()).unwrap()
    }

    #[test]
    fn whoever_only_flies_along_has_done_nothing() {
        for day in 20_450..20_453 {
            let daily = Daily::of(day);
            assert_eq!(daily.seconds_in(&fly(&daily, 40)), None, "day {day}");
        }
    }

    #[test]
    fn tells_how_long_it_took_by_flying_it_again() {
        let mut daily = Daily::of(20_451);
        let recording = fly(&daily, 20);
        // Where that flight has been, as if the course had led there
        let mut places = Vec::new();
        recording.fly_again(|fight| {
            if fight.is_live() && fight.steps() % 300 == 0 {
                places.push(fight.position_of(Side::One));
            }
        });
        places.truncate(3);
        daily.task = Task::Rings { places, radius_meters: 20.0, is_low: false };

        let seconds = daily.seconds_in(&recording).expect("it was there");
        assert!((8.0..20.0).contains(&seconds), "{seconds}");
        assert_eq!(Daily::of(20_454).seconds_in(&recording), None, "it is another day's");
    }
}
