import { FormEvent, useMemo, useState } from "react";
import type { Task } from "../types";

interface TaskTreeProps {
  tasks: Task[];
  currentTaskId: string | null;
  currentSubtaskId: string | null;
  onSetCurrent: (taskId: string, subtaskId: string | null) => void;
  onRefresh: () => Promise<void>;
  onAfterComplete?: (completedId: string) => void;
}

export default function TaskTree({
  tasks,
  currentTaskId,
  currentSubtaskId,
  onSetCurrent,
  onRefresh,
  onAfterComplete,
}: TaskTreeProps) {
  const [title, setTitle] = useState("");
  const [addingUnder, setAddingUnder] = useState<string | null>(null);
  const [subTitle, setSubTitle] = useState("");
  const [doneOpen, setDoneOpen] = useState(true);

  const activeRoots = useMemo(
    () => tasks.filter((t) => !t.parent_id && t.status !== "done"),
    [tasks]
  );

  const doneRoots = useMemo(
    () => tasks.filter((t) => !t.parent_id && t.status === "done"),
    [tasks]
  );

  const activeSubs = (id: string) =>
    tasks.filter((t) => t.parent_id === id && t.status !== "done");

  const doneSubs = (id: string) =>
    tasks.filter((t) => t.parent_id === id && t.status === "done");

  const allSubs = (id: string) => tasks.filter((t) => t.parent_id === id);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    await window.focusApp.tasks.create({ title });
    setTitle("");
    await onRefresh();
  }

  async function handleCreateSub(parentId: string, e: FormEvent) {
    e.preventDefault();
    if (!subTitle.trim()) return;
    await window.focusApp.tasks.create({ title: subTitle, parentId });
    setSubTitle("");
    setAddingUnder(null);
    await onRefresh();
  }

  async function markDone(task: Task) {
    await window.focusApp.tasks.update(task.id, { status: "done" });
    onAfterComplete?.(task.id);
    await onRefresh();
  }

  async function markOpen(task: Task) {
    await window.focusApp.tasks.update(task.id, { status: "todo" });
    await onRefresh();
  }

  async function remove(id: string) {
    await window.focusApp.tasks.delete(id);
    onAfterComplete?.(id);
    await onRefresh();
  }

  function isCurrent(taskId: string, subtaskId: string | null) {
    if (subtaskId) {
      return currentTaskId === taskId && currentSubtaskId === subtaskId;
    }
    return currentTaskId === taskId && !currentSubtaskId;
  }

  function renderActiveTask(task: Task) {
    const openSubs = activeSubs(task.id);
    const completedSubs = doneSubs(task.id);
    const current =
      currentTaskId === task.id ||
      allSubs(task.id).some((s) => s.id === currentSubtaskId);

    return (
      <div key={task.id}>
        <div className={`task-row ${current ? "selected" : ""}`}>
          <div className="task-main">
            <p className="task-title">{task.title}</p>
            <div className="task-meta">
              <span>
                {openSubs.length} open
                {completedSubs.length > 0 ? ` · ${completedSubs.length} done` : ""}
              </span>
              {isCurrent(task.id, null) && <span className="badge-current">In hand</span>}
            </div>
          </div>
          <div className="task-actions">
            <button
              className="btn btn-primary btn-small"
              onClick={() => onSetCurrent(task.id, null)}
            >
              Work on this
            </button>
            <button
              className="btn btn-ghost btn-small"
              onClick={() => void markDone(task)}
            >
              Mark done
            </button>
            <button
              className="btn btn-ghost btn-small"
              onClick={() => setAddingUnder(task.id)}
            >
              Sub-task
            </button>
            <button
              className="btn btn-ghost btn-small"
              onClick={() => void remove(task.id)}
            >
              Delete
            </button>
          </div>
        </div>

        <div className="subtasks">
          {openSubs.map((sub) => (
            <div
              key={sub.id}
              className={`subtask-row ${
                isCurrent(task.id, sub.id) ? "selected" : ""
              }`}
            >
              <div className="task-main">
                <p className="task-title">{sub.title}</p>
                {isCurrent(task.id, sub.id) && (
                  <div className="task-meta">
                    <span className="badge-current">In hand</span>
                  </div>
                )}
              </div>
              <div className="task-actions">
                <button
                  className="btn btn-primary btn-small"
                  onClick={() => onSetCurrent(task.id, sub.id)}
                >
                  Work on this
                </button>
                <button
                  className="btn btn-ghost btn-small"
                  onClick={() => void markDone(sub)}
                >
                  Mark done
                </button>
                <button
                  className="btn btn-ghost btn-small"
                  onClick={() => void remove(sub.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}

          {completedSubs.length > 0 && (
            <div className="subtask-done-group">
              <div className="subtask-done-label">Done</div>
              {completedSubs.map((sub) => (
                <div key={sub.id} className="subtask-row done">
                  <p className="task-title">{sub.title}</p>
                  <div className="task-actions">
                    <button
                      className="btn btn-ghost btn-small"
                      onClick={() => void markOpen(sub)}
                    >
                      Restore
                    </button>
                    <button
                      className="btn btn-ghost btn-small"
                      onClick={() => void remove(sub.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {addingUnder === task.id && (
          <form
            className="inline-add"
            onSubmit={(e) => void handleCreateSub(task.id, e)}
          >
            <input
              autoFocus
              value={subTitle}
              onChange={(e) => setSubTitle(e.target.value)}
              placeholder="Sub-task title…"
            />
            <button className="btn btn-primary btn-small" type="submit">
              Add
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => setAddingUnder(null)}
            >
              Cancel
            </button>
          </form>
        )}
      </div>
    );
  }

  function renderDoneTask(task: Task) {
    const completedSubs = doneSubs(task.id);
    const leftoverOpen = activeSubs(task.id);

    return (
      <div key={task.id}>
        <div className="task-row done">
          <div className="task-main">
            <p className="task-title">{task.title}</p>
          </div>
          <div className="task-actions">
            <button
              className="btn btn-ghost btn-small"
              onClick={() => void markOpen(task)}
            >
              Restore
            </button>
            <button
              className="btn btn-ghost btn-small"
              onClick={() => void remove(task.id)}
            >
              Delete
            </button>
          </div>
        </div>

        {(completedSubs.length > 0 || leftoverOpen.length > 0) && (
          <div className="subtasks">
            {leftoverOpen.map((sub) => (
              <div key={sub.id} className="subtask-row">
                <p className="task-title">{sub.title}</p>
                <div className="task-actions">
                  <button
                    className="btn btn-primary btn-small"
                    onClick={() => onSetCurrent(task.id, sub.id)}
                  >
                    Work on this
                  </button>
                  <button
                    className="btn btn-ghost btn-small"
                    onClick={() => void markDone(sub)}
                  >
                    Mark done
                  </button>
                </div>
              </div>
            ))}
            {completedSubs.map((sub) => (
              <div key={sub.id} className="subtask-row done">
                <p className="task-title">{sub.title}</p>
                <div className="task-actions">
                  <button
                    className="btn btn-ghost btn-small"
                    onClick={() => void markOpen(sub)}
                  >
                    Restore
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="panel tasks-page">
      <div className="section-head">
        <div>
          <h2>Tasks</h2>
          <p>Create and organize work. Use Work on this to put a task in hand on Today.</p>
        </div>
      </div>

      <form className="task-composer" onSubmit={handleCreate}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="New task…"
          aria-label="New task"
        />
        <button className="btn btn-primary" type="submit">
          Add
        </button>
      </form>

      {activeRoots.length === 0 ? (
        <div className="empty">No active tasks yet. Add one, then put it in hand.</div>
      ) : (
        <div className="task-list">{activeRoots.map(renderActiveTask)}</div>
      )}

      <div className="done-section">
        <button
          className="done-section-toggle"
          onClick={() => setDoneOpen((v) => !v)}
          aria-expanded={doneOpen}
        >
          <h3>Done</h3>
          <span>
            {doneRoots.length} · {doneOpen ? "Hide" : "Show"}
          </span>
        </button>

        {doneOpen &&
          (doneRoots.length === 0 ? (
            <div className="empty">Completed tasks will show up here.</div>
          ) : (
            <div className="task-list">{doneRoots.map(renderDoneTask)}</div>
          ))}
      </div>
    </div>
  );
}
