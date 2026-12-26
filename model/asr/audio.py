"""Audio helpers: loading, silence check and splitting long speech at pauses."""
import librosa
import numpy as np

SR = 16000


def load_audio(path, max_s=120):
    """Load any audio file as 16 kHz mono float32, cut to max_s seconds."""
    a, _ = librosa.load(path, sr=SR, mono=True)
    return a[:max_s * SR]


def is_silent(audio, min_samples=4800, min_peak=0.01):
    """True for clips shorter than 0.3 s or with no sound above the noise floor."""
    return len(audio) < min_samples or float(np.abs(audio).max()) < min_peak


def split_speech(a, sr=SR, pause=.45, shortest=2.5, longest=12):
    """Cut a recording at its pauses.

    The speech model expects about one sentence at a time and can skip the rest of a longer clip,
    so recordings are split at pauses and, when there is no pause for `longest` seconds,
    at the quietest moment.
    """
    voiced = librosa.effects.split(a, top_db=30)
    pauses = [(e + s) // 2 for (_, e), (s, _) in zip(voiced[:-1], voiced[1:]) if s - e >= pause * sr]
    parts, start = [], 0
    for cut in pauses + [len(a)]:
        while cut - start > longest * sr:
            lo, hi = start + int(longest * sr * .5), start + int(longest * sr)
            level = librosa.feature.rms(y=a[lo:hi], frame_length=3200, hop_length=800)[0]
            mid = lo + int(np.argmin(level[2:-2]) + 2) * 800
            parts.append(a[start:mid]); start = mid
        if cut - start >= shortest * sr or cut == len(a):
            parts.append(a[start:cut]); start = cut
    if len(parts) > 1 and len(parts[-1]) < 1.5 * sr:
        parts[-2:] = [np.concatenate(parts[-2:])]
    return [p for p in parts if len(p) and np.abs(p).max() >= .01]
