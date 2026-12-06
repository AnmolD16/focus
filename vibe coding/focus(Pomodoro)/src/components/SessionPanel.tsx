import { useState } from "react";
import type { Settings, TimerState } from "../types";
import { formatMs, kindLabel } from "../lib/format";
import ProgressRing from "./ProgressRing";

interface SessionPanelProps {
  timer: TimerState;
  settings: Settings;
  selectedLabel: string | null;
  canStart: boolean;
  onStart: () => void;
  onSettingsChange: (partial: Partial<Settings>) => void;
}

export default function SessionPanel({
  timer,
  settings,
  selectedLabel,
  canStart,
  onStart,
  onSettingsChange,
}: SessionPanelProps) {
  const [showCadence, setShowCadence] = useState(false);
  const progress =
    timer.plannedMs > 0 ? 1 - timer.remainingMs / timer.plannedMs : 0;
  const ringColor =
    timer.kind === "work"
      ? "var(--accent)"
      : timer.kind === "long_break"
        ? "var(--break)"
        : "var(--warn)";

  return (
    <aside className="session-rail">
      <div className="session-status">
        <div className="label">{kindLabel(timer.kind)}</div>
        <div className="time">
          {timer.active
            ? formatMs(timer.remainingMs)
            : formatMs(settings.workMinutes * 60_000)}
        </div>
        <div className="task-name">
          {timer.active
            ? timer.taskTitle
            : selectedLabel
              ? selectedLabel
              : "No task in hand"}
        </div>
        {!timer.active && !canStart && (
          <p className="session-hint">Put a task in hand before starting.</p>
        )}
        {timer.active && (
          <div className="task-meta" style={{ marginTop: 8 }}>
            <span>Chain · {timer.workSessionsCompleted}</span>
          </div>
        )}
      </div>

      <div className="ring-wrap">
        <ProgressRing progress={timer.active ? progress : 0} color={ringColor} />
      </div>

      <div className="controls">
        {!timer.active ? (
          <button
            className="btn btn-primary"
            disabled={!canStart}
            onClick={onStart}
          >
            Start focus
          </button>
        ) : (
          <>
            {timer.paused ? (
              <button
                className="btn btn-primary"
                onClick={() => void window.focusApp.timer.resume()}
              >
                Resume
              </button>
            ) : (
              <button
                className="btn btn-ghost"
                onClick={() => void window.focusApp.timer.pause()}
              >
                Pause
              </button>
            )}
            <button
              className="btn btn-ghost"
              onClick={() => void window.focusApp.timer.skip()}
            >
              Skip
            </button>
            <button
              className="btn btn-warn"
              onClick={() => void window.focusApp.timer.abandon()}
            >
              End
            </button>
          </>
        )}
      </div>

      <button
        className="cadence-toggle"
        onClick={() => setShowCadence((v) => !v)}
        aria-expanded={showCadence}
      >
        Cadence {showCadence ? "▴" : "▾"}
      </button>

      {showCadence && (
        <div className="settings-grid">
          <label>
            Focus (min)
            <input
              type="number"
              min={25}
              value={settings.workMinutes}
              onChange={(e) =>
                onSettingsChange({ workMinutes: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Short break
            <input
              type="number"
              min={1}
              value={settings.shortBreakMinutes}
              onChange={(e) =>
                onSettingsChange({ shortBreakMinutes: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Long break
            <input
              type="number"
              min={1}
              value={settings.longBreakMinutes}
              onChange={(e) =>
                onSettingsChange({ longBreakMinutes: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Sessions to long
            <input
              type="number"
              min={1}
              value={settings.sessionsUntilLongBreak}
              onChange={(e) =>
                onSettingsChange({
                  sessionsUntilLongBreak: Number(e.target.value),
                })
              }
            />
          </label>
        </div>
      )}
    </aside>
  );
}
