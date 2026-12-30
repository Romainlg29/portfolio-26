# Voice lines

The plane and the instructor speak from recorded clips in
`apps/portfolio/public/voices/<voice>/<line id>.webm`. They are AI generated: each voice was
designed from a written description, and every line is made by cloning one approved sample of it.

- `lines.json`: the text of each line, by id.
- `voices.json`: the model and, for each voice, its sample, transcript and description.
- `record.py`: records, checks and finishes the lines.

## Record a new or changed line

The samples and models are not in the repository. They are in the recording workspace, and
`VOICES_WORKSPACE` points to that folder (`samples/`, `hf/` for the models, `takes/`, `masters/`).
Without the samples, design each voice again from its description in `voices.json`. It will
be a slightly different voice, so record all of its lines again.

It needs Python 3.12, ffmpeg and these packages: `torch==2.8.0`, `qwen-tts==0.1.1`,
`faster-whisper==1.2.1`, `pyworld==0.3.5`, `pyloudnorm==0.2.0`, `librosa`, `soundfile`.

1. Edit the text in `lines.json`.
2. `python record.py record --voices instructor-1,instructor-4`. Only new and changed lines are made.
3. `python record.py finish --voices instructor-1,instructor-4 --only M55`

`--mode hybrid` (the default) needs about 3.5 GB on an NVIDIA card. `--mode cpu` needs no card and is slower.

## Settings

- Model: `Qwen/Qwen3-TTS-12Hz-1.7B-Base` (Apache 2.0), with its default sampling. Seeds start at 1001.
- Checks: the words, by speech recognition (`small.en`) of the take and of its Opus version; silence, clipping, length, an abrupt end, a stray pause;
  and pitch within 3 semitones of the sample's own range. A line gets at most 5 takes, or as many as `--takes` says. The best one
  is kept, so look in `takes/manifest.json` for a best take that still lists problems.
- Seeds repeat only with the same lines in the same batch, which the manifest names in `made_with`.
- Finishing: 20 ms of silence before and 80 ms after, about -18 LUFS (RMS below 0.8 s), peaks at
  most -1.5 dBTP after encoding. No other effect. A line with sharp peaks stays a little quieter
  rather than being limited.
- Format: mono Opus at 24 kbit/s in WebM, encoded from the WAV masters. WebM rather than Ogg, since
  Safari's Web Audio decodes it in older versions.
