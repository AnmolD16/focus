import { contextBridge, ipcRenderer, IpcRendererEvent } from "electron";
import type {
  BlockedSite,
  CompletionsByDate,
  MonthlyAnalytics,
  Settings,
  Task,
  TaskStatus,
  TaskTimeReport,
  TimerState,
} from "./types";

const api = {
  tasks: {
    list: (): Promise<Task[]> => ipcRenderer.invoke("tasks:list"),
    create: (input: {
      title: string;
      notes?: string;
      parentId?: string | null;
    }): Promise<Task> => ipcRenderer.invoke("tasks:create", input),
    update: (
      id: string,
      patch: { title?: string; notes?: string; status?: TaskStatus }
    ): Promise<Task | null> => ipcRenderer.invoke("tasks:update", id, patch),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke("tasks:delete", id),
  },
  settings: {
    get: (): Promise<Settings> => ipcRenderer.invoke("settings:get"),
    update: (partial: Partial<Settings>): Promise<Settings> =>
      ipcRenderer.invoke("settings:update", partial),
  },
  analytics: {
    monthly: (year: number, month: number): Promise<MonthlyAnalytics> =>
      ipcRenderer.invoke("analytics:monthly", year, month),
    completions: (year: number, month: number): Promise<CompletionsByDate> =>
      ipcRenderer.invoke("analytics:completions", year, month),
    timeByTask: (year: number, month: number): Promise<TaskTimeReport> =>
      ipcRenderer.invoke("analytics:timeByTask", year, month),
  },
  blocks: {
    list: (): Promise<BlockedSite[]> => ipcRenderer.invoke("blocks:list"),
    add: (host: string): Promise<BlockedSite> => ipcRenderer.invoke("blocks:add", host),
    remove: (id: string): Promise<boolean> => ipcRenderer.invoke("blocks:remove", id),
    status: (): Promise<{ active: boolean; count: number }> =>
      ipcRenderer.invoke("blocks:status"),
  },
  timer: {
    get: (): Promise<TimerState> => ipcRenderer.invoke("timer:get"),
    start: (taskId: string, subtaskId: string | null): Promise<TimerState> =>
      ipcRenderer.invoke("timer:start", taskId, subtaskId),
    pause: (): Promise<TimerState> => ipcRenderer.invoke("timer:pause"),
    resume: (): Promise<TimerState> => ipcRenderer.invoke("timer:resume"),
    skip: (): Promise<TimerState> => ipcRenderer.invoke("timer:skip"),
    abandon: (): Promise<TimerState> => ipcRenderer.invoke("timer:abandon"),
    onUpdate: (callback: (state: TimerState) => void): (() => void) => {
      const handler = (_event: IpcRendererEvent, state: TimerState) => callback(state);
      ipcRenderer.on("timer:update", handler);
      return () => ipcRenderer.removeListener("timer:update", handler);
    },
  },
  window: {
    showMain: (): Promise<void> => ipcRenderer.invoke("window:showMain"),
    role: (): Promise<"main" | "widget" | "break"> => ipcRenderer.invoke("window:role"),
  },
};

contextBridge.exposeInMainWorld("focusApp", api);

export type FocusApi = typeof api;
