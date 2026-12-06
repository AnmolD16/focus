import {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  shell,
} from "electron";
import path from "path";
import {
  initDb,
  listTasks,
  createTask,
  updateTask,
  deleteTask,
  getSettings,
  updateSettings,
  getMonthlyAnalytics,
  getCompletionsByDate,
  getTaskTimeReport,
  listBlockedHosts,
  addBlockedHost,
  removeBlockedHost,
} from "./db";
import { TimerEngine } from "./timer";
import {
  adoptExistingBlocks,
  applyWebsiteBlocks,
  clearWebsiteBlocks,
  hostsHasFocusBlock,
  isBlockingActive,
  normalizeHost,
  syncBlocksForPhase,
} from "./blocker";
import type { Settings, TaskStatus } from "./types";

let isQuittingAfterHostsCleanup = false;

process.env.DIST = path.join(__dirname, "../dist");
process.env.VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
const RENDERER_DIST = path.join(__dirname, "../dist");

let mainWindow: BrowserWindow | null = null;
let widgetWindow: BrowserWindow | null = null;
let lockWindow: BrowserWindow | null = null;
let timerEngine: TimerEngine;
let escHoldTimer: NodeJS.Timeout | null = null;
let escHoldStarted = 0;

function preloadPath(): string {
  return path.join(__dirname, "preload.js");
}

function pageUrl(hash: string): string {
  if (VITE_DEV_SERVER_URL) {
    return `${VITE_DEV_SERVER_URL}#${hash}`;
  }
  return `file://${path.join(RENDERER_DIST, "index.html")}#${hash}`;
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 860,
    minHeight: 600,
    title: "Focus",
    backgroundColor: "#0f2e28",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadURL(pageUrl("/"));
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
}

function createWidgetWindow(): void {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.show();
    return;
  }

  const display = screen.getPrimaryDisplay().workArea;
  widgetWindow = new BrowserWindow({
    width: 188,
    height: 72,
    x: display.x + display.width - 220,
    y: display.y + 24,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: true,
    show: false,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  widgetWindow.setAlwaysOnTop(true, "floating");
  widgetWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  widgetWindow.loadURL(pageUrl("/widget"));
  widgetWindow.on("closed", () => {
    widgetWindow = null;
  });
}

function showWidget(): void {
  createWidgetWindow();
  widgetWindow?.showInactive();
}

function hideWidget(): void {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.hide();
  }
}

function createLockWindow(): void {
  if (lockWindow && !lockWindow.isDestroyed()) return;

  const { bounds } = screen.getPrimaryDisplay();
  lockWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    transparent: false,
    resizable: false,
    movable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    backgroundColor: "#0a1f1c",
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  lockWindow.setAlwaysOnTop(true, "screen-saver");
  lockWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  lockWindow.setSimpleFullScreen(true);
  lockWindow.loadURL(pageUrl("/break"));
  lockWindow.on("closed", () => {
    lockWindow = null;
  });

  lockWindow.webContents.on("before-input-event", (event, input) => {
    if (input.key === "Escape") {
      if (input.type === "keyDown" && !escHoldStarted) {
        escHoldStarted = Date.now();
        escHoldTimer = setTimeout(() => {
          timerEngine.abandon();
          setBreakLock(false);
          escHoldStarted = 0;
        }, 3000);
      }
      if (input.type === "keyUp") {
        if (escHoldTimer) clearTimeout(escHoldTimer);
        escHoldTimer = null;
        escHoldStarted = 0;
      }
      event.preventDefault();
    }
  });
}

function setBreakLock(locked: boolean): void {
  // Breaks stay unlocked so you can switch to Safari and other apps.
  // The floating widget still shows the break countdown.
  if (locked) {
    playBeep();
    if (lockWindow && !lockWindow.isDestroyed()) {
      lockWindow.hide();
    }
    return;
  }
  if (lockWindow && !lockWindow.isDestroyed()) {
    lockWindow.hide();
  }
}

function playBeep(): void {
  // Soft system beep via shell — renderer also plays Web Audio chime
  shell.beep();
}

function broadcastTimer(): void {
  const state = timerEngine.getState();
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send("timer:update", state);
  }

  if (state.active) {
    showWidget();
  } else {
    hideWidget();
  }
}

