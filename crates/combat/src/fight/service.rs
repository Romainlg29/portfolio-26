//! What the crew of an airfield does for a jet that stands there with its lever at idle: fills
//! it up, loads what it has spent, and mends it. It begins again when the jet has moved.
use super::*;
use crate::wheels;

const FUEL_KILOGRAMS_PER_SECOND: f32 = 250.0;
const SECONDS_BETWEEN_CRATES: f32 = 0.5;
/// What a crate holds: rounds, and flares or bundles of chaff.
const ROUNDS_IN_CRATE: u32 = 12;
const DECOYS_IN_CRATE: u32 = 4;
/// How long it takes to hang up what one hardpoint holds.
const SECONDS_TO_HANG: f32 = 2.0;
/// All that is torn and holed is whole again after this.
const SECONDS_TO_MEND: f32 = 12.0;

/// How far the crew has come.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Service {
    seconds: f32,
    mended_seconds: f32,
}

impl Service {
    /// Whether another of something is due that comes every so often.
    fn is_due(&self, every_seconds: f32) -> bool {
        (self.seconds / every_seconds) as u32 > ((self.seconds - STEP_SECONDS) / every_seconds) as u32
    }
}

impl Combatant {
    fn full_fuel(&self, terms: &Terms) -> f32 {
        fuel_of(&self.loadout, terms)
    }

    /// Whether a hit, a fire or a pull has left something to mend.
    fn is_worn(&self) -> bool {
        self.health < FULL_HEALTH
            || self.jet.airframe != Airframe::default()
            || self.tanks.fires != [0.0; 3]
            || self.innards != Innards::default()
            || self.jet.systems.is_worn()
            || self.jet.systems.is_lame()
    }

    fn mend(&mut self) {
        self.health = FULL_HEALTH;
        for (index, engine) in [Part::LeftEngine, Part::RightEngine].into_iter().enumerate() {
            // The new one is started from outside
            if self.jet.airframe.has_lost(engine) {
                self.jet.systems.engines[index] = 1.0;
            }
        }
        self.jet.airframe = Airframe::default();
        self.innards = Innards::default();
        // Who lies on the ground, or lacks a leg, is lifted on to new ones
        if self.jet.systems.is_lame() {
            wheels::set_upright(&mut self.jet);
        }
        self.jet.systems.mend();
        self.tanks = Tanks::default();
        self.hit_by = None;
    }

    /// How long until all is done, or none away from an airfield.
    pub(crate) fn service_seconds(&self, terms: &Terms) -> Option<f32> {
        let service = self.service?;
        let crates = |missing: u32, each: u32| missing.div_ceil(each) as f32 * SECONDS_BETWEEN_CRATES;
        let to_mend = if self.is_worn() { SECONDS_TO_MEND - service.mended_seconds } else { 0.0 };

        Some(
            [
                (self.full_fuel(terms) - self.jet.fuel_kilograms) / FUEL_KILOGRAMS_PER_SECOND,
                crates(gun::ROUNDS - self.rounds, ROUNDS_IN_CRATE),
                crates(DECOYS - self.decoys, DECOYS_IN_CRATE),
                crates(CHAFF - self.chaff, DECOYS_IN_CRATE),
                self.loadout.missing_of(&self.full) as f32 * SECONDS_TO_HANG,
                to_mend,
            ]
            .into_iter()
            .fold(0.0, f32::max),
        )
    }

