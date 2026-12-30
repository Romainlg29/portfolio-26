//! PPO: fly many fights with the network as it is, then make what went better than
//! expected likelier, a little at a time, and again.
use crate::curves::{self, Curves};
use crate::eval;
use crate::play::{BESIDE, Learner, Moment, Room, SEQUENCE, Setup, Tally};
use burn::grad_clipping::GradientClippingConfig;
use burn::module::{Module, Param};
use burn::nn::Linear;
use burn::optim::{AdamConfig, GradientsParams, ModuleOptimizer};
use burn::tensor::activation::{log_softmax, sigmoid, tanh};
use burn::tensor::{Device, Int, Tensor, TensorData};
use combat::battle::Battle;
use combat::bot::{
    CONTACTS, FEATURES, HEADS, LOGITS, Layer, MEMORY, Memory, Network, OBSERVATIONS, OWN, Skill, was_taught,
};
use combat::random::Random;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

const WIDTHS: [usize; 2] = [160, 160];
/// Of what reads each contact.
const ENCODER_WIDTHS: [usize; 1] = [48];
const ROOMS: usize = 512;
/// Choices that each room is flown for before the network learns from them.
const CHOICES_A_ROUND: usize = 128;
/// Runs of choices, of `SEQUENCE` each.
const BATCH: usize = 4096 / SEQUENCE;
const PASSES: usize = 2;
pub const RATE: f64 = 7e-4;
const CLIP: f32 = 0.2;
const CRITIC_WEIGHT: f32 = 0.5;
/// How much trying other ways is worth beside winning. At 0.002, which did for eight heads,
/// ten of them drifted towards chance and the pilot got worse.
pub const CURIOSITY: f32 = 0.0005;
/// Rounds at the start in which only the critic learns, when the actor already flies well
const WARM: usize = 20;
/// The least that one of the league is met, beside the share that it is not beaten
const LEAST_WEIGHT: f32 = 0.05;
const ROUNDS_BETWEEN_SNAPSHOTS: usize = 15;
const MOST_SNAPSHOTS: usize = 20;
const ROUNDS_BETWEEN_TESTS: usize = 50;
const TEST_FIGHTS: usize = 400;
/// A test has to beat the best by so much to count against stopping early.
const LEAST_GAIN: f32 = 0.005;
/// Fights of many take longer, so fewer are flown to test.
const GROUP_TEST_FIGHTS: usize = 200;

pub struct Settings {
    pub decisions: usize,
    pub out: PathBuf,
    pub run: PathBuf,
    /// Both, if none
    pub battle: Option<Battle>,
    pub is_on_gpu: bool,
    pub is_resumed: bool,
    pub threads: usize,
    /// Tests in a row without gain after which it stops, or 0 to go on to the end
    pub patience: usize,
    /// How far each step goes, at the start
    pub rate: f64,
    /// What trying other ways is worth, `CURIOSITY` unless told
    pub curiosity: f32,
    /// How far the ways that a model from before lacks are held back when it goes on
    pub held_back: f32,
    /// A model to start from
    pub from: Option<PathBuf>,
    /// A folder of models that are flown against too
    pub league: Option<PathBuf>,
    /// A model that is the only opponent, to learn what beats it
    pub against: Option<PathBuf>,
    /// A folder of models from before, which the tests are flown against too
    pub rivals: Option<PathBuf>,
}

#[derive(Module, Debug)]
struct Gru {
    gates: Linear,
    candidate: Linear,
}

#[derive(Module, Debug)]
struct Net {
    encoder: Vec<Linear>,
    layers: Vec<Linear>,
    memory: Option<Gru>,
}

fn linear(layer: &Layer, device: &Device) -> Linear {
    let weights = TensorData::new(layer.weights.clone(), [layer.inputs, layer.outputs]);
    let biases = TensorData::new(layer.biases.clone(), [layer.outputs]);

    Linear {
        weight: Param::from_tensor(Tensor::from_data(weights, device)),
        bias: Some(Param::from_tensor(Tensor::from_data(biases, device))),
    }
}

/// The plain numbers of a layer that is shaped like this one.
fn plain(linear: &Linear, like: &Layer) -> Result<Layer, String> {
    let numbers = |data: TensorData| data.try_into_vec::<f32>().map_err(|error| format!("{error:?}"));
    let biases = linear.bias.as_ref().ok_or("a layer without biases")?;

    Ok(Layer {
        weights: numbers(linear.weight.val().into_data())?,
        biases: numbers(biases.val().into_data())?,
        ..*like
    })
}

fn all_plain(linears: &[Linear], like: &[Layer]) -> Result<Vec<Layer>, String> {
    linears.iter().zip(like).map(|(linear, layer)| plain(linear, layer)).collect()
}

