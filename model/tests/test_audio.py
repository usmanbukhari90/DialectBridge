"""Fast checks for the audio helpers; no GPU or model download needed.  run: python -m pytest tests"""
import numpy as np

from asr.audio import SR, is_silent, split_speech


def tone(seconds, freq=220):
    t = np.arange(int(seconds * SR)) / SR
    return (0.3 * np.sin(2 * np.pi * freq * t)).astype('float32')


def test_silence_is_rejected():
    assert is_silent(np.zeros(SR, dtype='float32'))


def test_very_short_clip_is_rejected():
    assert is_silent(tone(0.2))


def test_speech_is_accepted():
    assert not is_silent(tone(1.0))


def test_split_at_pauses():
    gap = np.zeros(SR, dtype='float32')
    parts = split_speech(np.concatenate([tone(3), gap, tone(3), gap, tone(3)]))
    assert len(parts) == 3


def test_long_speech_without_pauses_is_cut():
    parts = split_speech(tone(30))
    assert len(parts) >= 3 and all(len(p) <= 12 * SR for p in parts)
