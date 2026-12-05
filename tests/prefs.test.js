import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

test('preferences bind all settings and keep settings alive with the window', () => {
    class Widget {
        children = [];
        constructor(props) { Object.assign(this, props); }
        add(widget) { this.children.push(widget); }
    }
    const bindings = [];
    const settings = {bind(...args) { bindings.push(args); }};
    class ExtensionPreferences { getSettings() { return settings; } }
    const dependencies = {
        Adw: {PreferencesPage: Widget, PreferencesGroup: Widget, SpinRow: Widget, SwitchRow: Widget},
        Gtk: {Adjustment: Widget}, Gio: {SettingsBindFlags: {DEFAULT: 0}}, ExtensionPreferences,
    };
    const code = readFileSync(new URL('../prefs.js', import.meta.url), 'utf8')
        .replace(/^import .*;\n/gm, '').replace('export default', 'return');
    const Preferences = new Function(...Object.keys(dependencies), code)(...Object.values(dependencies));
    const window = new Widget();
    new Preferences().fillPreferencesWindow(window);
    assert.equal(window._settings, settings);
    assert.equal(window.children.length, 1);
    assert.deepEqual(bindings.map(b => [b[0], b[2], b[3]]), [
        ['workspace-number', 'value', 0], ['threshold-minutes', 'value', 0],
        ['threshold-seconds', 'value', 0], ['play-sound', 'active', 0],
    ]);
    assert.equal(bindings[0][1].adjustment.lower, 1);
    assert.equal(bindings[0][1].adjustment.upper, 36);
    assert.equal(bindings[1][1].adjustment.lower, 0);
    assert.equal(bindings[2][1].adjustment.lower, 0);
    assert.equal(bindings[2][1].adjustment.upper, 59);
    assert.equal(bindings[1][1].adjustment.upper, 1440);
});
