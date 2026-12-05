"""Exercise the distributable rather than only inspecting build source."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
UUID = "workspace-away@lm3labs.com"
SCHEMA = "org.gnome.shell.extensions.workspace-away"


class PackageTests(unittest.TestCase):
    def test_package_contains_runtime_files_license_and_working_schema(self):
        subprocess.run(["python3", "tools/package.py"], cwd=ROOT, check=True)
        archive = ROOT / "dist" / f"{UUID}.shell-extension.zip"
        with zipfile.ZipFile(archive) as package:
            self.assertEqual(set(package.namelist()), {
                "extension.js", "timer.js", "prefs.js", "metadata.json", "LICENSE",
                f"schemas/{SCHEMA}.gschema.xml", "schemas/gschemas.compiled",
            })
            self.assertEqual(package.read("LICENSE"), (ROOT / "LICENSE").read_bytes())
            metadata = json.loads(package.read("metadata.json"))
            self.assertEqual(metadata["uuid"], UUID)
            self.assertEqual(metadata["shell-version"], ["48", "51"])
            self.assertEqual(metadata["version"], 4)
            self.assertEqual(metadata["settings-schema"], SCHEMA)
            with tempfile.TemporaryDirectory(prefix="workspace-away-test-") as directory:
                package.extractall(directory)
                def get(key):
                    return subprocess.check_output([
                        "gsettings", "--schemadir", f"{directory}/schemas", "get", SCHEMA, key,
                    ], env={**__import__('os').environ, "GSETTINGS_BACKEND": "memory"}, text=True).strip()
                self.assertEqual(get("workspace-number"), "1")
                self.assertEqual(get("threshold-minutes"), "30")
                self.assertEqual(get("threshold-seconds"), "0")
                self.assertEqual(get("play-sound"), "false")
                self.assertEqual(get("monitoring-enabled"), "true")
                for key, value in [("workspace-number", "0"), ("workspace-number", "37"),
                                   ("threshold-minutes", "-1"), ("threshold-minutes", "1441"),
                                   ("threshold-seconds", "-1"), ("threshold-seconds", "60")]:
                    result = subprocess.run([
                        "gsettings", "--schemadir", f"{directory}/schemas", "set", SCHEMA, key, value,
                    ], capture_output=True, text=True)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn("outside of the valid range", result.stderr)


if __name__ == "__main__":
    unittest.main()
