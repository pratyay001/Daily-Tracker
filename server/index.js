// Daily Tracker API server.
// Storage: MongoDB Atlas when MONGODB_URI is set (shared/synced data),
// otherwise a local JSON file (data/entries.json) — no database to install.
// In production (`npm start`) it also serves the built frontend from ../dist.

import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";

// Load .env if present (Node 20.12+). Real environment variables win.
try {
  process.loadEnvFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".env"),
  );
} catch {
  // No .env file — fine, JSON-file mode or platform env vars.
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, "..");
const dataDir = path.join(rootDir, "data");
const dataFile = path.join(dataDir, "entries.json");
const distDir = path.join(rootDir, "dist");

const PORT = process.env.PORT || 3001;

const app = express();
app.use(express.json());

// ---------- storage helpers ----------

const mongoUri = process.env.MONGODB_URI;
let entriesCollection = null;
let countersCollection = null;

async function initStorage() {
  if (!mongoUri) return "json";
  const client = new MongoClient(mongoUri);
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "daily_tracker");
  entriesCollection = db.collection("entries");
  countersCollection = db.collection("counters");
  await entriesCollection.createIndex({ id: 1 }, { unique: true });
  return "mongodb";
}

function readJsonEntries() {
  try {
    const raw = fs.readFileSync(dataFile, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonEntries(entries) {
  fs.mkdirSync(dataDir, { recursive: true });
  // Write to a temp file then rename, so a crash mid-write can't corrupt data.
  const tmp = `${dataFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(entries, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, dataFile);
}

async function listEntries() {
  if (!entriesCollection) return readJsonEntries();
  const docs = await entriesCollection.find({}).sort({ id: 1 }).toArray();
  return docs.map((doc) => {
    const entry = { ...doc };
    delete entry._id;
    return entry;
  });
}

async function nextId() {
  if (!countersCollection) {
    return (
      readJsonEntries().reduce((max, e) => Math.max(max, e.id || 0), 0) + 1
    );
  }
  const counter = await countersCollection.findOneAndUpdate(
    { _id: "entryId" },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after" },
  );
  return counter.seq;
}

async function createEntry(value) {
  const entry = { id: await nextId(), ...value };
  if (entriesCollection) {
    await entriesCollection.insertOne({ ...entry });
  } else {
    const entries = readJsonEntries();
    entries.push(entry);
    writeJsonEntries(entries);
  }
  return entry;
}

async function updateEntry(id, patch) {
  if (entriesCollection) {
    const updated = await entriesCollection.findOneAndUpdate(
      { id },
      { $set: patch },
      { returnDocument: "after" },
    );
    if (!updated) return null;
    const entry = { ...updated };
    delete entry._id;
    return entry;
  }
  const entries = readJsonEntries();
  const index = entries.findIndex((e) => e.id === id);
  if (index === -1) return null;
  entries[index] = { ...entries[index], ...patch, id };
  writeJsonEntries(entries);
  return entries[index];
}

async function deleteEntry(id) {
  if (entriesCollection) {
    const result = await entriesCollection.deleteOne({ id });
    return result.deletedCount > 0;
  }
  const entries = readJsonEntries();
  const remaining = entries.filter((e) => e.id !== id);
  if (remaining.length === entries.length) return false;
  writeJsonEntries(remaining);
  return true;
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

app.get("/api/entries", async (_req, res) => {
  res.json({ entries: await listEntries() });
});

app.post("/api/entries", async (req, res) => {
  const { errors, value } = validateEntry(req.body ?? {});
  if (errors.length > 0) {
    return res.status(400).json({ error: errors.join("; ") });
  }
  const entry = await createEntry(value);
  res.status(201).json({ entry });
});

app.put("/api/entries/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { errors, value } = validateEntry(req.body ?? {}, { partial: true });
  if (errors.length > 0) {
    return res.status(400).json({ error: errors.join("; ") });
  }
  const entry = await updateEntry(id, value);
  if (!entry) {
    return res.status(404).json({ error: "entry not found" });
  }
  res.json({ entry });
});

// Adjust doneMinutes by a delta, e.g. { "deltaMinutes": 15 } for the +15m button.
app.post("/api/entries/:id/adjust", async (req, res) => {
  const id = Number(req.params.id);
  const delta = Number(req.body?.deltaMinutes);
  if (!Number.isFinite(delta)) {
    return res.status(400).json({ error: "deltaMinutes must be a number" });
  }
  const existing = (await listEntries()).find((e) => e.id === id);
  if (!existing) {
    return res.status(404).json({ error: "entry not found" });
  }
  const entry = await updateEntry(id, {
    doneMinutes: Math.max(0, existing.doneMinutes + Math.round(delta)),
  });
  res.json({ entry });
});

app.delete("/api/entries/:id", async (req, res) => {
  const id = Number(req.params.id);
  const deleted = await deleteEntry(id);
  if (!deleted) {
    return res.status(404).json({ error: "entry not found" });
  }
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

const storageMode = await initStorage();
app.listen(PORT, () => {
  console.log(`Daily Tracker server listening on http://localhost:${PORT}`);
  console.log(
    storageMode === "mongodb"
      ? "Storage: MongoDB Atlas (synced)"
      : `Storage: local JSON file (${dataFile})`,
  );
});
