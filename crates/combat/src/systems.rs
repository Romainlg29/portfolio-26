//! What the switches beside the pilot do to the jet: its engines, its current, its fuel and
//! its air. A fight begins with all of them where they belong, and as long as nobody
//! touches one, all here is 1 or 0 and changes nothing of how the jet flies.
use crate::wind::Breeze;
use serde::{Deserialize, Serialize};

/// The switches that do not stand as a fight begins with them, a bit for each. A page
/// sends it as a number with the other controls, by the names in `jetSwitches.ts`.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(transparent)]
pub struct Switches(pub u32);

impl Switches {
    /// How many there are: a number has no other bits.
    pub const COUNT: u32 = 19;

    pub const LEFT_ENGINE_OFF: Self = Self(1);
    pub const RIGHT_ENGINE_OFF: Self = Self(1 << 1);
    /// Shuts the fuel to both engines
    pub const MASTER_OFF: Self = Self(1 << 2);
    /// What runs goes on, and what is out stays out
    pub const IGNITION_OFF: Self = Self(1 << 3);
    /// The engines' simple computer: slow, and without reheat
    pub const SECONDARY_CONTROL: Self = Self(1 << 4);
    pub const BOOST_OFF: Self = Self(1 << 5);
    pub const LEFT_GENERATOR_OFF: Self = Self(1 << 6);
    pub const RIGHT_GENERATOR_OFF: Self = Self(1 << 7);
    pub const BATTERY_OFF: Self = Self(1 << 8);
    /// The small turbine, for current, pressure and the air to start on
    pub const AUXILIARY_ON: Self = Self(1 << 9);
    pub const DUMPS_FUEL: Self = Self(1 << 10);
    pub const GEAR_DOWN: Self = Self(1 << 11);
    pub const ANTI_ICE_OFF: Self = Self(1 << 12);
    /// The cabin holds no air
    pub const CABIN_OPEN: Self = Self(1 << 13);
    pub const OXYGEN_OFF: Self = Self(1 << 14);
    pub const SUIT_OFF: Self = Self(1 << 15);
    pub const JAMS: Self = Self(1 << 16);
    pub const LASER_ON: Self = Self(1 << 17);
    /// Drops all that hangs under the wings
    pub const JETTISONS: Self = Self(1 << 18);

    pub fn has(self, switch: Self) -> bool {
        self.0 & switch.0 != 0
    }

    pub fn with(self, switch: Self) -> Self {
        Self(self.0 | switch.0)
    }

    pub(crate) fn within_reach(self) -> Self {
        Self(self.0 & ((1 << Self::COUNT) - 1))
    }
}

/// How long an engine takes to run down, and to come back.
const RUNS_DOWN_SECONDS: f32 = 3.0;
const RELIGHTS_SECONDS: f32 = 9.0;
/// Slower than this share an engine has no flame of its own, and needs a spark.
const BURNS_BY_ITSELF: f32 = 0.5;
/// From which share its generator and its pump do their work.
const DRIVES: f32 = 0.6;
/// The wind turns an engine fast enough to light it from here, metres a second.
const WINDMILL_SPEED: f32 = 140.0;
/// Over this there is too little air to light one in.
const RELIGHT_METERS: f32 = 12_000.0;
/// The small turbine, as `powerModel.ts` has it.
const AUXILIARY_SECONDS: f32 = 3.2;
const AUXILIARY_STOPS_SECONDS: f32 = 2.4;

/// Without its pumps, fuel still runs to the engines by its weight. High up it hardly does.
const UNPUMPED_THROTTLE: f32 = 0.9;
const UNPUMPED_HIGH_THROTTLE: f32 = 0.6;
const UNPUMPED_METERS: f32 = 6_000.0;
/// And not at all when the jet pushes over.
const UNPUMPED_LEAST_LOAD: f32 = 0.0;
/// How much later the simple computer has the engines follow the lever.
pub(crate) const SECONDARY_IS_SLOWER: f32 = 2.5;

/// What the vent lets out each second, and what it leaves to get home on.
const DUMPED_KILOGRAMS_PER_SECOND: f32 = 25.0;
const KEPT_KILOGRAMS: f32 = 700.0;

