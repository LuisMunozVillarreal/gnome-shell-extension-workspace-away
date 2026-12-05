import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {AwayTimer, formatElapsed} from '../timer.js';

// Replace only native imports. Exercise the real adapter with deterministic
// signals and clock; tests/runtime_smoke.py covers the actual GNOME APIs.
function setup({gestures = false} = {}) {
    class ClickGesture {}
    class Signals {
        callbacks = new Map();
        next = 1;
        connect(name, callback) {
            const id = this.next++;
            this.callbacks.set(id, {name, callback});
            return id;
        }
        disconnect(id) { assert.ok(this.callbacks.delete(id)); }
        emit(name) {
            for (const entry of [...this.callbacks.values()]) {
                if (entry.name === name)
                    entry.callback(this);
            }
        }
    }
    const settings = new Signals();
    settings.values = {'workspace-number': 1, 'threshold-minutes': 1, 'threshold-seconds': 0, 'play-sound': false, 'monitoring-enabled': true};
    settings.get_int = key => settings.values[key];
    settings.get_boolean = key => settings.values[key];
    settings.set_boolean = (key, value) => { settings.values[key] = value; settings.emit('changed'); };
    const manager = new Signals();
    manager.n_workspaces = 3;
    manager.active = 0;
    manager.get_active_workspace_index = () => manager.active;
    const sources = new Map();
    let sourceId = 1;
    let now = 0;
    const GLib = {
        PRIORITY_DEFAULT: 0, SOURCE_CONTINUE: true,
        get_monotonic_time: () => now * 1_000_000,
        timeout_add_seconds(priority, seconds, callback) {
            assert.equal(seconds, 1);
            const id = sourceId++;
            sources.set(id, callback);
            return id;
        },
        source_remove(id) { assert.ok(sources.delete(id)); },
    };
    class Actor extends Signals {
        constructor(properties = {}) { super(); Object.assign(this, properties); }
        set_text(text) { this.text = text; }
        children = [];
        actions = [];
        get_actions() { return [...this.actions]; }
        add_action(action) { this.actions.push(action); }
        remove_action(action) { this.actions.splice(this.actions.indexOf(action), 1); }
        add_child(child) { this.child = child; this.children.push(child); }
        destroy() { this.destroyed = true; this.emit('destroy'); }
    }
    class Button extends Actor {
        menu = {addAction() {}};
        constructor(...args) {
            super(...args);
            if (gestures)
                this.add_action(new ClickGesture());
        }
    }
    class Source extends Actor {
        notifications = [];
        addNotification(notification) { this.notifications.push(notification); }
    }
    class Sound {
        constructor(file, name) { this.name = name; }
    }
    const tray = [];
    const panel = [];
    const Main = {
        panel: {addToStatusArea(uuid, actor) { panel.push(actor); }},
        messageTray: {add(source) { tray.push(source); }},
    };
    class Extension {
        uuid = 'workspace-away@lm3labs.com';
        getSettings() { return settings; }
        openPreferences() {}
    }
    const dependencies = {
        GLib, St: {Label: Actor, BoxLayout: Actor, Button: Actor, Icon: Actor},
        Clutter: {ActorAlign: {CENTER: 0}, ...(gestures ? {ClickGesture} : {})},
        Main, PanelMenu: {Button},
        MessageTray: {Source, Notification: Actor, Sound},
        Extension, AwayTimer, formatElapsed, global: {workspace_manager: manager},
    };
    const code = readFileSync(new URL('../extension.js', import.meta.url), 'utf8')
        .replace(/^import .*;\n/gm, '').replace('export default', 'return');
    const Constructor = new Function(...Object.keys(dependencies), code)(...Object.values(dependencies));
    const extension = new Constructor();
    return {
        extension, settings, manager, sources, tray, panel,
        tick(time) { now = time; for (const callback of sources.values()) callback(); },
        move(index) { manager.active = index; manager.emit('active-workspace-changed'); },
        set(key, value) { settings.values[key] = value; settings.emit('changed'); },
    };
}

test('seconds settings reach the timer and changes preserve elapsed time', () => {
    const h = setup();
    h.set('threshold-minutes', 0);
    h.set('threshold-seconds', 30);
    h.extension.enable();
    h.move(1);
    h.tick(10);
    assert.equal(h.tray.length, 0);
    h.set('threshold-seconds', 10);
    assert.equal(h.extension._label.text, 'W1 00:10');
    assert.equal(h.tray.length, 1);
    h.set('threshold-seconds', 1);
    h.tick(60);
    assert.equal(h.tray[0].notifications.length, 1);
    h.extension.disable();
});

test('gesture-based panel menu is limited to the timer, not the play/stop child', () => {
    const h = setup({gestures: true});
    h.extension.enable();
    assert.equal(h.extension._button.get_actions().length, 0);
    assert.equal(h.extension._label.get_actions().length, 1);
    assert.equal(h.extension._label.reactive, true);
    h.extension.disable();
});

