//! PPO: fly many fights with the network as it is, then make what went better than
//! expected likelier, a little at a time, and again.
use crate::curves::{self, Curves};
use crate::eval;
use crate::play::{Learner, Moment, Room, Tally};
use burn::grad_clipping::GradientClippingConfig;
use burn::module::{Module, Param};
use burn::nn::Linear;
use burn::optim::{AdamConfig, GradientsParams, ModuleOptimizer};
use burn::tensor::activation::{log_softmax, tanh};
use burn::tensor::{Device, Int, Tensor, TensorData};
use combat::battle::Battle;
use combat::bot::{HEADS, LOGITS, Layer, Network, OBSERVATIONS, Skill};
use combat::random::Random;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

const WIDTHS: [usize; 2] = [96, 96];
const ROOMS: usize = 512;
/// Choices that each room is flown for before the network learns from them.
const CHOICES_A_ROUND: usize = 128;
const BATCH: usize = 4096;
const PASSES: usize = 2;
const RATE: f64 = 7e-4;
const CLIP: f32 = 0.2;
const CRITIC_WEIGHT: f32 = 0.5;
const CURIOSITY: f32 = 0.002;
const ROUNDS_BETWEEN_SNAPSHOTS: usize = 15;
const MOST_SNAPSHOTS: usize = 20;
const ROUNDS_BETWEEN_TESTS: usize = 25;
const TEST_FIGHTS: usize = 200;

pub struct Settings {
    pub decisions: usize,
    pub out: PathBuf,
    pub run: PathBuf,
    /// Both, if none
    pub battle: Option<Battle>,
    pub is_on_gpu: bool,
    pub is_resumed: bool,
    pub threads: usize,
}

#[derive(Module, Debug)]
struct Net {
    layers: Vec<Linear>,
}

impl Net {
    fn from_network(network: &Network, device: &Device) -> Self {
        let layers = network
            .layers
            .iter()
            .map(|layer| {
                let weights = TensorData::new(layer.weights.clone(), [layer.inputs, layer.outputs]);
                let biases = TensorData::new(layer.biases.clone(), [layer.outputs]);

                Linear {
                    weight: Param::from_tensor(Tensor::from_data(weights, device)),
                    bias: Some(Param::from_tensor(Tensor::from_data(biases, device))),
                }
            })
            .collect();

        Self { layers }
    }

    fn to_network(&self, like: &Network) -> Result<Network, String> {
        let numbers = |data: TensorData| data.try_into_vec::<f32>().map_err(|error| format!("{error:?}"));
        let layers = self
            .layers
            .iter()
            .zip(&like.layers)
            .map(|(linear, layer)| {
                let biases = linear.bias.as_ref().ok_or("a layer without biases")?;

                Ok(Layer {
                    weights: numbers(linear.weight.val().into_data())?,
                    biases: numbers(biases.val().into_data())?,
                    ..*layer
                })
            })
            .collect::<Result<_, String>>()?;

        Ok(Network { layers, rules: combat::recording::RULES.to_owned() })
    }

    fn forward(&self, mut value: Tensor<2>) -> Tensor<2> {
        for (place, layer) in self.layers.iter().enumerate() {
            value = layer.forward(value);

            if place + 1 < self.layers.len() {
                value = tanh(value);
            }
        }

        value
    }
}

/// Small numbers to start from.
fn fresh(outputs: usize, last_scale: f32, random: &mut Random) -> Network {
    let widths: Vec<usize> = WIDTHS.into_iter().chain([outputs]).collect();
    let mut inputs = OBSERVATIONS;
    let layers = widths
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
        .collect();

    Network { layers, rules: combat::recording::RULES.to_owned() }
}

/// It starts out leaning towards flying straight at the other one at full power, as a
/// pilot that only turns at random hardly ever meets anybody.
fn fresh_actor(random: &mut Random) -> Network {
    let mut actor = fresh(LOGITS, 0.01, random);
    // In the order of `HEADS`: the way of each that it leans to, and how much
    let leans = [(5, 3.0), (2, 2.5), (0, 1.5), (3, 1.5), (2, 1.5), (3, 1.5), (0, 1.5)];
    let mut at = 0;

    if let Some(last) = actor.layers.last_mut() {
        for (ways, (way, lean)) in HEADS.into_iter().zip(leans) {
            last.biases[at + way] = lean;
            at += ways;
        }
    }

    actor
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
    fn learn(&mut self, batch: &[&Moment], rate: f64) -> Measures {
        let graded = grade(&self.actor, &self.critic, batch, &self.device);
        self.actor = self.actor_optimiser.step(rate, self.actor.clone(), graded.actor);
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
        self.policy_loss += other.policy_loss * part;
        self.value_loss += other.value_loss * part;
        self.kl += other.kl * part;
        self.clip_fraction += other.clip_fraction * part;
    }
}