const GEAR_SECONDS: f32 = 4.0;
/// From here on the legs are locked, and carry.
pub(crate) const LOCKED: f32 = 0.95;
/// As a plate across the wind: more than all the rest of the jet.
const GEAR_DRAG_SQUARE_METERS: f32 = 1.6;

/// What the doors of the bay catch while they stand open.
const BAY_DRAG_SQUARE_METERS: f32 = 0.3;

/// How long it takes in a cloud until an engine chokes on its ice, and to melt it.
const ICES_SECONDS: f32 = 75.0;
const MELTS_SECONDS: f32 = 12.0;
const ICE_TAKES: f32 = 0.6;
const CHOKES_AT: f32 = 0.95;

/// What turns the surfaces, once no engine drives a pump: a small one on the turbine, or
/// just what the bottles hold.
const FORCE_BY_AUXILIARY: f32 = 0.8;
const FORCE_LEFT: f32 = 0.45;
/// And with no current at all, as no computer moves them then: only wires do.
const FORCE_WITHOUT_CURRENT: f32 = 0.35;

/// What a cabin that is shut feels of the height, and from where a pilot needs oxygen.
const CABIN_SHARE: f32 = 0.4;
const THIN_AIR_METERS: f32 = 4_000.0;
/// How long one lasts without it, some 5,000 m over that.
const LASTS_SECONDS: f32 = 35.0;
const LASTS_AT_METERS: f32 = 5_000.0;
/// How well one rests in a suit that is not aired.
const HOT_SUIT_RESTS: f32 = 0.4;

/// How the jet's systems do, as far as switches move them.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Systems {
    /// How fast each engine turns, from 1 as it runs down to 0, where it stands still
    pub engines: [f32; 2],
    /// How far the small turbine has run up
    pub auxiliary: f32,
    /// How far the gear is out
    pub gear: f32,
    /// How much ice is in the inlets
    pub ice: f32,
    /// How far the bay's doors stand open. The fight moves them, for what is let go
    pub bay: f32,
    /// How whole the gear is, from 1 to 0, where it jams as it stands: `overspeed.rs`
    pub gear_wholeness: f32,
    /// And the doors of the bay, which no longer shut
    pub bay_wholeness: f32,
    /// How whole each leg is, the nose one, then the left and the right one. At 0 it has
    /// broken off: `wheels.rs`
    pub legs: [f32; 3],
    /// And each tyre, which has burst at 0
    pub tyres: [f32; 3],
    /// As the pilot has them now. A page knows its own
    #[serde(skip)]
    pub switches: Switches,
}

impl Default for Systems {
    fn default() -> Self {
        Self {
            engines: [1.0; 2],
            auxiliary: 0.0,
            gear: 0.0,
            ice: 0.0,
            bay: 0.0,
            gear_wholeness: 1.0,
            bay_wholeness: 1.0,
            legs: [1.0; 3],
            tyres: [1.0; 3],
            switches: Switches(0),
        }
    }
}

/// What the switches' work goes by.
pub(crate) struct Around {
    pub speed: f32,
    pub altitude_meters: f32,
    pub load_factor: f32,
    /// Its wheels or its belly touch an airfield
    pub is_on_ground: bool,
    /// Which engines are broken for good
    pub are_broken: [bool; 2],
}

fn towards(value: f32, goal: f32, step: f32) -> f32 {
    if value < goal { (value + step).min(goal) } else { (value - step).max(goal) }
}

impl Systems {
    /// Whether nobody has touched anything that still shows.
    pub(crate) fn is_untouched(&self) -> bool {
        Self { switches: Switches(0), ..*self } == Self::default()
    }

    /// Whether something of it has to be mended.
    pub(crate) fn is_worn(&self) -> bool {
        self.ice > 0.0
            || self.gear_wholeness < 1.0
            || self.bay_wholeness < 1.0
            || self.legs != [1.0; 3]
            || self.tyres != [1.0; 3]
    }

