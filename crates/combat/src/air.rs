//! The air of a standard day.
use libm::{expf, sqrtf};

pub const GRAVITY: f32 = 9.80665;
const SEA_LEVEL_DENSITY: f32 = 1.225;
/// Metres higher at which the air is e times thinner, near enough below 12 km.
const THINS_OVER_METERS: f32 = 9_300.0;

/// Kilograms a cubic metre.
pub fn density(altitude_meters: f32) -> f32 {
    SEA_LEVEL_DENSITY * relative_density(altitude_meters)
}

/// 1 at sea level, less above.
pub fn relative_density(altitude_meters: f32) -> f32 {
    expf(-altitude_meters.max(0.0) / THINS_OVER_METERS)
}

/// Metres a second.
pub fn speed_of_sound(altitude_meters: f32) -> f32 {
    let kelvins = (288.15 - 0.0065 * altitude_meters).max(216.65);

    sqrtf(1.4 * 287.05 * kelvins)
}
