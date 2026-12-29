# Daily Tracker

A small, self-hosted **daily study routine tracker**: set a target for each
subject, log how much you actually did, and see your progress day by day.
It runs entirely on your own laptop — no account, no cloud, no database to
install.

## Features

- **Date-selected view** — previous/next day arrows, a Mon–Sun week strip with
  mini progress bars, and a date picker to jump to any day.
- **Day summary** — done vs target, time left, percentage, and a status pill
  (Target met / In progress / Planned / Short by …).
- **Subject cards** — per-subject progress bar, a **+15m** quick-log button,
  Edit and Delete.
- **All days list** — one row per date; tap a row to jump to that day.
- **Stats** — today, this week, days target met, all-time total.
- **Sample data** — on first run (empty state) you can load a few clearly
  marked sample entries to see how it looks, then delete them like normal
  entries.
- **Responsive UI** — works on phone-width screens as well as desktop; form
  fields stack full-width on small screens.

> **How targets work:** subject targets **add together**. Four subjects at
> the 2-hour default make an 8-hour day target. To split a fixed 2-hour day
> across four subjects, set each subject's target to 30 minutes.

## Prerequisites

- **Node.js 20 or newer** (includes npm). Check with `node -v`.
  Download from <https://nodejs.org> if needed.

## Run it

Clone the repo and install dependencies:

```bash
git clone https://github.com/pratyay001/Daily-Tracker.git
cd Daily-Tracker
npm install
```

### Option A — local "production" mode (recommended for daily use)

```bash
npm run build
npm start
```

Then open <http://localhost:3001>. One server serves both the API and the
built frontend. Stop it with `Ctrl+C`.

### Option B — development mode (hot reload)

```bash
npm run dev
```

This runs the API on port 3001 and the Vite dev server on port 5173
together. Open <http://localhost:5173>. API calls to `/api` are proxied to
the backend automatically.

## Where your data lives

Entries are stored in a plain JSON file:

```
data/entries.json
```

- It is created automatically the first time you add an entry.
- It is **gitignored**, so your study data never gets committed or pushed.
- Back it up by copying the file; move to another machine by copying it into
  the same place.

## Project structure

```
daily-tracker/
├── index.html          # Vite entry page
├── package.json        # scripts + dependencies
├── vite.config.ts      # dev server (5173) + /api proxy to 3001
├── server/
│   └── index.js        # Express API + serves dist/ in production
├── src/
│   ├── main.tsx        # React entry point
│   ├── App.tsx         # the whole UI
│   ├── api.ts          # typed fetch wrappers for the API
│   ├── study.ts        # date + formatting helpers
│   └── styles.css      # responsive styles
└── data/
    └── entries.json    # your data (gitignored, auto-created)
```

Stack: React + Vite + TypeScript on the frontend, Express on the backend,
JSON-file persistence. No native database dependencies.

## API

Base URL in production mode: `http://localhost:3001`

| Method | Endpoint                  | Description                                      |
| ------ | ------------------------- | ------------------------------------------------ |
| GET    | `/api/entries`            | List all entries                                 |
| POST   | `/api/entries`            | Create an entry                                  |
| PUT    | `/api/entries/:id`        | Update an entry (partial updates allowed)        |
| POST   | `/api/entries/:id/adjust` | Adjust `doneMinutes` by `{ "deltaMinutes": 15 }` |
| DELETE | `/api/entries/:id`        | Delete an entry                                  |

An entry looks like:

```json
{
  "id": 1,
  "date": "2026-12-26",
  "subject": "React-Redux",
  "targetMinutes": 60,
  "doneMinutes": 30,
  "note": "optional"
}
```

`date` is `YYYY-MM-DD`, `targetMinutes` defaults to 120 (2 hours),
`doneMinutes` defaults to 0, and `note` is optional.

Example:

```bash
curl -X POST http://localhost:3001/api/entries \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-12-26","subject":"TypeScript","targetMinutes":60,"doneMinutes":0}'
```

## Notes

- The server listens on port 3001 by default; override with `PORT=4000 npm start`.
- This is a local, single-user app: there is no login, so don't expose it to
  the public internet as-is.

## Code style

Prettier formats the code and ESLint lints it (flat config in
`eslint.config.js`, Prettier settings in `.prettierrc.json`):

```bash
npm run format        # format all files with Prettier
npm run format:check  # check formatting without writing
npm run lint          # lint with ESLint
npm run lint:fix      # auto-fix lint issues where possible
```

VS Code users: the recommended Prettier and ESLint extensions are listed in
`.vscode/extensions.json`, and format-on-save is enabled in
`.vscode/settings.json`.

## Sync data with MongoDB Atlas (free)

By default entries live in `data/entries.json` on one machine. To sync the
same data across your laptop, phone and anywhere else, use a free
[MongoDB Atlas](https://www.mongodb.com/pricing) M0 cluster (512 MB, free
forever — far more than this app needs):

1. Create a free Atlas account and an **M0** cluster (pick a region near you,
   e.g. Mumbai).
2. Under **Database Access**, create a database user with a strong password.
3. Under **Network Access**, allow your IP address (or `0.0.0.0/0` if your IP
   keeps changing — the password still protects the data).
4. Click **Connect → Drivers** and copy the connection string.
5. Copy `.env.example` to `.env` and paste your string as `MONGODB_URI`.
6. Restart: `npm start`. The server log should say
   `Storage: MongoDB Atlas (synced)`.

Use the same `.env` on every machine and they all share one dataset.
Never commit `.env` — it contains your database password (it is gitignored).
Without `MONGODB_URI`, the app falls back to the local JSON file.