test('panel stop clears the absence and play starts a fresh one while away', () => {
    const h = setup();
    h.extension.enable();
    const toggle = h.extension._toggle;
    assert.ok(toggle, 'visible monitoring control exists');
    assert.equal(toggle.child.icon_name, 'media-playback-stop-symbolic');
    assert.equal(toggle.accessible_name, 'Stop workspace monitoring');
    h.move(1);
    h.tick(60);
    toggle.emit('clicked');
    assert.equal(h.settings.values['monitoring-enabled'], false);
    assert.equal(h.tray[0].destroyed, true);
    assert.equal(h.extension._label.text, 'W1 00:00');
    assert.match(h.extension._button.accessible_name, /stopped/);
    assert.equal(toggle.child.icon_name, 'media-playback-start-symbolic');
    assert.equal(toggle.accessible_name, 'Start workspace monitoring');
    h.tick(500);
    h.set('threshold-minutes', 2);
    h.set('workspace-number', 3);
    h.move(0);
    h.move(1);
    assert.equal(h.extension._label.text, 'W3 00:00');
    assert.equal(h.tray.length, 1);
    assert.equal(h.panel[0].destroyed, undefined, 'extension stays loaded');
    toggle.emit('clicked');
    assert.equal(h.settings.values['monitoring-enabled'], true);
    assert.equal(h.extension._label.text, 'W3 00:00');
    h.tick(619);
    assert.equal(h.tray.length, 1);
    h.tick(620);
    assert.equal(h.tray.length, 2);
    h.extension.disable();
});

test('saved stop survives reload and external settings updates the control', () => {
    const h = setup();
    h.set('monitoring-enabled', false);
    h.move(1);
    h.extension.enable();
    h.tick(1000);
    assert.equal(h.extension._label.text, 'W1 00:00');
    assert.equal(h.extension._toggle.accessible_name, 'Start workspace monitoring');
    assert.equal(h.tray.length, 0);
    h.extension.disable();
    h.extension.enable();
    h.tick(2000);
    assert.equal(h.tray.length, 0);
    h.set('monitoring-enabled', true);
    assert.equal(h.extension._toggle.accessible_name, 'Stop workspace monitoring');
    h.tick(2059);
    assert.equal(h.tray.length, 0);
    h.tick(2060);
    assert.equal(h.tray.length, 1);
    h.set('monitoring-enabled', false);
    assert.equal(h.tray[0].destroyed, true);
    h.move(0);
    h.extension._toggle.emit('clicked');
    h.tick(3000);
    assert.equal(h.extension._label.text, 'W1 00:00');
    assert.equal(h.tray.length, 1, 'starting on target stays at zero');
    h.move(1);
    h.tick(3060);
    assert.equal(h.tray.length, 2);
    h.extension.disable();
});

test('notification is once per absence with optional sound and source cleanup', () => {
    const h = setup();
    h.extension.enable();
    h.move(1);
    h.tick(60);
    assert.equal(h.tray.length, 1);
    assert.equal(h.tray[0].notifications.length, 1);
    assert.equal(h.tray[0].notifications[0].sound, null);
    h.tick(100);
    h.set('play-sound', true);
    h.set('threshold-minutes', 2);
    h.tick(200);
    assert.equal(h.tray[0].notifications.length, 1);
    h.move(0);
    assert.equal(h.tray[0].destroyed, true);
    h.move(1);
    h.tick(320);
    assert.equal(h.tray[1].notifications[0].sound.name, 'message');
    // Shell can destroy a source when its last notification is dismissed.
    h.tray[1].destroy();
    h.move(0);
    h.move(1);
    h.tick(440);
    assert.equal(h.tray.length, 3);
    h.extension.disable();
    assert.equal(h.tray[2].destroyed, true);
});

test('settings and workspace count changes refresh immediately without switching', () => {
    const h = setup();
    h.extension.enable();
    h.move(1);
    h.tick(60);
    h.set('workspace-number', 3);
    assert.equal(h.tray[0].destroyed, true);
    assert.equal(h.extension._label.text, 'W3 00:00');
    h.manager.n_workspaces = 2;
    h.manager.emit('notify::n-workspaces');
    assert.equal(h.extension._label.text, 'W3 N/A');
    h.tick(500);
    assert.equal(h.tray.length, 1);
    h.manager.n_workspaces = 3;
    h.manager.emit('notify::n-workspaces');
    assert.equal(h.extension._label.text, 'W3 00:00');
    assert.equal(h.manager.active, 1);
    h.extension.disable();
});

test('panel follows workspace changes and disable removes all owned resources', () => {
    const h = setup();
    h.extension.enable();
    assert.equal(h.extension._label.text, 'W1 00:00');
    h.move(1);
    h.tick(20);
    assert.equal(h.extension._label.text, 'W1 00:20');
    h.move(0);
    assert.equal(h.extension._label.text, 'W1 00:00');
    h.extension.disable();
    assert.equal(h.sources.size, 0);
    assert.equal(h.settings.callbacks.size, 0);
    assert.equal(h.manager.callbacks.size, 0);
    assert.equal(h.panel[0].destroyed, true);
    h.extension.disable();
    h.extension.enable();
    assert.equal(h.sources.size, 1);
    h.extension.disable();
});
