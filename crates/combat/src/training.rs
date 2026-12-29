//! A fight that a page flies by itself, against a bot or a target or nobody, and the lesson
//! that is flown in it, if it is one. The server flies the same again to judge it, so all
//! that goes on in it is worked out here.
use crate::battle::Battle;
use crate::bot::{Bot, Network, Skill};
use crate::drone::Drone;
use crate::fight::{Entry, Event, Fight, Side};
use crate::loadout::Loadout;
use crate::recording::Recording;
use crate::school::{Lesson, Run, Setting};
use crate::sky::Sky;
use serde::Serialize;
use std::sync::Arc;

/// What there is on the range.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Drill {
    /// Nothing at all
    Free,
    Drones,
    Bandit,
    /// The others are for the lessons only
    Rival,
    Chaser,
    Heat,
    Far,
    Radar,
    Duel,
}

impl Drill {
    /// In the order that a page counts them.
    pub const ALL: [Self; 9] = [
        Self::Free,
        Self::Drones,
        Self::Bandit,
        Self::Rival,
        Self::Chaser,
        Self::Heat,
        Self::Far,
        Self::Radar,
        Self::Duel,
    ];
}

enum Foe {
    Bot(Box<Bot>),
    Drone(Drone),
}

/// The pilot flies as `Side::One`.
pub struct Training {
    pub fight: Fight,
    /// Nobody, where there is nothing to fly at
    foe: Option<Foe>,
    run: Option<Run>,
    /// What the pilot has yet to hear of
    events: Vec<Event>,
}

impl Training {
    fn new(fight: Fight, foe: Option<Foe>) -> Self {
        Self { fight, foe, run: None, events: Vec::new() }
    }

    /// Against a bot. Without a network the rookie and the veteran fly by their scripts, and
    /// the trained one as an ace does.
    pub fn against(
        skill: Skill,
        loadout: Loadout,
        (battle, sky): (Battle, Sky),
        seed: u64,
        network: Option<&Arc<Network>>,
    ) -> Self {
        let mut bot = Bot::new(Side::Two, skill, seed.wrapping_add(1));

        // The ace is the only one that still flies by a script whenever there is a network
        if skill != Skill::Ace
            && let Some(network) = network
        {
            bot = bot.with_network(network.clone());
        }

        let fight = Fight::of(battle, [loadout, Loadout::default()], seed);

        Self::new(fight.under(sky).in_wind().recorded(), Some(Foe::Bot(Box::new(bot))))
    }

    pub fn range(loadout: Loadout, drill: Drill, sky: Sky, seed: u64) -> Self {
        let bot =
            |make: fn(Side, u64) -> Bot| Some(Foe::Bot(Box::new(make(Side::Two, seed.wrapping_add(1)))));
        let drone = |make: fn(Side) -> Drone| Some(Foe::Drone(make(Side::Two)));
        let (entry, foe) = match drill {
            Drill::Free => (Entry::Ahead, None),
            Drill::Drones => (Entry::Ahead, drone(Drone::new)),
            Drill::Bandit => (Entry::Ahead, bot(Bot::bandit)),
            Drill::Rival => (Entry::HeadOn, drone(Drone::rival)),
            Drill::Chaser => (Entry::Behind, bot(Bot::chaser)),
            Drill::Heat => (Entry::BehindWithHeat, bot(Bot::launcher)),
            Drill::Far => (Entry::Far, bot(Bot::trespasser)),
            Drill::Radar => (Entry::FarWithRadar, bot(Bot::launcher)),
            Drill::Duel => (Entry::HeadOn, bot(|side, seed| Bot::new(side, Skill::Ace, seed))),
        };
        let fight = Fight::range(loadout, foe.is_some(), seed).with_entry(entry);

        Self::new(fight.under(sky).in_wind().recorded(), foe)
    }

    /// A lesson is flown on a clear day.
    pub(crate) fn lesson(lesson: Lesson, seed: u64, network: Option<&Arc<Network>>) -> Self {
        let loadout = lesson.loadout.clone();
        let training = match lesson.setting {
            Setting::Playground { drill } => Self::range(loadout, drill, Sky::Day, seed),
            Setting::Train { skill } => {
                // The school goes on against the scripts: only its last lesson is the AI's
                let network = network.filter(|_| skill == Skill::Ai);

                Self::against(skill, loadout, (Battle::Dogfight, Sky::Day), seed, network)
            }
        };

        training.following(lesson)
    }

    /// Has it judged by a lesson.
    pub(crate) fn following(self, lesson: Lesson) -> Self {
        Self { run: Some(Run::new(lesson)), ..self }
    }

    /// The lesson that is flown, if it is one.
    pub fn run(&self) -> Option<&Run> {
        self.run.as_ref()
    }

    pub fn step(&mut self) {
        match self.foe.as_mut().filter(|_| self.fight.has_target()) {
            Some(Foe::Bot(bot)) => bot.act(&mut self.fight),
            Some(Foe::Drone(drone)) => drone.act(&mut self.fight),
            None => {}
        }
        self.fight.step();
        // The bot reads the fight itself
        self.fight.take_events(Side::Two);

        let events = self.fight.take_events(Side::One);

        if let Some(run) = &mut self.run {
            run.follow(&self.fight, &events);
        }
        self.events.extend(events);
    }

    pub fn take_events(&mut self) -> Vec<Event> {
        let mut events = std::mem::take(&mut self.events);
        events.append(&mut self.fight.take_events(Side::One));

        events
    }

    /// Flies on as the pilot of a recording did, to its end. Returns what is recorded of that:
    /// the same to the last bit, if all that it says went as it says.
    pub fn record_again(mut self, recording: &Recording) -> Option<Vec<u8>> {
        let mut inputs = recording.inputs_of(Side::One).peekable();
        let steps = recording.header.steps;

        for step in 0..=steps {
            while let Some((_, input)) = inputs.next_if(|(at, _)| *at <= step) {
                self.fight.put_in(Side::One, input);
            }
            if step < steps {
                self.step();
            }
        }

        self.fight.recording()
    }

    /// Flies on as the pilot of a recording did, for so many steps at most, until the lesson
    /// is passed. None if it never is.
    pub(crate) fn fly_again(mut self, recording: &Recording, most_steps: u32) -> Option<Run> {
        let mut inputs = recording.inputs_of(Side::One).peekable();

        for step in 0..=recording.header.steps.min(most_steps) {
            while let Some((_, input)) = inputs.next_if(|(at, _)| *at <= step) {
                self.fight.put_in(Side::One, input);
            }
            self.step();

            if self.run.as_ref()?.is_passed() {
                return self.run;
            }
            if self.fight.outcome().is_some() {
                return None;
            }
        }

        None
    }
}
