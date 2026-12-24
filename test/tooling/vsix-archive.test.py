import hashlib
import json
import os
import stat
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


SCRIPT = Path("scripts/unpack-vsix-artifact.py").resolve()
MANIFEST = json.loads(Path("package.json").read_text(encoding="utf-8"))
VSIX = f"{MANIFEST['name']}-{MANIFEST['version']}.vsix"
PACKAGE = b"sample VSIX bytes"
DIGEST = hashlib.sha256(PACKAGE).hexdigest()
SIDECAR = f"{DIGEST}  {VSIX}\n".encode("ascii")


class ArchiveTest(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.download = self.root / "download"
        self.download.mkdir()
        (self.root / "package.json").write_text(json.dumps({
            "name": MANIFEST["name"], "version": MANIFEST["version"],
        }), encoding="utf-8")

    def archive(self, entries):
        with ZipFile(self.download / "candidate-vsix.zip", "w", ZIP_DEFLATED) as archive:
            for name, contents in entries:
                # The default Python writer records an unspecified Unix type.
                # Match GitHub's Unix regular-file attributes explicitly.
                entry = name if isinstance(name, ZipInfo) else ZipInfo(name)
                if not entry.external_attr:
                    entry.create_system = 3
                    entry.external_attr = (stat.S_IFREG | 0o644) << 16 | 0x20
                archive.writestr(entry, contents, compress_type=ZIP_DEFLATED)

    def invoke(self, expected=DIGEST):
        return subprocess.run([sys.executable, SCRIPT, self.download], cwd=self.root,
                              env={**os.environ, "EXPECTED_VSIX_SHA256": expected},
                              capture_output=True, text=True, check=False)

    def rejected(self):
        self.assertNotEqual(self.invoke().returncode, 0)
        self.assertFalse((self.root / VSIX).exists())
        self.assertFalse((self.root / (VSIX + ".sha256")).exists())

    def test_extracts_only_verified_regular_files(self):
        self.archive([(VSIX, PACKAGE), (VSIX + ".sha256", SIDECAR)])
        result = self.invoke()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.root / VSIX).read_bytes(), PACKAGE)
        self.assertEqual((self.root / (VSIX + ".sha256")).read_bytes(), SIDECAR)
        self.assertNotEqual(self.invoke().returncode, 0)
        self.assertEqual((self.root / VSIX).read_bytes(), PACKAGE)

    def test_rejects_bad_names_extra_and_duplicate_entries(self):
        for entries in [[("../" + VSIX, PACKAGE)], [("folder/" + VSIX, PACKAGE)],
                        [("folder\\" + VSIX, PACKAGE)], [("/" + VSIX, PACKAGE)],
                        [(VSIX, PACKAGE), ("extra.txt", b"extra")], []]:
            with self.subTest(entries=entries):
                self.archive(entries + [(VSIX + ".sha256", SIDECAR)])
                self.rejected()
        with self.assertWarnsRegex(UserWarning, "Duplicate name:"):
            self.archive([(VSIX, PACKAGE), (VSIX, PACKAGE), (VSIX + ".sha256", SIDECAR)])
        self.rejected()

    def test_rejects_symlink_directory_and_oversized_entries(self):
        for mode, attr, content in [(stat.S_IFLNK, 0, b"target"), (stat.S_IFDIR, 0x10, b""),
                                     (stat.S_IFREG, 0, b"x" * (16 * 1024 * 1024 + 1))]:
            with self.subTest(mode=mode):
                entry = ZipInfo(VSIX)
                entry.create_system = 3
                entry.external_attr = (mode << 16) | attr
                self.archive([(entry, content), (VSIX + ".sha256", SIDECAR)])
                self.rejected()

    def test_rejects_hash_mismatch_wrong_sidecar_and_extra_download(self):
        self.archive([(VSIX, b"other bytes"), (VSIX + ".sha256", SIDECAR)])
        self.rejected()
        self.archive([(VSIX, PACKAGE), (VSIX + ".sha256", SIDECAR.replace(b"  ", b" "))])
        self.rejected()
        self.archive([(VSIX, PACKAGE), (VSIX + ".sha256", SIDECAR)])
        self.assertNotEqual(self.invoke("").returncode, 0)
        (self.download / "extra").touch()
        self.rejected()


if __name__ == "__main__":
    unittest.main()