    pub(crate) fn mend(&mut self) {
        self.ice = 0.0;
        self.gear_wholeness = 1.0;
        self.bay_wholeness = 1.0;
        self.legs = [1.0; 3];
        self.tyres = [1.0; 3];
    }

    fn has(&self, switch: Switches) -> bool {
        self.switches.has(switch)
    }

    fn turns(&self, engine: usize) -> bool {
        self.engines[engine] >= DRIVES
    }

    fn is_auxiliary_running(&self) -> bool {
        self.auxiliary >= 1.0
    }

    /// More than a battery has: for radar, cameras, pumps and the jammer.
    pub fn has_main_power(&self) -> bool {
        self.is_auxiliary_running()
            || self.turns(0) && !self.has(Switches::LEFT_GENERATOR_OFF)
            || self.turns(1) && !self.has(Switches::RIGHT_GENERATOR_OFF)
    }

    /// Any current: for the computers, the trigger and the spark.
    pub fn has_power(&self) -> bool {
        self.has_main_power() || !self.has(Switches::BATTERY_OFF)
    }

    pub fn is_jamming(&self) -> bool {
        self.has(Switches::JAMS) && self.has_main_power()
    }

    pub fn has_laser(&self) -> bool {
        self.has(Switches::LASER_ON) && self.has_main_power()
    }

    pub(crate) fn jettisons(&self) -> bool {
        self.has(Switches::JETTISONS) && self.has_power()
    }

    fn is_pumped(&self) -> bool {
        !self.has(Switches::BOOST_OFF) && self.has_main_power()
    }

    fn is_shut(&self, engine: usize) -> bool {
        let own = [Switches::LEFT_ENGINE_OFF, Switches::RIGHT_ENGINE_OFF][engine];

        self.has(own) || self.has(Switches::MASTER_OFF)
    }

    /// Of an engine's push and of its thirst, what it has at that speed: next to nothing until
    /// it is nearly up.
    pub(crate) fn push(&self, engine: usize) -> f32 {
        let turning = self.engines[engine];

        turning * turning * turning
    }

    /// What the ice leaves of it.
    pub(crate) fn breath(&self) -> f32 {
        1.0 - ICE_TAKES * self.ice
    }

    pub(crate) fn has_reheat(&self) -> bool {
        self.engines.iter().any(|turning| *turning >= 1.0)
    }

    /// How warm the engines still are, from 0 to 1.
    pub(crate) fn warmth(&self) -> f32 {
        self.engines[0].max(self.engines[1])
    }

    /// The most that the engines make of the lever.
    pub(crate) fn most_throttle(&self, altitude_meters: f32) -> f32 {
        let pumped = match () {
            () if self.is_pumped() => f32::INFINITY,
            () if altitude_meters > UNPUMPED_METERS => UNPUMPED_HIGH_THROTTLE,
            () => UNPUMPED_THROTTLE,
        };

        if self.has(Switches::SECONDARY_CONTROL) { pumped.min(1.0) } else { pumped }
    }

    pub(crate) fn is_on_secondary(&self) -> bool {
        self.has(Switches::SECONDARY_CONTROL)
    }

    /// Of what moves the surfaces, what there is pressure and current for.
    pub(crate) fn force(&self) -> f32 {
        let pressed = match () {
            () if self.turns(0) || self.turns(1) => 1.0,
            () if self.is_auxiliary_running() => FORCE_BY_AUXILIARY,
            () => FORCE_LEFT,
        };

        if self.has_power() { pressed } else { pressed.min(FORCE_WITHOUT_CURRENT) }
    }

    pub(crate) fn drag_square_meters(&self) -> f32 {
        self.gear * GEAR_DRAG_SQUARE_METERS + self.bay * BAY_DRAG_SQUARE_METERS
    }

    /// Has the bay's doors stand as they should, or open for good once they are broken.
    pub(crate) fn hold_bay(&mut self, is_open: bool) {
        self.bay = if is_open || self.is_bay_jammed() { 1.0 } else { 0.0 };
    }

    pub fn is_bay_jammed(&self) -> bool {
        self.bay_wholeness <= 0.0
    }

