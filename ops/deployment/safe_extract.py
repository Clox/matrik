#!/usr/bin/env python3
"""Extract a verifier-produced release archive without links or special files."""

from __future__ import annotations

import os
import pathlib
import sys
import tarfile

MAX_MEMBERS = 250_000
MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024


def fail(message: str) -> None:
    raise RuntimeError(message)


def safe_extract(archive_path: pathlib.Path, destination: pathlib.Path) -> int:
    if destination.is_symlink() or not destination.is_dir() or any(destination.iterdir()):
        fail("Releaseutdragning kräver en ny, tom stagingkatalog.")
    with tarfile.open(archive_path, "r:*") as archive:
        members = archive.getmembers()
        if len(members) > MAX_MEMBERS:
            fail("Releasearkivet innehåller för många poster.")
        normalized: dict[str, tarfile.TarInfo] = {}
        total_bytes = 0
        for member in members:
            raw = member.name
            if not isinstance(raw, str) or "\x00" in raw or raw.startswith("/"):
                fail("Releasearkivet innehåller en ogiltig sökväg.")
            name = (raw[2:] if raw.startswith("./") else raw).rstrip("/")
            parts = pathlib.PurePosixPath(name).parts
            if not name or any(part in ("", ".", "..") for part in parts):
                fail("Releasearkivet försökte lämna stagingkatalogen.")
            if not (member.isdir() or member.isfile()):
                fail("Releasearkivet innehåller en länk eller specialfil.")
            if name in normalized:
                fail("Releasearkivet innehåller dubbla sökvägar.")
            normalized[name] = member
            if member.isfile():
                total_bytes += member.size
                if member.size < 0 or total_bytes > MAX_TOTAL_BYTES:
                    fail("Releasearkivet överskrider storleksgränsen.")

        for name, member in normalized.items():
            parts = pathlib.PurePosixPath(name).parts
            for index in range(1, len(parts)):
                parent = "/".join(parts[:index])
                if parent in normalized and not normalized[parent].isdir():
                    fail("Releasearkivet har en fil som förälder till en annan sökväg.")

        for name, member in sorted(normalized.items(), key=lambda item: (len(pathlib.PurePosixPath(item[0]).parts), item[0])):
            output = destination.joinpath(*pathlib.PurePosixPath(name).parts)
            if member.isdir():
                output.mkdir(mode=0o755, parents=True, exist_ok=True)
                continue
            output.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
            flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL
            if hasattr(os, "O_NOFOLLOW"):
                flags |= os.O_NOFOLLOW
            mode = 0o755 if member.mode & 0o111 else 0o644
            descriptor = os.open(output, flags, mode)
            source = archive.extractfile(member)
            if source is None:
                os.close(descriptor)
                fail("Releasefilen kunde inte läsas ur arkivet.")
            with source, os.fdopen(descriptor, "wb") as target:
                while True:
                    block = source.read(1024 * 1024)
                    if not block:
                        break
                    target.write(block)
        return len(members)


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3:
            fail("Använd safe_extract.py ARKIV TOM_KATALOG.")
        count = safe_extract(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]))
        print(count)
    except Exception as error:  # noqa: BLE001 - command boundary reports one concise failure.
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
