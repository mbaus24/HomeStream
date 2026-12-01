"""Create or verify a private HomeStream project backup."""
import argparse
import fcntl
import re
import tempfile
import time
import hashlib
import io
import json
import os
import tarfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
DIRECTORIES = {"app", "config", "deploy", "docs", "vendor"}
DOCUMENTS = {"README.md", "ROADMAP.md", "DECISIONS.md", "HANDOFF.md", "AGENTS.md", ".gitignore"}
MANIFEST = "backup-manifest.json"
ARCHIVE_NAME = re.compile(r"homestream-[0-9]{8}-[0-9]{6}-[0-9]{6}Z\.tar\.gz")


def permitted(name):
    return (name.as_posix() in DOCUMENTS
            or (len(name.parts) > 1 and name.parts[0] in DIRECTORIES
                and "__pycache__" not in name.parts
                and name.parts[:2] != ("config", "sessions")))


def files():
    for source in sorted(ROOT.iterdir()):
        if source.name in DOCUMENTS:
            yield source
        elif source.name in DIRECTORIES and not source.is_symlink():
            yield from sorted(path for path in source.rglob("*")
                              if path.is_file() and permitted(PurePosixPath(path.relative_to(ROOT).as_posix())))


def entry(archive, name, body, mode):
    info = tarfile.TarInfo(name)
    info.size = len(body)
    info.mode = mode
    archive.addfile(info, io.BytesIO(body))


def create(destination):
    destination.mkdir(mode=0o700, parents=True, exist_ok=True)
    if destination.stat().st_mode & 0o077:
        raise ValueError("Le dossier de sauvegarde doit être privé (700)")
    when = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%fZ")
    target = destination / f"homestream-{when}.tar.gz"
    fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    manifest = {}
    try:
        with os.fdopen(fd, "wb") as out, tarfile.open(fileobj=out, mode="w:gz") as archive:
            for file in files():
                if file.is_symlink() or not file.resolve().is_relative_to(ROOT):
                    raise ValueError(f"Lien inattendu dans le projet : {file.relative_to(ROOT)}")
                name = file.relative_to(ROOT).as_posix()
                body = file.read_bytes()
                manifest[name] = hashlib.sha256(body).hexdigest()
                mode = 0o600 if name.startswith("config/") else file.stat().st_mode & 0o644
                entry(archive, name, body, mode)
            entry(archive, MANIFEST, json.dumps(manifest).encode(), 0o600)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return target


def verified(archive):
    index = {}
    for member in archive:
        name = PurePosixPath(member.name)
        if (not member.isfile() or name.is_absolute() or ".." in name.parts
                or name.as_posix() != member.name or member.name in index
                or (member.name != MANIFEST and not permitted(name))):
            raise ValueError("Archive invalide")
        index[member.name] = member
    manifest_entry = index.pop(MANIFEST, None)
    if not manifest_entry:
        raise ValueError("Manifeste absent")
    with archive.extractfile(manifest_entry) as source:
        expected = json.load(source)
    if index.keys() != expected.keys() or not {"app/home/server.py", "app/diagnostic/index.html"} <= index.keys():
        raise ValueError("Sauvegarde incomplète")
    for name, member in index.items():
        with archive.extractfile(member) as source:
            actual = hashlib.file_digest(source, "sha256").hexdigest()
        if actual != expected[name]:
            raise ValueError(f"Intégrité non vérifiée : {name}")
    return index


def restore(archive, index, destination):
    destination.mkdir(mode=0o700, parents=False, exist_ok=False)
    for name, member in index.items():
        target = destination / name
        target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        if target.parent == destination / "deploy/invidious-init/sql":
            target.parent.chmod(0o755)
        mode = 0o600 if name.startswith("config/") else member.mode & 0o644
        fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, mode)
        with archive.extractfile(member) as source, os.fdopen(fd, "wb") as out:
            while chunk := source.read(128 * 1024):
                out.write(chunk)


def scheduled_backup(directory, interval, keep):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    if directory.is_symlink() or directory.stat().st_mode & 0o077:
        raise ValueError("Le dossier de sauvegarde doit être privé (700)")
    lock = directory / ".scheduled.lock"
    fd = os.open(lock, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "rb") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        archives = sorted((file for file in directory.iterdir()
                           if ARCHIVE_NAME.fullmatch(file.name) and file.is_file() and not file.is_symlink()),
                          key=lambda file: file.name, reverse=True)
        if archives and time.time() - archives[0].stat().st_mtime < interval:
            return None
        with tempfile.TemporaryDirectory(dir=directory, prefix=".verification-") as staging:
            candidate = create(Path(staging))
            with tarfile.open(candidate, "r:gz") as archive:
                verified(archive)
            published = directory / candidate.name
            candidate.replace(published)
        for expired in archives[keep - 1:]:
            expired.unlink()
        return published


def run_schedule(args):
    if args.interval_hours <= 0 or args.keep < 2:
        raise ValueError("Intervalle positif et au moins deux sauvegardes nécessaires")
    interval = args.interval_hours * 3600
    while True:
        try:
            result = scheduled_backup(args.directory, interval, args.keep)
            if result:
                print(f"Sauvegarde vérifiée : {result.name}", flush=True)
        except (OSError, ValueError, tarfile.TarError) as exc:
            if args.once:
                raise
            print(f"Sauvegarde reportée : {type(exc).__name__}", flush=True)
        if args.once:
            return
        time.sleep(min(3600, interval))


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    make = commands.add_parser("create")
    make.add_argument("directory", type=Path)
    check = commands.add_parser("verify")
    check.add_argument("archive", type=Path)
    recover = commands.add_parser("restore")
    recover.add_argument("archive", type=Path)
    recover.add_argument("destination", type=Path)
    schedule = commands.add_parser("schedule")
    schedule.add_argument("directory", type=Path)
    schedule.add_argument("--interval-hours", type=int, default=168)
    schedule.add_argument("--keep", type=int, default=8)
    schedule.add_argument("--once", action="store_true")
    args = parser.parse_args()
    if args.command == "schedule":
        run_schedule(args)
        return
    if args.command == "create":
        print(create(args.directory))
        return
    with tarfile.open(args.archive, "r:gz") as archive:
        index = verified(archive)
        if args.command == "restore":
            restore(archive, index, args.destination)
        print(f"{len(index)} fichiers vérifiés")


if __name__ == "__main__":
    main()
