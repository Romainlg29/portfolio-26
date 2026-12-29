//! The trained pilot's network: a few layers of numbers, with a `tanh` between them. It is
//! trained by `tools/trainer`, and only run here, in the page and on the server alike, so
//! that neither has to carry the whole of a training library.
//!
//! The first layers, the encoder, read each contact of what it is told by itself. Of all
//! that they make of them it takes the most, place by place, and the others read that
//! beside what it is told of itself. So it takes any number of contacts, in any order.
//!
//! After the first of the other layers comes the memory, a GRU: numbers that it keeps from
//! one choice to the next, so that it knows of what it sees no more. The second layer
//! reads them beside what the first one made.
use super::neural::{CONTACTS, FEATURES, HEADS, LOGITS, OWN, PLAIN_OWN};
use libm::{expf, tanhf};
use std::fmt;

/// What a model file begins with.
const MARK: &[u8; 4] = b"PLT1";
/// Which observations go in and which choices come out. It goes up whenever either means
/// something else, and a model of another one is not flown.
pub const INTERFACE: u32 = 4;
/// The one before, which was told nothing of the ground round about. Its models are still
/// flown: they take no account of what they were not taught.
const BLIND_INTERFACE: u32 = 3;
/// The numbers that the memory of a pilot holds.
pub const MEMORY: usize = 64;
/// More than any model of this shape would have.
const MOST_WIDTH: usize = 1024;
const MOST_LAYERS: usize = 8;

#[derive(Clone, Debug, PartialEq)]
pub struct Layer {
    pub inputs: usize,
    pub outputs: usize,
    /// All that the first input adds to the outputs, then the second, and so on
    pub weights: Vec<f32>,
    pub biases: Vec<f32>,
}

/// A GRU. Both read what comes in, and after it what is remembered.
#[derive(Clone, Debug, PartialEq)]
pub struct Memory {
    /// How much of each number is taken anew, and after those how much of what is
    /// remembered the candidate gets to see
    pub gates: Layer,
    /// What may take the place of what is remembered
    pub candidate: Layer,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Network {
    /// What reads each contact
    pub encoder: Vec<Layer>,
    /// What reads the own numbers, and after them the most of each of the encoder's
    pub layers: Vec<Layer>,
    /// Between the first and the second of them, or none, as a critic has
    pub memory: Option<Memory>,
    /// The `RULES` that it was trained by
    pub rules: String,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ModelError {
    NotAModel,
    /// It takes other observations, or gives other choices
    OtherInterface,
}

impl fmt::Display for ModelError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(match self {
            Self::NotAModel => "not a model of a pilot",
            Self::OtherInterface => "a model for other observations or choices: train it again",
        })
    }
}

impl std::error::Error for ModelError {}

impl Layer {
    /// Takes `count` more inputs after the first `at`, which add nothing yet.
    fn widen(&mut self, at: usize, count: usize) {
        let place = at * self.outputs;
        self.weights.splice(place..place, std::iter::repeat_n(0.0, count * self.outputs));
        self.inputs += count;
    }

    fn apply(&self, input: &[f32], output: &mut Vec<f32>) {
        output.clear();
        output.extend_from_slice(&self.biases);

        for (value, row) in input.iter().zip(self.weights.chunks_exact(self.outputs)) {
            for (sum, weight) in output.iter_mut().zip(row) {
                *sum += value * weight;
            }
        }
    }
}

impl Memory {
    fn take_in(&self, input: &[f32], remembered: &mut Vec<f32>) {
        let size = self.candidate.outputs;
        remembered.resize(size, 0.0);
        let mut joined = input.to_vec();
        joined.extend_from_slice(remembered);
        let mut gates = Vec::new();
        self.gates.apply(&joined, &mut gates);
        gates.iter_mut().for_each(|gate| *gate = 1.0 / (1.0 + expf(-*gate)));
        let (taken, seen) = gates.split_at(size);

        for (number, seen) in joined[input.len()..].iter_mut().zip(seen) {
            *number *= seen;
        }

        let mut candidate = Vec::new();
        self.candidate.apply(&joined, &mut candidate);

        for ((number, candidate), taken) in remembered.iter_mut().zip(candidate).zip(taken) {
            *number += taken * (tanhf(candidate) - *number);
        }
    }
}

