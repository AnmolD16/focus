import Database from "better-sqlite3";
import { app } from "electron";
import path from "path";
import { randomUUID } from "crypto";
import type {
  CompletionsByDate,
  CompletionItem,
  MonthlyAnalytics,
  SessionKind,
  SessionRow,
  SessionStatus,
  Settings,
  Task,
  TaskStatus,
  TaskTimeEntry,
  TaskTimeReport,
} from "./types";
import { DEFAULT_SETTINGS } from "./types";

let db: Database.Database;

export function initDb(): void {
  const dbPath = path.join(app.getPath("userData"), "focus.db");
  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      parent_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo',
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      subtask_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
      kind TEXT NOT NULL,
      planned_ms INTEGER NOT NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS blocked_sites (
      id TEXT PRIMARY KEY,
      host TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
  `);

  const existing = db.prepare("SELECT key FROM settings WHERE key = ?").get("workMinutes");
  if (!existing) {
    const insert = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)");
    insert.run("workMinutes", String(DEFAULT_SETTINGS.workMinutes));
    insert.run("shortBreakMinutes", String(DEFAULT_SETTINGS.shortBreakMinutes));
    insert.run("longBreakMinutes", String(DEFAULT_SETTINGS.longBreakMinutes));
    insert.run("sessionsUntilLongBreak", String(DEFAULT_SETTINGS.sessionsUntilLongBreak));
  }
}

export function getSettings(): Settings {
  const rows = db.prepare("SELECT key, value FROM settings").all() as {
    key: string;
    value: string;
  }[];
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    workMinutes: Math.max(25, Number(map.workMinutes) || DEFAULT_SETTINGS.workMinutes),
    shortBreakMinutes: Number(map.shortBreakMinutes) || DEFAULT_SETTINGS.shortBreakMinutes,
    longBreakMinutes: Number(map.longBreakMinutes) || DEFAULT_SETTINGS.longBreakMinutes,
    sessionsUntilLongBreak:
      Number(map.sessionsUntilLongBreak) || DEFAULT_SETTINGS.sessionsUntilLongBreak,
    currentTaskId: map.currentTaskId || null,
    currentSubtaskId: map.currentSubtaskId || null,
  };
}

export function updateSettings(partial: Partial<Settings>): Settings {
  const current = getSettings();
  const next: Settings = {
    workMinutes: Math.max(25, partial.workMinutes ?? current.workMinutes),
    shortBreakMinutes: partial.shortBreakMinutes ?? current.shortBreakMinutes,
    longBreakMinutes: partial.longBreakMinutes ?? current.longBreakMinutes,
    sessionsUntilLongBreak:
      partial.sessionsUntilLongBreak ?? current.sessionsUntilLongBreak,
    currentTaskId:
      partial.currentTaskId !== undefined
        ? partial.currentTaskId
        : current.currentTaskId,
    currentSubtaskId:
      partial.currentSubtaskId !== undefined
        ? partial.currentSubtaskId
        : current.currentSubtaskId,
  };
  const upsert = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  );
  upsert.run("workMinutes", String(next.workMinutes));
  upsert.run("shortBreakMinutes", String(next.shortBreakMinutes));
  upsert.run("longBreakMinutes", String(next.longBreakMinutes));
  upsert.run("sessionsUntilLongBreak", String(next.sessionsUntilLongBreak));
  upsert.run("currentTaskId", next.currentTaskId ?? "");
  upsert.run("currentSubtaskId", next.currentSubtaskId ?? "");
  return next;
}

export function listTasks(): Task[] {
  return db
    .prepare("SELECT * FROM tasks ORDER BY created_at ASC")
    .all() as Task[];
}

export function createTask(input: {
  title: string;
  notes?: string;
  parentId?: string | null;
}): Task {
  const task: Task = {
    id: randomUUID(),
    parent_id: input.parentId ?? null,
    title: input.title.trim(),
    notes: input.notes?.trim() ?? "",
    status: "todo",
    created_at: new Date().toISOString(),
    completed_at: null,
  };
  db.prepare(
    `INSERT INTO tasks (id, parent_id, title, notes, status, created_at, completed_at)
     VALUES (@id, @parent_id, @title, @notes, @status, @created_at, @completed_at)`
  ).run(task);
  return task;
}

export function updateTask(
  id: string,
  patch: { title?: string; notes?: string; status?: TaskStatus }
): Task | null {
  const existing = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as Task | undefined;
  if (!existing) return null;

  const status = patch.status ?? existing.status;
  const completed_at =
    status === "done"
      ? existing.completed_at ?? new Date().toISOString()
      : null;

  const next: Task = {
    ...existing,
    title: patch.title?.trim() ?? existing.title,
    notes: patch.notes !== undefined ? patch.notes : existing.notes,
    status,
    completed_at,
  };

  db.prepare(
    `UPDATE tasks SET title = @title, notes = @notes, status = @status, completed_at = @completed_at
     WHERE id = @id`
  ).run(next);

  if (status === "done" && existing.parent_id) {
    maybeCompleteParent(existing.parent_id);
  }

  if (status === "done" && !existing.parent_id) {
    db.prepare(
      `UPDATE tasks SET status = 'done', completed_at = COALESCE(completed_at, ?)
       WHERE parent_id = ? AND status != 'done'`
    ).run(completed_at, id);
  }

  return next;
}

function maybeCompleteParent(parentId: string): void {
  const open = db
    .prepare(
      `SELECT COUNT(*) as c FROM tasks WHERE parent_id = ? AND status != 'done'`
    )
    .get(parentId) as { c: number };
  if (open.c === 0) {
    updateTask(parentId, { status: "done" });
  }
}

export function deleteTask(id: string): boolean {
  const result = db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
  return result.changes > 0;
}

export function getTask(id: string): Task | null {
  return (db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as Task | undefined) ?? null;
}

export function createSession(input: {
  taskId: string | null;
  subtaskId: string | null;
  kind: SessionKind;
  plannedMs: number;
}): SessionRow {
  const row: SessionRow = {
    id: randomUUID(),
    task_id: input.taskId,
    subtask_id: input.subtaskId,
    kind: input.kind,
    planned_ms: input.plannedMs,
    started_at: new Date().toISOString(),
    ended_at: null,
    status: "running",
  };
  db.prepare(
    `INSERT INTO sessions (id, task_id, subtask_id, kind, planned_ms, started_at, ended_at, status)
     VALUES (@id, @task_id, @subtask_id, @kind, @planned_ms, @started_at, @ended_at, @status)`
  ).run(row);
  return row;
}

export function finishSession(id: string, status: SessionStatus): void {
  db.prepare(
    `UPDATE sessions SET status = ?, ended_at = ? WHERE id = ?`
  ).run(status, new Date().toISOString(), id);
}

export interface BlockedSite {
  id: string;
  host: string;
  created_at: string;
}

export function listBlockedHosts(): BlockedSite[] {
  return db
    .prepare("SELECT * FROM blocked_sites ORDER BY created_at ASC")
    .all() as BlockedSite[];
}

export function addBlockedHost(host: string): BlockedSite {
  const row: BlockedSite = {
    id: randomUUID(),
    host,
    created_at: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO blocked_sites (id, host, created_at) VALUES (@id, @host, @created_at)`
  ).run(row);
  return row;
}

