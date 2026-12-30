//! What happens between two jets. It knows nothing of sockets, clocks or files: a
//! step is always as long, and whatever is random comes from the fight's own seed.
//!
//! The world is three.js's, in metres: x east, y up, z south. A jet points along
//! its own -z, its right wing along x.
mod aerodynamics;
mod air;
pub mod airfield;
pub mod airframe;
pub mod arms;
pub mod battle;
mod belly;
pub mod bot;
pub mod daily;
pub mod drone;
pub mod fight;
pub mod ground;
mod gun;
mod innards;
pub mod jet;
pub mod loadout;
mod missile;
pub mod overspeed;
pub mod picture;
pub(crate) mod pilot;
pub mod random;
mod rcs;
pub mod reach;
pub mod recording;
pub mod school;
mod sensors;
pub mod sky;
mod strikes;
pub mod systems;
mod tanks;
pub mod training;
pub mod view;
mod wheels;
pub mod wind;
