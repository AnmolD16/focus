# Focus — Architecture

This document describes the **stack**, **process model**, **data layer**, and **major subsystems** of Focus as it exists today.

For product usage (install, run, workflow), see [README.md](./README.md).

---

## 1. High-level shape

Focus is a **local-first macOS desktop app**. There is **no remote API, no cloud account, and no server**.

```text
┌─────────────────────────────────────────────────────────────┐
│                        Electron App                          │
│                                                              │
│  ┌──────────────────┐    IPC     ┌────────────────────────┐ │
│  │ Renderer (React) │◄──────────►│ Main process (Node)    │ │
│  │  UI / views      │  preload   │  windows, timer, DB,   │ │
│  │                  │  bridge    │  hosts blocker         │ │
│  └──────────────────┘            └───────────┬────────────┘ │
│                                              │               │
│                                              ▼               │
│                                   SQLite (focus.db)          │
│                                   + /etc/hosts (blocks)      │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Stack (what it is built from)

| Layer | Technology | Role |
| --- | --- | --- |
| Desktop shell | **Electron 34** | Native windows, OS integration, Node in main process |
| UI | **React 19** + **TypeScript** | Renderer UI |
| Bundler / dev | **Vite 6** + **vite-plugin-electron** | Dev server, HMR, build main/preload/renderer |
| Persistence | **better-sqlite3** | Local relational store |
| Fonts / styling | **Fraunces + Figtree**, custom CSS | Visual system (no UI kit) |
| Package manager | **npm** | Dependencies & scripts |

### Why Electron

Needed capabilities that a browser tab cannot provide cleanly:

- Always-on-top **floating timer widget**
- **Fullscreen break lock** across workspaces
- **System-wide website blocking** via `/etc/hosts` (admin privileges)

---

## 3. Process & window architecture

Electron runs **two kinds of processes**:

1. **Main process** (`electron/main.ts`) — privileged Node.js. Owns windows, timer engine, SQLite, and hosts-file blocker.
2. **Renderer process(es)** — Chromium. Runs the React app. No direct Node/FS access; talks to main via a **preload bridge**.

### Windows

| Window | Purpose | Notes |
| --- | --- | --- |
| **Main** | Today / Tasks / Block / Analytics | Primary UI |
| **Widget** | Tiny always-on-top timer | Shown while a session is active |
| **Break lock** | Fullscreen overlay during breaks | Dismisses 1 minute before break ends |

All three load the **same** React bundle and choose a view by URL hash / window role:

- `#/` → main app  
- `#/widget` → widget  
- `#/break` → break lock  

Routing entry: `src/App.tsx`.

---

## 4. Security boundary (preload + IPC)

```text
Renderer  →  window.focusApp.*  →  preload (contextBridge)  →  ipcRenderer
                                                              ↓
Main      ←  ipcMain.handle(...)  ←  db / timer / blocker
```

- `contextIsolation: true`, `nodeIntegration: false`
- API surface is defined in `electron/preload.ts` and typed for the UI in `src/vite-env.d.ts`
- Renderers never import `better-sqlite3` or touch the filesystem directly

---

## 5. Repository layout

```text
vibe coding/focus(Pomodoro)/  # App root inside this repository
├── electron/                 # Main process (Node + Electron APIs)
│   ├── main.ts               # App lifecycle, windows, IPC registration
│   ├── preload.ts            # Safe bridge → window.focusApp
│   ├── db.ts                 # SQLite schema + queries
│   ├── timer.ts              # Pomodoro state machine (wall-clock based)
│   ├── blocker.ts            # /etc/hosts block apply/clear
│   └── types.ts              # Shared domain types (main side)
├── src/                      # Renderer (React)
│   ├── App.tsx               # Window role switcher
│   ├── views/                # MainApp, WidgetView, BreakView
│   ├── components/           # Tasks, timer panel, analytics, block list…
│   ├── hooks/                # e.g. useTimer (IPC subscription)
│   ├── lib/                  # format, sound helpers
│   └── styles/               # global CSS
├── vite.config.ts            # Vite + electron plugin
├── package.json
├── README.md                 # Product / how to run
└── ARCHITECTURE.md           # This file
```

---

