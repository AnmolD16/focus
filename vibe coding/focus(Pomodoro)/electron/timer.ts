import type { SessionKind, Settings, TimerState } from "./types";
import { DEFAULT_TIMER_STATE } from "./types";
import * as db from "./db";

export type TimerListener = (state: TimerState) => void;

export class TimerEngine {
  private state: TimerState = { ...DEFAULT_TIMER_STATE };
  private tickHandle: NodeJS.Timeout | null = null;
  private pausedRemainingMs = 0;
  private listeners = new Set<TimerListener>();
  private onBreakLock: ((locked: boolean) => void) | null = null;
  private onSessionComplete: ((kind: SessionKind) => void) | null = null;
  private onPhaseChange: ((kind: SessionKind | null) => void) | null = null;
  private settings: Settings = db.getSettings();

  setBreakLockHandler(handler: (locked: boolean) => void): void {
    this.onBreakLock = handler;
  }

  setSessionCompleteHandler(handler: (kind: SessionKind) => void): void {
    this.onSessionComplete = handler;
  }

  setPhaseChangeHandler(handler: (kind: SessionKind | null) => void): void {
    this.onPhaseChange = handler;
  }

  subscribe(listener: TimerListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  getState(): TimerState {
    return { ...this.state };
  }

  refreshSettings(): void {
    this.settings = db.getSettings();
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) listener(snapshot);
  }

  private clearTick(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
  }

  private startTicking(): void {
    this.clearTick();
    this.tickHandle = setInterval(() => this.tick(), 250);
  }

  private kindDurationMs(kind: SessionKind): number {
    if (kind === "work") return this.settings.workMinutes * 60_000;
    if (kind === "short_break") return this.settings.shortBreakMinutes * 60_000;
    return this.settings.longBreakMinutes * 60_000;
  }

  startWork(taskId: string, subtaskId: string | null): TimerState {
    if (this.state.active) {
      this.abandon();
    }
    this.refreshSettings();
    const task = db.getTask(subtaskId ?? taskId);
    const parent = subtaskId ? db.getTask(taskId) : task;
    const title = task?.title ?? parent?.title ?? "Focus";

    if (task && task.status === "todo") {
      db.updateTask(task.id, { status: "in_progress" });
    }
    if (parent && parent.status === "todo") {
      db.updateTask(parent.id, { status: "in_progress" });
    }

    this.beginPhase("work", taskId, subtaskId, title);
    return this.getState();
  }

  private beginPhase(
    kind: SessionKind,
    taskId: string | null,
    subtaskId: string | null,
    taskTitle: string | null
  ): void {
    const plannedMs = this.kindDurationMs(kind);
    const session = db.createSession({
      taskId,
      subtaskId,
      kind,
      plannedMs,
    });

    const endsAt = Date.now() + plannedMs;
    const isBreak = kind !== "work";
    const unlockAt = isBreak ? endsAt - 60_000 : null;
    const breakLocked = isBreak && plannedMs > 60_000;

    this.state = {
      active: true,
      paused: false,
      kind,
      sessionId: session.id,
      taskId,
      subtaskId,
      taskTitle,
      remainingMs: plannedMs,
      plannedMs,
      endsAt,
      workSessionsCompleted: this.state.workSessionsCompleted,
      breakLocked,
      unlockAt,
    };

    this.onBreakLock?.(breakLocked);
    this.onPhaseChange?.(kind);
    this.startTicking();
    this.emit();
  }

  pause(): TimerState {
    if (!this.state.active || this.state.paused || !this.state.endsAt) {
      return this.getState();
    }
    this.pausedRemainingMs = Math.max(0, this.state.endsAt - Date.now());
    this.state = {
      ...this.state,
      paused: true,
      remainingMs: this.pausedRemainingMs,
      endsAt: null,
    };
    this.clearTick();
    this.emit();
    return this.getState();
  }

  resume(): TimerState {
    if (!this.state.active || !this.state.paused) return this.getState();
    const endsAt = Date.now() + this.pausedRemainingMs;
    const isBreak = this.state.kind !== "work";
    this.state = {
      ...this.state,
      paused: false,
      endsAt,
      remainingMs: this.pausedRemainingMs,
      unlockAt: isBreak ? endsAt - 60_000 : null,
      breakLocked: isBreak && this.pausedRemainingMs > 60_000,
    };
    this.onBreakLock?.(this.state.breakLocked);
    this.startTicking();
    this.emit();
    return this.getState();
  }

  abandon(): TimerState {
    if (this.state.sessionId) {
      db.finishSession(this.state.sessionId, "abandoned");
    }
    this.clearTick();
    if (this.state.breakLocked) this.onBreakLock?.(false);
    this.state = {
      ...DEFAULT_TIMER_STATE,
      workSessionsCompleted: this.state.workSessionsCompleted,
    };
    this.onPhaseChange?.(null);
    this.emit();
    return this.getState();
  }

  skip(): TimerState {
    return this.completeCurrent(true);
  }

  private tick(): void {
    if (!this.state.active || this.state.paused || !this.state.endsAt) return;

    const now = Date.now();
    const remainingMs = Math.max(0, this.state.endsAt - now);

    let breakLocked = this.state.breakLocked;
    if (
      this.state.kind !== "work" &&
      this.state.unlockAt &&
      now >= this.state.unlockAt &&
      breakLocked
    ) {
      breakLocked = false;
      this.onBreakLock?.(false);
    }

    this.state = { ...this.state, remainingMs, breakLocked };
    this.emit();

    if (remainingMs <= 0) {
      this.completeCurrent(false);
    }
  }

  private completeCurrent(skipped: boolean): TimerState {
    const kind = this.state.kind;
    const taskId = this.state.taskId;
    const subtaskId = this.state.subtaskId;
    const taskTitle = this.state.taskTitle;
    const sessionId = this.state.sessionId;

    if (sessionId) {
      db.finishSession(sessionId, skipped ? "abandoned" : "completed");
    }

    this.clearTick();
    if (this.state.breakLocked) this.onBreakLock?.(false);

    let workSessionsCompleted = this.state.workSessionsCompleted;
    if (kind === "work" && !skipped) {
      workSessionsCompleted += 1;
      this.onSessionComplete?.(kind);
    }

    this.state = {
      ...DEFAULT_TIMER_STATE,
      workSessionsCompleted,
    };
    this.emit();

    if (!kind) return this.getState();

    // Auto-chain next phase
    if (kind === "work") {
      const untilLong = this.settings.sessionsUntilLongBreak;
      const nextKind: SessionKind =
        workSessionsCompleted > 0 && workSessionsCompleted % untilLong === 0
          ? "long_break"
          : "short_break";
      this.beginPhase(nextKind, taskId, subtaskId, taskTitle);
    } else {
      this.beginPhase("work", taskId, subtaskId, taskTitle);
    }

    return this.getState();
  }
}
