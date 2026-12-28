//! The trained pilot's network: a few layers of numbers, with a `tanh` between them. It is
//! trained by `tools/trainer`, and only run here, in the page and on the server alike, so
//! that neither has to carry the whole of a training library.
//!
//! The first layers, the encoder, read each contact of what it is told by itself. Of all
//! that they make of them it takes the most, place by place, and the others read that
//! beside what it is told of itself. So it takes any number of contacts, in any order.
use super::neural::{CONTACTS, FEATURES, HEADS, LOGITS, OWN};
use libm::tanhf;
use std::fmt;

/// What a model file begins with.
const MARK: &[u8; 4] = b"PLT1";
/// Which observations go in and which choices come out. It goes up whenever either means
/// something else, and a model of another one is not flown.
pub const INTERFACE: u32 = 2;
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

#[derive(Clone, Debug, PartialEq)]
pub struct Network {
    /// What reads each contact
    pub encoder: Vec<Layer>,
    /// What reads the own numbers, and after them the most of each of the encoder's
    pub layers: Vec<Layer>,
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

    /// The last layer's numbers, as they are.
    pub fn forward(&self, input: &[f32]) -> Vec<f32> {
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
        for layers in [&self.encoder, &self.layers] {
            word(layers.len() as u32);
            layers.iter().for_each(|layer| word(layer.outputs as u32));
        }
        let mut rules = [0; 16];
        rules.iter_mut().zip(self.rules.bytes()).for_each(|(to, from)| *to = from);
        bytes.extend_from_slice(&rules);

        for layer in self.encoder.iter().chain(&self.layers) {
            for value in layer.weights.iter().chain(&layer.biases) {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
        }

        bytes
    }

    /// A model from the bytes of its file.
    pub fn read(bytes: &[u8]) -> Result<Self, ModelError> {
        let mut rest = bytes.strip_prefix(MARK.as_slice()).ok_or(ModelError::NotAModel)?;

        for size in [INTERFACE as usize, OWN, CONTACTS, FEATURES, HEADS.len()] {
            if read_word(&mut rest)? != size {
                return Err(ModelError::OtherInterface);
            }
        }

        for head in HEADS {
            if read_word(&mut rest)? != head {
                return Err(ModelError::OtherInterface);
            }
        }

        let encoder = read_widths(&mut rest)?;
        let widths = read_widths(&mut rest)?;

        if widths.last() != Some(&LOGITS) {
            return Err(ModelError::NotAModel);
        }

        let (rules, mut rest) = rest.split_at_checked(16).ok_or(ModelError::NotAModel)?;
        let rules = String::from_utf8_lossy(rules).trim_end_matches('\0').to_owned();
        let pooled = encoder.last().copied().unwrap_or_default();
        let encoder = read_layers(&mut rest, FEATURES, &encoder)?;
        let layers = read_layers(&mut rest, OWN + pooled, &widths)?;

        if !rest.is_empty() {
            return Err(ModelError::NotAModel);
        }

        Ok(Self { encoder, layers, rules })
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

fn read_layers(rest: &mut &[u8], mut inputs: usize, widths: &[usize]) -> Result<Vec<Layer>, ModelError> {
    widths
        .iter()
        .map(|&outputs| {
            let weights = read_numbers(rest, inputs * outputs)?;
            let biases = read_numbers(rest, outputs)?;
            let layer = Layer { inputs, outputs, weights, biases };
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

    fn some() -> Network {
        let layer = |inputs: usize, outputs: usize| Layer {
            inputs,
            outputs,
            weights: (0..inputs * outputs).map(|place| (place % 7) as f32 * 0.01).collect(),
            biases: vec![0.5; outputs],
        };

        Network {
            encoder: vec![layer(FEATURES, 4)],
            layers: vec![layer(OWN + 4, 8), layer(8, LOGITS)],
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
            rules: String::new(),
        };
        let mut input = vec![0.0; OWN + 3 * FEATURES];
        input[0] = 1.0;
        assert_eq!(network.forward(&input), [2.5, -2.5], "nobody is there, which counts as -1");

        for (place, number) in [(0, -0.5), (1, 1.0), (2, 9.0)] {
            input[OWN + place * FEATURES] = f32::from(place < 2);
            input[OWN + place * FEATURES + 1] = number;
        }

        assert_eq!(network.forward(&input), [2.5, 0.5 + 3.0 * tanhf(1.5)]);
    }
}
