"""Record the game's voice lines by cloning the approved sample of each voice.

  python record.py record --voices plane-8,plane-9 [--only P01,P02] [--batch 8] [--mode hybrid|cpu]
  python record.py finish --voices plane-8,plane-9

`record` makes every missing line of lines.json, checks it, and tries again with other seeds
when a check fails. It can be stopped and started again: finished lines are skipped, and a line
whose text changed is recorded anew. `finish` trims the best take of each line, sets its loudness
and writes the Opus file that the game plays. See README.md for the setup.
"""
import argparse
import json
import os
import re
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
WORKSPACE = Path(os.environ.get("VOICES_WORKSPACE", ".")).resolve()  # samples, models, takes
OUTPUT = HERE.parents[1] / "apps" / "portfolio" / "public" / "voices"
os.environ.setdefault("HF_HOME", str(WORKSPACE / "hf"))

import librosa
import numpy as np
import soundfile as sf

CONFIG = json.loads((HERE / "voices.json").read_text(encoding="utf-8"))
VOICES = CONFIG["voices"]
LINES = json.loads((HERE / "lines.json").read_text(encoding="utf-8"))
MANIFEST = WORKSPACE / "takes" / "manifest.json"

FIRST_SEED = 1001
CPU_THREADS = 6  # for the speech model; the recogniser takes 4 more
TOKENS_PER_SECOND = 12.5
PITCH_MARGIN = 3  # semitones outside the sample's own range
LOUDNESS = -18.0  # LUFS
PEAK = -1.5  # dBTP


def db(value):
    return 20 * np.log10(max(float(value), 1e-9))


def rms(wav):
    return float(np.sqrt(np.mean(np.square(wav)))) if len(wav) else 0.0


# Checks

NUMBERS = {
    "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "50": "fifty",
    "90": "ninety", "200": "two hundred", "250": "two hundred and fifty", "360": "three sixty",
    "1300": "thirteen hundred", "2000": "two thousand",
}
SPELLINGS = {"metres": "meters", "towards": "toward", "farther": "further", "ok": "okay", "missle": "missile", "tire": "tyre", "sync": "sink", "write": "right", "breaks": "brakes", "site": "sight", "gs": "g", "yoyo": "yo yo", "yoyos": "yo yos"}


def words(text):
    text = text.lower().replace(",000", "000").replace("1,300", "1300").replace("%", " percent")
    text = re.sub(r"(\d)[\s-]*g\b", r"\1 g", text)
    text = re.sub(r"\d+", lambda m: f" {NUMBERS.get(m.group(), m.group())} ", text.replace("5.5", "five and a half"))
    found = re.findall(r"[a-z']+|\d+", text.replace("'", ""))
    return " ".join(SPELLINGS.get(word, word) for word in found).split()


def word_errors(expected, heard):
    """Edits between the two texts, counted in words. Spaces do not count: "headon" is "head on"."""
    a, b = words(expected), words(heard)
    if "".join(a) == "".join(b):
        return 0
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        previous, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            previous, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, previous + (x != y))
    return row[-1]


def pitch(wav, sr):
    """Median pitch of the louder voiced parts. WORLD also finds it in clips of half a second."""
    import pyworld

    audio = np.pad(wav, int(0.1 * sr)).astype(np.float64)
    f0, times = pyworld.harvest(audio, sr, f0_floor=60, f0_ceil=450)
    f0 = pyworld.stonemask(audio, f0, times, sr)
    half = int(0.01 * sr)
    level = np.array([rms(audio[max(0, int(t * sr) - half):int(t * sr) + half]) for t in times])
    voiced = (f0 > 0) & (level > 0.1 * level.max())
    return float(np.median(f0[voiced])) if voiced.sum() >= 8 else None  # 40 ms


def has_stray_pause(wav, sr, text):
    """Whether it stops for longer than 0.2 s in a text that has no comma or stop inside."""
    speech = librosa.effects.split(wav, top_db=30, frame_length=512, hop_length=128)
    longest = max((b[0] - a[1] for a, b in zip(speech[:-1], speech[1:])), default=0)
    return longest > 0.2 * sr and not re.search(r"[.,:;!?]\s", text)