    /// A step of the crew's work, if the jet stands where there is one.
    pub(super) fn be_served(&mut self, terms: &Terms) {
        if self.health <= 0.0 || wheels::parked_at(&self.jet, &self.controls).is_none() {
            self.service = None;

            return;
        }

        let mut service = self.service.unwrap_or_default();
        service.seconds += STEP_SECONDS;
        // They come with the hose first
        self.tanks.fires = [0.0; 3];

        if service.is_due(SECONDS_BETWEEN_CRATES) {
            self.rounds = (self.rounds + ROUNDS_IN_CRATE).min(gun::ROUNDS);
            self.decoys = (self.decoys + DECOYS_IN_CRATE).min(DECOYS);
            self.chaff = (self.chaff + DECOYS_IN_CRATE).min(CHAFF);
        }
        if service.is_due(SECONDS_TO_HANG) {
            self.loadout.hang_one_of(&self.full);
        }

        service.mended_seconds = if self.is_worn() { service.mended_seconds + STEP_SECONDS } else { 0.0 };

        if service.mended_seconds >= SECONDS_TO_MEND {
            self.mend();
        }

        let full = self.full_fuel(terms);
        let filled = self.jet.fuel_kilograms + FUEL_KILOGRAMS_PER_SECOND * STEP_SECONDS;
        // More than it began with stays, too
        self.jet.fuel_kilograms = filled.min(full).max(self.jet.fuel_kilograms);
        self.service = Some(service);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::airfield::Airfield;
    use crate::systems::Switches;

    /// Alone, standing on the first airfield's runway with little left of what it had.
    fn spent() -> Fight {
        let mut fight = Fight::range(Loadout::default(), false, 1);
        fight.be_ready(Side::One);
        while !fight.is_live() {
            fight.step();
        }

        let place = Airfield::all()[0].middle();
        let ground = fight.ground.height(place.x, place.y);
        let own = &mut fight.combatants[0];
        own.jet = Jet { airframe: own.jet.airframe, ..Jet::new(Vec3::ZERO, Quat::IDENTITY, 0.0) };
        own.jet.position = Vec3::new(place.x, ground + 2.42, place.y);
        own.jet.systems.gear = 1.0;
        own.jet.fuel_kilograms = 400.0;
        (own.rounds, own.decoys, own.chaff) = (5, 1, 2);
        while own.loadout.take(MissileKind::ShortRange).is_some() {}
        own.jet.airframe.wear_part(Part::LeftWing, 1.0);
        own.tanks.fires[2] = 0.5;
        own.health = 30.0;
        stand(&mut fight, 0.0);

        fight
    }

    fn stand(fight: &mut Fight, throttle: f32) {
        let controls = Controls { throttle, switches: Switches::GEAR_DOWN, ..Controls::default() };
        fight.control(Side::One, 1, controls);
    }

    fn wait(fight: &mut Fight, seconds: f32) {
        (0..(seconds / STEP_SECONDS) as u32).for_each(|_| fight.step());
    }

    #[test]
    fn a_jet_that_stands_on_an_airfield_is_filled_armed_and_mended() {
        let mut fight = spent();
        let terms = fight.battle().terms();
        wait(&mut fight, 2.0);
        let own = &fight.combatants[0];
        assert!(own.rounds > 5 && own.rounds < gun::ROUNDS && own.jet.fuel_kilograms > 700.0);
        assert!(own.jet.airframe.has_lost(Part::LeftWing) && own.tanks.fires == [0.0; 3]);
        let left = own.service_seconds(terms).unwrap();
        assert!((8.0..12.0).contains(&left), "{left}");

        wait(&mut fight, left + 1.0);
        let own = &fight.combatants[0];
        assert_eq!((own.rounds, own.decoys, own.chaff), (gun::ROUNDS, DECOYS, CHAFF));
        assert_eq!((own.health, own.jet.airframe), (FULL_HEALTH, Airframe::default()));
        assert_eq!(own.loadout, own.full);
        assert!(own.jet.fuel_kilograms > fuel_of(&own.full, terms) - 10.0, "{}", own.jet.fuel_kilograms);
        assert_eq!(own.service_seconds(terms).map(f32::round), Some(0.0));
        assert_eq!(fight.outcome(), None);
    }

    #[test]
    fn a_jet_on_its_belly_is_put_on_new_wheels() {
        let mut fight = spent();
        let own = &mut fight.combatants[0].jet;
        own.systems.legs = [0.0; 3];
        own.position.y -= 1.6;
        wait(&mut fight, SECONDS_TO_MEND + 3.0);

        let own = &fight.combatants[0].jet;
        assert!(!own.systems.is_worn() && !own.systems.is_lame(), "{own:?}");
        assert!((own.load_factor - 1.0).abs() < 0.1, "{own:?}");
        assert_eq!(fight.outcome(), None);
    }

    #[test]
    fn nobody_serves_a_jet_that_is_about_to_roll() {
        let mut fight = spent();
        stand(&mut fight, 0.6);
        wait(&mut fight, 2.0);

        let own = &fight.combatants[0];
        assert!(own.service.is_none() && own.rounds == 5 && own.jet.fuel_kilograms < 400.0);
    }
}
