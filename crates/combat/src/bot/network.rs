//! The trained pilot's network: a few layers of numbers, with a `tanh` between them. It is
//! trained by `tools/trainer`, and only run here, in the page and on the server alike, so
//! that neither has to carry the whole of a training library.
use super::neural::{HEADS, LOGITS, OBSERVATIONS};
use libm::tanhf;
use std::fmt;

/// What a model file begins with.
const MARK: &[u8; 4] = b"PLT1";
/// Which observations go in and which choices come out. It goes up whenever either means
/// something else, and a model of another one is not flown.
pub const INTERFACE: u32 = 1;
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
    /// The last layer's numbers, as they are.
    pub fn forward(&self, input: &[f32]) -> Vec<f32> {
        let mut value = input.to_vec();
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
        word(OBSERVATIONS as u32);
        word(HEADS.len() as u32);
        HEADS.iter().for_each(|head| word(*head as u32));
        word(self.layers.len() as u32);
        self.layers.iter().for_each(|layer| word(layer.outputs as u32));
        let mut rules = [0; 16];
        rules.iter_mut().zip(self.rules.bytes()).for_each(|(to, from)| *to = from);
        bytes.extend_from_slice(&rules);

        for layer in &self.layers {
            for value in layer.weights.iter().chain(&layer.biases) {
                bytes.extend_from_slice(&value.to_le_bytes());
            }
        }

        bytes
    }

    /// A model from the bytes of its file.
    pub fn read(bytes: &[u8]) -> Result<Self, ModelError> {
        let mut rest = bytes.strip_prefix(MARK.as_slice()).ok_or(ModelError::NotAModel)?;

        if read_word(&mut rest)? != INTERFACE as usize || read_word(&mut rest)? != OBSERVATIONS {
            return Err(ModelError::OtherInterface);
        }

        if read_word(&mut rest)? != HEADS.len() {
            return Err(ModelError::OtherInterface);
        }

        for head in HEADS {
            if read_word(&mut rest)? != head {
                return Err(ModelError::OtherInterface);
            }
        }

        let count = read_word(&mut rest)?;

        if count == 0 || count > MOST_LAYERS {
            return Err(ModelError::NotAModel);
        }

        let widths = (0..count).map(|_| read_word(&mut rest)).collect::<Result<Vec<_>, ModelError>>()?;

        if widths.iter().any(|width| *width == 0 || *width > MOST_WIDTH) || widths[count - 1] != LOGITS {
            return Err(ModelError::NotAModel);
        }

        let (rules, mut rest) = rest.split_at_checked(16).ok_or(ModelError::NotAModel)?;
        let rules = String::from_utf8_lossy(rules).trim_end_matches('\0').to_owned();
        let mut inputs = OBSERVATIONS;
        let mut layers = Vec::with_capacity(count);

        for outputs in widths {
            let weights = read_numbers(&mut rest, inputs * outputs)?;
            let biases = read_numbers(&mut rest, outputs)?;
            layers.push(Layer { inputs, outputs, weights, biases });
            inputs = outputs;
        }

        if !rest.is_empty() {
            return Err(ModelError::NotAModel);
        }

        Ok(Self { layers, rules })
    }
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

        Network { layers: vec![layer(OBSERVATIONS, 8), layer(8, LOGITS)], rules: "abc".into() }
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
        let layer = |weights: Vec<f32>, biases| Layer { inputs: 2, outputs: 2, weights, biases };
        let network = Network {
            layers: vec![
                layer(vec![1.0, 0.0, 0.0, 1.0], vec![0.0, 0.0]),
                layer(vec![1.0, 2.0, 3.0, 4.0], vec![0.5, 0.0]),
            ],
            rules: String::new(),
        };
        let [one, two] = [tanhf(1.0), tanhf(-1.0)];

        assert_eq!(network.forward(&[1.0, -1.0]), [one + 3.0 * two + 0.5, 2.0 * one + 4.0 * two]);
    }
}
