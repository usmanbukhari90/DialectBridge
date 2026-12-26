# Dialect Bridge: model code

The two models behind Dialect Bridge, and the server the website talks to.

| Part | Folder | What it does |
|---|---|---|
| Data | `data/` | Builds the dataset: joins clips, speaker-disjoint split, FLEURS download, round-trip filtering |
| Model 1 | `asr/` | Speech in Urdu, Punjabi, Pashto or Sindhi to English text (SeamlessM4T v2 + LoRA) |
| Model 2 | `translate/` | English text to Urdu, Punjabi, Pashto or Sindhi (NLLB-200) |
| Training | `train/` | LoRA fine-tuning with a checkpoint every 100 steps |
| Evaluation | `eval/` | Accuracy before and after training, and a human check |
| Server | `serve/` | `voice_to_text` Gradio API used by the website |
| Notebooks | `notebooks/` | The Colab notebooks we ran |

## Run on Google Colab

1. Runtime > Change runtime type > **T4 GPU**.
2. Put `dataset.zip` in `MyDrive/voice_project` (or set `DB_PROJECT`).
3. From this `model/` folder:

```bash
pip install -r requirements.txt
python -m train.train_lora      # train Model 1 (resumes from the last checkpoint)
python -m eval.evaluate         # before / after accuracy
python -m serve.app             # start the server; copy the gradio.live link into the website Settings
```

Trained weights and audio are not stored in git (see `.gitignore`); keep them in Drive.

## Tests

```bash
python -m pytest tests
```

## Licences

SeamlessM4T v2 and NLLB-200 are released under CC BY-NC 4.0: non-commercial use only.
