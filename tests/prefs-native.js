import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio.Resource.load('/usr/share/gnome-shell/org.gnome.Shell.Extensions.src.gresource')._register();
const path = ARGV[0];
const {default: Preferences} = await import(GLib.filename_to_uri(`${path}/prefs.js`, null));
const [, bytes] = GLib.file_get_contents(`${path}/metadata.json`);
const metadata = JSON.parse(new TextDecoder().decode(bytes));
metadata.path = path;
metadata.dir = Gio.File.new_for_path(path);
Adw.init();
const window = new Adw.PreferencesWindow();
new Preferences(metadata).fillPreferencesWindow(window);
const rows = [];
function visit(widget) {
    if (widget instanceof Adw.SpinRow || widget instanceof Adw.SwitchRow)
        rows.push(widget);
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        visit(child);
}
visit(window);
if (rows.length !== 4)
    throw new Error(`Expected four native preference rows, found ${rows.length}`);
const [workspace, threshold, seconds, sound] = rows;
workspace.value = 3;
threshold.value = 0;
seconds.value = 15;
sound.active = true;
if (window._settings.get_int('workspace-number') !== 3 ||
    window._settings.get_int('threshold-minutes') !== 0 ||
    window._settings.get_int('threshold-seconds') !== 15 ||
    !window._settings.get_boolean('play-sound'))
    throw new Error('Native preference bindings did not update GSettings');
window._settings.set_int('workspace-number', 2);
window._settings.set_int('threshold-minutes', 42);
window._settings.set_int('threshold-seconds', 59);
if (workspace.value !== 2 || threshold.value !== 42 || seconds.value !== 59)
    throw new Error('GSettings did not update the native preference row');
window.destroy();
const reopened = new Adw.PreferencesWindow();
new Preferences(metadata).fillPreferencesWindow(reopened);
rows.length = 0;
visit(reopened);
if (rows[1].value !== 42 || rows[2].value !== 59)
    throw new Error('Minutes and seconds did not survive reopening preferences');
reopened.destroy();
print('PASS: native GTK4/libadwaita preferences and bidirectional GSettings bindings');