class Checker:
    def __init__(self):
        from faster_whisper import WhisperModel
        from huggingface_hub import snapshot_download

        # Plain files: links in the model cache need extra rights on Windows.
        path = snapshot_download("Systran/faster-whisper-small.en", local_dir=WORKSPACE / "hf" / "faster-whisper-small.en")
        self.recogniser = WhisperModel(path, device="cpu", compute_type="int8", cpu_threads=4)
        self.ranges = {}

    def pitch_range(self, voice):
        if voice not in self.ranges:
            wav, sr = sf.read(WORKSPACE / VOICES[voice]["reference"], dtype="float32")
            phrases = [wav[a:b] for a, b in librosa.effects.split(wav, top_db=35) if b - a > 0.25 * sr]
            found = [p for p in (pitch(phrase, sr) for phrase in phrases) if p]
            low, high = np.percentile(found, [10, 90])
            self.ranges[voice] = (low * 2 ** (-PITCH_MARGIN / 12), high * 2 ** (PITCH_MARGIN / 12), float(np.median(found)))
        return self.ranges[voice]

    def hear(self, wav, sr):
        # Silence around it: the recogniser drops very short clips otherwise.
        audio = librosa.resample(np.pad(wav, int(0.5 * sr)), orig_sr=sr, target_sr=16000)
        segments, _ = self.recogniser.transcribe(audio, language="en", beam_size=5, temperature=0.0, condition_on_previous_text=False)
        return " ".join(segment.text.strip() for segment in segments)

    def check(self, voice, text, wav, sr):
        low, high, usual = self.pitch_range(voice)
        speech = librosa.effects.split(wav, top_db=40)
        spoken = wav[speech[0][0]:speech[-1][1]] if len(speech) else wav
        seconds = len(spoken) / sr
        letters = len(re.sub(r"[^a-z]", "", text.lower()))
        median = pitch(wav, sr)
        heard = self.hear(wav, sr)
        with TemporaryDirectory() as folder:  # and again as the game plays it: Opus can blur a consonant
            sf.write(Path(folder) / "take.wav", wav, sr, subtype="PCM_16")
            encode(Path(folder) / "take.wav", Path(folder) / "take.webm")
            heard_encoded = self.hear(decode(Path(folder) / "take.webm"), 48000)
        errors = max(word_errors(text, heard), word_errors(text, heard_encoded))
        tail = db(rms(wav[-int(0.05 * sr):])) - db(rms(spoken))
        problems = []
        if rms(wav) < 0.005:
            problems.append("silent")
        if np.abs(wav).max() >= 0.999:
            problems.append("clipped")
        if not 0.03 * letters + 0.1 <= seconds <= 0.13 * letters + 1.5:
            problems.append("odd length")
        if max((b[0] - a[1] for a, b in zip(speech[:-1], speech[1:])), default=0) > 1.5 * sr:
            problems.append("long gap")
        if has_stray_pause(wav, sr, text):
            problems.append("pause")
        if tail > -20:
            problems.append("abrupt end")
        if median is None or not low <= median <= high:
            problems.append("pitch")
        if errors:
            problems.append("words")
        return {
            "seconds": round(seconds, 2),
            "pitch_hz": round(median, 1) if median else None,
            "semitones_from_usual": round(12 * float(np.log2(median / usual)), 1) if median else None,
            "tail_db": round(tail, 1),
            "heard": heard,
            "heard_encoded": heard_encoded,
            "word_errors": errors,
            "problems": problems,
        }


def rank(take, calmest):
    cost = {"silent": 100, "clipped": 20, "odd length": 20, "long gap": 10, "pause": 8, "abrupt end": 8, "pitch": 5, "words": 5}
    total = sum(cost[p] for p in take["problems"]) + 5 * take["word_errors"]
    off = abs(take["semitones_from_usual"]) if take["semitones_from_usual"] is not None else 12
    return (total, off if calmest else 0, take["seed"])


# Recording