impl Gru {
    /// What `Memory` does, over runs of choices: `input` is [runs, SEQUENCE or less, width]
    /// and `remembered` what each run began with.
    fn forward(&self, input: Tensor<3>, mut remembered: Tensor<2>) -> Tensor<3> {
        let [runs, steps, width] = input.dims();
        let size = remembered.dims()[1];
        let kept: Vec<Tensor<3>> = (0..steps)
            .map(|step| {
                let input = input.clone().slice([0..runs, step..step + 1, 0..width]).reshape([runs, width]);
                let joined = Tensor::cat(vec![input.clone(), remembered.clone()], 1);
                let gates = sigmoid(self.gates.forward(joined));
                let taken = gates.clone().slice([0..runs, 0..size]);
                let seen = gates.slice([0..runs, size..2 * size]);
                let joined = Tensor::cat(vec![input, remembered.clone() * seen], 1);
                let candidate = tanh(self.candidate.forward(joined));
                remembered = remembered.clone() + taken * (candidate - remembered.clone());

                remembered.clone().reshape([runs, 1, size])
            })
            .collect();

        Tensor::cat(kept, 1)
    }
}

impl Net {
    fn from_network(network: &Network, device: &Device) -> Self {
        let linears = |layers: &[Layer]| layers.iter().map(|layer| linear(layer, device)).collect();
        let memory = network.memory.as_ref().map(|memory| Gru {
            gates: linear(&memory.gates, device),
            candidate: linear(&memory.candidate, device),
        });

        Self { encoder: linears(&network.encoder), layers: linears(&network.layers), memory }
    }

    fn to_network(&self, like: &Network) -> Result<Network, String> {
        let memory = match (&self.memory, &like.memory) {
            (Some(gru), Some(memory)) => Some(Memory {
                gates: plain(&gru.gates, &memory.gates)?,
                candidate: plain(&gru.candidate, &memory.candidate)?,
            }),
            _ => None,
        };

        Ok(Network {
            encoder: all_plain(&self.encoder, &like.encoder)?,
            layers: all_plain(&self.layers, &like.layers)?,
            memory,
            rules: combat::recording::RULES.to_owned(),
        })
    }

    /// What `Network::forward` does, for runs of choices one after another, all of the same
    /// length. `remembered` is what each run began with.
    /// `beside` is what it is told more than a pilot.
    fn forward(&self, told: Tensor<2>, beside: Option<Tensor<2>>, remembered: Tensor<2>) -> Tensor<2> {
        let [count, _] = told.dims();
        let runs = remembered.dims()[0];
        let own = told.clone().slice([0..count, 0..OWN]);
        let contacts = told.slice([0..count, OWN..OBSERVATIONS]).reshape([count * CONTACTS, FEATURES]);
        // 1 where there is one, and 0 where there is none, which then counts as -1
        let present = contacts.clone().slice([0..count * CONTACTS, 0..1]);
        let encoded = self.encoder.iter().fold(contacts, |value, layer| tanh(layer.forward(value)));
        let width = encoded.dims()[1];
        let encoded = encoded * present.clone() + (present - 1.0);
        let most = encoded.reshape([count, CONTACTS, width]).max_dim(1).reshape([count, width]);
        let mut value = Tensor::cat([Some(own), Some(most), beside].into_iter().flatten().collect(), 1);

        for (place, layer) in self.layers.iter().enumerate() {
            value = layer.forward(value);

            if place + 1 < self.layers.len() {
                value = tanh(value);
            }

            if place == 0
                && let Some(memory) = &self.memory
            {
                let [_, width] = value.dims();
                let steps = count / runs;
                let kept = memory.forward(value.clone().reshape([runs, steps, width]), remembered.clone());
                let size = kept.dims()[2];
                value = Tensor::cat(vec![value, kept.reshape([count, size])], 1);
            }
        }

        value
    }
}

/// Layers of small numbers, of these widths, the last of them scaled.
fn fresh_layers(mut inputs: usize, widths: &[usize], last_scale: f32, random: &mut Random) -> Vec<Layer> {
    widths
        .iter()
        .enumerate()
        .map(|(place, &outputs)| {
            let scale = if place + 1 == widths.len() { last_scale } else { 1.0 };
            let bound = scale * (3.0 / inputs as f32).sqrt();
            let weights = (0..inputs * outputs).map(|_| random.either_way() * bound).collect();
            let layer = Layer { inputs, outputs, weights, biases: vec![0.0; outputs] };
            inputs = outputs;

            layer
        })
        .collect()
}

/// One that judges, and is told more than a pilot.
fn fresh_critic(random: &mut Random) -> Network {
    let mut critic = fresh(1, 1.0, false, random);
    let pooled = ENCODER_WIDTHS[ENCODER_WIDTHS.len() - 1];
    critic.layers[0] = fresh_layers(OWN + pooled + BESIDE, &WIDTHS[..1], 1.0, random).remove(0);

    critic
}

/// Small numbers to start from, with a memory or without.
fn fresh(outputs: usize, last_scale: f32, has_memory: bool, random: &mut Random) -> Network {
    let pooled = ENCODER_WIDTHS[ENCODER_WIDTHS.len() - 1];
    let encoder = fresh_layers(FEATURES, &ENCODER_WIDTHS, 1.0, random);
    let remembered = if has_memory { MEMORY } else { 0 };
    let mut layers = fresh_layers(OWN + pooled, &WIDTHS[..1], 1.0, random);
    let rest: Vec<usize> = WIDTHS[1..].iter().copied().chain([outputs]).collect();
    layers.extend(fresh_layers(WIDTHS[0] + remembered, &rest, last_scale, random));
    let memory = has_memory.then(|| {
        let mut layer =
            |outputs| fresh_layers(WIDTHS[0] + MEMORY, &[outputs], 1.0, random).pop().expect("one layer");
        let mut gates = layer(2 * MEMORY);
        // Takes little anew at first, so that it holds on to things
        gates.biases[..MEMORY].fill(-1.0);

        Memory { gates, candidate: layer(MEMORY) }
    });

    Network { encoder, layers, memory, rules: combat::recording::RULES.to_owned() }
}