impl Network {
    /// What the encoder makes of the contacts: the most of each of its numbers, and -1
    /// where there is nobody.
    fn pooled(&self, contacts: &[f32]) -> Vec<f32> {
        let width = self.encoder.last().map_or(0, |layer| layer.outputs);
        let mut most = vec![-1.0f32; width];
        let mut value = Vec::new();
        let mut next = Vec::new();

        for contact in contacts.as_chunks::<FEATURES>().0.iter().filter(|contact| contact[0] != 0.0) {
            value.clear();
            value.extend_from_slice(contact);

            for layer in &self.encoder {
                layer.apply(&value, &mut next);
                next.iter_mut().for_each(|value| *value = tanhf(*value));
                std::mem::swap(&mut value, &mut next);
            }

            most.iter_mut().zip(&value).for_each(|(most, value)| *most = most.max(*value));
        }

        most
    }

    /// The last layer's numbers, as they are. `remembered` is what the memory holds, and
    /// is empty before the first choice.
    pub fn forward(&self, input: &[f32], remembered: &mut Vec<f32>) -> Vec<f32> {
        let (own, contacts) = input.split_at(OWN);
        let mut value = own.to_vec();
        value.extend(self.pooled(contacts));
        let mut next = Vec::new();

        for (place, layer) in self.layers.iter().enumerate() {
            layer.apply(&value, &mut next);

            if place + 1 < self.layers.len() {
                next.iter_mut().for_each(|value| *value = tanhf(*value));
            }

            std::mem::swap(&mut value, &mut next);

            if place == 0
                && let Some(memory) = &self.memory
            {
                memory.take_in(&value, remembered);
                value.extend_from_slice(remembered);
            }
        }

        value
    }

    /// The bytes of a model file.
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut bytes = MARK.to_vec();
        let mut word = |word: u32| bytes.extend_from_slice(&word.to_le_bytes());
        word(INTERFACE);
        [OWN, CONTACTS, FEATURES].into_iter().for_each(|size| word(size as u32));
        word(HEADS.len() as u32);
        HEADS.iter().for_each(|head| word(*head as u32));
        word(self.memory.as_ref().map_or(0, |memory| memory.candidate.outputs as u32));

        for layers in [&self.encoder, &self.layers] {
            word(layers.len() as u32);
            layers.iter().for_each(|layer| word(layer.outputs as u32));
        }
        let mut rules = [0; 16];
        rules.iter_mut().zip(self.rules.bytes()).for_each(|(to, from)| *to = from);
        bytes.extend_from_slice(&rules);

        let memory = self.memory.iter().flat_map(|memory| [&memory.gates, &memory.candidate]);

        for layer in self.encoder.iter().chain(memory).chain(&self.layers) {
            for value in layer.weights.iter().chain(&layer.biases) {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
        }

        bytes
    }