def load(mode):
    import torch
    from huggingface_hub import snapshot_download
    from qwen_tts import Qwen3TTSModel

    path = snapshot_download(CONFIG["model"])
    torch.set_num_threads(CPU_THREADS)
    if mode == "cpu":
        return Qwen3TTSModel.from_pretrained(path, device_map="cpu", dtype=torch.float32, attn_implementation="sdpa")

    class CpuEmbedding(torch.nn.Module):
        """Look up text embeddings in RAM and send only the result to the card."""

        def __init__(self, embedding):
            super().__init__()
            self._hidden = [embedding]  # in a list, so .to("cuda") does not move it

        def forward(self, ids):
            return self._hidden[0](ids.cpu()).to("cuda:0")

    # Fits a 4 GB card: the speech model there, the text table and the audio decoder on the CPU.
    torch.cuda.set_per_process_memory_fraction(0.88)  # an error rather than slow shared memory
    tts = Qwen3TTSModel.from_pretrained(path, device_map="cpu", dtype=torch.bfloat16, attn_implementation="sdpa")
    tts.model.speech_tokenizer.model.float()
    tts.model.talker.model.text_embedding = CpuEmbedding(tts.model.talker.model.text_embedding)
    tts.model.talker.to("cuda:0")
    tts.model.speaker_encoder.to("cuda:0")
    tts.device = torch.device("cuda:0")
    return tts


def read_manifest():
    return json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else {}


def write_manifest(manifest):
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    temporary = MANIFEST.with_suffix(".tmp")
    temporary.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    temporary.replace(MANIFEST)


def pending(manifest, voice, only, most):
    """Lines that still need a take, with the seed to use, shortest first."""
    todo = []
    for line, text in LINES[VOICES[voice]["lines"]].items():
        if only and line not in only:
            continue
        entry = manifest.setdefault(voice, {}).get(line)
        if not entry or entry["text"] != text:
            entry = manifest[voice][line] = {"text": text, "takes": []}
        takes = entry["takes"]
        good = [t for t in takes if not t["problems"]]
        wants_all = line in VOICES[voice].get("calmest", [])
        if len(takes) < most and (wants_all or not good):
            todo.append((len(takes), len(text), line))
    first = min((n for n, _, _ in todo), default=0)
    return [(line, FIRST_SEED + n) for n, _, line in sorted(todo) if n == first]


def record(args):
    import torch

    only = set(filter(None, args.only.split(",")))
    tts, checker, manifest = load(args.mode), Checker(), read_manifest()
    print("model ready", flush=True)

    def judge(voice, line, take, wav, sr):
        entry = manifest[voice][line]
        take.update(checker.check(voice, entry["text"], wav, sr))
        entry["takes"].append(take)
        entry["best"] = min(entry["takes"], key=lambda t: rank(t, line in VOICES[voice].get("calmest", [])))["seed"]
        write_manifest(manifest)
        print(voice, line, json.dumps(take, ensure_ascii=False), flush=True)

    with ThreadPoolExecutor(1) as pool:  # checks run on the CPU while the card makes the next lines
        for voice in args.voices.split(","):
            settings = VOICES[voice]
            folder = WORKSPACE / "takes" / voice
            folder.mkdir(parents=True, exist_ok=True)
            prompt = tts.create_voice_clone_prompt(ref_audio=str(WORKSPACE / settings["reference"]), ref_text=settings["transcript"])
            while todo := pending(manifest, voice, only, args.takes):
                checks, size = [], args.batch
                while todo:
                    group, seed = todo[:size], todo[0][1]
                    texts = [manifest[voice][line]["text"] for line, _ in group]
                    limit = int((0.13 * max(map(len, texts)) + 3) * TOKENS_PER_SECOND)
                    torch.manual_seed(seed)
                    np.random.seed(seed)
                    start = time.perf_counter()
                    try:
                        wavs, sr = tts.generate_voice_clone(text=texts, language=["English"] * len(texts), voice_clone_prompt=prompt, max_new_tokens=limit)
                    except torch.cuda.OutOfMemoryError:
                        if size == 1:
                            raise
                        size = max(1, size // 2)
                        torch.cuda.empty_cache()
                        print("out of memory, now", size, "at a time", flush=True)
                        continue
                    todo = todo[len(group):]
                    elapsed = round((time.perf_counter() - start) / len(group), 1)
                    for (line, _), wav in zip(group, wavs):
                        wav = np.asarray(wav, dtype=np.float32)
                        sf.write(folder / f"{line}-{seed}.wav", wav, sr, subtype="PCM_16")
                        take = {"seed": seed, "made_with": [name for name, _ in group], "work_s": elapsed}
                        checks.append(pool.submit(judge, voice, line, take, wav, sr))
                for done in checks:
                    done.result()
    if args.mode != "cpu":
        print(f"peak VRAM {torch.cuda.max_memory_reserved() / 2**30:.2f} GiB")
    print("finished")


# Finishing

def true_peak(wav, sr):
    return float(np.abs(librosa.resample(wav, orig_sr=sr, target_sr=4 * sr)).max())


def loudness(wav, sr):
    import pyloudnorm

    if len(wav) < 0.8 * sr:  # too short for the LUFS gate
        return db(rms(wav))
    return pyloudnorm.Meter(sr).integrated_loudness(wav)


def encode(source, target):
    # Opus in WebM: Safari decodes it in older versions than Opus in Ogg.
    opus = "-c:a libopus -b:a 24k -vbr on -compression_level 10 -ac 1 -map_metadata -1 -fflags +bitexact -f webm"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(source), *opus.split(), str(target)], check=True)


