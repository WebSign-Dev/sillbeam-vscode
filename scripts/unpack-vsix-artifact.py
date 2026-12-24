import hashlib
import json
import os
import re
import stat
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile


MAX_VSIX_BYTES = 16 * 1024 * 1024
MAX_ARCHIVE_BYTES = 32 * 1024 * 1024
MAX_SIDECAR_BYTES = 512


def is_regular(entry):
    mode = stat.S_IFMT(entry.external_attr >> 16)
    if entry.external_attr & 0x410 or entry.is_dir():
        return False
    return mode == stat.S_IFREG or (entry.create_system == 0 and mode == 0)


def unpack(download_dir):
    if not stat.S_ISDIR(download_dir.lstat().st_mode):
        raise ValueError("Artifact download path must be a directory")
    [archive] = list(download_dir.iterdir())
    archive_stat = archive.lstat()
    if not stat.S_ISREG(archive_stat.st_mode) or not 0 < archive_stat.st_size <= MAX_ARCHIVE_BYTES:
        raise ValueError("Expected one regular, size-bounded artifact ZIP")

    manifest = json.loads(Path("package.json").read_text(encoding="utf-8"))
    filename = f"{manifest['name']}-{manifest['version']}.vsix"
    if not re.fullmatch(r"[a-z0-9][a-z0-9._-]*\.vsix", filename):
        raise ValueError("Invalid VSIX filename")
    sidecar = filename + ".sha256"
    limits = {filename: MAX_VSIX_BYTES, sidecar: MAX_SIDECAR_BYTES}
    expected = os.environ.get("EXPECTED_VSIX_SHA256", "")
    if not re.fullmatch(r"[a-f0-9]{64}", expected):
        raise ValueError("Missing or invalid package-build SHA-256")

    with ZipFile(archive) as package:
        entries = package.infolist()
        if sorted(entry.orig_filename for entry in entries) != sorted(limits):
            raise ValueError("Expected exactly the VSIX and its SHA-256 sidecar")
        for entry in entries:
            if not (is_regular(entry) and 0 < entry.file_size <= limits[entry.filename]
                    and entry.compress_type in (ZIP_STORED, ZIP_DEFLATED)
                    and not entry.flag_bits & 1):
                raise ValueError("Invalid VSIX archive entry")
        with package.open(filename) as stream:
            vsix = stream.read(MAX_VSIX_BYTES + 1)
        with package.open(sidecar) as stream:
            digest_record = stream.read(MAX_SIDECAR_BYTES + 1)
    if hashlib.sha256(vsix).hexdigest() != expected or digest_record != f"{expected}  {filename}\n".encode("ascii"):
        raise ValueError("VSIX or sidecar SHA-256 differs from the verified build")

    if any(os.path.lexists(file) for file in limits):
        raise ValueError("VSIX destination files must not exist")
    for file, contents in ((filename, vsix), (sidecar, digest_record)):
        with Path(file).open("xb") as destination:
            destination.write(contents)


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "--prepare":
            Path(sys.argv[2]).mkdir()
        elif len(sys.argv) == 2:
            unpack(Path(sys.argv[1]))
        else:
            raise ValueError("Usage: unpack-vsix-artifact.py [--prepare] DOWNLOAD_DIR")
    except (OSError, ValueError, BadZipFile) as error:
        sys.exit(f"VSIX artifact: {error}")
