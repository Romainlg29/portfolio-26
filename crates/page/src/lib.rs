//! The fight's rules for the page, as `rules.wasm`. It flies the visitor's own jet
//! ahead of the server's word, and runs a whole fight against a bot without a server.
//!
//! The page writes and reads two buffers: `numbers`, laid out as `Numbers`, and `text`,
//! for JSON. Both stay where they are for good, though the memory they are in may grow.
use combat::airfield::Airfield;
use combat::airframe::{Airframe, PARTS, SYSTEMS};
use combat::arms::Arms;
use combat::battle::Battle;
use combat::bot::{Network, Skill};
use combat::daily::Daily;
use combat::fight::{Ending, Event, STEP_SECONDS, Side};
use combat::ground::{Ground, MAP_METERS, Square};
use combat::jet::{Burden, Controls, Jet, Surfaces};
use combat::loadout::{Loadout, LoadoutRequest, MissileKind};
use combat::reach::{ReachFinder, Shot};
use combat::recording::{Recording, Turn};
use combat::school::{Lesson, LessonId, Progress, Run};
use combat::sky::Sky;
use combat::systems::{Switches, Systems};
use combat::training::{Drill, Training};
use combat::view::View;
use combat::wind::Winds;
use glam::{Quat, Vec3};
use serde::Serialize;
use std::cell::RefCell;
use std::sync::Arc;

const TEXT_BYTES: usize = 16 * 1024;

/// One flight, as numbers that both sides know the order of. `rules.ts` names them too.
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Numbers {
    position: [f32; 3],
    velocity: [f32; 3],
    /// x, y, z, w
    attitude: [f32; 4],
    /// Nose up, right wing down, nose right
    rates: [f32; 3],
    throttle: f32,
    load_factor: f32,
    angle_of_attack_radians: f32,
    /// Pitch, roll, yaw, throttle, air brake
    controls: [f32; 5],
    burden: Burden,
    /// How whole each part of the jet is, in the order of `Part::ALL`
    airframe: [f32; PARTS],
    /// And each system, in the order of `System::ALL`
    systems: [f32; SYSTEMS],
    /// Elevons as they pitch and as they roll, split rudders, air brake
    surfaces: [f32; 4],
    fuel_kilograms: f32,
    /// 1 while the pilot has it off, else 0
    is_limiter_off: f32,
    /// What is left of the pilot, from 1 to 0
    stamina: f32,
    /// The view's, and under 0 where the air stands still
    wind_seed: f32,
    /// A place in `Sky::ALL`
    sky: f32,
    /// The step of the fight that comes next, by which the gusts go. `fly` counts it on
    step: f32,
    /// Those that stand otherwise than usual, as `Switches` has them: a whole number
    switches: f32,
    /// How fast each engine turns, then the small turbine, the gear and the ice, how far
    /// the bay is open, and how whole the gear and the bay's doors are
    systems_now: [f32; 8],
    /// How whole each leg is, the nose one first, and then each tyre
    wheels: [f32; 6],
}

impl Numbers {
    fn jet(&self) -> Jet {
        let [pitch_rate, roll_rate, yaw_rate] = self.rates;
        let [left, right, auxiliary, gear, ice, bay, gear_wholeness, bay_wholeness] = self.systems_now;
        let [legs, tyres] = [0, 3].map(|first| std::array::from_fn(|index| self.wheels[first + index]));

        Jet {
            position: Vec3::from_array(self.position),
            velocity: Vec3::from_array(self.velocity),
            attitude: Quat::from_array(self.attitude),
            pitch_rate,
            roll_rate,
            yaw_rate,
            throttle: self.throttle,
            angle_of_attack_radians: self.angle_of_attack_radians,
            load_factor: self.load_factor,
            airframe: Airframe(self.airframe, self.systems),
            surfaces: Surfaces::from_array(self.surfaces),
            fuel_kilograms: self.fuel_kilograms,
            stamina: self.stamina,
            systems: Systems {
                engines: [left, right],
                auxiliary,
                gear,
                ice,
                bay,
                gear_wholeness,
                bay_wholeness,
                legs,
                tyres,
                switches: self.switches(),
            },
            // The page only ever flies the real jet
            boost: 1.0,
        }
    }

