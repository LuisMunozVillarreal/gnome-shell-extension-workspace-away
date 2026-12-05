"""Build a dependency-free GNOME extension archive with a compiled schema."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
UUID = "workspace-away@lm3labs.com"
SCHEMA = "org.gnome.shell.extensions.workspace-away.gschema.xml"


def main():
    output = ROOT / "dist" / f"{UUID}.shell-extension.zip"
    output.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="workspace-away-build-") as directory:
        stage = Path(directory)
        for name in ("extension.js", "timer.js", "prefs.js", "metadata.json", "LICENSE"):
            shutil.copy2(ROOT / name, stage / name)
        (stage / "schemas").mkdir()
        shutil.copy2(ROOT / "schemas" / SCHEMA, stage / "schemas" / SCHEMA)
        subprocess.run(["glib-compile-schemas", "--strict", str(stage / "schemas")], check=True)
        # Fixed timestamps and permissions make identical inputs reproducible.
        with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(stage.rglob("*")):
                if path.is_file():
                    info = zipfile.ZipInfo(path.relative_to(stage).as_posix(), (2026, 1, 1, 0, 0, 0))
                    info.compress_type = zipfile.ZIP_DEFLATED
                    info.external_attr = 0o100644 << 16
                    archive.writestr(info, path.read_bytes())
    print(output)


if __name__ == "__main__":
    main()