export function removeBlockedHost(id: string): boolean {
  return db.prepare("DELETE FROM blocked_sites WHERE id = ?").run(id).changes > 0;
}

function monthBounds(year: number, month: number): { startIso: string; endIso: string } {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 1);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

function focusMinutesForTarget(
  startIso: string,
  endIso: string,
  taskId: string,
  subtaskId: string | null
): number {
  if (subtaskId) {
    const row = db
      .prepare(
        `SELECT COALESCE(SUM(planned_ms), 0) as total FROM sessions
         WHERE kind = 'work' AND status = 'completed'
           AND ended_at >= ? AND ended_at < ?
           AND subtask_id = ?`
      )
      .get(startIso, endIso, subtaskId) as { total: number };
    return Math.round(row.total / 60000);
  }

  const row = db
    .prepare(
      `SELECT COALESCE(SUM(planned_ms), 0) as total FROM sessions
       WHERE kind = 'work' AND status = 'completed'
         AND ended_at >= ? AND ended_at < ?
         AND task_id = ?`
    )
    .get(startIso, endIso, taskId) as { total: number };
  return Math.round(row.total / 60000);
}

export function getCompletionsByDate(year: number, month: number): CompletionsByDate {
  const { startIso, endIso } = monthBounds(year, month);

  const rows = db
    .prepare(
      `SELECT
         t.id,
         t.title,
         t.parent_id,
         t.completed_at,
         p.title as parent_title
       FROM tasks t
       LEFT JOIN tasks p ON p.id = t.parent_id
       WHERE t.status = 'done'
         AND t.completed_at IS NOT NULL
         AND t.completed_at >= ?
         AND t.completed_at < ?
       ORDER BY t.completed_at DESC`
    )
    .all(startIso, endIso) as {
    id: string;
    title: string;
    parent_id: string | null;
    completed_at: string;
    parent_title: string | null;
  }[];

  const byDate = new Map<
    string,
    {
      date: string;
      label: string;
      items: CompletionItem[];
    }
  >();

  for (const row of rows) {
    const completed = new Date(row.completed_at);
    const dateKey = `${completed.getFullYear()}-${String(completed.getMonth() + 1).padStart(2, "0")}-${String(completed.getDate()).padStart(2, "0")}`;
    if (!byDate.has(dateKey)) {
      byDate.set(dateKey, {
        date: dateKey,
        label: completed.toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
        }),
        items: [],
      });
    }

    const focusMinutes = row.parent_id
      ? focusMinutesForTarget(startIso, endIso, row.parent_id, row.id)
      : focusMinutesForTarget(startIso, endIso, row.id, null);

    byDate.get(dateKey)!.items.push({
      id: row.id,
      title: row.title,
      kind: row.parent_id ? "subtask" : "task",
      parentTitle: row.parent_title,
      completedAt: row.completed_at,
      focusMinutes,
    });
  }

  return {
    year,
    month,
    days: Array.from(byDate.values()),
  };
}