    fn set_jet(&mut self, jet: &Jet) {
        self.position = jet.position.to_array();
        self.velocity = jet.velocity.to_array();
        self.attitude = jet.attitude.to_array();
        self.rates = [jet.pitch_rate, jet.roll_rate, jet.yaw_rate];
        self.throttle = jet.throttle;
        self.load_factor = jet.load_factor;
        self.angle_of_attack_radians = jet.angle_of_attack_radians;
        self.surfaces = jet.surfaces.to_array();
        self.fuel_kilograms = jet.fuel_kilograms;
        self.stamina = jet.stamina;
        let Systems {
            engines: [left, right],
            auxiliary,
            gear,
            ice,
            bay,
            gear_wholeness,
            bay_wholeness,
            legs,
            tyres,
            ..
        } = jet.systems;
        self.systems_now = [left, right, auxiliary, gear, ice, bay, gear_wholeness, bay_wholeness];
        self.wheels = std::array::from_fn(|index| if index < 3 { legs[index] } else { tyres[index - 3] });
    }

    fn switches(&self) -> Switches {
        Switches(self.switches as u32)
    }

    fn controls(&self, is_firing: bool) -> Controls {
        let [pitch, roll, yaw, throttle, airbrake] = self.controls;

        let is_limiter_off = self.is_limiter_off > 0.0;

        let switches = self.switches();

        Controls { pitch, roll, yaw, throttle, airbrake, is_firing, is_limiter_off, switches }.within_reach()
    }

    fn winds(&self) -> Option<Winds> {
        winds_of(self.wind_seed, self.sky as u32)
    }
}

/// What the page asks about a launch, and what it is told. `Rules.ts` names them too.
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct ShotNumbers {
    from: [f32; 3],
    velocity: [f32; 3],
    target: [f32; 3],
    target_velocity: [f32; 3],
    most_meters: f32,
    no_escape_meters: f32,
}

impl ShotNumbers {
    fn shot(&self) -> Shot {
        Shot {
            from: Vec3::from_array(self.from),
            velocity: Vec3::from_array(self.velocity),
            target: Vec3::from_array(self.target),
            target_velocity: Vec3::from_array(self.target_velocity),
        }
    }
}

/// What the page is told of a training fight.
#[derive(Serialize)]
struct Report {
    view: View,
    events: Vec<Event>,
    end: Option<End>,
}

/// The same, with how the lesson goes that is flown in it.
#[derive(Serialize)]
struct Taught<'a> {
    #[serde(flatten)]
    report: Report,
    /// None for a fight that is no lesson, and no challenge of a day
    #[serde(skip_serializing_if = "Option::is_none")]
    lesson: Option<Progress<'a>>,
}

/// What is to be done on a day, and how it is flown.
#[derive(Serialize)]
struct ToldDaily {
    #[serde(flatten)]
    daily: Daily,
    lesson: Lesson,
}

/// What the page is told of a frame of a recording.
#[derive(Serialize)]
struct Told {
    #[serde(flatten)]
    report: Report,
    /// By the number of the side
    turns: Vec<Turn>,
}

#[derive(Serialize)]
struct End {
    winner: Option<Side>,
    ending: Ending,
}

fn report_of(training: &mut Training) -> Report {
    Report {
        events: training.take_events(),
        view: training.fight.view(Side::One),
        end: training.fight.outcome().map(|outcome| End { winner: outcome.winner, ending: outcome.ending }),
    }
}

