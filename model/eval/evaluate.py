"""Measure Model 1 before and after training on unseen FLEURS sentences.

The dev set decides, per language, whether the app uses the tuned or the original model
(saved to use_tuned.json). The test set is only used to report the result.
usage (Colab): python -m eval.evaluate
"""
import json
import os

import pandas as pd

import config
from asr.audio import load_audio
from asr.model1 import SpeechToEnglish
from data import fleurs
from eval.metrics import score

KEEP = ['path', 'lang', 'text', 'english', 'source']


def run(df, s2e, name, use_adapter):
    df = df.reset_index(drop=True).copy()
    df['output'] = [s2e(load_audio(p, 30), use_adapter=use_adapter)[0] for p in df['path']]
    df.to_csv(os.path.join(config.PROJECT, f'outputs_{name}.csv'), index=False, encoding='utf-8-sig')
    res = pd.DataFrame({l: score(g['output'], g['english']) for l, g in df.groupby('lang')}).T
    res.to_csv(os.path.join(config.PROJECT, f'scores_{name}.csv'))
    return res


def main():
    config.seed_everything(); config.ensure_dirs()
    fl = fleurs.load()
    test, dev = (fl[fl.split == s][KEEP] for s in ('test', 'dev'))
    s2e = SpeechToEnglish(adapter=config.ADAPTER)
    base_dev, base_test = run(dev, s2e, 'baseline_dev', False), run(test, s2e, 'baseline_test', False)
    tuned_dev, tuned_test = run(dev, s2e, 'tuned_dev', True), run(test, s2e, 'tuned_test', True)
    use = {l: bool(tuned_dev.loc[l, 'avg_similarity'] >= base_dev.loc[l, 'avg_similarity']) for l in tuned_dev.index}
    json.dump(use, open(os.path.join(config.PROJECT, 'use_tuned.json'), 'w'))
    report = base_test[['n', 'meaning_acc', 'chrF', 'BLEU']].join(tuned_test[['meaning_acc', 'chrF', 'BLEU']], lsuffix='_before', rsuffix='_after')
    report['app_uses'] = ['tuned' if use.get(l, True) else 'original' for l in report.index]
    report['final_meaning_acc'] = [r.meaning_acc_after if r.app_uses == 'tuned' else r.meaning_acc_before for r in report.itertuples()]
    report['reaches_70'] = report['final_meaning_acc'] >= 70
    report.to_csv(os.path.join(config.PROJECT, 'final_report.csv'))
    print(report)


if __name__ == '__main__':
    main()
