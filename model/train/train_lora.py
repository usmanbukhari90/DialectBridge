"""Fine-tune Model 1 (SeamlessM4T v2) with LoRA on FLEURS + the team's filtered pairs.

A checkpoint is written every 100 steps; running the script again resumes from it.
usage (Colab): python -m train.train_lora
"""
import json
import math
import os
import time
import zipfile

import numpy as np
import pandas as pd
import torch
from peft import LoraConfig, PeftModel, get_peft_model

import config
from asr.audio import load_audio
from asr.model1 import SpeechToEnglish
from data import fleurs
from data.filter_pairs import build_pairs

KEEP = ['path', 'lang', 'text', 'english', 'source']


def training_set(fl, pairs):
    good = pairs[pairs.keep].assign(source='mine')
    t = pd.concat([fl[fl.split == 'train'][KEEP], good[KEEP]], ignore_index=True)
    return t[t.english.str.len() > 0].reset_index(drop=True)


def main():
    config.seed_everything(); config.ensure_dirs()
    with zipfile.ZipFile(f'{config.PROJECT}/dataset.zip') as z:
        z.extractall(f'{config.WORK}/mine')
    mine = pd.read_csv(f'{config.WORK}/mine/manifest.csv', encoding='utf-8-sig', keep_default_na=False)
    mine['path'] = f'{config.WORK}/mine/wav/' + mine['file']
    train = training_set(fleurs.load(), build_pairs(mine))
    print(train.groupby(['lang', 'source']).size())

    s2e = SpeechToEnglish(); tok = s2e.tok
    ENG, EOS = tok.convert_tokens_to_ids('__eng__'), tok.eos_token_id
    state_file = f'{config.ADAPTER}/state.json'
    if os.path.exists(state_file):
        model = PeftModel.from_pretrained(s2e.model, config.ADAPTER, is_trainable=True)
    else:
        model = get_peft_model(s2e.model, LoraConfig(**config.LORA))
    for p in model.parameters():
        if p.requires_grad: p.data = p.data.float()
    model.print_trainable_parameters()

    def collate(rows):
        x = s2e.features([load_audio(p, 15) for p in rows['path']])
        lab = [[ENG] + tok(t, add_special_tokens=False).input_ids[:120] + [EOS] for t in rows['english']]
        y = torch.full((len(lab), max(map(len, lab))), -100)
        for i, l in enumerate(lab): y[i, :len(l)] = torch.tensor(l)
        return x['input_features'].to(config.device), x['attention_mask'].to(config.device), y.to(config.device)

    params = [p for p in model.parameters() if p.requires_grad]
    opt = torch.optim.AdamW(params, lr=config.LR, weight_decay=.01)
    scaler = torch.amp.GradScaler(config.device, enabled=config.device == 'cuda')
    batches = []
    for ep in range(config.EPOCHS):
        order = np.random.RandomState(config.SEED + ep).permutation(len(train))
        batches += [order[i:i + config.BATCH] for i in range(0, len(order), config.BATCH)]
    total = math.ceil(len(batches) / config.ACCUM)
    start = json.load(open(state_file))['step'] if os.path.exists(state_file) else 0
    print(f'{total} steps in total, starting at step {start}')

    def save(step):
        model.save_pretrained(config.ADAPTER); json.dump({'step': step}, open(state_file, 'w'))

    # The base model's own training dropout raises the loss from about 2 to 9,
    # so the model stays in eval mode and only the LoRA dropout is switched on.
    model.eval()
    for name, m in model.named_modules():
        if 'lora_dropout' in name: m.train()
    t0, losses = time.time(), []
    for step in range(start, total):
        for g in opt.param_groups:
            g['lr'] = config.LR * min(1, (step + 1) / 50) * max(.05, 1 - step / total)
        group = batches[step * config.ACCUM:(step + 1) * config.ACCUM]
        for b in group:
            f, a, y = collate(train.iloc[b])
            with torch.autocast(config.device, dtype=torch.float16, enabled=config.device == 'cuda'):
                loss = model(input_features=f, attention_mask=a, labels=y).loss
            scaler.scale(loss / len(group)).backward(); losses.append(loss.item())
        scaler.unscale_(opt); torch.nn.utils.clip_grad_norm_(params, 1.0)
        scaler.step(opt); scaler.update(); opt.zero_grad(set_to_none=True)
        mins = (time.time() - t0) / 60
        if (step + 1) % 10 == 0: print(f'step {step + 1}/{total}  loss {np.mean(losses[-40:]):.3f}  {mins:.0f} min')
        if (step + 1) % config.SAVE_EVERY == 0 or step + 1 == total: save(step + 1)
        if mins > config.MAX_TRAIN_MINUTES: save(step + 1); print('Time limit reached, saved.'); break


if __name__ == '__main__':
    main()
