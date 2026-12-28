//! The air of a standard day, from the sea to where there is none left.
use libm::{expf, powf, sqrtf};

pub const GRAVITY: f32 = 9.80665;
const SEA_LEVEL_DENSITY: f32 = 1.225;
const SEA_LEVEL_KELVINS: f32 = 288.15;
/// Joules a kilogram and a kelvin.
const GAS_CONSTANT: f32 = 287.05;
/// Where the air stops getting colder.
pub const TROPOPAUSE_METERS: f32 = 11_000.0;

/// A slice of the International Standard Atmosphere: where it starts, how warm and how
/// thin the air is there, and how much warmer it gets each metre up.
struct Layer {
    base_meters: f32,
    kelvins: f32,
    relative_density: f32,
    kelvins_a_meter: f32,
}

const fn layer(base_meters: f32, kelvins: f32, relative_density: f32, kelvins_a_meter: f32) -> Layer {
    Layer { base_meters, kelvins, relative_density, kelvins_a_meter }
}

/// From the highest down, as a search from the top meets the right one first.
const LAYERS: [Layer; 8] = [
    layer(84_852.0, 186.95, 5.678e-6, 0.0),
    layer(71_000.0, 214.65, 5.243e-5, -0.002),
    layer(51_000.0, 270.65, 7.034e-4, -0.0028),
    layer(47_000.0, 270.65, 1.1655e-3, 0.0),
    layer(32_000.0, 228.65, 1.0798e-2, 0.0028),
    layer(20_000.0, 216.65, 7.1866e-2, 0.001),
    layer(TROPOPAUSE_METERS, 216.65, 0.297_08, 0.0),
    layer(0.0, SEA_LEVEL_KELVINS, 1.0, -0.0065),
];

/// The layer a height is in, and how far up it. The sea's air goes on below the sea.
fn layer_at(altitude_meters: f32) -> (&'static Layer, f32) {
    let altitude = altitude_meters.max(0.0);
    let layer = LAYERS.iter().find(|layer| altitude >= layer.base_meters).unwrap_or(&LAYERS[7]);

    (layer, altitude - layer.base_meters)
}

/// Kilograms a cubic metre.
pub fn density(altitude_meters: f32) -> f32 {
    SEA_LEVEL_DENSITY * relative_density(altitude_meters)
}

/// 1 at sea level, less above.
pub fn relative_density(altitude_meters: f32) -> f32 {
    let (layer, above) = layer_at(altitude_meters);
    let weight = GRAVITY / GAS_CONSTANT;

    let thinned = if layer.kelvins_a_meter == 0.0 {
        expf(-weight * above / layer.kelvins)
    } else {
        let kelvins = layer.kelvins + layer.kelvins_a_meter * above;

        powf(kelvins / layer.kelvins, -weight / layer.kelvins_a_meter - 1.0)
    };

    layer.relative_density * thinned
}

/// Metres a second.
pub fn speed_of_sound(altitude_meters: f32) -> f32 {
    let (layer, above) = layer_at(altitude_meters);

    sqrtf(1.4 * GAS_CONSTANT * (layer.kelvins + layer.kelvins_a_meter * above))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_the_standard_atmosphere() {
        // Height, density and speed of sound, as its tables have them
        for (altitude, dense, sound) in [
            (0.0, 1.225, 340.3),
            (5_000.0, 0.7361, 320.5),
            (11_000.0, 0.3639, 295.1),
            (15_000.0, 0.1937, 295.1),
            (20_000.0, 0.088_03, 295.1),
            (32_000.0, 0.013_22, 303.1),
        ] {
            assert!((density(altitude) / dense - 1.0).abs() < 0.01, "{altitude}: {}", density(altitude));
            assert!(
                (speed_of_sound(altitude) - sound).abs() < 0.5,
                "{altitude}: {}",
                speed_of_sound(altitude)
            );
        }
    }

    #[test]
    fn thins_without_a_jump_until_nothing_is_left() {
        for step in 1..12_000 {
            let (below, above) = ((step - 1) as f32 * 10.0, step as f32 * 10.0);
            let share = relative_density(above) / relative_density(below);

            assert!((0.99..1.0).contains(&share), "{above}: {share}");
        }

        assert_eq!(density(1_000_000.0), 0.0);
        assert!(speed_of_sound(1_000_000.0) > 200.0);
    }
}