function registerIpc(): void {
  ipcMain.handle("tasks:list", () => listTasks());
  ipcMain.handle(
    "tasks:create",
    (_e, input: { title: string; notes?: string; parentId?: string | null }) =>
      createTask(input)
  );
  ipcMain.handle(
    "tasks:update",
    (
      _e,
      id: string,
      patch: { title?: string; notes?: string; status?: TaskStatus }
    ) => updateTask(id, patch)
  );
  ipcMain.handle("tasks:delete", (_e, id: string) => deleteTask(id));

  ipcMain.handle("settings:get", () => getSettings());
  ipcMain.handle("settings:update", (_e, partial: Partial<Settings>) => {
    const next = updateSettings(partial);
    timerEngine.refreshSettings();
    return next;
  });

  ipcMain.handle("analytics:monthly", (_e, year: number, month: number) =>
    getMonthlyAnalytics(year, month)
  );
  ipcMain.handle("analytics:completions", (_e, year: number, month: number) =>
    getCompletionsByDate(year, month)
  );
  ipcMain.handle("analytics:timeByTask", (_e, year: number, month: number) =>
    getTaskTimeReport(year, month)
  );

  ipcMain.handle("blocks:list", () => listBlockedHosts());
  ipcMain.handle("blocks:add", (_e, raw: string) => {
    const host = normalizeHost(raw);
    if (!host) throw new Error("Enter a valid domain, e.g. youtube.com");
    const existing = listBlockedHosts().find((s) => s.host === host);
    if (existing) return existing;
    const row = addBlockedHost(host);
    // Re-apply only if blocks are already active this launch (list changed).
    if (isBlockingActive()) {
      void applyWebsiteBlocks({ force: true });
    }
    return row;
  });
  ipcMain.handle("blocks:remove", (_e, id: string) => {
    const ok = removeBlockedHost(id);
    if (isBlockingActive()) {
      void applyWebsiteBlocks({ force: true });
    }
    return ok;
  });
  ipcMain.handle("blocks:status", () => ({
    active: isBlockingActive(),
    count: listBlockedHosts().length,
  }));

  ipcMain.handle("timer:get", () => timerEngine.getState());
  ipcMain.handle(
    "timer:start",
    (_e, taskId: string, subtaskId: string | null) => {
      if (!taskId) {
        throw new Error("Pick a task before starting a focus session");
      }
      const task = listTasks().find((t) => t.id === (subtaskId ?? taskId));
      if (!task || task.status === "done") {
        throw new Error("Choose an open task before starting");
      }
      const state = timerEngine.startWork(taskId, subtaskId);
      broadcastTimer();
      return state;
    }
  );
  ipcMain.handle("timer:pause", () => {
    const state = timerEngine.pause();
    broadcastTimer();
    return state;
  });
  ipcMain.handle("timer:resume", () => {
    const state = timerEngine.resume();
    broadcastTimer();
    return state;
  });
  ipcMain.handle("timer:skip", () => {
    const state = timerEngine.skip();
    broadcastTimer();
    return state;
  });
  ipcMain.handle("timer:abandon", () => {
    const state = timerEngine.abandon();
    setBreakLock(false);
    broadcastTimer();
    return state;
  });

  ipcMain.handle("window:showMain", () => {
    if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
    mainWindow?.show();
    mainWindow?.focus();
  });

  ipcMain.handle("window:role", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win === widgetWindow) return "widget";
    if (win === lockWindow) return "break";
    return "main";
  });
}

app.whenReady().then(() => {
  initDb();
  // Don't rewrite /etc/hosts on launch (avoids a password prompt).
  adoptExistingBlocks();

  timerEngine = new TimerEngine();
  timerEngine.setBreakLockHandler((locked) => {
    setBreakLock(locked);
    broadcastTimer();
  });
  timerEngine.setSessionCompleteHandler(() => {
    playBeep();
  });
  timerEngine.setPhaseChangeHandler((kind) => {
    void syncBlocksForPhase(kind);
  });
  timerEngine.subscribe(() => broadcastTimer());

  registerIpc();
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("before-quit", (event) => {
  // One cleanup prompt on quit if Focus entries are still in /etc/hosts.
  if (isQuittingAfterHostsCleanup || !hostsHasFocusBlock()) return;
  event.preventDefault();
  isQuittingAfterHostsCleanup = true;
  void clearWebsiteBlocks().finally(() => {
    app.exit(0);
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