/// It starts out leaning towards flying straight at the other one at full power, as a
/// pilot that only turns at random hardly ever meets anybody.
fn fresh_actor(random: &mut Random) -> Network {
    let mut actor = fresh(LOGITS, 0.01, true, random);
    // In the order of `HEADS`: the way of each that it leans to, and how much
    let leans =
        [(7, 3.0), (4, 2.5), (0, 1.5), (4, 1.5), (4, 1.5), (3, 1.5), (0, 2.5), (0, 1.5), (0, 2.0), (0, 2.0)];
    let mut at = 0;

    if let Some(last) = actor.layers.last_mut() {
        for (ways, (way, lean)) in HEADS.into_iter().zip(leans) {
            last.biases[at + way] = lean;
            at += ways;
        }
    }

    actor
}

/// A layer with more inputs or outputs. `inputs` and `outputs` say for each of the new
/// shape which of the old one it is, or none. What is new on the way out reads at random,
/// and what was there takes no account of what is new on the way in, so that it gives what
/// it gave.
fn grown(layer: &Layer, inputs: &[Option<usize>], outputs: &[Option<usize>], random: &mut Random) -> Layer {
    let bound = (3.0 / inputs.len() as f32).sqrt();
    let weights = inputs
        .iter()
        .flat_map(|input| outputs.iter().map(move |output| (*input, *output)))
        .map(|(input, output)| match (input, output) {
            (Some(input), Some(output)) => layer.weights[input * layer.outputs + output],
            (None, Some(_)) => 0.0,
            (_, None) => random.either_way() * bound,
        })
        .collect();
    let biases = outputs.iter().map(|output| output.map_or(0.0, |output| layer.biases[output])).collect();

    Layer { inputs: inputs.len(), outputs: outputs.len(), weights, biases }
}

/// The places of an old width in a new one, where the new ones come after.
fn places(old: usize, new: usize) -> Vec<Option<usize>> {
    (0..new).map(|place| (place < old).then_some(place)).collect()
}

/// The places of two runs of numbers one after another, each of which may have grown.
fn joined(first: (usize, usize), second: (usize, usize)) -> Vec<Option<usize>> {
    let after = places(second.0, second.1).into_iter().map(|place| place.map(|place| first.0 + place));

    places(first.0, first.1).into_iter().chain(after).collect()
}

/// The same pilot in a network as wide as is trained today: it flies as it did, and has
/// more to learn with. A network of this shape or wider stays as it is.
fn widened(network: &Network, random: &mut Random) -> Network {
    let (Some(memory), [encoder], [first, second, last]) =
        (&network.memory, &network.encoder[..], &network.layers[..])
    else {
        return network.clone();
    };
    let pooled = (encoder.outputs, encoder.outputs.max(ENCODER_WIDTHS[0]));
    let wide = (first.outputs, first.outputs.max(WIDTHS[0]));
    let next = (second.outputs, second.outputs.max(WIDTHS[1]));
    let kept = (memory.candidate.outputs, memory.candidate.outputs.max(MEMORY));
    let own = (OWN, OWN);
    let read = joined(wide, kept);
    let same = |size: usize| places(size, size);
    // The gates are two runs of outputs: what is taken anew, and what is seen
    let mut gates = grown(&memory.gates, &read, &joined(kept, kept), random);

    // Holds on to what is new to it
    for (bias, place) in gates.biases.iter_mut().zip(joined(kept, kept)).take(kept.1) {
        if place.is_none() {
            *bias = -2.0;
        }
    }

    Network {
        encoder: vec![grown(encoder, &same(FEATURES), &places(pooled.0, pooled.1), random)],
        layers: vec![
            grown(first, &joined(own, pooled), &places(wide.0, wide.1), random),
            grown(second, &read, &places(next.0, next.1), random),
            grown(last, &places(next.0, next.1), &same(LOGITS), random),
        ],
        memory: Some(Memory {
            gates,
            candidate: grown(&memory.candidate, &read, &places(kept.0, kept.1), random),
        }),
        rules: network.rules.clone(),
    }
}

/// Lets a model try the ways that it was not taught, which it is otherwise held back from
/// all but altogether.
fn woken(mut network: Network, held_back: f32) -> Network {
    if let Some(last) = network.layers.last_mut() {
        last.biases.iter_mut().filter(|bias| **bias < -20.0).for_each(|bias| *bias = -held_back);
    }

    network
}

struct Training {
    device: Device,
    actor: Net,
    critic: Net,
    actor_optimiser: ModuleOptimizer,
    critic_optimiser: ModuleOptimizer,
    flown: Learner,
}

impl Training {
    fn new(actor: Network, critic: Network, is_on_gpu: bool) -> Result<Self, String> {
        let device = device(is_on_gpu)?.autodiff();
        let optimiser =
            || AdamConfig::new().with_grad_clipping(Some(GradientClippingConfig::Norm(0.5))).init();

        Ok(Self {
            actor: Net::from_network(&actor, &device),
            critic: Net::from_network(&critic, &device),
            actor_optimiser: optimiser(),
            critic_optimiser: optimiser(),
            flown: Learner { actor: Arc::new(actor), critic },
            device,
        })
    }

