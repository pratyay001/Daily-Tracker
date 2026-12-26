// Daily Tracker API server.
// Plain Express + a JSON file for storage — no database to install.
// In production (`npm start`) it also serves the built frontend from ../dist.

import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, "..");
const dataDir = path.join(rootDir, "data");
const dataFile = path.join(dataDir, "entries.json");
const distDir = path.join(rootDir, "dist");

const PORT = process.env.PORT || 3001;

const app = express();
app.use(express.json());

// ---------- storage helpers ----------

function readEntries() {
  try {
    const raw = fs.readFileSync(dataFile, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeEntries(entries) {
  fs.mkdirSync(dataDir, { recursive: true });
  // Write to a temp file then rename, so a crash mid-write can't corrupt data.
  const tmp = `${dataFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(entries, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, dataFile);
}

function nextId(entries) {
  return entries.reduce((max, e) => Math.max(max, e.id || 0), 0) + 1;
}

// ---------- validation ----------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateEntry(body, { partial = false } = {}) {
  const errors = [];
  const out = {};

  if (!partial || body.date !== undefined) {
    if (typeof body.date !== "string" || !DATE_RE.test(body.date)) {
      errors.push("date must be YYYY-MM-DD");
    } else {
      out.date = body.date;
    }
  }

  if (!partial || body.subject !== undefined) {
    if (typeof body.subject !== "string" || body.subject.trim() === "") {
      errors.push("subject is required");
    } else {
      out.subject = body.subject.trim();
    }
  }

  for (const field of ["targetMinutes", "doneMinutes"]) {
    if (body[field] !== undefined) {
      const value = Number(body[field]);
      if (!Number.isFinite(value) || value < 0) {
        errors.push(`${field} must be a non-negative number`);
      } else {
        out[field] = Math.round(value);
      }
    } else if (!partial) {
      out[field] = field === "targetMinutes" ? 120 : 0;
    }
  }

  if (body.note !== undefined) {
    out.note = typeof body.note === "string" ? body.note.trim() : "";
  } else if (!partial) {
    out.note = "";
  }

  return { errors, value: out };
}

// ---------- API ----------

app.get("/api/entries", (_req, res) => {
  res.json({ entries: readEntries() });
});

app.post("/api/entries", (req, res) => {
  const { errors, value } = validateEntry(req.body ?? {});
  if (errors.length > 0) {
    return res.status(400).json({ error: errors.join("; ") });
  }
  const entries = readEntries();
  const entry = { id: nextId(entries), ...value };
  entries.push(entry);
  writeEntries(entries);
  res.status(201).json({ entry });
});

app.put("/api/entries/:id", (req, res) => {
  const id = Number(req.params.id);
  const entries = readEntries();
  const index = entries.findIndex((e) => e.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "entry not found" });
  }
  const { errors, value } = validateEntry(req.body ?? {}, { partial: true });
  if (errors.length > 0) {
    return res.status(400).json({ error: errors.join("; ") });
  }
  entries[index] = { ...entries[index], ...value, id };
  writeEntries(entries);
  res.json({ entry: entries[index] });
});

// Adjust doneMinutes by a delta, e.g. { "deltaMinutes": 15 } for the +15m button.
app.post("/api/entries/:id/adjust", (req, res) => {
  const id = Number(req.params.id);
  const delta = Number(req.body?.deltaMinutes);
  if (!Number.isFinite(delta)) {
    return res.status(400).json({ error: "deltaMinutes must be a number" });
  }
  const entries = readEntries();
  const index = entries.findIndex((e) => e.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "entry not found" });
  }
  entries[index] = {
    ...entries[index],
    doneMinutes: Math.max(0, entries[index].doneMinutes + Math.round(delta)),
  };
  writeEntries(entries);
  res.json({ entry: entries[index] });
});

app.delete("/api/entries/:id", (req, res) => {
  const id = Number(req.params.id);
  const entries = readEntries();
  const remaining = entries.filter((e) => e.id !== id);
  if (remaining.length === entries.length) {
    return res.status(404).json({ error: "entry not found" });
  }
  writeEntries(remaining);
  res.json({ ok: true });
});

// ---------- serve built frontend (production) ----------

if (fs.existsSync(path.join(distDir, "index.html"))) {
  app.use(express.static(distDir));
  // SPA fallback for any non-API route.
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res
      .status(200)
      .send(
        "Daily Tracker API is running. For the UI, run `npm run dev` " +
          "(http://localhost:5173) or `npm run build` then `npm start`.",
      );
  });
}

app.listen(PORT, () => {
  console.log(`Daily Tracker server listening on http://localhost:${PORT}`);
  console.log(`Data file: ${dataFile}`);
});
