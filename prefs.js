import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class WorkspaceAwayPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        // Keep the settings object alive for the lifetime of its bindings.
        window._settings = this.getSettings();
        const page = new Adw.PreferencesPage({title: 'Workspace away', icon_name: 'alarm-symbolic'});
        const group = new Adw.PreferencesGroup({
            title: 'Track one workspace',
            description: 'The counter resets when you return. Workspace numbers follow their position, not their name.',
        });
        const workspace = new Adw.SpinRow({
            title: 'Workspace number',
            subtitle: '1 is the leftmost workspace. Changing this resets the counter.',
            adjustment: new Gtk.Adjustment({lower: 1, upper: 36, step_increment: 1}),
            digits: 0,
        });
        const threshold = new Adw.SpinRow({
            title: 'Notify after minutes away',
            subtitle: 'Once per absence. Changing this keeps the elapsed time.',
            adjustment: new Gtk.Adjustment({lower: 0, upper: 1440, step_increment: 1}),
            digits: 0,
        });
        const seconds = new Adw.SpinRow({
            title: 'Additional seconds',
            subtitle: 'Added to minutes. A total of zero uses a one-second minimum.',
            adjustment: new Gtk.Adjustment({lower: 0, upper: 59, step_increment: 1}),
            digits: 0,
        });
        const sound = new Adw.SwitchRow({
            title: 'Play notification sound',
            subtitle: 'Uses the system theme and respects notification sound settings.',
        });
        window._settings.bind('workspace-number', workspace, 'value', Gio.SettingsBindFlags.DEFAULT);
        window._settings.bind('threshold-minutes', threshold, 'value', Gio.SettingsBindFlags.DEFAULT);
        window._settings.bind('threshold-seconds', seconds, 'value', Gio.SettingsBindFlags.DEFAULT);
        window._settings.bind('play-sound', sound, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(workspace);
        group.add(threshold);
        group.add(seconds);
        group.add(sound);
        page.add(group);
        window.add(page);
    }
}
