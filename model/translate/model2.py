"""Model 2: English text -> Urdu, Punjabi, Pashto or Sindhi (NLLB-200 based)."""
import re

import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

import config


class Translator:
    def __init__(self, name=config.NLLB_MODEL):
        self.tok = AutoTokenizer.from_pretrained(name)
        self.model = AutoModelForSeq2SeqLM.from_pretrained(name, dtype=config.dtype).to(config.device).eval()

    @torch.inference_mode()
    def translate(self, texts, src, tgt, batch=32):
        self.tok.src_lang = config.NLLB_CODE[src]; out = []
        for i in range(0, len(texts), batch):
            x = self.tok(texts[i:i + batch], return_tensors='pt', padding=True, truncation=True, max_length=200).to(config.device)
            ids = self.model.generate(**x, forced_bos_token_id=self.tok.convert_tokens_to_ids(config.NLLB_CODE[tgt]),
                                      num_beams=3, max_new_tokens=200)
            out += self.tok.batch_decode(ids, skip_special_tokens=True)
        return out

    def english_to(self, text, lang):
        """Translate a paragraph one sentence at a time; returns (translation, engine name)."""
        if not text.strip():
            return '', ''
        sentences = [s for s in re.split(r'(?<=[.!?])\s+', text.strip()) if s]
        return ' '.join(self.translate(sentences, 'english', lang)), 'NLLB'
