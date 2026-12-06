import { useEffect, useRef } from "react";
import { useTimer } from "../hooks/useTimer";
import { formatMs } from "../lib/format";
import { playChime } from "../lib/sound";

export default function BreakView() {
  const timer = useTimer();
  const wasLocked = useRef(false);

  useEffect(() => {
    if (timer.breakLocked && !wasLocked.current) {
      playChime();
    }
    if (!timer.breakLocked && wasLocked.current) {
      playChime();
    }
    wasLocked.current = timer.breakLocked;
  }, [timer.breakLocked]);

  const unlockIn = Math.max(0, timer.remainingMs - 60_000);

  return (
    <div className="break-lock">
      <div>
        <h1>
          {timer.kind === "long_break" ? "Long break" : "Break"}
        </h1>
        <div className="countdown">{formatMs(timer.remainingMs)}</div>
        <p>
          Screen unlocks in {formatMs(unlockIn)} — one minute before the break
          ends — so you can ease back into focus.
        </p>
        <p className="break-hint">Hold Esc for 3 seconds only in an emergency.</p>
      </div>
    </div>
  );
}
