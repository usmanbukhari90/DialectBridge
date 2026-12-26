# How Model 1 was trained

## Data
| Stage | Result |
|---|---|
| Raw 5-second pieces | 5,000 |
| Complete recordings (all pieces present) | 2,138 |
| Round-trip meaning check (chrF) | 1,131 of 1,877 pairs kept |
| Final training set (with Google FLEURS, incl. Sindhi) | 5,531 clips |

Train and test speakers are different people, and no test sentence is used for training.

## LoRA
The 1.5 billion weights of SeamlessM4T v2 stay frozen. Next to the attention layers of the speech
encoder and text decoder we add two thin matrices, B and A (rank 16), and train only those:
about 19 MB, under 1% of the model.

| Setting | Value |
|---|---|
| rank / alpha / dropout | 16 / 32 / 0.05 |
| optimiser | AdamW, lr 1e-4 with warm-up and decay |
| batch | 4 x 4 gradient accumulation |
| precision | fp16 mixed precision |
| steps | 692 on a T4 GPU, checkpoint every 100 |

## A bug we fixed
The first run's loss stayed near 9. SeamlessM4T's own training dropout was switched on, so the model
was kept in eval mode and only the LoRA dropout runs in training mode. The loss then fell to about 2.

## Results (meaning accuracy on unseen speakers)
| Language | Before | After |
|---|---|---|
| Urdu | 76% | 93% |
| Punjabi | 76% | 91% |
| Pashto | 46% | 87% |
| Sindhi | 36% | 77% |
