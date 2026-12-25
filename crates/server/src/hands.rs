//! What a pilot does, one step after the other, though it comes in as the network has
//! it: two at once, or none for a while. The page flew one step for each of them, so
//! the fight does too, or the two would disagree by a step each time.
use combat::jet::Controls;
use std::collections::VecDeque;

/// More than this is a line that was held up, and too old to be flown.
const MOST_WAITING: usize = 9;
const KEPT_OF_THEM: usize = 2;
/// If at least so many wait for this long, the line is steadier than it needs.
const SPARE: usize = 2;
const STEPS_TO_TELL: u32 = 60;

#[derive(Default)]
pub struct Hands {
    waiting: VecDeque<(u32, Controls)>,
    fewest: usize,
    steps: u32,
}

impl Hands {
    pub fn take(&mut self, number: u32, controls: Controls) {
        self.waiting.push_back((number, controls));

        if self.waiting.len() > MOST_WAITING {
            self.waiting.drain(..self.waiting.len() - KEPT_OF_THEM);
        }
    }

    /// What to fly the next step by. None for the same as before.
    pub fn next(&mut self) -> Option<(u32, Controls)> {
        self.fewest = if self.steps == 0 { self.waiting.len() } else { self.fewest.min(self.waiting.len()) };
        self.steps += 1;

        if self.steps == STEPS_TO_TELL {
            self.steps = 0;

            if self.fewest >= SPARE {
                self.waiting.pop_front();
            }
        }

        self.waiting.pop_front()
    }

    pub fn let_go(&mut self) {
        self.waiting.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn take(hands: &mut Hands, numbers: std::ops::RangeInclusive<u32>) {
        numbers.for_each(|number| hands.take(number, Controls::default()));
    }

    fn next(hands: &mut Hands) -> Option<u32> {
        hands.next().map(|(number, _)| number)
    }

    #[test]
    fn flies_a_step_for_each_that_comes() {
        let mut hands = Hands::default();
        take(&mut hands, 1..=3);

        assert_eq!([next(&mut hands), next(&mut hands), next(&mut hands)], [Some(1), Some(2), Some(3)]);
        assert_eq!(next(&mut hands), None);
    }

    #[test]
    fn does_not_fly_what_is_long_past() {
        let mut hands = Hands::default();
        take(&mut hands, 1..=10);

        assert_eq!(next(&mut hands), Some(9));
    }

    /// Else each delay there ever was would be there for good.
    #[test]
    fn catches_up_once_the_line_is_steady() {
        let mut hands = Hands::default();
        take(&mut hands, 1..=4);

        for number in 5..=400 {
            next(&mut hands);
            take(&mut hands, number..=number);
        }

        assert_eq!(next(&mut hands), Some(400), "nothing waits longer than a step");
    }
}