    pub fn is_gear_jammed(&self) -> bool {
        self.gear_wholeness <= 0.0
    }

    /// Whether it cannot stand on all of its legs.
    pub(crate) fn is_lame(&self) -> bool {
        self.gear < LOCKED || self.legs.contains(&0.0)
    }

    /// All that is broken of its wheels: a bit for each leg, then one for each tyre.
    pub(crate) fn broken(&self) -> u8 {
        let bits = |left: [f32; 3]| {
            left.into_iter().enumerate().fold(0, |bits, (index, left)| bits | u8::from(left <= 0.0) << index)
        };

        bits(self.legs) | bits(self.tyres) << 3
    }

    /// Breaks what those bits say.
    pub(crate) fn with_broken(self, bits: u8) -> Self {
        let left =
            |first: usize| std::array::from_fn(|index| f32::from(u8::from(bits & 1 << (first + index) == 0)));

        Self { legs: left(0), tyres: left(3), ..self }
    }

    pub fn has_lost_leg(&self, index: usize) -> bool {
        self.legs[index] <= 0.0
    }

    pub fn has_burst(&self, index: usize) -> bool {
        self.tyres[index] <= 0.0
    }

    /// Takes a share of a leg and of its tyre away. A leg takes its wheel along.
    pub(crate) fn wear_wheel(&mut self, index: usize, leg: f32, tyre: f32) {
        self.legs[index] = (self.legs[index] - leg).max(0.0);
        self.tyres[index] = if self.has_lost_leg(index) { 0.0 } else { (self.tyres[index] - tyre).max(0.0) };
    }

    pub(crate) fn wear_bay(&mut self, share: f32) {
        self.bay_wholeness = (self.bay_wholeness - share).max(0.0);
    }

    pub(crate) fn wear_gear(&mut self, share: f32) {
        self.gear_wholeness = (self.gear_wholeness - share).max(0.0);
    }

    /// Of the fuel, what is left after some time.
    pub(crate) fn dump(&self, fuel_kilograms: f32, seconds: f32) -> f32 {
        if !self.has(Switches::DUMPS_FUEL) || !self.has_power() || fuel_kilograms <= KEPT_KILOGRAMS {
            return fuel_kilograms;
        }

        (fuel_kilograms - DUMPED_KILOGRAMS_PER_SECOND * seconds).max(KEPT_KILOGRAMS)
    }

    /// What thin air takes from a pilot each second, of the stamina of one who is rested.
    pub(crate) fn chokes(&self, altitude_meters: f32) -> f32 {
        if !self.has(Switches::OXYGEN_OFF) {
            return 0.0;
        }

        // The engines or the turbine blow the cabin up
        let is_blown = self.turns(0) || self.turns(1) || self.is_auxiliary_running();
        let is_held = is_blown && !self.has(Switches::CABIN_OPEN);
        let felt = altitude_meters * if is_held { CABIN_SHARE } else { 1.0 };

        ((felt - THIN_AIR_METERS) / LASTS_AT_METERS).max(0.0) / LASTS_SECONDS
    }

    /// How well the pilot rests.
    pub(crate) fn rests(&self) -> f32 {
        if self.has(Switches::SUIT_OFF) { HOT_SUIT_RESTS } else { 1.0 }
    }

