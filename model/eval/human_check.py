"""Human check of the test outputs: the most convincing accuracy number.

First run: writes human_check.csv with 25 random outputs per language.
Fill the `ok` column with 1 (meaning correct) or 0 (wrong), save, and run again to see the result.
"""
import json
import os

import pandas as pd

import config


def main():
    hc = os.path.join(config.PROJECT, 'human_check.csv')
    if not os.path.exists(hc):
        base, tuned = (pd.read_csv(os.path.join(config.PROJECT, f'outputs_{n}_test.csv'), encoding='utf-8-sig', keep_default_na=False)
                       for n in ('baseline', 'tuned'))
        use_file = os.path.join(config.PROJECT, 'use_tuned.json')
        use = json.load(open(use_file)) if os.path.exists(use_file) else {}
        base['output'] = [t if use.get(l, True) else o for l, o, t in zip(base['lang'], base['output'], tuned['output'])]
        s = base.sample(frac=1, random_state=config.SEED).groupby('lang').head(25).sort_values('lang')
        s.assign(ok='')[['lang', 'text', 'english', 'output', 'ok']].to_csv(hc, index=False, encoding='utf-8-sig')
        print('Now fill in the ok column:', hc)
        return
    h = pd.read_csv(hc, encoding='utf-8-sig'); h['ok'] = pd.to_numeric(h['ok'], errors='coerce'); h = h.dropna(subset=['ok'])
    if not len(h):
        print('The ok column is still empty.'); return
    print(h.groupby('lang')['ok'].agg(checked='size', human_accuracy=lambda x: round(100 * x.mean(), 1)))


if __name__ == '__main__':
    main()