struct Page {
    numbers: Box<Numbers>,
    text: Box<[u8; TEXT_BYTES]>,
    training: Option<Training>,
    /// The bytes of a recording, on their way in or out
    file: Vec<u8>,
    recording: Option<Recording>,
    shot: Box<ShotNumbers>,
    /// The wind along the world's axes, then how strong its gusts are
    air: Box<[f32; 4]>,
    reach_finder: Option<ReachFinder>,
    /// What the trained bot flies by, once the page has handed it in
    network: Option<Arc<Network>>,
    /// As `network`, where there are only guns
    gunfighter: Option<Arc<Network>>,
}

impl Page {
    /// The load that is written in the text, or the one a jet has unless told otherwise.
    fn read_loadout(&self, bytes: usize) -> Loadout {
        self.text
            .get(..bytes)
            .and_then(|text| serde_json::from_slice::<LoadoutRequest>(text).ok())
            .and_then(|request| request.try_into().ok())
            .unwrap_or_default()
    }
}

/// Returns the length of what it wrote, and 0 if there was nothing to say.
fn write_in(text: &mut [u8; TEXT_BYTES], report: Option<&impl Serialize>) -> usize {
    let mut room = &mut text[..];

    match report.map(|report| serde_json::to_writer(&mut room, report)) {
        Some(Ok(())) => TEXT_BYTES - room.len(),
        _ => 0,
    }
}

thread_local! {
    static PAGE: RefCell<Page> = RefCell::new(Page {
        numbers: Box::new(Numbers {
            airframe: Airframe::default().0,
            systems: Airframe::default().1,
            wind_seed: -1.0,
            systems_now: [1.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0],
            wheels: [1.0; 6],
            ..Numbers::default()
        }),
        text: Box::new([0; TEXT_BYTES]),
        training: None,
        file: Vec::new(),
        recording: None,
        shot: Box::default(),
        air: Box::default(),
        reach_finder: None,
        network: None,
        gunfighter: None,
    });
}

fn with_page<T>(work: impl FnOnce(&mut Page) -> T) -> T {
    PAGE.with_borrow_mut(work)
}

fn with_training(work: impl FnOnce(&mut Training)) {
    with_page(|page| {
        if let Some(training) = &mut page.training {
            work(training);
        }
    });
}

#[unsafe(no_mangle)]
extern "C" fn numbers() -> *mut Numbers {
    with_page(|page| &raw mut *page.numbers)
}

#[unsafe(no_mangle)]
extern "C" fn text() -> *mut u8 {
    with_page(|page| page.text.as_mut_ptr())
}

#[unsafe(no_mangle)]
extern "C" fn shot() -> *mut ShotNumbers {
    with_page(|page| &raw mut *page.shot)
}

#[unsafe(no_mangle)]
extern "C" fn air() -> *mut [f32; 4] {
    with_page(|page| &raw mut *page.air)
}

/// Begins to work out from how far a missile gets there, between the two jets in the shot.
/// It goes by the usual arms, as nothing else is known here of a server's.
#[unsafe(no_mangle)]
extern "C" fn seek_reach(is_long_range: bool) {
    with_page(|page| {
        let kind = if is_long_range { MissileKind::LongRange } else { MissileKind::ShortRange };

        let mut shot = page.shot.shot();

        // Carried along by the same wind, they fly as they would on a still day
        if let Some(winds) = page.numbers.winds() {
            let wind = winds.steady(shot.from.y);
            shot.velocity -= wind;
            shot.target_velocity -= wind;
        }
        page.reach_finder = Some(ReachFinder::new(shot, kind, &Arms::default()));
    });
}

/// Goes on with that by one try. Returns whether it is done, and in the shot.
#[unsafe(no_mangle)]
extern "C" fn advance_reach() -> bool {
    with_page(|page| {
        let Some(reach) = page.reach_finder.as_mut().and_then(ReachFinder::advance) else {
            return false;
        };

        page.shot.most_meters = reach.most_meters;
        page.shot.no_escape_meters = reach.no_escape_meters;
        page.reach_finder = None;

        true
    })
}

/// The fine heights about the middle, or those of all the island.
fn ground_square(is_near: bool) -> &'static Square {
    let [near, far] = Ground::get().squares();

    if is_near { near } else { far }
}

