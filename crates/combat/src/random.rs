//! SplitMix64: a fight that starts from the same seed goes the same way.
pub struct Random(u64);

impl Random {
    pub fn new(seed: u64) -> Self {
        Self(seed)
    }

    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut bits = self.0;
        bits = (bits ^ (bits >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        bits = (bits ^ (bits >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);

        bits ^ (bits >> 31)
    }

    /// From 0 up to, but never, 1.
    pub fn share(&mut self) -> f32 {
        (self.next() >> 40) as f32 / (1u64 << 24) as f32
    }

    /// From -1 to 1.
    pub fn either_way(&mut self) -> f32 {
        self.share() * 2.0 - 1.0
    }

    pub fn happens(&mut self, chance: f32) -> bool {
        self.share() < chance
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repeats_itself_and_stays_in_bounds() {
        let (mut one, mut other) = (Random::new(7), Random::new(7));
        let shares: Vec<f32> = (0..10_000).map(|_| one.share()).collect();

        assert!(shares.iter().all(|share| *share == other.share()));
        assert!(shares.iter().all(|share| (0.0..1.0).contains(share)));

        let mean = shares.iter().sum::<f32>() / shares.len() as f32;
        assert!((mean - 0.5).abs() < 0.02, "{mean}");
    }
}