fn grade(actor: &Net, critic: &Net, batch: &[&Moment], device: &Device) -> Graded {
    let count = batch.len();
    let told: Vec<f32> = batch.iter().flat_map(|moment| moment.told).collect();
    let told = Tensor::<2>::from_data(TensorData::new(told, [count, OBSERVATIONS]), device);
    let column = |values: Vec<f32>| Tensor::<2>::from_data(TensorData::new(values, [count, 1]), device);
    let advantage = column(batch.iter().map(|moment| moment.advantage).collect());
    let before = column(batch.iter().map(|moment| moment.likelihood).collect());
    let target = column(batch.iter().map(|moment| moment.target).collect());

    let logits = actor.forward(told.clone());
    let mut likelihood = column(vec![0.0; count]);
    let mut curiosity = column(vec![0.0; count]);
    let mut at = 0;

    for (head, ways) in HEADS.into_iter().enumerate() {
        let shares = log_softmax(logits.clone().slice([0..count, at..at + ways]), 1);
        at += ways;
        let chosen: Vec<i64> = batch.iter().map(|moment| moment.choice.0[head] as i64).collect();
        let chosen = Tensor::<2, Int>::from_data(TensorData::new(chosen, [count, 1]), device);
        likelihood = likelihood + shares.clone().gather(1, chosen);
        curiosity = curiosity - (shares.clone().exp() * shares).sum_dim(1);
    }

    let moved = likelihood - before;
    let ratio = moved.clone().exp();
    let kl: f32 = (ratio.clone() - 1.0 - moved).mean().into_scalar();
    let far: Vec<f32> = (ratio.clone() - 1.0).abs().into_data().try_into_vec().unwrap_or_default();
    let clip_fraction = far.iter().filter(|far| **far > CLIP).count() as f32 / count as f32;
    let held = ratio.clone().clamp(1.0 - CLIP, 1.0 + CLIP) * advantage.clone();
    let gain = (ratio * advantage).min_pair(held);
    let curiosity = curiosity.mean();
    let gain = gain.mean();
    let policy_loss: f32 = gain.clone().neg().into_scalar();
    let entropy: f32 = curiosity.clone().into_scalar();
    let loss = gain.neg() - curiosity * CURIOSITY;
    let actor_grads = GradientsParams::from_grads(loss.backward(), actor);

    let off = critic.forward(told) - target;
    let error = off.powi_scalar(2).mean();
    let value_loss: f32 = error.clone().into_scalar();
    let loss = error * CRITIC_WEIGHT;
    let critic_grads = GradientsParams::from_grads(loss.backward(), critic);

    Graded {
        actor: actor_grads,
        critic: critic_grads,
        measures: Measures { entropy, policy_loss, value_loss, kl, clip_fraction },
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
        .layers
        .iter()
        .flat_map(|layer| layer.weights.iter().chain(&layer.biases))
        .flat_map(|number| number.to_le_bytes())
        .collect()
}

fn read_critic(path: &PathBuf) -> Result<Network, String> {
    let bytes = fs::read(path).map_err(|error| format!("{}: {error}", path.display()))?;
    let mut critic = fresh(1, 1.0, &mut Random::new(0));
    let mut numbers = bytes.as_chunks().0.iter().map(|bytes| f32::from_le_bytes(*bytes));

    if bytes.len() != critic_bytes(&critic).len() {
        return Err(format!("{}: not a critic of this shape", path.display()));
    }

    for layer in &mut critic.layers {
        for number in layer.weights.iter_mut().chain(&mut layer.biases) {
            *number = numbers.next().ok_or("a critic cut short")?;
        }
    }

    Ok(critic)
}

/// As the bot of the game is tested: by each scripted bot, in each battle. Returns the
/// shares won, in the order of the curves' columns, and NaN for a battle left out. Their mean
/// against the veteran and the ace decides which model is kept.
fn test(network: &Arc<Network>, battle: Option<Battle>, threads: usize) -> ([f64; 6], f32) {
    let mut shares = [f64::NAN; 6];
    let mut hard = Vec::new();

    for (row, tested) in [Battle::Dogfight, Battle::Bvr].into_iter().enumerate() {
        if battle.is_some_and(|battle| battle != tested) {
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

    (shares, hard.iter().sum::<f32>() / hard.len() as f32)
}

/// How much of the returns the critic had foreseen.
fn explained_variance(moments: &[Moment]) -> f32 {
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

pub fn train(settings: &Settings) -> Result<(), String> {
    let mut random = Random::new(1);
    let [actor_file, critic_file, best_file] =
        ["actor.bin", "critic.bin", "best.txt"].map(|name| settings.run.join(name));
    let (actor, critic) = if settings.is_resumed {
        (crate::read(&actor_file)?, read_critic(&critic_file)?)
    } else {
        (fresh_actor(&mut random), fresh(1, 1.0, &mut random))
    };
    let mut best: f32 = if settings.is_resumed {
        fs::read_to_string(&best_file).ok().and_then(|text| text.trim().parse().ok()).unwrap_or(0.0)
    } else {
        0.0
    };
    let mut training = Training::new(actor, critic, settings.is_on_gpu)?;
    let mut earlier: Vec<Arc<Network>> = Vec::new();
    let mut rooms: Vec<Room> =
        (0..ROOMS).map(|place| Room::new(0x1000 + place as u64, settings.battle, &earlier)).collect();
    let curves_failed = |error| format!("{}: {error}", settings.run.display());
    let mut curves = Curves::open(&settings.run, settings.is_resumed).map_err(curves_failed)?;
    let (mut decisions, seconds_before) = curves.reached();
    let goal = decisions + settings.decisions;
    let started = Instant::now();
    let mut round = 0;
    println!("The curves: {}", settings.run.join("curves.html").display());

    while decisions < goal {
        round += 1;
        let mut moments = Vec::new();
        let mut tally = Tally::default();

        std::thread::scope(|scope| {
            let workers: Vec<_> = rooms
                .chunks_mut(ROOMS.div_ceil(settings.threads))
                .map(|rooms| {
                    let (learner, earlier) = (&training.flown, &earlier);

                    scope.spawn(move || {
                        let mut learned = Vec::new();
                        let mut tally = Tally::default();

                        for room in rooms {
                            tally.add(room.play(
                                CHOICES_A_ROUND,
                                learner,
                                settings.battle,
                                earlier,
                                &mut learned,
                            ));
                        }

                        (learned, tally)
                    })
                })
                .collect();

            for worker in workers {
                let (learned, fought) = worker.join().expect("a fight panicked");
                moments.extend(learned);
                tally.add(fought);
            }
        });

        decisions += moments.len();

        let explained = explained_variance(&moments);
        // Advantages about 0, and about 1 either way
        let count = moments.len() as f32;
        let mean = moments.iter().map(|moment| moment.advantage).sum::<f32>() / count;
        let spread =
            (moments.iter().map(|moment| (moment.advantage - mean).powi(2)).sum::<f32>() / count).sqrt();
        moments.iter_mut().for_each(|moment| moment.advantage = (moment.advantage - mean) / (spread + 1e-6));

        // Smaller steps towards the end
        let left =
            1.0 - ((decisions + settings.decisions - goal) as f64 / settings.decisions as f64).min(1.0);
        let rate = RATE * (0.2 + 0.8 * left);
        let mut order: Vec<&Moment> = moments.iter().collect();
        let mut measures = Measures::default();
        let size = BATCH.min(order.len());
        let part = 1.0 / (PASSES * (order.len() / size)) as f32;

        for _ in 0..PASSES {
            for place in (1..order.len()).rev() {
                order.swap(place, (random.share() * (place + 1) as f32) as usize % (place + 1));
            }

            for batch in order.chunks_exact(size) {
                measures.add(training.learn(batch, rate), part);
            }
        }

        training.refresh()?;

        if round % ROUNDS_BETWEEN_SNAPSHOTS == 0 {
            earlier.push(training.flown.actor.clone());

            if earlier.len() > MOST_SNAPSHOTS {
                earlier.remove(0);
            }
        }

        let is_tested = round == 1 || round % ROUNDS_BETWEEN_TESTS == 0 || decisions >= goal;
        let (shares, share) = if is_tested {
            test(&training.flown.actor, settings.battle, settings.threads)
        } else {
            ([f64::NAN; 6], 0.0)
        };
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
        row[12..].copy_from_slice(&shares);
        curves.add(row).map_err(curves_failed)?;

        if is_tested {
            curves.draw().map_err(curves_failed)?;
            let [dr, dv, da, br, bv, ba] = shares.map(|share| (share * 100.0).round());
            println!(
                "{:.1} M choices, {seconds:.0} s, entropy {:.2}, explained {explained:.2}. Won: dogfight {dr} {dv} {da} %, \
                 bvr {br} {bv} {ba} % (rookie, veteran, ace)",
                decisions as f64 / 1e6,
                measures.entropy,
            );
            write(&actor_file, &training.flown.actor.to_bytes())?;
            write(&critic_file, &critic_bytes(&training.flown.critic))?;

            // The first round is only where it starts from
            if round > 1 && share > best {
                best = share;
                write(&best_file, best.to_string().as_bytes())?;
                write(&settings.out, &training.flown.actor.to_bytes())?;
                println!("  the best so far, {:.0} %, written to {}", best * 100.0, settings.out.display());
            }
        }
    }

    Ok(())
}
