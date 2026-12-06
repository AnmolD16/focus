# Focus

A **macOS desktop** Pomodoro app for deep work: one task in hand, timed focus sessions, a floating timer widget, protected break lock, optional website blocking, and monthly analytics.

Built with **Electron + React + TypeScript**. All data stays on your Mac (local SQLite).

---

## Who this is for

Anyone on a Mac who wants a simple focus loop:

1. Put a task in hand  
2. Run a focus session  
3. Take a locked break  
4. Review what you finished and where time went  

---

## Features

- **Today** — only the current task (and sub-tasks) + timer. The timer will not start without a task in hand.
- **Tasks** — create, edit, delete tasks and sub-tasks; use **Work on this** to put something in hand.
- **Sessions** — focus blocks (≥ 25 min, configurable), 5-minute short breaks, 15-minute long break after every 4 sessions.
- **Floating widget** — always-on-top mini timer while a session runs.
- **Break lock** — fullscreen overlay during breaks; unlocks **1 minute before** the break ends.
- **Block** — websites blocked system-wide during focus (via `/etc/hosts`); cleared on breaks and when you end a session.
- **Analytics** — monthly overview, time by task/sub-task, and completions by date.

---

## Requirements

- **macOS** (desktop app; not iOS / not Mac App Store)
- **Node.js 20+** (LTS recommended)
- **npm** (comes with Node)

---

## How other people can use it

There is no App Store build yet. Others run it from source:

### 1. Clone the repo

```bash
git clone https://github.com/AnmolD16/focus.git
cd "focus/vibe coding/focus(Pomodoro)"
```

Path in this repo: **`vibe coding/focus(Pomodoro)/`** (app code).

### 2. Install dependencies

```bash
npm install
npm run rebuild
```

`rebuild` compiles the native SQLite module for Electron. If the app fails to open the database, run `npm run rebuild` again.

### 3. Start the app

```bash
npm run dev
```

This launches Vite + Electron. A **Focus** window should open.

### 4. Daily workflow

1. Open the **Tasks** tab → add a task (and optional sub-tasks).  
2. Click **Work on this** on the task or sub-task you want.  
3. On **Today**, click **Start focus**.  
4. Use the floating widget; during breaks the lock screen appears.  
5. Mark the task/sub-task **done**, then pick the next one from **Tasks**.  
6. Check **Analytics** for time spent and completion history.

### Website blocking note

The first time a focus session starts with sites on the **Block** list, macOS will ask for your password so Focus can update a marked section of `/etc/hosts`. Blocks are removed on break, when you end the session, and when the app quits.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Run the desktop app in development |
| `npm run rebuild` | Rebuild `better-sqlite3` for Electron |
| `npm run build` | Production build of renderer + electron main |
| `npm run dist` | Package a macOS `Focus.app` into `release/mac*` |
| `npm run dist:dmg` | Package a `.dmg` installer |

### Packaged app

```bash
npm run rebuild
npm run dist
open "release/mac-arm64/Focus.app"   # Apple Silicon
# or: open "release/mac/Focus.app"   # Intel
```

Drag `Focus.app` to Applications or the Dock. The first Gatekeeper warning is normal for an unsigned local build — right-click → Open.

---

## Data & privacy

- Database path: `~/Library/Application Support/focus/focus.db`
- No account, no cloud sync, no telemetry in this project
- Clearing app data: quit Focus and delete that folder if you want a fresh start

---

## Project layout

```
electron/     # Main process: windows, timer, SQLite, website blocker
src/          # React UI (Today, Tasks, Block, Analytics)
```

For stack details, process model, data schema, and subsystem design, see **[ARCHITECTURE.md](./ARCHITECTURE.md)**.

---

## Limitations

- **macOS only** in practice (hosts blocking + break lock are Mac-oriented)
- **Not on the Mac App Store** — App Store sandbox cannot support `/etc/hosts` blocking as implemented
- Distributed as **source** for now (run with Node); a signed `.dmg` can be added later

---

## License

MIT — free to use, modify, and share.
