# Workspace away

A native GNOME Shell 48 and 51 extension that measures time away from one workspace. It uses GNOME's workspace events, panel and notification tray. No browser, background service or network access is required.

## License

Workspace away is free software. You may redistribute it and modify it under the terms of the [GNU General Public License](LICENSE), either version 3 of the License, or (at your option) any later version. SPDX license identifier: `GPL-3.0-or-later`.

## Behaviour

- The default target is workspace **1**, the leftmost workspace. Numbers follow workspace positions, not names or persistent workspace identities.
- The panel shows `W1 00:00` while you are on the target. Leaving starts the counter. Moving between other workspaces keeps it running. Returning resets it immediately; leaving again starts a new absence.
- The counter displays minutes and seconds, then hours as needed. Click the timer to open the panel menu and Preferences.
- Monitoring starts enabled. The button beside the timer shows **Stop** while monitoring and **Play** while stopped. Stop resets the counter to `00:00`, clears the notification and suppresses further reminders. Play starts a fresh absence if you are away, or waits until you leave the target. The timer and Preferences remain available while stopped. The button also supports keyboard activation and has an accessible Start/Stop label.
- One notification is created per absence when the threshold is reached. The default is 30 minutes and 0 seconds. Returning clears the extension's notification. Dismissing it does not create another notification during the same absence.
- Sound is off by default. When enabled, the notification uses the system's themed `message` sound. GNOME's notification settings, Do Not Disturb and volume can suppress banners or sound.
- Changing the target resets the counter. Changing the threshold preserves elapsed time and does not re-arm a notification that already fired. Lowering the threshold below the current elapsed time triggers a notification if none has fired yet.
- If the configured workspace position does not exist, the panel shows `Wn N/A` and discards the absence. Tracking starts fresh when that position exists again. The extension never creates or switches workspaces.

### Suspend and restart policy

Elapsed time uses `GLib.get_monotonic_time()`, which excludes system suspend on Linux and is unaffected by wall-clock changes. Awake time continues to count while you remain away from the target. Locking the session may disable extensions according to GNOME's session policy.

There is no persisted timer history. Disabling the extension, restarting GNOME Shell or logging out discards the counter. Enabling it while already away starts a new absence at zero only if monitoring is on. The play/stop choice remains saved by GSettings across extension reloads and logins. Stopping monitoring does not disable the extension, so Play stays available.

## Build and install

Requires GNOME Shell **48 or 51**, Python 3 and `glib-compile-schemas`. Node.js 18 or newer and npm are needed only for the local tests. There are no npm dependencies to install.

From this directory:

```sh
make check
make package
gnome-extensions install dist/workspace-away@lm3labs.com.shell-extension.zip
```

The archive contains the extension, preferences, compiled settings schema and `LICENSE`. Installation is per user in `~/.local/share/gnome-shell/extensions/workspace-away@lm3labs.com` unless `XDG_DATA_HOME` overrides the data directory.

For an update, back up the existing extension directory outside `gnome-shell/extensions` first, then use `gnome-extensions install --force` with the archive. Installing files does not prove that an already running Shell has loaded the new code.

After first installation, log out and back in when convenient if GNOME does not discover the extension. Then enable it:

```sh
gnome-extensions enable workspace-away@lm3labs.com
gnome-extensions info workspace-away@lm3labs.com
```

On Wayland, a logout/login is also the reliable way to load updated JavaScript. Do not restart or replace a running Wayland Shell. Installing this extension does not require changing workspace layouts or selecting another workspace.

### GNOME upgrades

GNOME checks the `shell-version` list in `metadata.json`. An unlisted major version is reported as **OUT OF DATE**, even if the extension is still enabled in settings. Version 3 retains GNOME 48 support and adds GNOME 51, including its changed panel click handling. It does not declare untested versions 49, 50 or future releases. Supporting another major version requires checking its APIs and running the native tests before adding it to the list. Minor updates within a listed major version do not need a new metadata entry, but can still introduce regressions. Do not disable GNOME's version checking globally.

To disable or remove it:

```sh
gnome-extensions disable workspace-away@lm3labs.com
gnome-extensions uninstall workspace-away@lm3labs.com
```

Uninstalling does not delete the saved GSettings values.

## Settings

Open the panel menu's **Preferences** entry, or run:

```sh
gnome-extensions prefs workspace-away@lm3labs.com
```

| Setting | Default | Allowed values |
| --- | --- | --- |
| Monitoring enabled, controlled by the panel Play/Stop button | On | On or off |
| Workspace number | 1 | 1 to 36, one-based position |
| Notify after minutes away | 30 | 0 to 1440 minutes |
| Additional seconds | 0 | 0 to 59 seconds, added to minutes |
| Play notification sound | Off | On or off |

