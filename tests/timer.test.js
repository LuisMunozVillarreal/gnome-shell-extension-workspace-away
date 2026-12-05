import assert from 'node:assert/strict';
import test from 'node:test';
import {AwayTimer, formatElapsed} from '../timer.js';

const sample = (timer, now, activeIndex, overrides = {}) => timer.sample({
    now, activeIndex, workspaceCount: 3, workspaceNumber: 1,
    thresholdMinutes: 1, ...overrides,
});

test('formats seconds, hours, and long absences without wrapping', () => {
    for (const [seconds, text] of [[0, '00:00'], [59.9, '00:59'], [60, '01:00'],
        [3599, '59:59'], [3600, '1:00:00'], [90061, '25:01:01']])
        assert.equal(formatElapsed(seconds), text);
});

test('seconds combine with minutes, with a one-second minimum for zero total', () => {
    for (const [minutes, seconds, duration] of [[0, 15, 15], [1, 30, 90], [0, 0, 1], [1440, 59, 86459]]) {
        const timer = new AwayTimer();
        const settings = {thresholdMinutes: minutes, thresholdSeconds: seconds};
        assert.equal(sample(timer, 0, 1, settings).notify, false);
        assert.equal(sample(timer, duration - 0.01, 1, settings).notify, false);
        assert.equal(sample(timer, duration, 1, settings).notify, true);
        assert.equal(sample(timer, duration + 100, 1, settings).notify, false);
    }
});

test('threshold changes preserve elapsed time and never notify twice', () => {
    const timer = new AwayTimer();
    sample(timer, 0, 1, {thresholdMinutes: 10});
    assert.equal(sample(timer, 120, 1, {thresholdMinutes: 3}).notify, false);
    assert.deepEqual(sample(timer, 120, 1, {thresholdMinutes: 2}),
        {status: 'away', elapsed: 120, notify: true});
    assert.equal(sample(timer, 180, 1, {thresholdMinutes: 1}).notify, false);
    assert.equal(sample(timer, 1000, 1, {thresholdMinutes: 10}).notify, false);
});

test('leaving starts the counter; return resets; next leave starts fresh', () => {
    const timer = new AwayTimer();
    assert.deepEqual(sample(timer, 10, 0), {status: 'home', elapsed: 0, notify: false});
    assert.deepEqual(sample(timer, 20, 1), {status: 'away', elapsed: 0, notify: false});
    assert.equal(sample(timer, 45, 2).elapsed, 25);
    assert.deepEqual(sample(timer, 50, 0), {status: 'home', elapsed: 0, notify: false});
    assert.equal(sample(timer, 90, 1).elapsed, 0);
});

test('changing target or losing it discards the previous absence', () => {
    const timer = new AwayTimer();
    sample(timer, 0, 1);
    assert.deepEqual(sample(timer, 100, 1, {workspaceNumber: 3}),
        {status: 'away', elapsed: 0, notify: false});
    assert.deepEqual(sample(timer, 110, 1, {workspaceNumber: 3, workspaceCount: 2}),
        {status: 'unavailable', elapsed: 0, notify: false});
    assert.equal(sample(timer, 200, 1, {workspaceNumber: 3}).elapsed, 0);
    assert.equal(sample(timer, 201, 2, {workspaceNumber: 3}).status, 'home');
});

test('threshold fires once per absence, including startup away and delayed ticks', () => {
    const timer = new AwayTimer();
    assert.equal(sample(timer, 100, 2).elapsed, 0);
    assert.equal(sample(timer, 159.9, 2).notify, false);
    assert.equal(sample(timer, 160, 1).notify, true);
    assert.equal(sample(timer, 260, 2).notify, false);
    sample(timer, 270, 0);
    sample(timer, 300, 1);
    assert.equal(sample(timer, 1000, 1).notify, true);
    assert.equal(sample(timer, 1001, 1).notify, false);
});
