// Test-only extension, installed only inside an isolated headless Shell.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const UUID = 'workspace-away@lm3labs.com';
function check(value, message) {
    if (!value)
        throw new Error(message);
    console.log(`WORKSPACE_AWAY_PASS: ${message}`);
}

export default class TestDriver extends Extension {
    enable() {
        this._start = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
            this._start = null;
            this._run().catch(error => this._finish({ok: false, error: `${error}\n${error.stack}`}));
            return GLib.SOURCE_REMOVE;
        });
    }

    async _wait(seconds) {
        await new Promise(resolve => {
            this._waitId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
                this._waitId = null;
                resolve();
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    async _click(actor) {
        const pointer = (Clutter.get_default_backend?.() ?? global.stage.context.get_backend()).get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        // Let Mutter register the new device before sending its first event.
        await this._wait(1);
        const [x, y] = actor.get_transformed_position();
        const [width, height] = actor.get_transformed_size();
        check(width > 0 && height > 0 && actor.mapped, 'click target visible and allocated');
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + width / 2, y + height / 2);
        await this._wait(1);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.PRESSED);
        await this._wait(1);
        pointer.notify_button(GLib.get_monotonic_time(), 1, Clutter.ButtonState.RELEASED);
        await this._wait(1);
    }

    async _run() {
        const app = Main.extensionManager.lookup(UUID)?.stateObj;
        check(app?._button, 'extension enabled by GNOME');
        const manager = global.workspace_manager;
        const move = index => manager.get_workspace_by_index(index).activate(global.get_current_time());
        check(app._settings.get_int('threshold-minutes') === 30 &&
            app._settings.get_int('threshold-seconds') === 0, 'default remains thirty minutes and zero seconds');
        app._settings.set_int('threshold-minutes', 0);
        app._settings.set_int('threshold-seconds', 10);
        move(0);
        await this._wait(1);
        check(app._label.text === 'W1 00:00', 'home panel starts at zero');
        check(Main.panel.statusArea[UUID] === app._button, 'native panel actor registered');
        check(app._settings.get_boolean('monitoring-enabled'), 'monitoring defaults on');
        check(app._toggleIcon.icon_name === 'media-playback-stop-symbolic' &&
            app._toggle.accessible_name === 'Stop workspace monitoring', 'stop icon and accessible action');
        // Send native input, not clicked.emit(), to catch bubbling into the menu.
        Main.overview.hide();
        await this._wait(1);
        await this._click(app._toggle);
        check(!app._settings.get_boolean('monitoring-enabled') && !app._button.menu.isOpen,
            'native stop click changes setting without opening preferences menu');
        check(app._toggleIcon.icon_name === 'media-playback-start-symbolic' &&
            app._toggle.accessible_name === 'Start workspace monitoring', 'play icon and accessible action');
        await this._click(app._label);
        check(app._button.menu.isOpen && !app._settings.get_boolean('monitoring-enabled'),
            'timer opens settings menu while stopped without toggling monitoring');
        check(app._button.menu._getMenuItems()[0].label.text === 'Preferences', 'preferences action retained');
        app._button.menu.close();
        const keyboard = (Clutter.get_default_backend?.() ?? global.stage.context.get_backend()).get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        await this._wait(1);
        app._toggle.grab_key_focus();
        keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_space, Clutter.KeyState.PRESSED);
        await this._wait(1);
        keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_space, Clutter.KeyState.RELEASED);
        await this._wait(1);
        check(app._settings.get_boolean('monitoring-enabled') && !app._button.menu.isOpen,
            'keyboard play starts monitoring without opening settings');
        move(1);
        await this._wait(2);
        check(app._label.text !== 'W1 00:00', 'real workspace signal starts elapsed counter');
        check(!app._source, 'seconds threshold does not notify early');
        await this._wait(10);
        check(app._source?.notifications.length === 1, 'real ten-second timeout creates GNOME notification');
        check(app._source.notifications[0].sound === null, 'default notification is silent');
        const source = app._source;
        await this._wait(2);
        check(app._source === source && source.notifications.length === 1, 'no duplicate notification');
        await this._click(app._toggle);
        check(!app._settings.get_boolean('monitoring-enabled') && !app._source &&
            app._label.text === 'W1 00:00', 'stop resets and clears existing native notification');
        app.disable();
        app.enable();
        await this._wait(2);
        check(!app._settings.get_boolean('monitoring-enabled') && app._label.text === 'W1 00:00',
            'saved stopped state survives extension reload while away');
        app._settings.set_boolean('monitoring-enabled', true);
        check(app._label.text === 'W1 00:00' && !app._source, 'external start begins fresh absence');
        await this._wait(2);
        check(app._label.text !== 'W1 00:00' && !app._source, 'fresh absence counts without stale notification');
        move(0);
        await this._wait(1);
        check(app._label.text === 'W1 00:00' && !app._source, 'return resets and clears notification');
        move(1);
        await this._wait(2);
        check(app._label.text !== 'W1 00:00' && !app._source, 'second absence starts fresh');
        app._settings.set_int('workspace-number', 36);
        await this._wait(1);
        check(app._label.text === 'W36 N/A', 'unavailable workspace shown immediately');
        app._settings.set_int('workspace-number', 2);
        await this._wait(1);
        check(app._label.text === 'W2 00:00', 'target setting tracks new positional workspace');
        app._settings.set_int('workspace-number', 1);
        app.disable();
        check(!Main.panel.statusArea[UUID] && !app._timeout && !app._settings, 'disable removes actor, timer and settings');
        app.enable();
        check(app._label.text === 'W1 00:00', 'enable while away starts at zero');
        await this._wait(2);
        check(app._label.text !== 'W1 00:00', 'counter continues after re-enable');
        app.disable();
        await this._wait(2);
        check(!Main.panel.statusArea[UUID], 'disabled adapter stays removed after timer interval');
        this._finish({ok: true});
    }

    _finish(result) {
        GLib.file_set_contents(GLib.getenv('WORKSPACE_AWAY_RESULT'), JSON.stringify(result));
    }

    disable() {
        if (this._start)
            GLib.source_remove(this._start);
        if (this._waitId)
            GLib.source_remove(this._waitId);
        this._start = this._waitId = null;
    }
}
