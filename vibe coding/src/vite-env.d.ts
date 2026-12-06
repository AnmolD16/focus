/// <reference types="vite/client" />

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

interface FocusApi {
  tasks: {
    list: () => Promise<Task[]>;
    create: (input: {
      title: string;
      notes?: string;
      parentId?: string | null;
    }) => Promise<Task>;
    update: (
      id: string,
      patch: { title?: string; notes?: string; status?: TaskStatus }
    ) => Promise<Task | null>;
    delete: (id: string) => Promise<boolean>;
  };
  settings: {
    get: () => Promise<Settings>;
    update: (partial: Partial<Settings>) => Promise<Settings>;
  };
  analytics: {
    monthly: (year: number, month: number) => Promise<MonthlyAnalytics>;
    completions: (year: number, month: number) => Promise<CompletionsByDate>;
    timeByTask: (year: number, month: number) => Promise<TaskTimeReport>;
  };
  blocks: {
    list: () => Promise<BlockedSite[]>;
    add: (host: string) => Promise<BlockedSite>;
    remove: (id: string) => Promise<boolean>;
    status: () => Promise<{ active: boolean; count: number }>;
  };
  timer: {
    get: () => Promise<TimerState>;
    start: (taskId: string, subtaskId: string | null) => Promise<TimerState>;
    pause: () => Promise<TimerState>;
    resume: () => Promise<TimerState>;
    skip: () => Promise<TimerState>;
    abandon: () => Promise<TimerState>;
    onUpdate: (callback: (state: TimerState) => void) => () => void;
  };
  window: {
    showMain: () => Promise<void>;
    role: () => Promise<"main" | "widget" | "break">;
  };
}

declare global {
  interface Window {
    focusApp: FocusApi;
  }
}

export {};