/// Where the heights of a square are for good.
#[unsafe(no_mangle)]
extern "C" fn ground_heights(is_near: bool) -> *const i16 {
    ground_square(is_near).heights.as_ptr()
}

/// How many cells a square has a side.
#[unsafe(no_mangle)]
extern "C" fn ground_cells(is_near: bool) -> usize {
    ground_square(is_near).cells
}

#[unsafe(no_mangle)]
extern "C" fn ground_cell_meters(is_near: bool) -> f32 {
    ground_square(is_near).cell_meters
}

/// How far from the middle the map goes.
#[unsafe(no_mangle)]
extern "C" fn map_meters() -> f32 {
    MAP_METERS
}

/// Metres over the sea of the ground at a place, and 0 where the sea is.
#[unsafe(no_mangle)]
extern "C" fn ground_height(x: f32, z: f32) -> f32 {
    Ground::get().height(x, z)
}

/// Writes all the airfields in the text, as `airfields.json` has them. Returns its length.
#[unsafe(no_mangle)]
extern "C" fn airfields() -> usize {
    with_page(|page| write_in(&mut page.text, Some(&Airfield::all())))
}

/// Hangs on the jet that `fly` flies what the text says, for a battle as `train` has it.
#[unsafe(no_mangle)]
extern "C" fn hang(bytes: usize, battle: u32) {
    with_page(|page| {
        let terms = battle_at(battle).terms();

        page.numbers.burden = terms.allowed(page.read_loadout(bytes)).burden(terms.fuel_kilograms);
    });
}

/// Flies the jet in the numbers on by one step, by the controls in there.
#[unsafe(no_mangle)]
extern "C" fn fly(seconds: f32) {
    with_page(|Page { numbers, .. }| {
        let mut jet = numbers.jet();

        let since_start = numbers.step * STEP_SECONDS;
        let breeze = numbers.winds().map(|winds| jet.breeze_in(&winds, since_start)).unwrap_or_default();

        jet.step_in(&breeze, &numbers.controls(false), &numbers.burden, seconds);
        numbers.set_jet(&jet);
        numbers.step += 1.0;
    });
}

/// Writes in the air how the wind blows at a place, without its gusts, and how strong those
/// are. `wind_seed` is a view's, and under 0 where the air stands still.
#[unsafe(no_mangle)]
extern "C" fn feel_air(wind_seed: f32, sky: u32, x: f32, y: f32, z: f32) {
    with_page(|page| {
        let place = Vec3::new(x, y, z);

        *page.air = winds_of(wind_seed, sky).map_or([0.0; 4], |winds| {
            let wind = winds.steady(y);

            [wind.x, wind.y, wind.z, winds.roughness(place)]
        });
    });
}

fn winds_of(seed: f32, sky: u32) -> Option<Winds> {
    (seed >= 0.0).then(|| Winds::new(seed as u32, sky_at(sky)))
}

fn battle_at(number: u32) -> Battle {
    match number {
        1 => Battle::Bvr,
        2 => Battle::Guns,
        _ => Battle::Dogfight,
    }
}

fn sky_at(place: u32) -> Sky {
    Sky::ALL.get(place as usize).copied().unwrap_or_default()
}

/// Takes the model in the file for the trained bot, and lets go of the file. Returns
/// whether it can be flown: else that bot flies as an ace does.
#[unsafe(no_mangle)]
extern "C" fn learn() -> bool {
    with_page(|page| {
        page.network = Network::read(&std::mem::take(&mut page.file)).ok().map(Arc::new);

        page.network.is_some()
    })
}

/// As `learn`, for the model that flies where there are only guns.
#[unsafe(no_mangle)]
extern "C" fn learn_guns() -> bool {
    with_page(|page| {
        page.gunfighter = Network::read(&std::mem::take(&mut page.file)).ok().map(Arc::new);

        page.gunfighter.is_some()
    })
}

