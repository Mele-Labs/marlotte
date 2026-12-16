"""Read-only preflight for the existing STOCK_ZIP / PACK_TOOLS boundary.

Run from a trusted clean checkout. No install, package scripts, history search,
network, credential lookup or application invocation. Do not load mutable tools
after validation without an exclusive lease. Keep the JSON result host-private.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import stat
import tarfile

HERE = Path(__file__).resolve().parent
STOCK = "electron-v45.7.0-darwin-arm64.zip"
DIGEST = "6ccded869a1211225ae94258a0988429fe02aedbdafd979e09fb91c9445a01b3"
LOCK = "0ab05ca421ee4bedc9ba93cee0e1ba0ce79cecabe9947af17c6bd1c9213c132d"


def check(ok, label):
    if not ok:
        raise ValueError(label)


def regular(path):
    check(path.is_absolute() and path.resolve(strict=True) == path and
          stat.S_ISREG(path.lstat().st_mode), "noncanonical input")


def digest(path, algorithm="sha256"):
    regular(path)
    with path.open("rb") as f:
        return hashlib.file_digest(f, algorithm).hexdigest()


def archive(record, caches):
    algorithm, value = record["integrity"].split("-", 1)
    check(algorithm == "sha512", "integrity")
    key = base64.b64decode(value, validate=True).hex()
    for cache in caches:
        candidate = cache / "_cacache/content-v2" / algorithm / key[:2] / key[2:4] / key[4:]
        if candidate.exists():
            check(digest(candidate, algorithm) == key, "corrupt " + key)
            return candidate
    raise ValueError("missing " + key)


def verify(stock, tools, caches):
    check(stock.name == STOCK and digest(stock) == DIGEST, "stock")
    lock = HERE / "package-lock.json"
    check(digest(lock) == digest(tools / lock.name) == LOCK, "tool lock")
    packages = json.loads(lock.read_bytes())["packages"]
    for p in (HERE, tools):
        regular(p / "package.json")
        check(json.loads((p / "package.json").read_bytes())["devDependencies"] ==
              packages[""]["devDependencies"], "manifest")
    electron = json.loads((HERE.parents[1] / "desktop/package-lock.json").read_bytes())
    record = electron["packages"]["node_modules/electron"]
    check(record["version"] == "45.7.0", "version")
    with tarfile.open(archive(record, caches)) as tar:
        check(json.load(tar.extractfile("package/checksums.json"))[STOCK] == DIGEST, "checksum")
    expected = set()
    for name, item in packages.items():
        if not name:
            continue
        with tarfile.open(archive(item, caches)) as tar:
            for member in tar:
                if member.isdir():
                    continue
                check(member.isfile() and member.name.startswith("package/") and
                      ".." not in Path(member.name).parts, "archive member")
                path = tools / name / member.name[8:]
                check(path.is_relative_to(tools / name), "escape")
                regular(path)
                check(path.read_bytes() == tar.extractfile(member).read(), "altered tool")
                expected.add(path)
    modules = tools / "node_modules"
    for dirpath, dirs, files in os.walk(modules, onerror=raise_error):
        for name in dirs + files:
            entry = Path(dirpath) / name
            if entry.is_symlink():
                check(entry.parent == modules / ".bin" and entry.resolve(strict=True) in expected,
                      "module link")
            elif entry.is_file():
                check(entry in expected or entry == modules / ".package-lock.json", "extra file")
            else:
                check(entry.is_dir(), "special file")
    return {"stock_sha256": DIGEST, "lock_sha256": LOCK,
            "archives": len(packages)-1, "verified_files": len(expected)}


def raise_error(error):
    raise error


if __name__ == "__main__":
    try:
        base = Path(os.environ["D3_INPUTS"])
        check(base.is_absolute(), "cache root")
        stock = Path(os.environ.get("STOCK_ZIP", base / DIGEST / STOCK))
        tools = Path(os.environ.get("PACK_TOOLS", base / LOCK))
        evidence = verify(stock, tools, [base / "npm"])
        print(json.dumps(dict(evidence, STOCK_ZIP=str(stock), PACK_TOOLS=str(tools))))
    except (OSError, KeyError, ValueError, tarfile.TarError) as e:
        raise SystemExit(str(e) if isinstance(e, ValueError) else "input unavailable")