    /// Learns from one batch.
    fn learn(&mut self, batch: &[&Vec<Moment>], rate: f64, has_warmed: bool, curiosity: f32) -> Measures {
        let graded = grade(&self.actor, &self.critic, batch, curiosity, &self.device);
        if has_warmed {
            self.actor = self.actor_optimiser.step(rate, self.actor.clone(), graded.actor);
        }

        self.critic = self.critic_optimiser.step(rate, self.critic.clone(), graded.critic);

        graded.measures
    }

    /// Flies what has been learned.
    fn refresh(&mut self) -> Result<(), String> {
        let actor = self.actor.to_network(&self.flown.actor)?;
        self.flown.critic = self.critic.to_network(&self.flown.critic)?;
        self.flown.actor = Arc::new(actor);

        Ok(())
    }
}

/// What a batch says to change.
struct Graded {
    actor: GradientsParams,
    critic: GradientsParams,
    measures: Measures,
}

/// What the curves are drawn from, of one batch or the mean of several.
#[derive(Clone, Copy, Default)]
struct Measures {
    entropy: f32,
    /// The same, head by head
    heads: [f32; HEADS.len()],
    policy_loss: f32,
    value_loss: f32,
    /// How far the policy moved, about: the mean of `ratio - 1 - ln ratio`
    kl: f32,
    /// Of the choices, how many PPO's clip held back
    clip_fraction: f32,
}

impl Measures {
    fn add(&mut self, other: Self, part: f32) {
        self.entropy += other.entropy * part;
        self.heads.iter_mut().zip(other.heads).for_each(|(sum, head)| *sum += head * part);
        self.policy_loss += other.policy_loss * part;
        self.value_loss += other.value_loss * part;
        self.kl += other.kl * part;
        self.clip_fraction += other.clip_fraction * part;
    }
}

fn grade(actor: &Net, critic: &Net, batch: &[&Vec<Moment>], curiosity_worth: f32, device: &Device) -> Graded {
    // Every run is made as long as the longest, and what fills it up counts for nothing
    let runs = batch.len();
    let count = runs * SEQUENCE;
    let places = || batch.iter().flat_map(|run| (0..SEQUENCE).map(|step| run.get(step)));
    let real = places().flatten().count() as f32;
    let told: Vec<f32> =
        places().flat_map(|moment| moment.map_or([0.0; OBSERVATIONS], |moment| moment.told)).collect();
    let told = Tensor::<2>::from_data(TensorData::new(told, [count, OBSERVATIONS]), device);
    let remembered: Vec<f32> = batch.iter().flat_map(|run| run[0].remembered).collect();
    let remembered = Tensor::<2>::from_data(TensorData::new(remembered, [runs, MEMORY]), device);
    let beside: Vec<f32> = places().flat_map(|moment| moment.map_or([0.0; BESIDE], Moment::beside)).collect();
    let beside = Tensor::<2>::from_data(TensorData::new(beside, [count, BESIDE]), device);
    let column = |value: fn(&Moment) -> f32, filler: f32| {
        let values: Vec<f32> = places().map(|moment| moment.map_or(filler, value)).collect();

        Tensor::<2>::from_data(TensorData::new(values, [count, 1]), device)
    };
    let zeros = || Tensor::<2>::zeros([count, 1], device);
    let weight = column(|_| 1.0, 0.0);
    let advantage = column(|moment| moment.advantage, 0.0);
    let before = column(|moment| moment.likelihood, 0.0);
    let target = column(|moment| moment.target, 0.0);
    let mean = |values: Tensor<2>| (values * weight.clone()).sum() / real;

    let logits = actor.forward(told.clone(), None, remembered.clone());
    let mut likelihood = zeros();
    let mut curiosity = zeros();
    let mut at = 0;
    let mut heads = [0.0; HEADS.len()];

    for (head, ways) in HEADS.into_iter().enumerate() {
        let shares = log_softmax(logits.clone().slice([0..count, at..at + ways]), 1);
        at += ways;
        let chosen: Vec<i64> =
            places().map(|moment| moment.map_or(0, |moment| moment.choice.0[head] as i64)).collect();
        let chosen = Tensor::<2, Int>::from_data(TensorData::new(chosen, [count, 1]), device);
        likelihood = likelihood + shares.clone().gather(1, chosen);
        let undecided = -(shares.clone().exp() * shares).sum_dim(1);
        heads[head] = mean(undecided.clone()).into_scalar();
        curiosity = curiosity + undecided;
    }

    // Nothing has moved where there is nothing
    let moved = (likelihood - before) * weight.clone();
    let ratio = moved.clone().exp();
    let kl: f32 = mean(ratio.clone() - 1.0 - moved).into_scalar();
    let far: Vec<f32> = (ratio.clone() - 1.0).abs().into_data().try_into_vec().unwrap_or_default();
    let clip_fraction = far.iter().filter(|far| **far > CLIP).count() as f32 / real;
    let held = ratio.clone().clamp(1.0 - CLIP, 1.0 + CLIP) * advantage.clone();
    let gain = (ratio * advantage).min_pair(held);
    let curiosity = mean(curiosity);
    let gain = mean(gain);
    let policy_loss: f32 = gain.clone().neg().into_scalar();
    let entropy: f32 = curiosity.clone().into_scalar();
    let loss = gain.neg() - curiosity * curiosity_worth;
    let actor_grads = GradientsParams::from_grads(loss.backward(), actor);

    let off = critic.forward(told, Some(beside), remembered) - target;
    let error = mean(off.powi_scalar(2));
    let value_loss: f32 = error.clone().into_scalar();
    let loss = error * CRITIC_WEIGHT;
    let critic_grads = GradientsParams::from_grads(loss.backward(), critic);

    Graded {
        actor: actor_grads,
        critic: critic_grads,
        measures: Measures { entropy, heads, policy_loss, value_loss, kl, clip_fraction },
    }
}

