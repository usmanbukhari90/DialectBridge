"""Model server: voice_to_text(audio, spoken, target) -> [english, translation, engine], published with Gradio.

The website (Vercel) calls this through the Gradio API using the share link saved in Settings.
usage (Colab, T4 GPU): python -m serve.app
"""
import json
import os
import shutil
import time

import gradio as gr
import numpy as np

import config
from asr.audio import is_silent, load_audio
from asr.model1 import SpeechToEnglish
from serve.find_adapter import find_trained
from translate.model2 import Translator


def load_models():
    best = find_trained(config.PROJECT, config.WORK)
    if best is None:
        raise SystemExit(f'No trained adapter_model.safetensors (about 19 MB) found in {config.PROJECT}.')
    step, weights = best
    print(f'Trained weights: {weights}, step {step or "unknown"}')
    local = os.path.join(config.WORK, 'adapter')
    shutil.rmtree(local, ignore_errors=True); os.makedirs(local)
    shutil.copy(weights, os.path.join(local, 'adapter_model.safetensors'))
    return SpeechToEnglish(adapter=local), Translator()


def main():
    config.seed_everything(); config.ensure_dirs()
    s2e, tr = load_models()
    f = os.path.join(config.PROJECT, 'use_tuned.json')
    use_tuned = json.load(open(f)) if os.path.exists(f) else {}

    def voice_to_text(path, spoken, target):
        if not path:
            return 'Please record or upload audio first.', '', ''
        audio = load_audio(path)
        if is_silent(audio):
            return 'No speech detected. Please try again.', '', ''
        t0 = time.time()
        en, n = s2e(audio, use_adapter=use_tuned.get(spoken.lower(), True))
        t1 = time.time()
        if target.lower() == 'english':
            out, engine = en, 'Model 1'
        else:
            out, engine = tr.english_to(en, target.lower())
        print(f'{len(audio) / 16000:.0f}s, {n} part(s): speech {t1 - t0:.1f}s, translation {time.time() - t1:.1f}s')
        return en, out, engine

    # warm up so the first real request is fast
    s2e(np.random.default_rng(0).normal(0, .05, 48000).astype('float32')); tr.translate(['Hello.'], 'english', 'urdu')

    langs = ['Urdu', 'Punjabi', 'Pashto', 'Sindhi']
    with gr.Blocks(title='Dialect Bridge model server') as app:
        gr.Markdown('# Dialect Bridge\nSpeak in Urdu, Punjabi, Pashto or Sindhi. Get English, then the language you choose.')
        with gr.Row():
            with gr.Column():
                mic = gr.Audio(sources=['microphone', 'upload'], type='filepath', label='Your voice (up to 2 minutes)')
                spoken = gr.Dropdown(langs, value='Urdu', label='You are speaking')
                target = gr.Dropdown(langs + ['English'], value='Urdu', label='Translate to')
                go = gr.Button('Translate', variant='primary')
            with gr.Column():
                en_box = gr.Textbox(label='English', lines=3)
                out_box = gr.Textbox(label='Translation', lines=3, rtl=True)
                eng_box = gr.Textbox(label='Translated by')
        go.click(voice_to_text, [mic, spoken, target], [en_box, out_box, eng_box], api_name='voice_to_text')
    app.launch(share=True)


if __name__ == '__main__':
    main()