def decode(path):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def finish(args):
    manifest = read_manifest()  # only read here, so this can run while other lines are recorded
    only = set(filter(None, args.only.split(",")))
    for voice in args.voices.split(","):
        (OUTPUT / voice).mkdir(parents=True, exist_ok=True)
        masters = WORKSPACE / "masters" / voice
        masters.mkdir(parents=True, exist_ok=True)
        files = json.loads((masters / "files.json").read_text(encoding="utf-8")) if (masters / "files.json").exists() else {}
        for line in LINES[VOICES[voice]["lines"]]:
            if only and line not in only:
                continue
            entry = manifest[voice][line]
            wav, sr = sf.read(WORKSPACE / "takes" / voice / f"{line}-{entry['best']}.wav", dtype="float32")
            speech = librosa.effects.split(wav, top_db=45, frame_length=512, hop_length=128)
            start, end = max(0, speech[0][0] - int(0.02 * sr)), speech[-1][1] + int(0.08 * sr)
            wav = np.pad(wav[start:end], (0, max(0, end - len(wav))))
            fade = int(0.005 * sr)
            wav[:fade] *= np.linspace(0, 1, fade)
            wav[-fade:] *= np.linspace(1, 0, fade)
            gain = min(LOUDNESS - loudness(wav, sr), PEAK - db(true_peak(wav, sr)))
            target = OUTPUT / voice / f"{line}.webm"
            while True:  # Opus can raise a peak a little, so measure the encoded clip
                sf.write(masters / f"{line}.wav", wav * 10 ** (gain / 20), sr, subtype="PCM_16")
                encode(masters / f"{line}.wav", target)
                made = decode(target)
                over = db(true_peak(made, 48000)) - PEAK
                if over <= 0:
                    break
                gain -= over + 0.1
            files[line] = {"seconds": round(len(made) / 48000, 2), "loudness": round(loudness(made, 48000), 1), "peak_dbtp": round(over + PEAK, 1), "bytes": target.stat().st_size}
        (masters / "files.json").write_text(json.dumps(files, indent=2), encoding="utf-8")
        files = files.values()
        print(voice, len(files), "files,", round(sum(f["bytes"] for f in files) / 1024), "KiB, loudness", min(f["loudness"] for f in files), "to", max(f["loudness"] for f in files), "peak at most", max(f["peak_dbtp"] for f in files))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["record", "finish"])
    parser.add_argument("--voices", default=",".join(VOICES))
    parser.add_argument("--only", default="", help="line ids, separated by commas")
    parser.add_argument("--batch", type=int, default=8, help="lines made at the same time")
    parser.add_argument("--takes", type=int, default=5, help="the most takes of a line")
    parser.add_argument("--mode", default="hybrid", choices=["hybrid", "cpu"])
    arguments = parser.parse_args()
    (record if arguments.command == "record" else finish)(arguments)
