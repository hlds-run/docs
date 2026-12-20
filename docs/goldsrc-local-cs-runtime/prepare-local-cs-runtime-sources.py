#!/usr/bin/env python3
"""Prepare the pinned Studio local runtime sources; never handles game data."""
import argparse
import concurrent.futures
from contextlib import nullcontext
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import tarfile
import tempfile
import time
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, build_opener

HERE = Path(__file__).resolve().parent
WORK = Path('/tmp/studio-xash-follow')
MAX_ARCHIVE = 48 << 20
MAX_MEMBER = 32 << 20
MAX_EXTRACTED = 160 << 20
MAX_FILES = 40000
HOSTS = {'codeload.github.com', 'gitlab.com'}
GITHUB = re.compile(r'https://github\.com/([\w.-]+)/([\w.-]+)', re.ASCII)


def archive_url(repo, rev):
    if not re.fullmatch(r'[0-9a-f]{40}', rev):
        raise ValueError(f'not a full source commit: {rev}')
    if git := GITHUB.fullmatch(repo):
        namespace, project = git.groups()
        if namespace in ('.', '..') or project in ('.', '..'):
            raise ValueError(repo)
        return f'https://codeload.github.com/{namespace}/{project}/tar.gz/{rev}'
    if repo == 'https://gitlab.com/bzip2/bzip2':
        return f'{repo}/-/archive/{rev}/bzip2-{rev}.tar.gz'
    raise ValueError(f'unsupported source origin {repo}')


def relative(name):
    parts = PurePosixPath(name).parts
    if not parts or name.startswith('/') or '\\' in name or any(x in ('.', '..') or not x.isprintable() for x in parts):
        raise ValueError(f'unsafe source path {name!r}')
    return Path(*parts)


def sources():
    lock = json.loads((HERE / 'wasm-source-lock.json').read_text())
    def expand(info, dst):
        yield dst, archive_url(info['repository'], info['commit'])
        for child in info.get('gitlinks', ()):
            # This exact Waf target selects WebGL2 and leaves GL4ES disabled.
            if child['path'] not in ('3rdparty/extras/xash-extras','3rdparty/gl4es/gl4es'):
                yield from expand(child, dst / relative(child['path']))
    for name in ('engine', 'client'):
        yield from expand(lock['roots'][name], Path(name+'-tree'))
    wrapper = lock['buildRecipes']
    yield Path('engine-wrapper'), archive_url(wrapper['mirror'], wrapper['engine'])


class SameOriginRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        old, new = urlparse(req.full_url), urlparse(newurl)
        if new.scheme != 'https' or new.hostname != old.hostname or new.port not in (443, None):
            raise ValueError('refusing source archive redirect to another origin')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def checksum(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def fetch(url, cache, offline, archive_pins):
    parsed = urlparse(url)
    assert parsed.scheme == 'https' and parsed.hostname in HOSTS
    key = hashlib.sha256(url.encode()).hexdigest() + '.tar.gz'
    path = cache / key
    expected = archive_pins.get(url)
    if offline and expected is None:
        raise ValueError(f'no expected archive checksum for offline use: {url}')
    if path.exists() or path.is_symlink():
        if expected is None:
            raise ValueError(f'refusing an unverified existing archive: {url}')
        if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_ARCHIVE:
            raise ValueError(f'invalid cached archive {key}')
        if checksum(path) != expected:
            raise ValueError(f'archive checksum mismatch: {url}')
        return path
    if offline:
        raise ValueError(f'archive absent from offline cache: {url}')
    opener = build_opener(SameOriginRedirect)
    with tempfile.NamedTemporaryFile(dir=cache, delete=False) as output:
        tmp = Path(output.name)
        try:
            with opener.open(url, timeout=30) as reply:
                count = 0
                end = time.monotonic() + 180
                while data := reply.read(64 * 1024):
                    count += len(data)
                    if count > MAX_ARCHIVE or time.monotonic() > end:
                        raise ValueError(f'source archive exceeds byte or time limit: {url}')
                    output.write(data)
            output.flush()
            if expected and checksum(tmp) != expected:
                raise ValueError(f'archive checksum mismatch: {url}')
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)
    return path