/// Begins a fight against a bot, with the load in the text. `skill` counts up from the
/// rookie to the ace, and then comes the trained one, `seed` is a whole number, and `battle` is 0 for a dogfight, 1 for one
/// beyond visual range and 2 for one with guns only. `sky` is a place in `Sky::ALL`.
#[unsafe(no_mangle)]
extern "C" fn train(bytes: usize, skill: u32, seed: f64, battle: u32, sky: u32) {
    with_page(|page| {
        let skill = match skill {
            0 => Skill::Rookie,
            1 => Skill::Veteran,
            _ => Skill::Ace,
        };
        let terms = (battle_at(battle), sky_at(sky));

        let network = if battle_at(battle) == Battle::Guns { &page.gunfighter } else { &page.network };

        page.training =
            Some(Training::against(skill, page.read_loadout(bytes), terms, seed as u64, network.as_ref()));
    });
}

/// Begins to fly on a range with the load in the text, `drill` is a place in `Drill::ALL`.
#[unsafe(no_mangle)]
extern "C" fn practise(bytes: usize, drill: u32, seed: f64, sky: u32) {
    with_page(|page| {
        let drill = Drill::ALL.get(drill as usize).copied().unwrap_or(Drill::Free);

        page.training = Some(Training::range(page.read_loadout(bytes), drill, sky_at(sky), seed as u64));
    });
}

/// Writes the task of a day in the text, by how many days it is since 1970. Returns its length.
#[unsafe(no_mangle)]
extern "C" fn tell_daily(day: u32) -> usize {
    with_page(|page| {
        let daily = Daily::of(day);
        let lesson = daily.lesson();

        write_in(&mut page.text, Some(&ToldDaily { daily, lesson }))
    })
}

/// Begins to fly the task of a day.
#[unsafe(no_mangle)]
extern "C" fn fly_daily(day: u32) {
    with_page(|page| page.training = Some(Daily::of(day).begin()));
}

/// Writes how a lesson is flown in the text, by its place in `LessonId::ALL`. Returns its
/// length, and 0 if there is no such lesson.
#[unsafe(no_mangle)]
extern "C" fn tell_lesson(lesson: u32) -> usize {
    with_page(|page| {
        write_in(&mut page.text, LessonId::ALL.get(lesson as usize).map(|id| id.lesson()).as_ref())
    })
}

/// Begins to fly a lesson.
#[unsafe(no_mangle)]
extern "C" fn fly_lesson(lesson: u32, seed: f64) {
    with_page(|page| {
        page.training =
            LessonId::ALL.get(lesson as usize).map(|id| id.begin(seed as u64, page.network.as_ref()));
    });
}

/// Takes the controls in the numbers into the training fight.
#[unsafe(no_mangle)]
extern "C" fn control(number: u32, is_firing: bool) {
    with_page(|page| {
        let controls = page.numbers.controls(is_firing);

        if let Some(training) = &mut page.training {
            training.fight.control(Side::One, number, controls);
        }
    });
}

#[unsafe(no_mangle)]
extern "C" fn be_ready() {
    with_training(|training| training.fight.be_ready(Side::One));
}

#[unsafe(no_mangle)]
extern "C" fn switch_weapon() {
    with_training(|training| training.fight.switch_weapon(Side::One));
}

#[unsafe(no_mangle)]
extern "C" fn launch() {
    with_training(|training| training.fight.launch(Side::One));
}

#[unsafe(no_mangle)]
extern "C" fn release_decoy() {
    with_training(|training| training.fight.release_decoy(Side::One));
}

#[unsafe(no_mangle)]
extern "C" fn release_chaff() {
    with_training(|training| training.fight.release_chaff(Side::One));
}

/// Has the radar fall silent, or send again.
#[unsafe(no_mangle)]
extern "C" fn switch_radar() {
    with_training(|training| training.fight.switch_radar(Side::One));
}

/// Shuts down the engine that burns, and puts its fire out.
#[unsafe(no_mangle)]
extern "C" fn put_out_fire() {
    with_training(|training| training.fight.put_out_fire(Side::One));
}

