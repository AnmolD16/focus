export type TaskStatus = "todo" | "in_progress" | "done";

export interface Task {
  id: string;
  parent_id: string | null;
  title: string;
  notes: string;
  status: TaskStatus;
  created_at: string;
  completed_at: string | null;
}

export interface Settings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsUntilLongBreak: number;
  currentTaskId: string | null;
  currentSubtaskId: string | null;
}

export type SessionKind = "work" | "short_break" | "long_break";
export type SessionStatus = "running" | "paused" | "completed" | "abandoned";

export interface SessionRow {
  id: string;
  task_id: string | null;
  subtask_id: string | null;
  kind: SessionKind;
  planned_ms: number;
  started_at: string;
  ended_at: string | null;
  status: SessionStatus;
}

export interface TimerState {
  active: boolean;
  paused: boolean;
  kind: SessionKind | null;
  sessionId: string | null;
  taskId: string | null;
  subtaskId: string | null;
  taskTitle: string | null;
  remainingMs: number;
  plannedMs: number;
  endsAt: number | null;
  workSessionsCompleted: number;
  breakLocked: boolean;
  unlockAt: number | null;
}

export interface BlockedSite {
  id: string;
  host: string;
  created_at: string;
}

export interface MonthlyAnalytics {
  year: number;
  month: number;
  tasksCompleted: number;
  subtasksCompleted: number;
  tasksCreated: number;
  focusMinutes: number;
  sessionsFinished: number;
  completionRate: number;
  dailyFocusMinutes: { day: number; minutes: number }[];
  dailyTasksCompleted: { day: number; count: number }[];
}

export interface CompletionItem {
  id: string;
  title: string;
  kind: "task" | "subtask";
  parentTitle: string | null;
  completedAt: string;
  focusMinutes: number;
}

export interface CompletionsByDate {
  year: number;
  month: number;
  days: {
    date: string;
    label: string;
    items: CompletionItem[];
  }[];
}

export interface TaskTimeEntry {
  id: string;
  title: string;
  kind: "task" | "subtask";
  parentId: string | null;
  focusMinutes: number;
  sessions: number;
  subtasks: TaskTimeEntry[];
}

export interface TaskTimeReport {
  year: number;
  month: number;
  tasks: TaskTimeEntry[];
}

export const DEFAULT_SETTINGS: Settings = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsUntilLongBreak: 4,
  currentTaskId: null,
  currentSubtaskId: null,
};

export const DEFAULT_TIMER_STATE: TimerState = {
  active: false,
  paused: false,
  kind: null,
  sessionId: null,
  taskId: null,
  subtaskId: null,
  taskTitle: null,
  remainingMs: 0,
  plannedMs: 0,
  endsAt: null,
  workSessionsCompleted: 0,
  breakLocked: false,
  unlockAt: null,
};
