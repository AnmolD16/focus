import { useEffect, useState } from "react";
import type {
  CompletionsByDate,
  MonthlyAnalytics,
  TaskTimeReport,
} from "../types";
import {
  formatCompletedTime,
  formatFocusMinutes,
  monthLabel,
} from "../lib/format";

type AnalyticsTab = "overview" | "time" | "done";

export default function Analytics() {
  const now = new Date();
  const [tab, setTab] = useState<AnalyticsTab>("overview");
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<MonthlyAnalytics | null>(null);
  const [done, setDone] = useState<CompletionsByDate | null>(null);
  const [timeReport, setTimeReport] = useState<TaskTimeReport | null>(null);

  useEffect(() => {
    void window.focusApp.analytics.monthly(year, month).then(setData);
    void window.focusApp.analytics.completions(year, month).then(setDone);
    void window.focusApp.analytics.timeByTask(year, month).then(setTimeReport);
  }, [year, month]);

  function shift(delta: number) {
    const d = new Date(year, month - 1 + delta, 1);
    setYear(d.getFullYear());
    setMonth(d.getMonth() + 1);
  }

  const totalDoneItems =
    done?.days.reduce((sum, day) => sum + day.items.length, 0) ?? 0;

  return (
    <div className="analytics-page">
      <div className="analytics-header">
        <div>
          <h2>Analytics</h2>
          <p>Monthly overview, time by task, and completions by date.</p>
        </div>
        <div className="month-nav">
          <button className="btn btn-ghost btn-small" onClick={() => shift(-1)}>
            ‹
          </button>
          <span className="month-label">{monthLabel(year, month)}</span>
          <button className="btn btn-ghost btn-small" onClick={() => shift(1)}>
            ›
          </button>
        </div>
      </div>

      <nav className="subtabs" aria-label="Analytics sections">
        <button
          className={`subtab ${tab === "overview" ? "active" : ""}`}
          onClick={() => setTab("overview")}
        >
          Overview
        </button>
        <button
          className={`subtab ${tab === "time" ? "active" : ""}`}
          onClick={() => setTab("time")}
        >
          Time
        </button>
        <button
          className={`subtab ${tab === "done" ? "active" : ""}`}
          onClick={() => setTab("done")}
        >
          Done
        </button>
      </nav>

      {tab === "overview" && (
        <>
          {!data ? (
            <div className="empty">Loading month…</div>
          ) : (
            <>
              <div className="stat-row">
                <div className="stat">
                  <div className="value">{data.tasksCompleted}</div>
                  <div className="label">Tasks done</div>
                </div>
                <div className="stat">
                  <div className="value">{data.subtasksCompleted}</div>
                  <div className="label">Sub-tasks done</div>
                </div>
                <div className="stat">
                  <div className="value">{data.completionRate}%</div>
                  <div className="label">Completion rate</div>
                </div>
                <div className="stat">
                  <div className="value">{data.focusMinutes}</div>
                  <div className="label">Focus minutes</div>
                </div>
                <div className="stat">
                  <div className="value">{data.sessionsFinished}</div>
                  <div className="label">Sessions</div>
                </div>
                <div className="stat">
                  <div className="value">{data.tasksCreated}</div>
                  <div className="label">Tasks created</div>
                </div>
              </div>

              <div className="charts">
                <section className="chart-block">
                  <h3>Daily focus minutes</h3>
                  <svg
                    className="chart"
                    viewBox="0 0 620 160"
                    preserveAspectRatio="none"
                  >
                    {data.dailyFocusMinutes.map((d, i) => {
                      const maxFocus = Math.max(
                        1,
                        ...data.dailyFocusMinutes.map((x) => x.minutes)
                      );
                      const barW = 620 / data.dailyFocusMinutes.length;
                      const h = (d.minutes / maxFocus) * 140;
                      return (
                        <rect
                          key={`f-${d.day}`}
                          x={i * barW + 1}
                          y={150 - h}
                          width={Math.max(2, barW - 2)}
                          height={h}
                          rx={3}
                          fill="rgba(61,184,154,0.75)"
                        />
                      );
                    })}
                  </svg>
                </section>

                <section className="chart-block">
                  <h3>Tasks completed per day</h3>
                  <svg
                    className="chart"
                    viewBox="0 0 620 160"
                    preserveAspectRatio="none"
                  >
                    {data.dailyTasksCompleted.map((d, i) => {
                      const maxTasks = Math.max(
                        1,
                        ...data.dailyTasksCompleted.map((x) => x.count)
                      );
                      const barW = 620 / data.dailyTasksCompleted.length;
                      const h = (d.count / maxTasks) * 140;
                      return (
                        <rect
                          key={`t-${d.day}`}
                          x={i * barW + 1}
                          y={150 - h}
                          width={Math.max(2, barW - 2)}
                          height={h}
                          rx={3}
                          fill="rgba(90,143,212,0.8)"
                        />
                      );
                    })}
                  </svg>
                </section>
              </div>
            </>
          )}
        </>
      )}

      {tab === "time" && (
        <div className="time-report">
          {!timeReport ? (
            <div className="empty">Loading time…</div>
          ) : timeReport.tasks.length === 0 ? (
            <div className="empty">
              No focus sessions logged in {monthLabel(year, month)} yet.
            </div>
          ) : (
            <>
              <p className="done-log-summary">
                Focus time from completed sessions this month, by task and
                sub-task.
              </p>
              <ul className="time-task-list">
                {timeReport.tasks.map((task) => {
                  const maxMinutes = Math.max(
                    1,
                    ...timeReport.tasks.map((t) => t.focusMinutes)
                  );
                  const width = Math.round(
                    (task.focusMinutes / maxMinutes) * 100
                  );
                  return (
                    <li key={task.id} className="time-task">
                      <div className="time-task-head">
                        <div>
                          <div className="time-task-title">{task.title}</div>
                          <div className="time-task-meta">
                            Task · {task.sessions} session
                            {task.sessions === 1 ? "" : "s"}
                          </div>
                        </div>
                        <div className="time-task-minutes">
                          {formatFocusMinutes(task.focusMinutes)}
                        </div>
                      </div>
                      <div className="time-bar" aria-hidden>
                        <span style={{ width: `${width}%` }} />
                      </div>
                      {task.subtasks.length > 0 && (
                        <ul className="time-sub-list">
                          {task.subtasks.map((sub) => (
                            <li key={sub.id} className="time-sub">
                              <div>
                                <div className="time-task-title">{sub.title}</div>
                                <div className="time-task-meta">
                                  Sub-task · {sub.sessions} session
                                  {sub.sessions === 1 ? "" : "s"}
                                </div>
                              </div>
                              <div className="time-task-minutes">
                                {formatFocusMinutes(sub.focusMinutes)}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}

      {tab === "done" && (
        <div className="done-log">
          {!done ? (
            <div className="empty">Loading completions…</div>
          ) : done.days.length === 0 ? (
            <div className="empty">
              Nothing marked done in {monthLabel(year, month)} yet.
            </div>
          ) : (
            <>
              <p className="done-log-summary">
                {totalDoneItems} completion{totalDoneItems === 1 ? "" : "s"} this
                month
              </p>
              {done.days.map((day) => (
                <section key={day.date} className="done-day">
                  <header className="done-day-head">
                    <h3>{day.label}</h3>
                    <span>
                      {day.items.length} item{day.items.length === 1 ? "" : "s"}
                    </span>
                  </header>
                  <ul className="done-day-list">
                    {day.items.map((item) => (
                      <li key={item.id} className="done-day-item">
                        <div className="done-day-copy">
                          <span className="done-day-title">{item.title}</span>
                          <span className="done-day-meta">
                            {item.kind === "subtask"
                              ? `Sub-task${item.parentTitle ? ` · ${item.parentTitle}` : ""}`
                              : "Task"}
                            {" · "}
                            {formatFocusMinutes(item.focusMinutes)} focused
                          </span>
                        </div>
                        <time dateTime={item.completedAt}>
                          {formatCompletedTime(item.completedAt)}
                        </time>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