/// Presses the helmet lock, looking so along the world's axes, or along the nose for
/// all zeros.
#[unsafe(no_mangle)]
extern "C" fn lock(x: f32, y: f32, z: f32) {
    let look = [x, y, z];
    let look = (look != [0.0; 3]).then_some(look);

    with_training(|training| training.fight.helmet_lock(Side::One, look));
}

/// Goes for the jet with that number.
#[unsafe(no_mangle)]
extern "C" fn select(target: u32) {
    with_training(|training| training.fight.select(Side::One, target));
}

#[unsafe(no_mangle)]
extern "C" fn leave() {
    with_training(|training| training.fight.forfeit(Side::One));
}

#[unsafe(no_mangle)]
extern "C" fn step() {
    with_training(Training::step);
}

/// Writes what the pilot knows of the fight in the text. Returns its length.
#[unsafe(no_mangle)]
extern "C" fn report() -> usize {
    with_page(|page| {
        let told = page.training.as_mut().map(|training| {
            let report = report_of(training);

            Taught { report, lesson: training.run().map(Run::progress) }
        });

        write_in(&mut page.text, told.as_ref())
    })
}

/// Puts the training flight so far in the file. Returns how many bytes it is.
#[unsafe(no_mangle)]
extern "C" fn record() -> usize {
    with_page(|page| {
        page.file =
            page.training.as_ref().and_then(|training| training.fight.recording()).unwrap_or_default();

        page.file.len()
    })
}

/// Where the file is, until the next that is put there.
#[unsafe(no_mangle)]
extern "C" fn file() -> *const u8 {
    with_page(|page| page.file.as_ptr())
}

/// Makes a file of so many bytes, for the page to fill.
#[unsafe(no_mangle)]
extern "C" fn make_file(bytes: usize) -> *mut u8 {
    with_page(|page| {
        page.file = vec![0; bytes];

        page.file.as_mut_ptr()
    })
}

/// Opens the recording in the file, which it lets go of. Returns how many frames it
/// has: none if it is no recording.
#[unsafe(no_mangle)]
extern "C" fn open_recording() -> usize {
    with_page(|page| {
        page.recording = Recording::read(&std::mem::take(&mut page.file));

        page.recording.as_ref().map_or(0, Recording::frames)
    })
}

/// Writes one frame of the open recording in the text, as `report` does for a fight, and
/// how each jet turned. `side` is the number of the one who sees it, from 0.
#[unsafe(no_mangle)]
extern "C" fn show_frame(frame: usize, side: usize) -> usize {
    with_page(|page| {
        let told = page.recording.as_ref().zip(Side::ALL.get(side)).and_then(|(recording, side)| {
            Some(Told { report: frame_of(recording, frame, *side)?, turns: recording.turns_at(frame) })
        });

        write_in(&mut page.text, told.as_ref())
    })
}