export function getTaskTimeReport(year: number, month: number): TaskTimeReport {
  const { startIso, endIso } = monthBounds(year, month);

  const aggregates = db
    .prepare(
      `SELECT
         task_id,
         subtask_id,
         SUM(planned_ms) as total_ms,
         COUNT(*) as sessions
       FROM sessions
       WHERE kind = 'work' AND status = 'completed'
         AND ended_at >= ? AND ended_at < ?
         AND task_id IS NOT NULL
       GROUP BY task_id, subtask_id`
    )
    .all(startIso, endIso) as {
    task_id: string;
    subtask_id: string | null;
    total_ms: number;
    sessions: number;
  }[];

  const taskIds = [...new Set(aggregates.map((a) => a.task_id))];
  const subtaskIds = [
    ...new Set(
      aggregates
        .map((a) => a.subtask_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];

  const titleFor = (id: string): string => {
    const task = db.prepare("SELECT title FROM tasks WHERE id = ?").get(id) as
      | { title: string }
      | undefined;
    return task?.title ?? "Deleted task";
  };

  const byTask = new Map<string, TaskTimeEntry>();

  for (const id of taskIds) {
    byTask.set(id, {
      id,
      title: titleFor(id),
      kind: "task",
      parentId: null,
      focusMinutes: 0,
      sessions: 0,
      subtasks: [],
    });
  }

  for (const row of aggregates) {
    const minutes = Math.round(row.total_ms / 60000);
    const parent = byTask.get(row.task_id);
    if (!parent) continue;

    parent.focusMinutes += minutes;
    parent.sessions += row.sessions;

    if (row.subtask_id) {
      let sub = parent.subtasks.find((s) => s.id === row.subtask_id);
      if (!sub) {
        sub = {
          id: row.subtask_id,
          title: titleFor(row.subtask_id),
          kind: "subtask",
          parentId: row.task_id,
          focusMinutes: 0,
          sessions: 0,
          subtasks: [],
        };
        parent.subtasks.push(sub);
      }
      sub.focusMinutes += minutes;
      sub.sessions += row.sessions;
    }
  }

  // Include known subtasks with 0 time only if they had sessions via parent-only? skip.
  void subtaskIds;

  const tasks = Array.from(byTask.values()).sort(
    (a, b) => b.focusMinutes - a.focusMinutes
  );
  for (const task of tasks) {
    task.subtasks.sort((a, b) => b.focusMinutes - a.focusMinutes);
  }

  return { year, month, tasks };
}

export function getMonthlyAnalytics(year: number, month: number): MonthlyAnalytics {
  const start = new Date(Date.UTC(year, month - 1, 1)).toISOString();
  const end = new Date(Date.UTC(year, month, 1)).toISOString();
  const daysInMonth = new Date(year, month, 0).getDate();

  const tasksCompleted = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM tasks
         WHERE parent_id IS NULL AND status = 'done'
           AND completed_at >= ? AND completed_at < ?`
      )
      .get(start, end) as { c: number }
  ).c;

  const subtasksCompleted = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM tasks
         WHERE parent_id IS NOT NULL AND status = 'done'
           AND completed_at >= ? AND completed_at < ?`
      )
      .get(start, end) as { c: number }
  ).c;

  const tasksCreated = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM tasks
         WHERE parent_id IS NULL AND created_at >= ? AND created_at < ?`
      )
      .get(start, end) as { c: number }
  ).c;

  const sessionsFinished = (
    db
      .prepare(
        `SELECT COUNT(*) as c FROM sessions
         WHERE kind = 'work' AND status = 'completed'
           AND ended_at >= ? AND ended_at < ?`
      )
      .get(start, end) as { c: number }
  ).c;

  const focusRow = db
    .prepare(
      `SELECT COALESCE(SUM(planned_ms), 0) as total FROM sessions
       WHERE kind = 'work' AND status = 'completed'
         AND ended_at >= ? AND ended_at < ?`
    )
    .get(start, end) as { total: number };
  const focusMinutes = Math.round(focusRow.total / 60000);

  const completionRate =
    tasksCreated === 0 ? 0 : Math.round((tasksCompleted / tasksCreated) * 100);

  const dailyFocus = db
    .prepare(
      `SELECT CAST(strftime('%d', ended_at) AS INTEGER) as day,
              SUM(planned_ms) as total
       FROM sessions
       WHERE kind = 'work' AND status = 'completed'
         AND ended_at >= ? AND ended_at < ?
       GROUP BY day`
    )
    .all(start, end) as { day: number; total: number }[];

  const dailyTasks = db
    .prepare(
      `SELECT CAST(strftime('%d', completed_at) AS INTEGER) as day,
              COUNT(*) as count
       FROM tasks
       WHERE parent_id IS NULL AND status = 'done'
         AND completed_at >= ? AND completed_at < ?
       GROUP BY day`
    )
    .all(start, end) as { day: number; count: number }[];

  const focusMap = new Map(dailyFocus.map((d) => [d.day, Math.round(d.total / 60000)]));
  const taskMap = new Map(dailyTasks.map((d) => [d.day, d.count]));

  return {
    year,
    month,
    tasksCompleted,
    subtasksCompleted,
    tasksCreated,
    focusMinutes,
    sessionsFinished,
    completionRate,
    dailyFocusMinutes: Array.from({ length: daysInMonth }, (_, i) => ({
      day: i + 1,
      minutes: focusMap.get(i + 1) ?? 0,
    })),
    dailyTasksCompleted: Array.from({ length: daysInMonth }, (_, i) => ({
      day: i + 1,
      count: taskMap.get(i + 1) ?? 0,
    })),
  };
}
