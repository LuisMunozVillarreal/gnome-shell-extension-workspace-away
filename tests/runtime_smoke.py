"""Run a supported GNOME version on a private bus/display/settings tree.

Requires gnome-shell, gjs, dbus-run-session and the app's built archive.
Run: python3 tests/runtime_smoke.py
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

ROOT = Path(__file__).resolve().parents[1]
UUID = "workspace-away@lm3labs.com"
DRIVER = "workspace-away-test@example.invalid"


def session(directory):
    directory = Path(directory)
    for schema, key, value in [
        ("org.gnome.shell", "enabled-extensions", f"['{UUID}', '{DRIVER}']"),
        ("org.gnome.shell", "disable-user-extensions", "false"),
        ("org.gnome.mutter", "dynamic-workspaces", "false"),
        ("org.gnome.desktop.wm.preferences", "num-workspaces", "3"),
        ("org.gnome.desktop.notifications", "show-banners", "false"),
    ]:
        subprocess.run(["gsettings", "set", schema, key, value], check=True)
    log = directory / "shell.log"
    result = directory / "result.json"
    with log.open("w") as output:
        shell = subprocess.Popen([
            "gnome-shell", "--headless", "--wayland", "--no-x11",
            "--virtual-monitor", "1024x768", "--wayland-display", "workspace-away-test",
        ], stdout=output, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 110
            while not result.exists():
                if shell.poll() is not None:
                    raise RuntimeError(f"Headless Shell exited with {shell.returncode}")
                if time.monotonic() > deadline:
                    raise RuntimeError("Timed out waiting for native extension test")
                time.sleep(0.5)
            verdict = json.loads(result.read_text())
            if not verdict["ok"]:
                raise RuntimeError(verdict["error"])
            extension = directory / "data/gnome-shell/extensions" / UUID
            # GNOME's preferences launcher adds its private Shew typelib and
            # library paths. A standalone gjs invocation needs the same setup.
            candidates = [Path(os.environ["GNOME_SHELL_LIBDIR"])] if os.environ.get(
                "GNOME_SHELL_LIBDIR") else [Path("/usr/lib/gnome-shell"), Path("/usr/lib64/gnome-shell")]
            libdir = next((path for path in candidates
                           if (path / "girepository-1.0/Shew-0.typelib").is_file()), None)
            if libdir is None:
                raise RuntimeError("Cannot locate Shew-0.typelib; set GNOME_SHELL_LIBDIR")
            prefs_env = dict(os.environ)
            for key, path in [("GI_TYPELIB_PATH", libdir / "girepository-1.0"),
                              ("LD_LIBRARY_PATH", libdir)]:
                prefs_env[key] = os.pathsep.join(filter(None, [str(path), prefs_env.get(key)]))
            subprocess.run(["gjs", "-m", str(ROOT / "tests/prefs-native.js"), str(extension)],
                           env=prefs_env, check=True, timeout=20)
            print("PASS: native GNOME extension runtime", flush=True)
        finally:
            shell.terminate()
            try:
                shell.wait(timeout=10)
            except subprocess.TimeoutExpired:
                shell.kill()
                shell.wait()
            print(log.read_text(), flush=True)


def main():
    version = subprocess.check_output(["gnome-shell", "--version"], text=True).strip()
    supported = json.loads((ROOT / "metadata.json").read_text())["shell-version"]
    if not any(version.startswith(f"GNOME Shell {major}.") for major in supported):
        raise RuntimeError(f"This test targets GNOME {', '.join(supported)}, found {version}")
    print(version, flush=True)
    subprocess.run(["python3", str(ROOT / "tools/package.py")], check=True)
    # No fallback to the system temp dir: all artifacts stay under the user cache.
    cache = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache"))
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="workspace-away-runtime-", dir=cache) as temp:
        directory = Path(temp)
        for name in ("home", "data", "config", "cache", "runtime"):
            (directory / name).mkdir(mode=0o700)
        extensions = directory / "data/gnome-shell/extensions"
        extension = extensions / UUID
        extension.mkdir(parents=True)
        with zipfile.ZipFile(ROOT / "dist" / f"{UUID}.shell-extension.zip") as archive:
            archive.extractall(extension)
        driver = extensions / DRIVER
        driver.mkdir()
        shutil.copy2(ROOT / "tests/runtime-driver.js", driver / "extension.js")
        (driver / "metadata.json").write_text(json.dumps({
            "uuid": DRIVER, "name": "Workspace away runtime test",
            "description": "Isolated test only", "shell-version": supported,
        }))
        env = {**os.environ, "HOME": str(directory / "home"),
               "XDG_DATA_HOME": str(directory / "data"),
               "XDG_CONFIG_HOME": str(directory / "config"),
               "XDG_CACHE_HOME": str(directory / "cache"),
               "XDG_RUNTIME_DIR": str(directory / "runtime"),
               "GSETTINGS_BACKEND": "keyfile", "LIBGL_ALWAYS_SOFTWARE": "1",
               "WAYLAND_DISPLAY": "workspace-away-test", "GDK_BACKEND": "wayland",
               "WORKSPACE_AWAY_RESULT": str(directory / "result.json")}
        for key in ("DBUS_SESSION_BUS_ADDRESS", "DISPLAY", "SESSION_MANAGER"):
            env.pop(key, None)
        subprocess.run(["dbus-run-session", "--", sys.executable, str(Path(__file__).resolve()),
                        "--session", str(directory)], env=env, check=True, timeout=150)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--session":
        session(sys.argv[2])
    else:
        main()