fn frame_of(recording: &Recording, frame: usize, side: Side) -> Option<Report> {
    let is_last = frame + 1 == recording.frames();
    let end = recording.header.ending.filter(|_| is_last);

    Some(Report {
        view: recording.view(frame, side)?,
        events: recording.events_at(frame),
        end: end.map(|ending| End { winner: recording.header.winner, ending }),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use combat::fight::LockBy;

    /// What the page works out ahead has to be what the fight then says, in moving air too.
    #[test]
    fn flies_as_the_fight_does() {
        for (sky, battle) in [(0, 0), (2, 0), (3, 1), (0, 2)] {
            flies_along(sky, battle);
        }
    }

    fn flies_along(sky: u32, battle: u32) {
        train(0, 0, 7.0, battle, sky);
        hang(0, battle);
        be_ready();

        let controls = [0.4, -0.3, 0.1, 1.1, 0.0];
        let mut is_flying = false;

        for number in 1..900 {
            with_page(|page| page.numbers.controls = controls);
            control(number, false);
            step();

            let view = with_page(|page| report_of(page.training.as_mut().unwrap()).view);
            let jet = view.you;

            if is_flying {
                fly(STEP_SECONDS);
                let ahead = with_page(|page| page.numbers.jet());
                assert_eq!(ahead.position, jet.motion.position, "at step {number}");
                assert_eq!(ahead.attitude, jet.motion.attitude);
            } else if number > 2 {
                with_page(|page| {
                    let numbers = &mut page.numbers;
                    numbers.position = jet.motion.position.to_array();
                    numbers.velocity = jet.motion.velocity.to_array();
                    numbers.attitude = jet.motion.attitude.to_array();
                    numbers.rates = jet.rates.to_array();
                    numbers.throttle = jet.motion.throttle;
                    numbers.load_factor = jet.load_factor;
                    numbers.angle_of_attack_radians = jet.angle_of_attack_radians;
                    numbers.surfaces = jet.motion.surfaces.to_array();
                    numbers.fuel_kilograms = jet.fuel_kilograms;
                    numbers.stamina = jet.stamina;
                    numbers.wind_seed = view.wind_seed.unwrap() as f32;
                    numbers.sky = sky as f32;
                    numbers.step = view.step as f32;
                });
                // The countdown is over once it moves
                is_flying = jet.motion.throttle != 0.8;
            }
        }

        assert!(is_flying);
        assert!(report() > 0);
        with_page(|page| assert!(page.text.starts_with(b"{\"view\":")));
    }

    #[test]
    fn tells_how_the_wind_blows() {
        let felt = |seed: f32, sky: u32| {
            feel_air(seed, sky, -40_000.0, 5_500.0, 0.0);

            with_page(|page| *page.air)
        };
        let ([x, y, z, fair], [.., rough]) = (felt(3.0, 0), felt(3.0, 2));

        assert!(Vec3::new(x, y, z).length() > 2.0 && rough > 3.0 * fair, "{x} {y} {z} {fair} {rough}");
        assert_eq!(felt(-1.0, 2), [0.0; 4]);
    }

    #[test]
    fn trains_for_the_battle_that_the_page_asks_for() {
        for (number, battle) in [(0, Battle::Dogfight), (1, Battle::Bvr), (2, Battle::Guns)] {
            train(0, 0, 7.0, number, 0);
            with_training(|training| assert_eq!(training.fight.battle(), battle));
        }
    }

    #[test]
    fn flies_under_the_sky_that_the_page_asks_for() {
        for (number, sky) in (0..).zip(Sky::ALL) {
            train(0, 0, 7.0, 0, number);
            with_training(|training| assert_eq!(training.fight.sky(), sky));
            practise(0, 0, 7.0, number);
            with_training(|training| assert_eq!(training.fight.sky(), sky));
        }
    }

    #[test]
    fn the_helmet_takes_what_a_training_pilot_looks_at() {
        train(0, 0, 7.0, 0, 0);
        be_ready();

        for _ in 0..60 * 5 {
            step();
        }

        let view = with_page(|page| report_of(page.training.as_mut().unwrap()).view);
        let towards = view.foe.expect("in sight at the start").motion.position - view.you.motion.position;
        lock(towards.x, towards.y, towards.z);
        step();

        let view = with_page(|page| report_of(page.training.as_mut().unwrap()).view);
        assert!(view.you.lock_on.is_some_and(|lock| lock.by == LockBy::Helmet));
    }

    #[test]
    fn chaff_goes_once_the_fight_is_on() {
        train(0, 0, 7.0, 1, 0);
        be_ready();
        release_chaff();
        let is_released = || {
            with_page(|page| report_of(page.training.as_mut().unwrap()))
                .events
                .iter()
                .any(|event| matches!(event, Event::ChaffReleased { by: Side::One }))
        };
        assert!(!is_released(), "not while it waits");

        for _ in 0..60 * 6 {
            step();
        }

        release_chaff();
        assert!(is_released());
    }

    #[test]
    fn a_target_on_the_range_never_shoots() {
        for drill in [0, 1, 2, 3, 6] {
            practise(0, drill, 3.0, 0);
            be_ready();

            for _ in 0..60 * 90 {
                step();
            }

            let report = with_page(|page| report_of(page.training.as_mut().unwrap()));
            assert!(report.view.missiles.is_empty() && report.view.you.health == 100.0, "drill {drill}");
            assert!(report.view.foe.is_none_or(|foe| !foe.is_firing));
        }
    }

    #[test]
    fn tells_how_a_lesson_goes() {
        assert!(tell_lesson(0) > 0);
        with_page(|page| {
            assert!(page.text.starts_with(b"{\"setting\":{\"type\":\"playground\",\"drill\":\"free\"}"))
        });
        assert_eq!(tell_lesson(20), 0);
        fly_lesson(0, 7.0);
        be_ready();
        with_page(|page| page.numbers.controls[3] = 1.1);
        control(0, false);

        for _ in 0..60 * 12 {
            step();
        }

        let bytes = report();
        let told: serde_json::Value = with_page(|page| serde_json::from_slice(&page.text[..bytes])).unwrap();
        let lesson = &told["lesson"];
        assert_eq!(lesson["marks"][0]["grade"], "PERFECT");
        assert!(lesson["course"]["gates"].as_array().is_some_and(|gates| gates.len() == 5));
        assert!(lesson["stars"].is_null() && told["view"]["step"].is_number());

        practise(0, 0, 3.0, 0);
        let bytes = report();
        assert!(!with_page(|page| String::from_utf8_lossy(&page.text[..bytes]).contains("lesson")));
    }

    #[test]
    fn flies_the_task_of_a_day() {
        assert!(tell_daily(20_451) > 0);
        with_page(|page| assert!(page.text.starts_with(b"{\"task\":{\"type\":\"rings\"")));
        fly_daily(20_450);
        be_ready();

        for _ in 0..60 * 5 {
            step();
        }

        assert!(with_page(|page| report_of(page.training.as_mut().unwrap())).view.foe.is_some());
        // The page's own recording is what the server judges
        record();
        let recording = with_page(|page| Recording::read(&page.file)).unwrap();
        assert_eq!(Daily::of(20_450).seconds_in(&recording), None);
    }

    #[test]
    fn shows_a_training_flight_again() {
        train(0, 2, 5.0, 1, 2);
        be_ready();

        for _ in 0..60 * 20 {
            step();
        }

        let bytes = record();
        assert!(bytes > 1000);
        let flown =
            with_page(|page| page.training.as_ref().unwrap().fight.view(Side::One).you.motion.position);

        // As the page takes a copy, and hands it in again another day
        let copy = with_page(|page| page.file.clone());
        make_file(bytes);
        with_page(|page| page.file.copy_from_slice(&copy));
        let frames = open_recording();
        assert!(frames > 60);
        assert!(show_frame(0, 0) > 0 && show_frame(frames - 1, 1) > 0);
        assert_eq!((show_frame(frames, 0), show_frame(0, 9)), (0, 0));

        let shown =
            with_page(|page| frame_of(page.recording.as_ref().unwrap(), frames - 1, Side::One).unwrap());
        assert!(shown.view.you.motion.position.distance(flown) < 60.0);

        make_file(8);
        assert_eq!(open_recording(), 0, "zeros are no recording");
    }

    #[test]
    fn tells_the_reach_of_a_missile_over_some_frames() {
        with_page(|page| {
            *page.shot = ShotNumbers {
                from: [0.0, 9_000.0, 0.0],
                velocity: [0.0, 0.0, -300.0],
                target: [0.0, 9_000.0, -30_000.0],
                target_velocity: [0.0, 0.0, 300.0],
                ..ShotNumbers::default()
            };
        });
        seek_reach(true);
        assert!((0..60).any(|_| advance_reach()));
        assert!(!advance_reach(), "it is told once");

        let shot = with_page(|page| *page.shot);
        assert!(shot.most_meters > 2.0 * shot.no_escape_meters && shot.no_escape_meters > 20_000.0);
    }
}
