"""Model 1: speech in Urdu, Punjabi, Pashto or Sindhi -> English text.

SeamlessM4T v2 with the team's LoRA adapter on top.
"""
import os

import torch
from peft import LoraConfig, PeftModel
from transformers import AutoProcessor, SeamlessM4Tv2ForSpeechToText

import config
from asr.audio import split_speech


class SpeechToEnglish:
    def __init__(self, adapter=None):
        self.processor = AutoProcessor.from_pretrained(config.SPEECH_MODEL)
        self.tok = self.processor.tokenizer
        model = SeamlessM4Tv2ForSpeechToText.from_pretrained(config.SPEECH_MODEL, dtype=config.dtype).to(config.device).eval()
        if adapter:
            if not os.path.exists(os.path.join(adapter, 'adapter_config.json')):
                LoraConfig(inference_mode=True, **config.LORA).save_pretrained(adapter)
            model = PeftModel.from_pretrained(model, adapter).eval()
        self.model = model

    def features(self, audios):
        return self.processor(audio=audios, sampling_rate=16000, return_tensors='pt', padding=True)

    @torch.inference_mode()
    def transcribe_parts(self, parts, batch=8):
        beams = 3 if config.device == 'cuda' else 1
        order = sorted(range(len(parts)), key=lambda i: len(parts[i])); out = [''] * len(parts)
        for i in range(0, len(order), batch):
            idx = order[i:i + batch]
            x = self.features([parts[j] for j in idx]).to(config.device)
            with torch.autocast(config.device, dtype=torch.float16, enabled=config.device == 'cuda'):
                ids = self.model.generate(input_features=x['input_features'], attention_mask=x['attention_mask'],
                                          tgt_lang='eng', num_beams=beams, max_new_tokens=200)
            for j, t in zip(idx, self.tok.batch_decode(ids, skip_special_tokens=True)):
                out[j] = t.strip()
        return out

    def __call__(self, audio, use_adapter=True):
        """English text for one recording, and how many parts it was split into."""
        parts = split_speech(audio)
        if use_adapter or not isinstance(self.model, PeftModel):
            texts = self.transcribe_parts(parts)
        else:
            with self.model.disable_adapter():
                texts = self.transcribe_parts(parts)
        return ' '.join(t for t in texts if t), len(parts)