#[cfg(feature = "gpu")]
fn device(is_on_gpu: bool) -> Result<Device, String> {
    Ok(if is_on_gpu { Device::wgpu(Default::default()) } else { Device::flex() })
}

#[cfg(not(feature = "gpu"))]
fn device(is_on_gpu: bool) -> Result<Device, String> {
    if is_on_gpu {
        return Err("built without the graphics card: cargo run --release --features gpu".into());
    }

    Ok(Device::flex())
}

/// The critic is only needed to go on training, and is no model of a pilot: its layers as
/// plain numbers.
fn critic_bytes(critic: &Network) -> Vec<u8> {
    critic
        .encoder
        .iter()
        .chain(&critic.layers)
        .flat_map(|layer| layer.weights.iter().chain(&layer.biases))
        .flat_map(|number| number.to_le_bytes())
        .collect()
}

fn read_critic(path: &PathBuf) -> Result<Network, String> {
    let bytes = fs::read(path).map_err(|error| format!("{}: {error}", path.display()))?;
    let mut critic = fresh_critic(&mut Random::new(0));
    let mut numbers = bytes.as_chunks().0.iter().map(|bytes| f32::from_le_bytes(*bytes));

    if bytes.len() != critic_bytes(&critic).len() {
        return Err(format!("{}: not a critic of this shape", path.display()));
    }

    for layer in critic.encoder.iter_mut().chain(&mut critic.layers) {
        for number in layer.weights.iter_mut().chain(&mut layer.biases) {
            *number = numbers.next().ok_or("a critic cut short")?;
        }
    }

    Ok(critic)
}

/// As the bot of the game is tested: by each scripted bot, in each battle. Returns the
/// shares won, in the order of the curves' columns, and NaN for a battle left out. Their mean
/// against the veteran and the ace, and in fights of many, decides which model is kept.
fn test(
    network: &Arc<Network>,
    battle: Option<Battle>,
    rivals: &[(String, Arc<Network>)],
    against: Option<&Arc<Network>>,
    threads: usize,
) -> ([f64; 9], f32, Vec<(String, f32)>) {
    let mut shares = [f64::NAN; 9];
    let mut hard = Vec::new();

    for (row, tested) in [eval::close_battle(), Battle::Bvr].into_iter().enumerate() {
        if battle.is_some_and(|battle| battle != tested) || eval::is_guns_only() && tested == Battle::Bvr {
            continue;
        }

        for (column, skill) in [Skill::Rookie, Skill::Veteran, Skill::Ace].into_iter().enumerate() {
            let share = eval::score(network, skill, tested, TEST_FIGHTS, threads).share();
            shares[row * 3 + column] = f64::from(share);

            if skill != Skill::Rookie {
                hard.push(share);
            }
        }
    }

    for (column, (_, teams, pilots, _)) in eval::GROUPS.into_iter().enumerate() {
        let share = eval::group_score(network, teams, pilots, GROUP_TEST_FIGHTS, threads).share();
        shares[6 + column] = f64::from(share);
        hard.push(share);
    }

    // The models from before count for as much as all the rest together, as they are the
    // ones that can still tell two good models apart
    let ladder = eval::ladder(network, rivals, TEST_FIGHTS / 2, threads);
    let climbed: Vec<f32> = ladder
        .iter()
        .filter(|(_, tested, _)| battle.is_none_or(|battle| battle == *tested))
        .map(|(_, _, score)| score.share())
        .collect();

    let told: Vec<(String, f32)> = ladder
        .iter()
        .filter(|(_, tested, _)| *tested != Battle::Bvr)
        .map(|(name, _, score)| (name.clone(), score.share()))
        .collect();

    for (name, _, score) in ladder.iter().filter(|(_, tested, _)| *tested != Battle::Bvr) {
        println!(
            "    {name}: {} won, {} lost, {} drawn ({})",
            score.wins,
            score.losses,
            score.draws,
            score.losses_told()
        );
    }

    if !climbed.is_empty() {
        let mean = climbed.iter().sum::<f32>() / climbed.len() as f32;
        println!("  against the models from before: {:.0} %", mean * 100.0);
        hard.extend(std::iter::repeat_n(mean, hard.len()));
    }

    // One that only learns to beat another is kept by how well it does that
    if let Some(target) = against {
        let target = [(String::new(), target.clone())];
        let hunted: Vec<f32> = eval::ladder(network, &target, TEST_FIGHTS, threads)
            .iter()
            .filter(|(_, tested, _)| battle.is_none_or(|battle| battle == *tested))
            .map(|(_, _, score)| score.share())
            .collect();
        let share = hunted.iter().sum::<f32>() / hunted.len() as f32;
        println!("  against the one that it hunts: {:.0} %", share * 100.0);

        return (shares, share, told);
    }

    (shares, hard.iter().sum::<f32>() / hard.len() as f32, told)
}

