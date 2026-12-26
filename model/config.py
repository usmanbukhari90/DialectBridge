"""Shared settings for data preparation, training, evaluation and serving.

Paths can be changed with environment variables so the same code runs in Colab and locally:
    DB_PROJECT  folder that keeps results between sessions (Google Drive in Colab)
    DB_WORK     fast local folder for unpacked audio
"""
import os
import random

import numpy as np
import torch

PROJECT = os.environ.get('DB_PROJECT', '/content/drive/MyDrive/voice_project')
WORK = os.environ.get('DB_WORK', '/content/work')
ADAPTER = os.path.join(PROJECT, 'adapter')          # trained LoRA weights (Model 1)
SEED = 13

# Models
SPEECH_MODEL = 'facebook/seamless-m4t-v2-large'      # base of Model 1 (speech -> English text)
NLLB_MODEL = 'facebook/nllb-200-distilled-600M'      # base of Model 2 (text translation)
NLLB_CODE = {'urdu': 'urd_Arab', 'punjabi': 'pan_Guru', 'pashto': 'pbt_Arab', 'sindhi': 'snd_Arab', 'english': 'eng_Latn'}
LANGUAGES = ['urdu', 'punjabi', 'pashto', 'sindhi']

# LoRA settings used for the trained adapter
LORA = dict(r=16, lora_alpha=32, lora_dropout=0.05,
            target_modules=r'.*(speech_encoder.*self_attn\.linear_[qv]|text_decoder.*\.(q_proj|v_proj))$')

# Training
EPOCHS, MAX_TRAIN_MINUTES = 2, 120
BATCH, ACCUM, LR = 4, 4, 1e-4
SAVE_EVERY = 100

# Data
FLEURS_TRAIN_PER_LANG = {'urdu': 700, 'punjabi': 700, 'pashto': 1500, 'sindhi': 1500}   # weaker languages get more
FLEURS_DEV_PER_LANG, FLEURS_TEST_PER_LANG = 40, 100
MEANING_THRESHOLD = 0.70

device = 'cuda' if torch.cuda.is_available() else 'cpu'
dtype = torch.float16 if device == 'cuda' else torch.float32


def seed_everything(seed=SEED):
    random.seed(seed); np.random.seed(seed); torch.manual_seed(seed)


def ensure_dirs():
    os.makedirs(PROJECT, exist_ok=True); os.makedirs(WORK, exist_ok=True)
