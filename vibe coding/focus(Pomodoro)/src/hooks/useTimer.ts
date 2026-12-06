import { useEffect, useState } from "react";
import { DEFAULT_TIMER, type TimerState } from "../types";

export function useTimer(): TimerState {
  const [state, setState] = useState<TimerState>(DEFAULT_TIMER);

  useEffect(() => {
    let unsub = () => {};
    void window.focusApp.timer.get().then(setState);
    unsub = window.focusApp.timer.onUpdate(setState);
    return () => unsub();
  }, []);

  return state;
}
