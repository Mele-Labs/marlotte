"""Once per immutable seed, then once per private tools directory. No install."""
import json
from pathlib import Path
import shutil
import sys
import tarfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "development-packaging"))
from verify import HERE, LOCK, STOCK, DIGEST, archive, check, digest, verify


def records():
    lock = HERE / "package-lock.json"
    check(digest(lock) == LOCK, "tool lock")
    return json.loads(lock.read_bytes())["packages"]


def seed(dest, stock, cache):
    check(stock.name == STOCK and digest(stock) == DIGEST, "stock")
    packages = records()
    electron = json.loads((HERE.parents[1] / "desktop/package-lock.json").read_bytes())
    dest.mkdir(mode=0o700)
    (dest / DIGEST).mkdir()
    shutil.copyfile(stock, dest / DIGEST / STOCK)
    packages[""] = electron["packages"]["node_modules/electron"]
    for record in packages.values():
        src = archive(record, [cache])
        target = dest / "npm" / src.relative_to(cache)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, target)
        archive(record, [dest / "npm"])
    check(digest(dest / DIGEST / STOCK) == DIGEST, "copy")


def materialize(base, tools):
    tools.mkdir(mode=0o700)
    for name in ("package.json", "package-lock.json"):
        shutil.copyfile(HERE / name, tools / name)
    for name, record in records().items():
        if not name:
            continue
        with tarfile.open(archive(record, [base / "npm"])) as tar:
            for member in tar:
                if member.isdir():
                    continue
                leaf = Path(member.name[8:])
                check(member.isfile() and member.name.startswith("package/")
                      and not leaf.is_absolute() and ".." not in leaf.parts, "member")
                path = tools / name / leaf
                path.parent.mkdir(parents=True, exist_ok=True)
                with path.open("xb") as f:
                    shutil.copyfileobj(tar.extractfile(member), f)
    return verify(base / DIGEST / STOCK, tools, [base / "npm"])


if __name__ == "__main__":
    seed(*(Path(p) for p in sys.argv[1:]))