Version 4 adds seconds without changing existing saved minutes or the default duration. Set minutes to `0` for a subminute reminder, such as `0` minutes and `15` seconds. A total of zero uses a one-second minimum without rewriting either setting. Notifications fire on the next timer tick at or after the threshold, not with subsecond precision.

Preferences apply immediately. Advanced users can use the extension-local schema:

```sh
schema_dir="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/workspace-away@lm3labs.com/schemas"
gsettings --schemadir "$schema_dir" set org.gnome.shell.extensions.workspace-away workspace-number 1
gsettings --schemadir "$schema_dir" set org.gnome.shell.extensions.workspace-away threshold-minutes 30
gsettings --schemadir "$schema_dir" set org.gnome.shell.extensions.workspace-away threshold-seconds 0
gsettings --schemadir "$schema_dir" set org.gnome.shell.extensions.workspace-away play-sound false
gsettings --schemadir "$schema_dir" set org.gnome.shell.extensions.workspace-away monitoring-enabled true
```

## Verification

`make check` runs deterministic timer, adapter and preferences tests, builds and inspects the archive, checks schema defaults and ranges, and validates JavaScript syntax. Those adapter tests mock native APIs; they do not replace a GNOME runtime test.

GitHub Actions runs `make check` and `make package` on pull requests and pushes to `main`. A separate, mandatory native job runs the runtime and preferences tests below in Debian 13 with GNOME 48, Mesa software rendering and two renderer threads. JavaScript tests use at most two workers. Native failures fail CI; they are not skipped or replaced by mocks.

The native test image pins its Debian base digest and signed package repositories to the snapshot in `tests/ci/debian.sources`. Update those pins deliberately when refreshing the test environment; the runner rejects Shell versions not declared in the extension metadata. CI remains pinned to GNOME 48; GNOME 51 also needs the native test on a GNOME 51 installation. Reproduce the hosted native test from this directory with Docker:

```sh
docker build --tag workspace-away-native --file tests/ci/Dockerfile .
docker run --rm --network none --cpus 2 workspace-away-native
```

The container uses its own system bus and GNOME's stock non-systemd login manager, and runs Shell as an unprivileged user. It needs no privileged mode, host display, host D-Bus socket or GPU. Scratch files stay under the container user's cache. This tests native behavior, not audible playback or physical suspend. These jobs run on applicable PR events; repository branch-protection requirements are managed separately.

On a machine with GNOME Shell 48 or 51, GJS, GTK4/libadwaita, `dbus-run-session`, Bubblewrap and software-rendering support, run from this directory:

```sh
test_root=$(mktemp -d "${XDG_CACHE_HOME:-$HOME/.cache}/workspace-away-test-XXXXXXXX")
cp -a . "$test_root/app"
mkdir -p "$test_root/cache/tmp"
bwrap --ro-bind / / --tmpfs /run --tmpfs /tmp --tmpfs /home \
  --dev /dev --proc /proc --unshare-all --die-with-parent \
  --bind "$test_root/app" /home/app --bind "$test_root/cache" /home/cache \
  --clearenv --setenv PATH /usr/bin:/bin --setenv HOME /home/cache \
  --setenv XDG_CACHE_HOME /home/cache --setenv TMPDIR /home/cache/tmp \
  --setenv LP_NUM_THREADS 2 --chdir /home/app \
  dbus-run-session -- sh -ec \
  'export DBUS_SYSTEM_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS"; exec python3 tests/runtime_smoke.py'
```

This starts a separate headless GNOME Shell with private system and session buses, display, home, settings and XDG directories under the user's cache. Bubblewrap hides the host runtime sockets and systemd session state, and disables network access. Do not run the Python runner alone on a live desktop: its private session bus does not isolate the host system bus. The command above does not install into, restart, or change workspaces in the live desktop. Allow about two minutes. It tests real panel actors, pointer and keyboard activation without menu conflicts, persisted monitoring state, workspace events, a real ten-second notification, stop/reset/restart/cleanup, and native GTK preferences with bidirectional GSettings bindings. Missing desktop services can produce warnings in this isolated environment. It does not test audible playback or physically suspend the machine. The copied source and package remain in `$test_root` for inspection.

The preferences test loads GNOME's real preferences module. Standalone GJS needs the private `Shew-0.typelib` and shared library paths that GNOME's launcher normally supplies. The runner checks `/usr/lib/gnome-shell` and `/usr/lib64/gnome-shell`. If the distribution uses another location, add `--setenv GNOME_SHELL_LIBDIR /path/to/gnome-shell` to the Bubblewrap options above; `--clearenv` intentionally discards variables from the outer environment. The GNOME Extensions resource bundle is expected at `/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource`. Missing native dependencies fail the test rather than skip it.
