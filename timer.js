export function formatElapsed(seconds) {
    const total = Math.floor(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const remainder = total % 60;
    const mmss = `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
    return hours ? `${hours}:${mmss}` : mmss;
}

// Pure state machine. `now` is monotonic time in seconds, not wall-clock time.
export class AwayTimer {
    sample({now, activeIndex, workspaceCount, workspaceNumber, thresholdMinutes, thresholdSeconds = 0}) {
        if (workspaceNumber !== this._workspaceNumber) {
            this._startedAt = null;
            this._notified = false;
            this._workspaceNumber = workspaceNumber;
        }
        const available = workspaceNumber <= workspaceCount;
        if (!available || activeIndex === workspaceNumber - 1) {
            this._startedAt = null;
            this._notified = false;
            return {status: available ? 'home' : 'unavailable', elapsed: 0, notify: false};
        }
        this._startedAt ??= now;
        const elapsed = now - this._startedAt;
        const threshold = Math.max(1, thresholdMinutes * 60 + thresholdSeconds);
        const notify = !this._notified && elapsed >= threshold;
        this._notified ||= notify;
        return {status: 'away', elapsed, notify};
    }
}
