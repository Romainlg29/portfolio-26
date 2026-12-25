//! Names for pilots. They are drawn, never typed, so nothing on the leaderboard has
//! to be moderated.
use rand::random_range;

const FIRST: [&str; 32] = [
    "Amber", "Arctic", "Ashen", "Black", "Brass", "Cobalt", "Copper", "Crimson", "Distant", "Dusty",
    "Electric", "Faded", "Golden", "Granite", "Hollow", "Iron", "Ivory", "Lunar", "Midnight", "Northern",
    "Obsidian", "Pale", "Quiet", "Rapid", "Rogue", "Scarlet", "Silent", "Silver", "Solar", "Steel", "Velvet",
    "Winter",
];
const SECOND: [&str; 32] = [
    "Badger", "Comet", "Condor", "Coyote", "Cricket", "Falcon", "Fox", "Gannet", "Harrier", "Hawk", "Heron",
    "Hornet", "Jackal", "Kestrel", "Kite", "Lynx", "Magpie", "Mantis", "Marlin", "Merlin", "Osprey", "Otter",
    "Owl", "Panther", "Puffin", "Raven", "Sparrow", "Swift", "Tempest", "Viper", "Wasp", "Wolf",
];

pub fn draw() -> String {
    let (first, second) = (random_range(0..FIRST.len()), random_range(0..SECOND.len()));

    format!("{} {} {}", FIRST[first], SECOND[second], random_range(10..100))
}
