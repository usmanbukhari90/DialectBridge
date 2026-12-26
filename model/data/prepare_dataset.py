"""Turns the raw 5-second clips into a small Colab package. Originals are only read.
usage: python prepare_dataset.py <dataset_dir> <transcripts_dir> <output_dir>   (needs ffmpeg)"""
import collections as C, csv, math, os, random, re, subprocess, sys, zipfile
from concurrent.futures import ThreadPoolExecutor
csv.field_size_limit(10**9)
root, cv, out = sys.argv[1:4]
random.seed(13)
wavdir = os.path.join(out, "wav"); os.makedirs(wavdir, exist_ok=True)
rows, jobs = [], []
for folder, code, lang in [("urdu", "ur", "urdu"), ("pushto", "ps", "pashto"), ("punjabi", "pa-IN", "punjabi")]:
    meta = {}
    for split in ["other", "validated", "dev", "test", "train"]:       # 'invalidated' is skipped on purpose
        with open(f"{cv}/{code}.{split}.tsv", encoding="utf-8") as f:
            for r in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
                meta[r["path"].replace(".mp3", "")] = r
    with open(f"{cv}/{code}.dur.tsv", encoding="utf-8") as f:
        dur = {r[0].replace(".mp3", ""): float(r[1]) / 1000 for r in list(csv.reader(f, delimiter="\t"))[1:]}
    parts = C.defaultdict(set)
    for f in os.listdir(os.path.join(root, folder)):
        m = re.match(r"(.*)_part_(\d+)\.wav$", f)
        if m: parts[m[1]].add(int(m[2]))
    good = []
    for k, p in parts.items():
        need = range(1, math.ceil((dur[k] - .05) / 5) + 1) if k in dur else None
        if k in meta and need and p >= set(need):
            good.append((k, list(need), meta[k], dur[k]))
    # speaker-disjoint split: the smallest speakers go to test until it has ~12% of the clips
    by = C.defaultdict(list)
    for g in good: by[g[2]["client_id"]].append(g)
    test, n = set(), 0
    for s in sorted(by, key=lambda s: (len(by[s]), s)):
        if n >= .12 * len(good) or (n and n + len(by[s]) > .2 * len(good)): break
        test.add(s); n += len(by[s])
    tsent = {g[2]["sentence"].strip() for s in test for g in by[s]}
    spk = {s: f"{code}{i:03d}" for i, s in enumerate(sorted(by))}
    for k, need, r, d in good:
        sp = "test" if r["client_id"] in test else "train"
        if sp == "train" and r["sentence"].strip() in tsent: continue   # no sentence leakage
        name = k + ".wav"
        rows.append([name, lang, sp, spk[r["client_id"]], round(d, 2), r["sentence"].strip()])
        jobs.append(([os.path.join(root, folder, f"{k}_part_{i}.wav") for i in need], name, d))
    c = C.Counter(x[2] for x in rows if x[1] == lang)
    print(lang, "complete", len(good), dict(c), "speakers", len(by), "test speakers", len(test))
# Sindhi has no transcripts: keep a few clips from different recordings as a listening/demo set
src = C.defaultdict(list)
for f in os.listdir(os.path.join(root, "sindhi")): src[f.split("_part")[0]].append(f)
for s in sorted(src)[:60]:
    f = random.choice(sorted(src[s])); rows.append([f"sd_{f}", "sindhi", "demo", s, 5.0, ""])
    jobs.append(([os.path.join(root, "sindhi", f)], f"sd_{f}", 5.0))
def conv(j):
    files, name, d = j
    cmd = ["ffmpeg", "-y", "-v", "error"] + sum((["-i", f] for f in files), [])
    cmd += ["-filter_complex", "".join(f"[{i}:a]" for i in range(len(files))) + f"concat=n={len(files)}:v=0:a=1[a]", "-map", "[a]"]
    subprocess.run(cmd + ["-t", str(d), "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", os.path.join(wavdir, name)], check=True)
with ThreadPoolExecutor(8) as ex: list(ex.map(conv, jobs))
def save(name, head, data):
    with open(os.path.join(out, name), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f); w.writerow(head); w.writerows(data)
save("manifest.csv", ["file", "lang", "split", "speaker", "seconds", "text"], rows)
with zipfile.ZipFile(os.path.join(out, "dataset.zip"), "w", zipfile.ZIP_DEFLATED) as z:
    z.write(os.path.join(out, "manifest.csv"), "manifest.csv")
    for j in jobs: z.write(os.path.join(wavdir, j[1]), "wav/" + j[1])
print("rows", len(rows), "zip MB", round(os.path.getsize(os.path.join(out, "dataset.zip")) / 1e6))