    /// A model from the bytes of its file.
    pub fn read(bytes: &[u8]) -> Result<Self, ModelError> {
        let mut rest = bytes.strip_prefix(MARK.as_slice()).ok_or(ModelError::NotAModel)?;

        let interface = read_word(&mut rest)?;
        let own = match u32::try_from(interface) {
            Ok(INTERFACE) => OWN,
            Ok(BLIND_INTERFACE) => PLAIN_OWN,
            _ => return Err(ModelError::OtherInterface),
        };

        for size in [own, CONTACTS, FEATURES, HEADS.len()] {
            if read_word(&mut rest)? != size {
                return Err(ModelError::OtherInterface);
            }
        }

        for head in HEADS {
            if read_word(&mut rest)? != head {
                return Err(ModelError::OtherInterface);
            }
        }

        let memory = read_word(&mut rest)?;

        if memory > MOST_WIDTH {
            return Err(ModelError::NotAModel);
        }

        let encoder = read_widths(&mut rest)?;
        let widths = read_widths(&mut rest)?;

        if widths.last() != Some(&LOGITS) || (memory > 0 && widths.len() < 2) {
            return Err(ModelError::NotAModel);
        }

        let (rules, mut rest) = rest.split_at_checked(16).ok_or(ModelError::NotAModel)?;
        let rules = String::from_utf8_lossy(rules).trim_end_matches('\0').to_owned();
        let pooled = encoder.last().copied().unwrap_or_default();
        let encoder = read_layers(&mut rest, FEATURES, &encoder, 0)?;
        let memory = (memory > 0)
            .then(|| {
                let inputs = widths[0] + memory;

                Ok(Memory {
                    gates: read_layer(&mut rest, inputs, 2 * memory)?,
                    candidate: read_layer(&mut rest, inputs, memory)?,
                })
            })
            .transpose()?;
        let remembered = memory.as_ref().map_or(0, |memory| memory.candidate.outputs);
        let mut layers = read_layers(&mut rest, own + pooled, &widths, remembered)?;

        if !rest.is_empty() {
            return Err(ModelError::NotAModel);
        }

        if let Some(first) = layers.first_mut() {
            first.widen(own, OWN - own);
        }

        Ok(Self { encoder, layers, memory, rules })
    }
}

/// How many layers there are, and how wide each is.
fn read_widths(rest: &mut &[u8]) -> Result<Vec<usize>, ModelError> {
    let count = read_word(rest)?;

    if count == 0 || count > MOST_LAYERS {
        return Err(ModelError::NotAModel);
    }

    let widths = (0..count).map(|_| read_word(rest)).collect::<Result<Vec<_>, ModelError>>()?;

    if widths.iter().any(|width| *width == 0 || *width > MOST_WIDTH) {
        return Err(ModelError::NotAModel);
    }

    Ok(widths)
}

fn read_layer(rest: &mut &[u8], inputs: usize, outputs: usize) -> Result<Layer, ModelError> {
    let weights = read_numbers(rest, inputs * outputs)?;
    let biases = read_numbers(rest, outputs)?;

    Ok(Layer { inputs, outputs, weights, biases })
}

/// The second of them reads so many numbers more, which are remembered.
fn read_layers(
    rest: &mut &[u8],
    mut inputs: usize,
    widths: &[usize],
    remembered: usize,
) -> Result<Vec<Layer>, ModelError> {
    widths
        .iter()
        .enumerate()
        .map(|(place, &outputs)| {
            if place == 1 {
                inputs += remembered;
            }

            let layer = read_layer(rest, inputs, outputs)?;
            inputs = outputs;

            Ok(layer)
        })
        .collect()
}

fn read_word(rest: &mut &[u8]) -> Result<usize, ModelError> {
    let (word, after) = rest.split_first_chunk().ok_or(ModelError::NotAModel)?;
    *rest = after;

    Ok(u32::from_le_bytes(*word) as usize)
}

