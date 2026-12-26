"""Create English targets for the team's Urdu, Punjabi and Pashto transcripts and drop weak pairs.

Each transcript is translated to English and back with NLLB. If the round trip no longer resembles
the original (chrF below max(30, the language's 25th percentile)) or the length ratio is odd,
the pair is dropped.
"""
import os

import pandas as pd
import sacrebleu

import config
from translate.model2 import Translator

LANGS = ['urdu', 'punjabi', 'pashto']


def build_pairs(mine, translator=None, cache=None):
    cache = cache or os.path.join(config.PROJECT, 'generated_pairs.csv')
    if os.path.exists(cache):
        pairs = pd.read_csv(cache, encoding='utf-8-sig', keep_default_na=False)
    else:
        translator = translator or Translator()
        pairs = mine[(mine.split == 'train') & mine.lang.isin(LANGS)].copy()
        for lang in LANGS:
            m = pairs.lang == lang
            pairs.loc[m, 'english'] = translator.translate(list(pairs.loc[m, 'text']), lang, 'english')
            pairs.loc[m, 'back'] = translator.translate(list(pairs.loc[m, 'english']), 'english', lang)
        pairs['roundtrip'] = [sacrebleu.sentence_chrf(b, [t]).score for b, t in zip(pairs['back'], pairs['text'])]
        ratio = pairs['english'].str.len() / pairs['text'].str.len().clip(lower=1)
        cut = pairs.groupby('lang')['roundtrip'].transform(lambda s: max(30, s.quantile(.25)))
        pairs['keep'] = (pairs['roundtrip'] >= cut) & ratio.between(.5, 2.5)
        pairs.to_csv(cache, index=False, encoding='utf-8-sig')
    pairs['keep'] = pairs['keep'].astype(str) == 'True'
    print(pairs.groupby('lang')['keep'].agg(['size', 'sum']))
    return pairs
