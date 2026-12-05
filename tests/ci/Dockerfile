# Debian 13 ships GNOME 48. Pin both the base image and package snapshot.
FROM debian:trixie-slim@sha256:a29215f6a35e51e22adffa17f89e9d2ef06214e64a2bad10d765c46aea49f11f

RUN rm /etc/apt/sources.list.d/debian.sources
COPY tests/ci/debian.sources /etc/apt/sources.list.d/debian.sources
RUN apt-get -o Acquire::Retries=3 update \
    && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y --no-install-recommends \
        dbus-daemon gnome-shell gnome-shell-extension-prefs libgl1-mesa-dri python3 \
    && rm -rf /var/lib/apt/lists/* \
    && gnome-shell --version \
    && useradd --create-home --uid 1000 gnome \
    && mkdir -p /home/gnome/.cache/scratch /run/dbus \
    && chown -R gnome:gnome /home/gnome

ENV HOME=/home/gnome \
    XDG_CACHE_HOME=/home/gnome/.cache \
    TMPDIR=/home/gnome/.cache/scratch \
    LIBGL_ALWAYS_SOFTWARE=1 \
    LP_NUM_THREADS=2
WORKDIR /app
# Copy only source inputs: never test an untracked archive from the build host.
COPY --chown=gnome:gnome extension.js prefs.js timer.js metadata.json LICENSE ./
COPY --chown=gnome:gnome schemas ./schemas
COPY --chown=gnome:gnome tools ./tools
COPY --chown=gnome:gnome tests/runtime_smoke.py tests/prefs-native.js tests/runtime-driver.js ./tests/
# Package postinst scripts create /run/systemd/seats, but this container does
# not boot systemd/logind. Remove that stale runtime state so stock GNOME uses
# its non-systemd login manager instead of attempting a nonexistent logind.
RUN chown gnome:gnome /app && rm -rf /run/systemd

# Shell needs a system bus, but neither bus is shared with the runner. Only the
# bus starts as root; the Shell and preferences execute as an ordinary user.
CMD ["sh", "-ec", "dbus-daemon --system --fork; exec runuser -u gnome -- python3 tests/runtime_smoke.py"]
