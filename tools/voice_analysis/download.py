"""Resumable explicit model/tool download. Never downloads reference music."""
import argparse
import hashlib
from pathlib import Path
import time
import requests

def download(url, target, prefix=None):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        digest = hashlib.sha256(target.read_bytes()).hexdigest()
        if prefix and not digest.startswith(prefix):
            raise ValueError(f"existing file hash mismatch: {target}")
        print(f"cached {target.name} sha256={digest}", flush=True)
        return
    part = target.with_suffix(target.suffix + '.part')
    for attempt in range(6):
        start = part.stat().st_size if part.exists() else 0
        headers = {'Accept-Encoding': 'identity'}
        if start:
            headers['Range'] = f'bytes={start}-'
        try:
            with requests.get(url, stream=True, headers=headers, timeout=(20, 90)) as response:
                response.raise_for_status()
                append = start > 0 and response.status_code == 206
                with part.open('ab' if append else 'wb') as out:
                    for chunk in response.iter_content(256 * 1024):
                        out.write(chunk)
            digest = hashlib.sha256(part.read_bytes()).hexdigest()
            if prefix and not digest.startswith(prefix):
                raise ValueError(f"hash mismatch for {target.name}: {digest}")
            part.replace(target)
            print(f"downloaded {target.name} bytes={target.stat().st_size} sha256={digest}", flush=True)
            return
        except requests.RequestException as exc:
            print(f"retry {attempt + 1}: {type(exc).__name__}", flush=True)
            time.sleep(min(5, attempt + 1))
    raise RuntimeError(f'download failed: {target.name}')

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('url'); p.add_argument('target'); p.add_argument('--sha256-prefix')
    a = p.parse_args(); download(a.url, a.target, a.sha256_prefix)