/// How much of the returns the critic had foreseen.
fn explained_variance(moments: &[&Moment]) -> f32 {
    let variance = |values: &mut dyn Iterator<Item = f32>| {
        let values: Vec<f32> = values.collect();
        let mean = values.iter().sum::<f32>() / values.len() as f32;

        values.iter().map(|value| (value - mean).powi(2)).sum::<f32>() / values.len() as f32
    };
    let left = variance(&mut moments.iter().map(|moment| moment.target - moment.expected));
    let all = variance(&mut moments.iter().map(|moment| moment.target));

    1.0 - left / all.max(1e-6)
}

fn write(path: &PathBuf, bytes: &[u8]) -> Result<(), String> {
    let report = |error| format!("{}: {error}", path.display());

    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).map_err(report)?;
    }

    fs::write(path, bytes).map_err(report)
}

/// All models in a folder with their names, in the order of those.
pub fn named(folder: &PathBuf) -> Result<Vec<(String, Arc<Network>)>, String> {
    let report = |error| format!("{}: {error}", folder.display());
    let mut files: Vec<PathBuf> = fs::read_dir(folder)
        .map_err(report)?
        .map(|entry| entry.map(|entry| entry.path()).map_err(report))
        .collect::<Result<_, _>>()?;
    files.retain(|file| file.extension().is_some_and(|extension| extension == "bin"));
    files.sort();
    let name = |file: &PathBuf| file.file_stem().unwrap_or_default().to_string_lossy().into_owned();

    files.iter().map(|file| Ok((name(file), Arc::new(crate::read(file)?)))).collect()
}

