"""Scores for speech-to-English output.

meaning_acc: % of outputs whose sentence-embedding similarity to the reference is >= 0.70.
chrF and BLEU: standard translation scores (not percentages of correct sentences).
"""
import sacrebleu
from sentence_transformers import SentenceTransformer

import config

_embedder = None


def embedder():
    global _embedder
    if _embedder is None:
        _embedder = SentenceTransformer('sentence-transformers/all-mpnet-base-v2', device=config.device)
    return _embedder


def score(hyps, refs, threshold=config.MEANING_THRESHOLD):
    e = [embedder().encode(list(x), convert_to_tensor=True, normalize_embeddings=True) for x in (hyps, refs)]
    sim = (e[0] * e[1]).sum(-1).cpu().numpy()
    return dict(n=len(hyps), meaning_acc=round(100 * float((sim >= threshold).mean()), 1), avg_similarity=round(float(sim.mean()), 3),
                chrF=round(sacrebleu.corpus_chrf(list(hyps), [list(refs)]).score, 1),
                BLEU=round(sacrebleu.corpus_bleu(list(hyps), [list(refs)]).score, 1))