def unpack(archive, target):
    total = 0
    prefix = None
    with tarfile.open(archive, 'r|gz') as tar:
        for index, info in enumerate(tar):
            if index >= MAX_FILES:
                raise ValueError('archive has too many entries')
            path = relative(info.name)
            prefix = prefix or path.parts[0]
            if path.parts[0] != prefix:
                raise ValueError('archive must have one root prefix')
            if not (info.isdir() or info.isfile() and info.type in (tarfile.REGTYPE, tarfile.AREGTYPE)):
                raise ValueError(f'unsupported archive member type: {info.name}')
            if len(path.parts) == 1:
                if not info.isdir():
                    raise ValueError('archive root must be a directory')
                continue
            dst = target.joinpath(*path.parts[1:])
            if info.isdir():
                dst.mkdir(parents=True, exist_ok=True)
                continue
            total += info.size
            if info.size < 0 or info.size > MAX_MEMBER or total > MAX_EXTRACTED:
                raise ValueError('expanded source archive exceeds size budget')
            dst.parent.mkdir(parents=True, exist_ok=True)
            with tar.extractfile(info) as inp, dst.open('xb') as out:
                shutil.copyfileobj(inp, out, length=64 * 1024)
            if info.mode & 0o111:
                dst.chmod(stat.S_IRUSR | stat.S_IWUSR | stat.S_IXUSR | stat.S_IRGRP | stat.S_IXGRP | stat.S_IROTH | stat.S_IXOTH)
    if prefix is None:
        raise ValueError('empty source archive')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', action='store_true', help='print source URLs without filesystem writes or network')
    parser.add_argument('--offline', action='store_true', help='use only cached archives covered by a complete shipped checksum manifest')
    parser.add_argument('--work', type=Path, default=WORK)
    parser.add_argument('--cache', type=Path, default=Path.home()/'.cache/hlds-studio-cs-runtime')
    args = parser.parse_args()
    inventory = list(sources())
    if args.plan:
        for dst, url in inventory:
            print(f'{dst}: {url}')
        return
    urls = list(dict.fromkeys(url for _,url in inventory))
    pin_path = HERE/'runtime-source-archives.sha256.json'
    pins = json.loads(pin_path.read_text()) if pin_path.exists() else None
    if pins is not None and (not isinstance(pins,dict) or set(pins) != set(urls) or
        any(not isinstance(value,str) or not re.fullmatch(r'[0-9a-f]{64}',value) for value in pins.values())):
        parser.error('the shipped source archive checksum manifest is incomplete or invalid')
    if args.offline and pins is None:
        parser.error('offline preparation requires shipped archive checksums; use a fresh online fetch instead')
    work, cache = args.work.resolve(), args.cache.resolve()
    if work.exists() and any(work.iterdir()):
        parser.error(f'choose an empty work directory: {work}; do not put local game files here')
    work.mkdir(parents=True, exist_ok=True, mode=0o700)
    if pins is not None:
        cache.mkdir(parents=True, exist_ok=True, mode=0o700)
    cache_scope = nullcontext(cache) if pins is not None else tempfile.TemporaryDirectory(prefix='studio-source-download-')
    with cache_scope as scoped_path:
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            pending = {pool.submit(fetch,url,Path(scoped_path),args.offline,pins or {}):url for url in urls}
            archives, failures = {}, []
            for job in concurrent.futures.as_completed(pending):
                url = pending[job]
                try:
                    archives[url] = job.result()
                except (OSError,ValueError) as error:
                    failures.append(url)
                    print(f'{url}: {error}',file=sys.stderr,flush=True)
            if failures:
                raise ValueError(f'{len(failures)} of {len(urls)} source archives unavailable')
        for dst, url in inventory:
            target = work / dst
            target.mkdir(parents=True, exist_ok=True)
            unpack(archives[url],target)
    print(f'Prepared {len(inventory)} pinned source trees in {work}; no runtime binaries were built.')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, tarfile.TarError) as error:
        sys.exit(f'Local runtime preparation failed: {error}')