fn read_numbers(rest: &mut &[u8], count: usize) -> Result<Vec<f32>, ModelError> {
    let (numbers, after) = rest.split_at_checked(count * 4).ok_or(ModelError::NotAModel)?;
    *rest = after;
    let numbers: Vec<f32> = numbers.as_chunks().0.iter().map(|bytes| f32::from_le_bytes(*bytes)).collect();

    if numbers.iter().all(|number| number.is_finite()) { Ok(numbers) } else { Err(ModelError::NotAModel) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flies_a_model_that_saw_no_ground_as_it_did() {
        let mut blind = some();
        blind.layers[0] = Layer {
            inputs: PLAIN_OWN + 4,
            outputs: 8,
            weights: (0..(PLAIN_OWN + 4) * 8).map(|place| (place % 5) as f32 * 0.01).collect(),
            biases: vec![0.5; 8],
        };
        let mut bytes = blind.to_bytes();
        bytes[4..8].copy_from_slice(&BLIND_INTERFACE.to_le_bytes());
        bytes[8..12].copy_from_slice(&(PLAIN_OWN as u32).to_le_bytes());
        let read = Network::read(&bytes).unwrap();
        let mut told = vec![0.25; OWN + CONTACTS * FEATURES];
        let seen = read.forward(&told, &mut Vec::new());
        told[PLAIN_OWN..OWN].fill(3.0);

        assert_eq!(read.layers[0].inputs, OWN + 4);
        assert_eq!(read.forward(&told, &mut Vec::new()), seen);
    }

    fn some() -> Network {
        let layer = |inputs: usize, outputs: usize| Layer {
            inputs,
            outputs,
            weights: (0..inputs * outputs).map(|place| (place % 7) as f32 * 0.01).collect(),
            biases: vec![0.5; outputs],
        };

        Network {
            encoder: vec![layer(FEATURES, 4)],
            layers: vec![layer(OWN + 4, 8), layer(8 + 3, LOGITS)],
            memory: Some(Memory { gates: layer(8 + 3, 6), candidate: layer(8 + 3, 3) }),
            rules: "abc".into(),
        }
    }

    #[test]
    fn reads_what_it_wrote() {
        assert_eq!(Network::read(&some().to_bytes()), Ok(some()));
    }

    #[test]
    fn leaves_what_is_cut_short_or_of_another_interface() {
        let bytes = some().to_bytes();
        assert_eq!(Network::read(&bytes[..bytes.len() - 1]), Err(ModelError::NotAModel));
        assert_eq!(Network::read(b"nothing"), Err(ModelError::NotAModel));

        let mut other = bytes;
        other[4] += 1;
        assert_eq!(Network::read(&other), Err(ModelError::OtherInterface));
    }

    #[test]
    fn adds_up_as_a_network_does() {
        let layer = |inputs: usize, outputs: usize, weights: &[(usize, usize, f32)]| {
            let mut layer =
                Layer { inputs, outputs, weights: vec![0.0; inputs * outputs], biases: vec![0.5; outputs] };

            for (input, output, weight) in weights {
                layer.weights[input * outputs + output] = *weight;
            }

            layer
        };
        let network = Network {
            encoder: vec![layer(FEATURES, 1, &[(1, 0, 1.0)])],
            layers: vec![layer(OWN + 1, 2, &[(0, 0, 2.0), (OWN, 1, 3.0)])],
            memory: None,
            rules: String::new(),
        };
        let run = |input: &[f32]| network.forward(input, &mut Vec::new());
        let mut input = vec![0.0; OWN + 3 * FEATURES];
        input[0] = 1.0;
        assert_eq!(run(&input), [2.5, -2.5], "nobody is there, which counts as -1");

        for (place, number) in [(0, -0.5), (1, 1.0), (2, 9.0)] {
            input[OWN + place * FEATURES] = f32::from(place < 2);
            input[OWN + place * FEATURES + 1] = number;
        }

        assert_eq!(run(&input), [2.5, 0.5 + 3.0 * tanhf(1.5)]);
    }

    #[test]
    fn keeps_what_it_takes_in() {
        let blank = |inputs: usize, outputs: usize| Layer {
            inputs,
            outputs,
            weights: vec![0.0; inputs * outputs],
            biases: vec![0.0; outputs],
        };
        // Half anew each time, of a candidate that is what comes in
        let mut candidate = blank(2, 1);
        candidate.weights[0] = 1.0;
        let memory = Memory { gates: blank(2, 2), candidate };
        let mut remembered = Vec::new();
        memory.take_in(&[1.0], &mut remembered);
        assert_eq!(remembered, [0.5 * tanhf(1.0)]);
        memory.take_in(&[0.0], &mut remembered);
        assert_eq!(remembered, [0.25 * tanhf(1.0)]);
    }
}