pub fn train(settings: &Settings) -> Result<(), String> {
    let mut random = Random::new(1);
    let [actor_file, critic_file, best_file] =
        ["actor.bin", "critic.bin", "best.txt"].map(|name| settings.run.join(name));
    let (actor, critic) = if settings.is_resumed {
        (crate::read(&actor_file)?, read_critic(&critic_file)?)
    } else if let Some(from) = &settings.from {
        (woken(widened(&crate::read(from)?, &mut random), settings.held_back), fresh_critic(&mut random))
    } else {
        (fresh_actor(&mut random), fresh_critic(&mut random))
    };
    let mut best: f32 = if settings.is_resumed {
        fs::read_to_string(&best_file).ok().and_then(|text| text.trim().parse().ok()).unwrap_or(0.0)
    } else {
        0.0
    };
    let start = settings.from.is_some().then(|| Arc::new(actor.clone()));
    // A pilot from before needs a critic that knows it, before it is changed
    let is_warming = settings.from.is_some() && !settings.is_resumed;
    let mut training = Training::new(actor, critic, settings.is_on_gpu)?;
    let against = settings.against.as_ref().map(|path| crate::read(path).map(Arc::new)).transpose()?;
    let kept = settings.league.as_ref().map(named).transpose()?.unwrap_or_default();
    let names: Vec<String> = kept.iter().map(|(name, _)| name.clone()).collect();
    let mut setup = Setup {
        battle: settings.battle,
        earlier: Vec::new(),
        league: kept.iter().map(|(_, network)| network.clone()).collect(),
        weights: Vec::new(),
        against,
    };
    let rivals = settings.rivals.as_ref().map(named).transpose()?.unwrap_or_default();
    let curves_failed = |error| format!("{}: {error}", settings.run.display());
    let mut curves = Curves::open(&settings.run, settings.is_resumed).map_err(curves_failed)?;
    let (mut decisions, seconds_before) = curves.reached();
    let mut rooms: Vec<Room> = (0..ROOMS).map(|place| Room::new(0x1000 + place as u64, &setup)).collect();
    let mut tests_without_gain = 0;
    let goal = decisions + settings.decisions;
    let started = Instant::now();
    let mut round = 0;
    println!("The curves: {}", settings.run.join("curves.html").display());

    while decisions < goal {
        round += 1;
        let mut runs: Vec<Vec<Moment>> = Vec::new();
        let mut tally = Tally::default();

        std::thread::scope(|scope| {
            let workers: Vec<_> = rooms
                .chunks_mut(ROOMS.div_ceil(settings.threads))
                .map(|rooms| {
                    let (learner, setup) = (&training.flown, &setup);

                    scope.spawn(move || {
                        let mut learned = Vec::new();
                        let mut tally = Tally::default();

                        for room in rooms {
                            tally.add(room.play(CHOICES_A_ROUND, learner, setup, &mut learned));
                        }

                        (learned, tally)
                    })
                })
                .collect();

            for worker in workers {
                let (learned, fought) = worker.join().expect("a fight panicked");
                runs.extend(learned);
                tally.add(fought);
            }
        });

        let moments: Vec<&Moment> = runs.iter().flatten().collect();
        decisions += moments.len();

        let explained = explained_variance(&moments);
        // Advantages about 0, and about 1 either way
        let count = moments.len() as f32;
        let mean = moments.iter().map(|moment| moment.advantage).sum::<f32>() / count;
        let spread =
            (moments.iter().map(|moment| (moment.advantage - mean).powi(2)).sum::<f32>() / count).sqrt();
        runs.iter_mut()
            .flatten()
            .for_each(|moment| moment.advantage = (moment.advantage - mean) / (spread + 1e-6));

        // Smaller steps towards the end
        let left =
            1.0 - ((decisions + settings.decisions - goal) as f64 / settings.decisions as f64).min(1.0);
        let rate = settings.rate * (0.2 + 0.8 * left);
        let mut order: Vec<&Vec<Moment>> = runs.iter().collect();
        let mut measures = Measures::default();
        let size = BATCH.min(order.len());
        let part = 1.0 / (PASSES * (order.len() / size)) as f32;

        for _ in 0..PASSES {
            for place in (1..order.len()).rev() {
                order.swap(place, (random.share() * (place + 1) as f32) as usize % (place + 1));
            }

            for batch in order.chunks_exact(size) {
                measures
                    .add(training.learn(batch, rate, !is_warming || round > WARM, settings.curiosity), part);
            }
        }

        training.refresh()?;

        if round % ROUNDS_BETWEEN_SNAPSHOTS == 0 {
            setup.earlier.push(training.flown.actor.clone());

            if setup.earlier.len() > MOST_SNAPSHOTS {
                setup.earlier.remove(0);
            }
        }

        let is_tested = round == 1 || round % ROUNDS_BETWEEN_TESTS == 0 || decisions >= goal;
        let (shares, share, told) = if is_tested {
            test(&training.flown.actor, settings.battle, &rivals, setup.against.as_ref(), settings.threads)
        } else {
            ([f64::NAN; 9], 0.0, Vec::new())
        };

        // The more one still wins, the more it is met. Those that are not tested against
        // count as an even match.
        if is_tested {
            setup.weights = names
                .iter()
                .map(|name| told.iter().find(|(tested, _)| tested == name).map_or(0.5, |(_, share)| *share))
                .map(|share| LEAST_WEIGHT + 1.0 - share)
                .collect();
        }

        let fought = f64::from(tally.wins + tally.losses + tally.draws);
        let seconds = seconds_before + started.elapsed().as_secs_f64();
        let mut row: curves::Row = [f64::NAN; curves::COLUMNS.len()];
        row[..12].copy_from_slice(&[
            decisions as f64,
            seconds.round(),
            f64::from(tally.wins) / fought,
            f64::from(tally.draws) / fought,
            f64::from(tally.returns / tally.fights as f32),
            f64::from(tally.seconds / tally.fights as f32),
            f64::from(measures.entropy),
            f64::from(measures.policy_loss),
            f64::from(measures.value_loss),
            f64::from(explained),
            f64::from(measures.kl),
            f64::from(measures.clip_fraction),
        ]);
        row[12..21].copy_from_slice(&shares);
        row[21..31].iter_mut().zip(measures.heads).for_each(|(to, head)| *to = f64::from(head));
        let moments: Vec<&Moment> = runs.iter().flatten().collect();
        let untaught =
            |moment: &&&Moment| moment.choice.0.iter().enumerate().any(|(head, way)| !was_taught(head, *way));
        row[31] = moments.iter().filter(untaught).count() as f64 / moments.len() as f64;
        row[32..39]
            .iter_mut()
            .zip(tally.parts)
            .for_each(|(to, part)| *to = f64::from(part) / f64::from(tally.fights));

        if let Some(start) = start.as_ref().filter(|_| is_tested) {
            let foe = eval::Foe::Rival(start.clone());
            let close = eval::close_battle();
            let battle = settings.battle.unwrap_or(close);
            let score = eval::against(&training.flown.actor, &foe, battle, TEST_FIGHTS, settings.threads);
            row[39] = f64::from(score.share());
            row[40] = f64::from(score.draws) / TEST_FIGHTS as f64;
            println!("  against where it began: {:.0} %, {:.0} % drawn", row[39] * 100.0, row[40] * 100.0);
        }

        curves.add(row).map_err(curves_failed)?;

        if is_tested {
            curves.draw().map_err(curves_failed)?;
            let [dr, dv, da, br, bv, ba, two, four, all] = shares.map(|share| (share * 100.0).round());
            println!(
                "{:.1} M choices, {seconds:.0} s, entropy {:.2}, explained {explained:.2}. Won: dogfight {dr} {dv} {da} %, \
                 bvr {br} {bv} {ba} % (rookie, veteran, ace), 2v2 {two} 4v4 {four} free-for-all {all} %",
                decisions as f64 / 1e6,
                measures.entropy,
            );
            write(&actor_file, &training.flown.actor.to_bytes())?;
            write(&critic_file, &critic_bytes(&training.flown.critic))?;
            // Kept to show later how it got better
            let checkpoint = format!("checkpoints/pilot-{:05.1}M.bin", decisions as f64 / 1e6);
            write(&settings.run.join(checkpoint), &training.flown.actor.to_bytes())?;

            // The first round is only where it starts from
            if round > 1 {
                let has_gained = share > best + LEAST_GAIN;
                tests_without_gain = if has_gained { 0 } else { tests_without_gain + 1 };
            }

            // One that goes on from a model starts from how good that is
            if round == 1 && (settings.is_resumed || settings.from.is_some()) && best == 0.0 {
                best = share;
                write(&best_file, best.to_string().as_bytes())?;
                write(&settings.out, &training.flown.actor.to_bytes())?;
            }

            if round > 1 && share > best {
                best = share;
                write(&best_file, best.to_string().as_bytes())?;
                write(&settings.out, &training.flown.actor.to_bytes())?;
                println!("  the best so far, {:.0} %, written to {}", best * 100.0, settings.out.display());
            }

            if settings.patience > 0 && tests_without_gain >= settings.patience {
                println!("Stopping early: {tests_without_gain} tests in a row without gain");

                break;
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_widened_network_flies_as_it_did() {
        let mut random = Random::new(5);
        let narrow =
            |inputs: usize, widths: &[usize], random: &mut Random| fresh_layers(inputs, widths, 1.0, random);
        let mut layers = narrow(OWN + 32, &[96], &mut random);
        layers.extend(narrow(96 + 64, &[96, LOGITS], &mut random));
        let old = Network {
            encoder: narrow(FEATURES, &[32], &mut random),
            layers,
            memory: Some(Memory {
                gates: narrow(96 + 64, &[128], &mut random).remove(0),
                candidate: narrow(96 + 64, &[64], &mut random).remove(0),
            }),
            rules: "abc".into(),
        };
        let new = widened(&old, &mut random);
        let (mut before, mut after) = (Vec::new(), Vec::new());

        assert_eq!((new.encoder[0].outputs, new.layers[0].outputs), (ENCODER_WIDTHS[0], WIDTHS[0]));
        assert_eq!(new.memory.as_ref().map(|memory| memory.candidate.outputs), Some(MEMORY));

        // Over some choices, for the memory to fill
        for _ in 0..5 {
            let mut told: Vec<f32> = (0..OBSERVATIONS).map(|_| random.either_way()).collect();
            told.iter_mut().skip(OWN).step_by(FEATURES).for_each(|present| *present = 1.0);
            let expected = old.forward(&told, &mut before);
            let seen = new.forward(&told, &mut after);

            for (seen, expected) in seen.iter().zip(&expected) {
                assert!((seen - expected).abs() < 1e-4, "{seen} {expected}");
            }
        }
    }

    #[test]
    fn learns_the_same_network_that_flies() {
        let mut random = Random::new(3);
        let network = fresh(LOGITS, 1.0, true, &mut random);
        // Two runs of three choices
        let count = 6;
        let mut told = vec![0.0; OBSERVATIONS * count];

        for (place, number) in told.iter_mut().enumerate() {
            *number = random.either_way();

            // Some contacts are there, and in the last row none
            if place % OBSERVATIONS >= OWN && (place % OBSERVATIONS - OWN).is_multiple_of(FEATURES) {
                *number = f32::from(place / OBSERVATIONS < 5 && place % 3 != 0);
            }
        }

        let began: Vec<f32> = (0..2 * MEMORY).map(|_| random.either_way()).collect();
        let device = Device::flex();
        let data = TensorData::new(told.clone(), [count, OBSERVATIONS]);
        let remembered = TensorData::new(began.clone(), [2, MEMORY]);
        let learned = Net::from_network(&network, &device).forward(
            Tensor::from_data(data, &device),
            None,
            Tensor::from_data(remembered, &device),
        );
        let learned: Vec<f32> = learned.into_data().try_into_vec().unwrap();
        let flown: Vec<f32> = told
            .chunks(3 * OBSERVATIONS)
            .zip(began.chunks(MEMORY))
            .flat_map(|(run, began)| {
                let mut remembered = began.to_vec();

                run.chunks(OBSERVATIONS)
                    .flat_map(|told| network.forward(told, &mut remembered))
                    .collect::<Vec<_>>()
            })
            .collect();

        assert_eq!(learned.len(), flown.len());
        assert!(
            learned.iter().zip(&flown).all(|(one, two)| (one - two).abs() < 1e-4),
            "{learned:?} {flown:?}"
        );
    }

    #[test]
    fn a_critic_judges_the_same_on_either_side() {
        let device = Device::flex();
        let mut random = Random::new(5);
        let critic = fresh_critic(&mut random);
        let mut told: Vec<f32> = (0..OBSERVATIONS).map(|_| random.either_way()).collect();
        // Whether there is a contact is always one or nothing
        told[OWN..].chunks_mut(FEATURES).enumerate().for_each(|(place, one)| one[0] = (place % 2) as f32);
        let beside: Vec<f32> = (0..BESIDE).map(|_| random.either_way()).collect();
        let expected = critic.forward_beside(&told, &beside, &mut Vec::new())[0];
        let judged: Vec<f32> = Net::from_network(&critic, &device)
            .forward(
                Tensor::from_data(TensorData::new(told, [1, OBSERVATIONS]), &device),
                Some(Tensor::from_data(TensorData::new(beside, [1, BESIDE]), &device)),
                Tensor::from_data(TensorData::new(vec![0.0; MEMORY], [1, MEMORY]), &device),
            )
            .into_data()
            .try_into_vec()
            .unwrap();

        assert!((judged[0] - expected).abs() < 1e-4, "{} {expected}", judged[0]);
    }
}
