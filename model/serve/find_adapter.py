"""Find the newest complete trained adapter (adapter_model*.safetensors) in a folder or its zips."""
import json
import os
import re
import zipfile

from safetensors import safe_open


def find_trained(project, work):
    for z in [f for f in os.listdir(project) if f.startswith('adapter') and f.endswith('.zip') and 'old' not in f]:
        try:
            zipfile.ZipFile(os.path.join(project, z)).extractall(os.path.join(work, 'unzipped', z[:-4]))
        except zipfile.BadZipFile:
            print('Skipped a damaged zip:', z)
    found = []
    for root in (project, os.path.join(work, 'unzipped')):
        for folder, _, names in os.walk(root):
            if 'adapter_old' in folder:          # the faulty first training run
                continue
            for n in names:
                if not re.fullmatch(r'adapter_model.*\.safetensors', n):
                    continue
                path = os.path.join(folder, n)
                try:
                    with safe_open(path, 'pt') as f:
                        assert len(list(f.keys())) > 0
                except Exception as e:
                    print('Skipped a damaged file:', path, e); continue
                try:
                    step = json.load(open(os.path.join(folder, 'state.json')))['step']
                except Exception:
                    step = int((re.findall(r'step(\d+)', folder) or [0])[-1])
                found.append((step, path))
    return max(found, default=None)
