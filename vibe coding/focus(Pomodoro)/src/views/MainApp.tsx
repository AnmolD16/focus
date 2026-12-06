import { useCallback, useEffect, useMemo, useState } from "react";
import TaskTree from "../components/TaskTree";
import SessionPanel from "../components/SessionPanel";
import CurrentFocus from "../components/CurrentFocus";
import Analytics from "../components/Analytics";
import BlockSites from "../components/BlockSites";
import { useTimer } from "../hooks/useTimer";
import type { Settings, Task } from "../types";
import { playChime } from "../lib/sound";

type Tab = "focus" | "tasks" | "block" | "analytics";

const defaultSettings: Settings = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsUntilLongBreak: 4,
  currentTaskId: null,
  currentSubtaskId: null,
};

export default function MainApp() {
  const timer = useTimer();
  const [tab, setTab] = useState<Tab>("focus");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [prevKind, setPrevKind] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const list = await window.focusApp.tasks.list();
    setTasks(list);
  }, []);

  const refreshSettings = useCallback(async () => {
    const next = await window.focusApp.settings.get();
    setSettings(next);
  }, []);

  useEffect(() => {
    void refresh();
    void refreshSettings();
  }, [refresh, refreshSettings]);

  useEffect(() => {
    if (prevKind && timer.kind && prevKind !== timer.kind) {
      playChime();
    }
    setPrevKind(timer.kind);
  }, [timer.kind, prevKind]);

  const currentTask = useMemo(() => {
    if (!settings.currentTaskId) return null;
    const task = tasks.find((t) => t.id === settings.currentTaskId) ?? null;
    if (!task || task.status === "done") return null;
    return task;
  }, [tasks, settings.currentTaskId]);

  const currentSubtask = useMemo(() => {
    if (!settings.currentSubtaskId || !currentTask) return null;
    const sub =
      tasks.find((t) => t.id === settings.currentSubtaskId) ?? null;
    if (!sub || sub.status === "done" || sub.parent_id !== currentTask.id) {
      return null;
    }
    return sub;
  }, [tasks, settings.currentSubtaskId, currentTask]);

  const openSubtasks = useMemo(
    () =>
      currentTask
        ? tasks.filter(
            (t) => t.parent_id === currentTask.id && t.status !== "done"
          )
        : [],
    [tasks, currentTask]
  );

  const doneSubtasks = useMemo(
    () =>
      currentTask
        ? tasks.filter(
            (t) => t.parent_id === currentTask.id && t.status === "done"
          )
        : [],
    [tasks, currentTask]
  );

  const selectedLabel = currentSubtask?.title ?? currentTask?.title ?? null;
  const hasTaskInHand = Boolean(currentTask);

  async function updateSettings(partial: Partial<Settings>) {
    const next = await window.focusApp.settings.update(partial);
    setSettings(next);
    return next;
  }

  useEffect(() => {
    if (!settings.currentTaskId || tasks.length === 0) return;
    const task = tasks.find((t) => t.id === settings.currentTaskId);
    if (!task || task.status === "done") {
      void window.focusApp.settings
        .update({ currentTaskId: null, currentSubtaskId: null })
        .then(setSettings);
      return;
    }
    if (settings.currentSubtaskId) {
      const sub = tasks.find((t) => t.id === settings.currentSubtaskId);
      if (!sub || sub.status === "done" || sub.parent_id !== task.id) {
        void window.focusApp.settings
          .update({ currentSubtaskId: null })
          .then(setSettings);
      }
    }
  }, [tasks, settings.currentTaskId, settings.currentSubtaskId]);

  async function setCurrent(taskId: string, subtaskId: string | null) {
    await updateSettings({
      currentTaskId: taskId,
      currentSubtaskId: subtaskId,
    });
    setTab("focus");
  }

  async function clearCurrentIfNeeded(completedId: string) {
    const clearsTask = settings.currentTaskId === completedId;
    const clearsSub = settings.currentSubtaskId === completedId;
    if (!clearsTask && !clearsSub) return;

    if (clearsTask) {
      await updateSettings({ currentTaskId: null, currentSubtaskId: null });
      return;
    }

    await updateSettings({ currentSubtaskId: null });
  }

  async function markDone(task: Task) {
    await window.focusApp.tasks.update(task.id, { status: "done" });
    await clearCurrentIfNeeded(task.id);
    await refresh();
  }

  async function onStart() {
    if (!currentTask) return;
    await window.focusApp.timer.start(
      currentTask.id,
      currentSubtask?.id ?? null
    );
    playChime();
    await refresh();
  }

  return (
    <div className="app-shell">
      <div className="drag-region" />

      <header className="topbar">
        <h1 className="brand brand-compact">Focus</h1>
        <nav className="tabs no-drag" aria-label="Main">
          <button
            className={`tab ${tab === "focus" ? "active" : ""}`}
            onClick={() => setTab("focus")}
          >
            Today
          </button>
          <button
            className={`tab ${tab === "tasks" ? "active" : ""}`}
            onClick={() => setTab("tasks")}
          >
            Tasks
          </button>
          <button
            className={`tab ${tab === "block" ? "active" : ""}`}
            onClick={() => setTab("block")}
          >
            Block
          </button>
          <button
            className={`tab ${tab === "analytics" ? "active" : ""}`}
            onClick={() => setTab("analytics")}
          >
            Analytics
          </button>
        </nav>
      </header>

      {tab === "focus" && (
        <div className="layout layout-today">
          <CurrentFocus
            task={currentTask}
            subtask={currentSubtask}
            openSubtasks={openSubtasks}
            doneSubtasks={doneSubtasks}
            timerActive={timer.active}
            onOpenTasks={() => setTab("tasks")}
            onFocusSubtask={(subtaskId) => {
              if (!currentTask) return;
              void updateSettings({
                currentTaskId: currentTask.id,
                currentSubtaskId: subtaskId,
              });
            }}
            onMarkDone={(t) => void markDone(t)}
            onRefresh={refresh}
          />
          <SessionPanel
            timer={timer}
            settings={settings}
            selectedLabel={selectedLabel}
            canStart={hasTaskInHand && !timer.active}
            onStart={() => void onStart()}
            onSettingsChange={(p) => void updateSettings(p)}
          />
        </div>
      )}

      {tab === "tasks" && (
        <div className="layout layout-analytics">
          <TaskTree
            tasks={tasks}
            currentTaskId={settings.currentTaskId}
            currentSubtaskId={settings.currentSubtaskId}
            onSetCurrent={(taskId, subtaskId) => void setCurrent(taskId, subtaskId)}
            onRefresh={refresh}
            onAfterComplete={(id) => void clearCurrentIfNeeded(id)}
          />
        </div>
      )}

      {tab === "block" && (
        <div className="layout layout-analytics">
          <BlockSites />
        </div>
      )}

      {tab === "analytics" && (
        <div className="layout layout-analytics">
          <Analytics />
        </div>
      )}
    </div>
  );
}