## 6. Data architecture

### Location

```text
~/Library/Application Support/focus/focus.db
```

Opened in main via `app.getPath("userData")` + `better-sqlite3` (WAL mode).

### Schema (conceptual)

```text
tasks
  id, parent_id?, title, notes, status, created_at, completed_at
  └── parent_id NULL  → top-level task
  └── parent_id set   → sub-task

sessions
  id, task_id?, subtask_id?, kind, planned_ms, started_at, ended_at, status
  └── kind: work | short_break | long_break
  └── status: running | paused | completed | abandoned

settings
  key / value
  └── durations, sessions-until-long-break, currentTaskId, currentSubtaskId

blocked_sites
  id, host, created_at
```

### “Current task in hand”

Not a separate table. Stored in **settings** as `currentTaskId` / `currentSubtaskId`. Today’s screen and the timer both require this before **Start focus**.

### Analytics

Computed **on read** from `tasks` + `sessions` (no separate analytics store):

- Monthly totals & daily charts  
- Completions grouped by date  
- Focus minutes rolled up per task / sub-task  

---

## 7. Core subsystems

### 7.1 Timer engine (`electron/timer.ts`)

- Lives in the **main process** so it keeps ticking even if a renderer is idle
- Uses a **wall-clock deadline** (`endsAt`) + interval ticks (not “sleep N minutes” alone)
- Phases auto-chain: work → short break → … → long break every N work sessions → work
- Emits state to all windows over IPC (`timer:update`)
- Phase changes drive side effects:
  - **Break lock** show/hide
  - **Website blocks** apply on `work`, clear otherwise

### 7.2 Website blocker (`electron/blocker.ts`)

- Maintains a marked section in `/etc/hosts`:

  ```text
  # FOCUS-BLOCK-BEGIN
  ...
  # FOCUS-BLOCK-END
  ```

- Applied when a **work** session starts
- Cleared on **breaks** (and abandon) so Safari/reading works; re-applied on the next focus block
- Cleared on **app quit** if anything is left
- Break overlay lock is disabled — breaks stay unlocked; the widget shows the countdown
- Uses macOS `osascript` **with administrator privileges** to write hosts + flush DNS

### 7.3 UI domains (`src/views/MainApp.tsx`)

| Tab | Responsibility |
| --- | --- |
| **Today** | Current task in hand + session timer only |
| **Tasks** | Full CRUD; **Work on this** sets current task |
| **Block** | Manage blocked domains |
| **Analytics** | Overview / Time / Done |

---

## 8. Runtime data flow (start focus)

```text
User: Tasks → Work on this
  → settings.currentTaskId / currentSubtaskId saved in SQLite

User: Today → Start focus
  → renderer: focusApp.timer.start(taskId, subtaskId)
  → main: validates open task → TimerEngine.startWork
  → session row inserted
  → widget window shown
  → blocker applies hosts (if list non-empty)
  → all windows receive timer:update

Work completes
  → session marked completed
  → short/long break begins
  → hosts cleared; lock window may show
  → unlock ~1 minute before break end
  → next work phase begins (same task in hand)
```

---

## 9. Build & run model

| Mode | What happens |
| --- | --- |
| `npm run dev` | Vite serves renderer; plugin builds/watches main + preload; Electron launches |
| `npm run rebuild` | Recompiles native `better-sqlite3` against Electron’s Node ABI |
| `npm run build` | Production bundles for renderer + electron main |

Native module note: after Node/Electron upgrades, **`npm run rebuild`** is required or SQLite may fail to load.

---

## 10. Non-goals (current architecture)

- No sync / multi-device backend  
- No Mac App Store distribution (sandbox cannot support hosts-file blocking as designed)  
- No mobile clients  
- No plugin system  

---

## 11. Extension points (if you change the architecture)

| Goal | Likely touch points |
| --- | --- |
| Cloud sync | Replace or wrap `db.ts`; keep IPC contracts stable |
| Packaged `.dmg` | `electron-builder` / notarization; keep blocker entitlements in mind |
| App Store–safe blocking | Replace `blocker.ts` with a Network Extension / content filter approach |
| More window types | `main.ts` window factory + hash route in `App.tsx` |
