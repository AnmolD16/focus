import { useTimer } from "../hooks/useTimer";
import { formatMs, kindLabel } from "../lib/format";
import ProgressRing from "../components/ProgressRing";

export default function WidgetView() {
  const timer = useTimer();
  const progress =
    timer.plannedMs > 0 ? 1 - timer.remainingMs / timer.plannedMs : 0;
  const color =
    timer.kind === "work"
      ? "var(--accent)"
      : timer.kind === "long_break"
        ? "var(--break)"
        : "var(--warn)";

  return (
    <div className="widget">
      <div className="widget-ring">
        <ProgressRing progress={progress} size={44} stroke={3} color={color} />
      </div>
      <button
        className="widget-copy"
        onClick={() => void window.focusApp.window.showMain()}
        title="Open Focus"
      >
        <div className="widget-time">{formatMs(timer.remainingMs)}</div>
        <div className="widget-mode">
          {timer.paused ? "Paused" : kindLabel(timer.kind)}
        </div>
      </button>
      <div className="widget-actions">
        {timer.paused ? (
          <button onClick={() => void window.focusApp.timer.resume()} title="Resume">
            ▶
          </button>
        ) : (
          <button onClick={() => void window.focusApp.timer.pause()} title="Pause">
            ⏸
          </button>
        )}
        <button onClick={() => void window.focusApp.window.showMain()} title="Open">
          ▤
        </button>
      </div>
    </div>
  );
}