    /// Goes on for a while, by the switches as they stand now.
    pub(crate) fn step(&mut self, switches: Switches, breeze: &Breeze, around: &Around, seconds: f32) {
        self.switches = switches;

        let is_iced = breeze.is_icy && self.has(Switches::ANTI_ICE_OFF);
        let ice_seconds = if is_iced { ICES_SECONDS } else { MELTS_SECONDS };
        self.ice = towards(self.ice, if is_iced { 1.0 } else { 0.0 }, seconds / ice_seconds);

        let has_power = self.has_power();
        let is_run = self.has(Switches::AUXILIARY_ON) && (has_power || self.is_auxiliary_running());
        let turbine_seconds = if is_run { AUXILIARY_SECONDS } else { AUXILIARY_STOPS_SECONDS };
        self.auxiliary = towards(self.auxiliary, if is_run { 1.0 } else { 0.0 }, seconds / turbine_seconds);

        // Its motors need current, and what holds it up is a lock: without any it stays as it is.
        // Nor does it come up while the jet stands on it, or down while it lies on its belly
        let is_held = around.is_on_ground && !(self.has(Switches::GEAR_DOWN) && self.gear >= LOCKED);

        if has_power && !is_held && !self.is_gear_jammed() {
            let gear = if self.has(Switches::GEAR_DOWN) { 1.0 } else { 0.0 };
            self.gear = towards(self.gear, gear, seconds / GEAR_SECONDS);
        }

        let is_fed = self.is_pumped() || around.load_factor >= UNPUMPED_LEAST_LOAD;
        let has_spark = has_power && !self.has(Switches::IGNITION_OFF);
        let before = self.engines;

        for engine in 0..2 {
            let turning = before[engine];
            let has_air =
                around.speed > WINDMILL_SPEED || self.is_auxiliary_running() || before[1 - engine] >= DRIVES;
            let can_light = has_spark && has_air && around.altitude_meters < RELIGHT_METERS;
            let burns = is_fed
                && !around.are_broken[engine]
                && !self.is_shut(engine)
                && self.ice < CHOKES_AT
                && (turning >= BURNS_BY_ITSELF || can_light);

            self.engines[engine] = if burns {
                towards(turning, 1.0, seconds / RELIGHTS_SECONDS)
            } else {
                towards(turning, 0.0, seconds / RUNS_DOWN_SECONDS)
            };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STEP: f32 = 1.0 / 60.0;
    const FAST: Around = Around {
        speed: 250.0,
        altitude_meters: 5_000.0,
        load_factor: 1.0,
        is_on_ground: false,
        are_broken: [false; 2],
    };

    #[test]
    fn the_gear_stays_down_with_weight_on_it() {
        let standing = Around { is_on_ground: true, ..FAST };
        let mut systems = after(Switches::GEAR_DOWN, 5.0);
        go_on(&mut systems, Switches(0), &standing, 5.0);
        assert_eq!(systems.gear, 1.0);
        go_on(&mut systems, Switches(0), &FAST, 5.0);
        assert_eq!(systems.gear, 0.0);
    }

    fn go_on(systems: &mut Systems, switches: Switches, around: &Around, seconds: f32) {
        let breeze = Breeze { is_icy: true, ..Breeze::default() };

        (0..(seconds / STEP) as u32).for_each(|_| systems.step(switches, &breeze, around, STEP));
    }

    fn after(switches: Switches, seconds: f32) -> Systems {
        let mut systems = Systems::default();
        go_on(&mut systems, switches, &FAST, seconds);

        systems
    }

    #[test]
    fn nothing_changes_while_nobody_touches_a_switch() {
        let systems = after(Switches(0), 200.0);

        assert_eq!(systems, Systems::default());
        assert_eq!([systems.push(0), systems.breath(), systems.force(), systems.rests()], [1.0; 4]);
        assert_eq!([systems.drag_square_meters(), systems.chokes(15_000.0)], [0.0; 2]);
        assert_eq!(systems.most_throttle(9_000.0), f32::INFINITY);
        assert!(systems.has_main_power() && systems.has_reheat());
    }

    #[test]
    fn an_engine_stops_by_its_switch_and_comes_back_by_it() {
        let mut systems = after(Switches::LEFT_ENGINE_OFF, 4.0);
        assert_eq!(systems.engines, [0.0, 1.0]);
        assert!(systems.has_main_power() && systems.force() == 1.0, "the other one carries it");

        go_on(&mut systems, Switches(0), &FAST, 5.0);
        assert!((0.4..0.7).contains(&systems.engines[0]), "{systems:?}");
        go_on(&mut systems, Switches(0), &FAST, 5.0);
        assert_eq!(systems.engines, [1.0; 2]);
    }

    #[test]
    fn needs_a_spark_and_air_to_light_again() {
        let slow = Around { speed: 90.0, ..FAST };
        let mut systems = after(Switches::MASTER_OFF, 4.0);
        assert_eq!(systems.engines, [0.0; 2]);

        go_on(&mut systems, Switches::IGNITION_OFF, &FAST, 10.0);
        assert_eq!(systems.engines, [0.0; 2], "no spark");
        go_on(&mut systems, Switches(0), &slow, 10.0);
        assert_eq!(systems.engines, [0.0; 2], "no air");
        go_on(&mut systems, Switches::AUXILIARY_ON, &slow, 14.0);
        assert_eq!(systems.engines, [1.0; 2], "the turbine blows");
        assert_eq!(after(Switches::IGNITION_OFF, 10.0).engines, [1.0; 2], "what burns goes on");
    }

    #[test]
    fn has_current_as_long_as_something_gives_it() {
        let generators = Switches::LEFT_GENERATOR_OFF.with(Switches::RIGHT_GENERATOR_OFF);
        let on_battery = after(generators, 1.0);
        assert!(!on_battery.has_main_power() && on_battery.has_power());

        let dark = after(generators.with(Switches::BATTERY_OFF), 1.0);
        assert!(!dark.has_power() && dark.force() < 0.5);
        assert!(after(Switches::LEFT_GENERATOR_OFF, 1.0).has_main_power(), "one is enough");
        assert!(after(generators.with(Switches::AUXILIARY_ON), 4.0).has_main_power());
        assert!(!after(generators.with(Switches::JAMS), 1.0).is_jamming());
    }

    #[test]
    fn without_pumps_it_has_no_reheat_and_starves_as_it_pushes_over() {
        let pushed = Around { load_factor: -1.0, ..FAST };
        let mut systems = after(Switches::BOOST_OFF, 1.0);
        assert!(systems.most_throttle(3_000.0) < 1.0);
        assert!(systems.most_throttle(9_000.0) < systems.most_throttle(3_000.0));

        go_on(&mut systems, Switches::BOOST_OFF, &pushed, 4.0);
        assert_eq!(systems.engines, [0.0; 2]);
        go_on(&mut systems, Switches(0), &pushed, 1.0);
        assert!(systems.engines[0] == 0.0, "nothing pumps, as nothing gives current");
    }

    #[test]
    fn ice_chokes_the_engines_only_with_the_heat_off() {
        let iced = after(Switches::ANTI_ICE_OFF, 40.0);
        assert!((0.4..0.7).contains(&iced.ice) && iced.breath() < 0.8 && iced.engines == [1.0; 2]);
        assert_eq!(after(Switches::ANTI_ICE_OFF, 80.0).engines, [0.0; 2]);
    }

    #[test]
    fn a_pilot_needs_oxygen_high_up() {
        let without = after(Switches::OXYGEN_OFF, 1.0);
        let open = after(Switches::OXYGEN_OFF.with(Switches::CABIN_OPEN), 1.0);

        assert_eq!(without.chokes(9_000.0), 0.0, "the cabin holds");
        assert!(without.chokes(14_000.0) > 0.0);
        assert_eq!(open.chokes(3_500.0), 0.0);
        assert!((25.0..45.0).contains(&(1.0 / open.chokes(9_000.0))));
        assert_eq!(after(Switches::CABIN_OPEN, 1.0).chokes(12_000.0), 0.0, "the mask is enough");
    }

    #[test]
    fn dumps_fuel_down_to_what_takes_it_home() {
        let dumping = after(Switches::DUMPS_FUEL, 1.0);

        assert_eq!(dumping.dump(3_000.0, 10.0), 2_750.0);
        assert_eq!(dumping.dump(720.0, 10.0), KEPT_KILOGRAMS);
        assert_eq!(dumping.dump(300.0, 10.0), 300.0);
        assert_eq!(Systems::default().dump(3_000.0, 10.0), 3_000.0);
    }

    #[test]
    fn has_no_more_switches_than_it_says() {
        assert_eq!(Switches::JETTISONS.0, 1 << (Switches::COUNT - 1));
        assert_eq!(Switches(u32::MAX).within_reach().0.count_ones(), Switches::COUNT);
    }
}
