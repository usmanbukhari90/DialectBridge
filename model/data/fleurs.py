"""Download and select Google FLEURS clips: Sindhi training data plus fair dev/test sets for all languages.

A sentence used for testing (or dev) in any language is never used for training.
"""
import csv
import io
import os
import shutil
import tarfile
import time
import urllib.request

import pandas as pd

import config

URL = 'https://huggingface.co/datasets/google/fleurs/resolve/main/data'
COLS = ['id', 'file', 'raw', 'norm', 'chars', 'samples', 'gender']
CFG = {'urdu': 'ur_pk', 'punjabi': 'pa_in', 'pashto': 'ps_af', 'sindhi': 'sd_in'}


def tsv(cfg, split):
    with urllib.request.urlopen(f'{URL}/{cfg}/{split}.tsv') as r:
        return pd.read_csv(io.BytesIO(r.read()), sep='\t', names=COLS, quoting=csv.QUOTE_NONE)


def audio(cfg, split, names, tries=6):
    """Stream the archive, stop once the wanted files are saved, and retry if the connection drops."""
    out = f'{config.WORK}/fleurs/{cfg}/{split}'; os.makedirs(out, exist_ok=True)
    need = set()
    for _ in range(tries):
        need = {n for n in names if not os.path.exists(f'{out}/{n}')}
        if not need:
            return out
        try:
            with urllib.request.urlopen(f'{URL}/{cfg}/audio/{split}.tar.gz', timeout=60) as r, \
                    tarfile.open(fileobj=r, mode='r|gz') as tar:
                for m in tar:
                    n = os.path.basename(m.name)
                    if m.isfile() and n in need:
                        with open(f'{out}/part.tmp', 'wb') as f:
                            shutil.copyfileobj(tar.extractfile(m), f)
                        os.replace(f'{out}/part.tmp', f'{out}/{n}'); need.discard(n)
                        if not need:
                            return out
        except (OSError, EOFError, tarfile.TarError) as e:
            print(f'{cfg}/{split}: {type(e).__name__}, retrying'); time.sleep(3)
    raise RuntimeError(f'{len(need)} files of {cfg}/{split} could not be downloaded. Run again.')


def load():
    """Return a table of FLEURS clips with columns path, lang, split, text, english, source."""
    english = {}
    for s in ['train', 'dev', 'test']:
        t = tsv('en_us', s); english.update(dict(zip(t['id'], t['raw'])))
    tables = {(l, s): tsv(c, s) for l, c in CFG.items() for s in ['train', 'dev', 'test']}
    test_ids = set().union(*[set(tables[l, 'test']['id']) for l in CFG])
    dev_ids = set().union(*[set(tables[l, 'dev']['id']) for l in CFG]) - test_ids
    frames = []
    for (lang, split), t in tables.items():
        t = t[t['id'].isin(english) & (t['samples'] <= 15 * 16000)]
        if split == 'train': t = t[~t['id'].isin(test_ids | dev_ids)]
        if split == 'dev': t = t[t['id'].isin(dev_ids)]
        if split != 'train': t = t.drop_duplicates('id')
        n = {'train': config.FLEURS_TRAIN_PER_LANG[lang], 'dev': config.FLEURS_DEV_PER_LANG, 'test': config.FLEURS_TEST_PER_LANG}[split]
        t = t.sample(min(n, len(t)), random_state=config.SEED)
        folder = audio(CFG[lang], split, list(t['file']))
        frames.append(pd.DataFrame({'path': folder + '/' + t['file'], 'lang': lang, 'split': split, 'text': t['raw'],
                                    'english': t['id'].map(english), 'source': 'fleurs'}))
        print(lang, split, len(t))
    return pd.concat(frames, ignore_index=True)
