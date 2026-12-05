// Workspace away is licensed under GPL version 3 or any later version.
// SPDX-License-Identifier: GPL-3.0-or-later

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {AwayTimer, formatElapsed} from './timer.js';

export default class WorkspaceAwayExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._timer = new AwayTimer();
        this._manager = global.workspace_manager;
        this._button = new PanelMenu.Button(0.0, 'Workspace away');
        this._label = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this._toggleIcon = new St.Icon({style_class: 'system-status-icon'});
        this._toggle = new St.Button({
            child: this._toggleIcon, can_focus: true, track_hover: true,
            style_class: 'panel-button',
        });
        // GNOME 51's panel ClickGesture recognizes a press before the nested
        // St.Button can consume it. Limit that gesture to the timer label;
        // GNOME 48 keeps its existing event-based menu handling.
        if (Clutter.ClickGesture) {
            for (const action of this._button.get_actions()) {
                if (action instanceof Clutter.ClickGesture) {
                    this._button.remove_action(action);
                    this._label.reactive = true;
                    this._label.add_action(action);
                }
            }
        }
        this._toggle.connect('clicked', () => {
            this._settings.set_boolean('monitoring-enabled',
                !this._settings.get_boolean('monitoring-enabled'));
        });
        box.add_child(this._toggle);
        box.add_child(this._label);
        this._button.add_child(box);
        this._button.menu.addAction('Preferences', () => this.openPreferences());
        Main.panel.addToStatusArea(this.uuid, this._button);
        this._workspaceSignal = this._manager.connect('active-workspace-changed', () => this._refresh());
        this._countSignal = this._manager.connect('notify::n-workspaces', () => this._refresh());
        this._settingsSignal = this._settings.connect('changed', () => this._refresh());
        this._refresh();
        this._timeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _refresh() {
        const workspaceNumber = this._settings.get_int('workspace-number');
        const monitoring = this._settings.get_boolean('monitoring-enabled');
        if (!monitoring)
            this._timer = new AwayTimer();
        this._toggleIcon.icon_name = monitoring
            ? 'media-playback-stop-symbolic' : 'media-playback-start-symbolic';
        this._toggle.accessible_name = monitoring
            ? 'Stop workspace monitoring' : 'Start workspace monitoring';
        const state = monitoring ? this._timer.sample({
            now: GLib.get_monotonic_time() / 1_000_000,
            activeIndex: this._manager.get_active_workspace_index(),
            workspaceCount: this._manager.n_workspaces,
            workspaceNumber,
            thresholdMinutes: this._settings.get_int('threshold-minutes'),
            thresholdSeconds: this._settings.get_int('threshold-seconds'),
        }) : {status: 'stopped', elapsed: 0, notify: false};
        const elapsed = formatElapsed(state.elapsed);
        if (state.status !== 'away' || workspaceNumber !== this._lastWorkspaceNumber)
            this._clearNotification();
        this._lastWorkspaceNumber = workspaceNumber;
        this._label.set_text(state.status === 'unavailable'
            ? `W${workspaceNumber} N/A` : `W${workspaceNumber} ${elapsed}`);
        this._button.accessible_name = state.status === 'unavailable'
            ? `Workspace ${workspaceNumber} unavailable`
            : `Workspace ${workspaceNumber}: ${state.status}, ${elapsed}`;
        if (state.notify)
            this._notify(workspaceNumber, elapsed);
    }

    _notify(workspaceNumber, elapsed) {
        if (!this._source) {
            this._source = new MessageTray.Source({
                title: 'Workspace away', iconName: 'alarm-symbolic',
            });
            this._source.connect('destroy', () => { this._source = null; });
            Main.messageTray.add(this._source);
        }
        this._source.addNotification(new MessageTray.Notification({
            source: this._source,
            title: `Time away from workspace ${workspaceNumber}`,
            body: `You have been away for ${elapsed}.`,
            sound: this._settings.get_boolean('play-sound')
                ? new MessageTray.Sound(null, 'message') : null,
        }));
    }

    _clearNotification() {
        this._source?.destroy();
        this._source = null;
    }

    disable() {
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = null;
        if (this._workspaceSignal)
            this._manager.disconnect(this._workspaceSignal);
        if (this._countSignal)
            this._manager.disconnect(this._countSignal);
        if (this._settingsSignal)
            this._settings.disconnect(this._settingsSignal);
        this._workspaceSignal = this._countSignal = this._settingsSignal = null;
        this._clearNotification();
        this._lastWorkspaceNumber = null;
        this._button?.destroy();
        this._toggle = this._toggleIcon = null;
        this._button = this._label = this._timer = this._settings = this._manager = null;
    }
}
