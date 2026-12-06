import type { Task } from "../types";

interface CurrentFocusProps {
  task: Task | null;
  subtask: Task | null;
  openSubtasks: Task[];
  doneSubtasks: Task[];
  timerActive: boolean;
  onOpenTasks: () => void;
  onFocusSubtask: (subtaskId: string | null) => void;
  onMarkDone: (task: Task) => void;
  onRefresh: () => Promise<void>;
}

export default function CurrentFocus({
  task,
  subtask,
  openSubtasks,
  doneSubtasks,
  timerActive,
  onOpenTasks,
  onFocusSubtask,
  onMarkDone,
}: CurrentFocusProps) {
  if (!task) {
    return (
      <section className="current-focus empty-focus">
        <p className="eyebrow">In hand</p>
        <h2>No task selected</h2>
        <p className="focus-copy">
          Choose a task from the Tasks tab. The timer stays locked until you have
          one in hand.
        </p>
        <button className="btn btn-primary" onClick={onOpenTasks}>
          Go to Tasks
        </button>
      </section>
    );
  }

  return (
    <section className="current-focus">
      <div className="current-focus-top">
        <p className="eyebrow">In hand</p>
        {!timerActive && (
          <button className="btn btn-ghost btn-small" onClick={onOpenTasks}>
            Change task
          </button>
        )}
      </div>

      <h2 className="current-task-title">{task.title}</h2>

      {subtask ? (
        <p className="current-subtask-line">
          Focusing on sub-task · <strong>{subtask.title}</strong>
        </p>
      ) : openSubtasks.length > 0 ? (
        <p className="current-subtask-line">Whole task · pick a sub-task below if needed</p>
      ) : null}

      {openSubtasks.length > 0 && (
        <div className="current-subtasks">
          <div className="subtask-done-label">Sub-tasks</div>
          {openSubtasks.map((s) => (
            <div
              key={s.id}
              className={`current-sub-row ${subtask?.id === s.id ? "active" : ""}`}
            >
              <button
                className="current-sub-select"
                onClick={() => onFocusSubtask(s.id)}
                disabled={timerActive}
              >
                {s.title}
              </button>
              <div className="task-actions">
                {!timerActive && (
                  <>
                    <button
                      className="btn btn-ghost btn-small"
                      onClick={() => onFocusSubtask(s.id)}
                    >
                      Focus
                    </button>
                    <button
                      className="btn btn-primary btn-small"
                      onClick={() => onMarkDone(s)}
                    >
                      Mark done
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {doneSubtasks.length > 0 && (
        <div className="current-subtasks done-soft">
          <div className="subtask-done-label">Done</div>
          {doneSubtasks.map((s) => (
            <div key={s.id} className="current-sub-row done">
              <span>{s.title}</span>
            </div>
          ))}
        </div>
      )}

      <div className="current-focus-actions">
        {!timerActive && (
          <>
            {subtask && (
              <button
                className="btn btn-ghost"
                onClick={() => onFocusSubtask(null)}
              >
                Focus whole task
              </button>
            )}
            <button
              className="btn btn-primary"
              onClick={() => onMarkDone(subtask ?? task)}
            >
              Mark {subtask ? "sub-task" : "task"} done
            </button>
          </>
        )}
      </div>
    </section>
  );
}
