import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import type { Entry, EntryInput } from "./api";
import {
  addDays,
  dayOfMonth,
  fmtDayLong,
  fmtDayShort,
  fmtMinutes,
  pct,
  todayKey,
  weekStartKey,
  weekdayLetter,
} from "./study";

const DEFAULT_TARGET_MINUTES = 120;

interface DayTotal {
  date: string;
  done: number;
  target: number;
  subjects: string[];
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

export default function App() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey());
  const [editingId, setEditingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // Add / edit form state
  const [formSubject, setFormSubject] = useState("");
  const [formDate, setFormDate] = useState<string>(todayKey());
  const [formNote, setFormNote] = useState("");
  const [formTarget, setFormTarget] = useState(String(DEFAULT_TARGET_MINUTES));
  const [formDone, setFormDone] = useState("0");

  const studyLogRef = useRef<HTMLElement | null>(null);
  const today = todayKey();

  const reload = useCallback(async () => {
    const list = await api.listEntries();
    setEntries(list);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .listEntries()
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Could not load entries");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Selecting a date also points the add-entry form at that date.
  const selectDate = useCallback(
    (date: string, jump = false) => {
      setSelectedDate(date);
      setFormDate((prev) => (editingId === null ? date : prev));
      if (jump) {
        // Instant jump AFTER the new day renders. No smooth scroll: on iOS a
        // tap during a scroll animation gets swallowed as "stop scrolling",
        // which made date selection need two taps.
        requestAnimationFrame(() => {
          studyLogRef.current?.scrollIntoView({
            behavior: "auto",
            block: "start",
          });
        });
      }
    },
    [editingId],
  );

  const dayEntries = useMemo(
    () =>
      entries
        .filter((e) => e.date === selectedDate)
        .sort((a, b) => b.doneMinutes - a.doneMinutes || a.id - b.id),
    [entries, selectedDate],
  );

  const dayDone = sum(dayEntries.map((e) => e.doneMinutes));
  const dayTarget = sum(dayEntries.map((e) => e.targetMinutes));
  const dayLeft = Math.max(0, dayTarget - dayDone);
  const dayPct = pct(dayDone, dayTarget);

  const dayStatus = useMemo(() => {
    if (dayEntries.length === 0) return { label: "No entries", tone: "muted" };
    if (dayDone >= dayTarget) return { label: "Target met", tone: "good" };
    if (selectedDate > today) return { label: "Planned", tone: "info" };
    if (selectedDate === today) return { label: "In progress", tone: "info" };
    return {
      label: `Short by ${fmtMinutes(dayTarget - dayDone)}`,
      tone: "warn",
    };
  }, [dayEntries.length, dayDone, dayTarget, selectedDate, today]);

  const weekDays = useMemo(() => {
    const start = weekStartKey(selectedDate);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  const totalsByDate = useMemo(() => {
    const map = new Map<string, DayTotal>();
    for (const e of entries) {
      const existing = map.get(e.date);
      if (existing) {
        existing.done += e.doneMinutes;
        existing.target += e.targetMinutes;
        existing.subjects.push(e.subject);
      } else {
        map.set(e.date, {
          date: e.date,
          done: e.doneMinutes,
          target: e.targetMinutes,
          subjects: [e.subject],
        });
      }
    }
    return map;
  }, [entries]);

  const allDays = useMemo(
    () =>
      [...totalsByDate.values()].sort((a, b) =>
        a.date < b.date ? 1 : a.date > b.date ? -1 : 0,
      ),
    [totalsByDate],
  );

  const stats = useMemo(() => {
    const todayEntries = entries.filter((e) => e.date === today);
    const todayDone = sum(todayEntries.map((e) => e.doneMinutes));
    const todayTarget =
      todayEntries.length > 0
        ? sum(todayEntries.map((e) => e.targetMinutes))
        : DEFAULT_TARGET_MINUTES;

    const start = weekStartKey(today);
    const end = addDays(start, 6);
    const weekDone = sum(
      entries
        .filter((e) => e.date >= start && e.date <= end)
        .map((e) => e.doneMinutes),
    );

    const daysMet = [...totalsByDate.values()].filter(
      (d) => d.target > 0 && d.done >= d.target,
    ).length;

    const allTimeDone = sum(entries.map((e) => e.doneMinutes));

    return { todayDone, todayTarget, weekDone, daysMet, allTimeDone };
  }, [entries, today, totalsByDate]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function resetForm(date: string) {
    setEditingId(null);
    setFormSubject("");
    setFormDate(date);
    setFormNote("");
    setFormTarget(String(DEFAULT_TARGET_MINUTES));
    setFormDone("0");
  }

  function startEdit(entry: Entry) {
    setEditingId(entry.id);
    setFormSubject(entry.subject);
    setFormDate(entry.date);
    setFormNote(entry.note);
    setFormTarget(String(entry.targetMinutes));
    setFormDone(String(entry.doneMinutes));
    document
      .getElementById("entry-form")
      ?.scrollIntoView({ behavior: "auto", block: "start" });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const input: EntryInput = {
      date: formDate,
      subject: formSubject.trim(),
      targetMinutes: Math.max(0, Number(formTarget) || 0),
      doneMinutes: Math.max(0, Number(formDone) || 0),
      note: formNote.trim(),
    };
    if (!input.subject) {
      setError("Subject is required");
      return;
    }
    await run(async () => {
      if (editingId !== null) {
        await api.updateEntry(editingId, input);
      } else {
        await api.createEntry(input);
      }
      setSelectedDate(input.date);
      resetForm(input.date);
    });
  }

  async function loadSampleData() {
    const samples: EntryInput[] = [
      {
        date: addDays(today, -2),
        subject: "React-Redux",
        targetMinutes: 60,
        doneMinutes: 60,
        note: "Sample data",
      },
      {
        date: addDays(today, -1),
        subject: "TypeScript",
        targetMinutes: 60,
        doneMinutes: 45,
        note: "Sample data",
      },
      {
        date: addDays(today, -1),
        subject: "SQL",
        targetMinutes: 60,
        doneMinutes: 60,
        note: "Sample data",
      },
      {
        date: today,
        subject: "System design",
        targetMinutes: 120,
        doneMinutes: 30,
        note: "Sample data",
      },
    ];
    await run(async () => {
      for (const sample of samples) {
        await api.createEntry(sample);
      }
      setSelectedDate(today);
      resetForm(today);
    });
  }

  const sampleEntries = entries.filter((e) => e.note === "Sample data");

  async function removeSampleData() {
    if (
      !window.confirm(
        `Remove ${sampleEntries.length} sample ${sampleEntries.length === 1 ? "entry" : "entries"}? Your own entries will be kept.`,
      )
    )
      return;
    await run(async () => {
      for (const entry of sampleEntries) {
        await api.deleteEntry(entry.id);
      }
      setSelectedDate(today);
      resetForm(today);
    });
  }

  async function resetAllData() {
    if (
      !window.confirm(
        "Delete ALL entries and go back to the original empty tracker? This cannot be undone.",
      )
    )
      return;
    await run(async () => {
      for (const entry of entries) {
        await api.deleteEntry(entry.id);
      }
      setSelectedDate(today);
      resetForm(today);
    });
  }

  return (
    <div className="page">
      <header className="header">
        <h1>Daily Tracker</h1>
        <p className="subtitle">Your daily study routine — target vs done.</p>
      </header>

      {error && (
        <div className="error-banner" role="alert">
          {error}
          <button
            type="button"
            className="link-button"
            onClick={() => setError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {sampleEntries.length > 0 && (
        <div className="sample-banner" role="status">
          <span>
            You’re viewing sample data ({sampleEntries.length}{" "}
            {sampleEntries.length === 1 ? "entry" : "entries"}).
          </span>
          <button
            type="button"
            className="primary-button"
            disabled={busy}
            onClick={removeSampleData}
          >
            Remove sample data
          </button>
        </div>
      )}

      <section className="stats" aria-label="Study statistics">
        <div className="stat-card">
          <span className="stat-label">Today</span>
          <span className="stat-value">
            {fmtMinutes(stats.todayDone)} / {fmtMinutes(stats.todayTarget)}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">This week</span>
          <span className="stat-value">{fmtMinutes(stats.weekDone)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Days target met</span>
          <span className="stat-value">{stats.daysMet}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">All-time total</span>
          <span className="stat-value">{fmtMinutes(stats.allTimeDone)}</span>
        </div>
      </section>

      <section className="card" ref={studyLogRef} aria-label="Study log">
        <div className="day-nav">
          <button
            type="button"
            className="nav-button"
            aria-label="Previous day"
            onClick={() => selectDate(addDays(selectedDate, -1))}
          >
            ‹
          </button>
          <div className="day-heading">
            <h2>{fmtDayLong(selectedDate)}</h2>
            {selectedDate === today && (
              <span className="today-badge">Today</span>
            )}
          </div>
          <button
            type="button"
            className="nav-button"
            aria-label="Next day"
            onClick={() => selectDate(addDays(selectedDate, 1))}
          >
            ›
          </button>
        </div>

        <div className="week-strip" role="list" aria-label="Week">
          {weekDays.map((date) => {
            const total = totalsByDate.get(date);
            const width = total
              ? Math.min(100, pct(total.done, total.target))
              : 0;
            return (
              <button
                key={date}
                type="button"
                role="listitem"
                className={`week-day${date === selectedDate ? " selected" : ""}${
                  date === today ? " is-today" : ""
                }`}
                aria-pressed={date === selectedDate}
                aria-label={fmtDayShort(date)}
                onClick={() => selectDate(date)}
              >
                <span className="week-day-letter">{weekdayLetter(date)}</span>
                <span className="week-day-number">{dayOfMonth(date)}</span>
                <span className="mini-bar">
                  <span
                    className="mini-bar-fill"
                    style={{ width: `${width}%` }}
                  />
                </span>
              </button>
            );
          })}
        </div>

        <div className="jump-row">
          <label htmlFor="jump-date">Jump to date</label>
          <input
            id="jump-date"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) selectDate(e.target.value);
            }}
          />
          {selectedDate !== today && (
            <button
              type="button"
              className="link-button"
              onClick={() => selectDate(today)}
            >
              Back to today
            </button>
          )}
        </div>

        {loading ? (
          <p className="muted">Loading entries…</p>
        ) : dayEntries.length === 0 ? (
          <div className="empty-state">
            <p>No study entries for this day yet.</p>
            <p className="muted">
              Add one below — the form is already set to this date.
            </p>
            {entries.length === 0 && (
              <button
                type="button"
                className="primary-button"
                disabled={busy}
                onClick={loadSampleData}
              >
                Load sample data
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="day-summary">
              <div className="day-summary-main">
                <span className="day-summary-numbers">
                  {fmtMinutes(dayDone)} done / {fmtMinutes(dayTarget)} target
                </span>
                <span className={`status-pill tone-${dayStatus.tone}`}>
                  {dayStatus.label}
                </span>
              </div>
              <div className="progress-bar" aria-hidden="true">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.min(100, dayPct)}%` }}
                />
              </div>
              <p className="muted day-summary-detail">
                {dayPct}% · {fmtMinutes(dayLeft)} left · {dayEntries.length}{" "}
                {dayEntries.length === 1 ? "subject" : "subjects"} (subject
                targets add together)
              </p>
            </div>

            <ul className="subject-list">
              {dayEntries.map((entry) => {
                const entryPct = pct(entry.doneMinutes, entry.targetMinutes);
                const entryLeft = Math.max(
                  0,
                  entry.targetMinutes - entry.doneMinutes,
                );
                return (
                  <li key={entry.id} className="subject-card">
                    <div className="subject-top">
                      <span className="subject-name">{entry.subject}</span>
                      <span className="subject-numbers">
                        {fmtMinutes(entry.doneMinutes)} /{" "}
                        {fmtMinutes(entry.targetMinutes)} · {entryPct}%
                      </span>
                    </div>
                    <div className="progress-bar" aria-hidden="true">
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.min(100, entryPct)}%` }}
                      />
                    </div>
                    <div className="subject-bottom">
                      <span className="muted">
                        {entry.doneMinutes >= entry.targetMinutes &&
                        entry.targetMinutes > 0
                          ? "Done"
                          : `${fmtMinutes(entryLeft)} left`}
                        {entry.note ? ` · ${entry.note}` : ""}
                      </span>
                      <span className="subject-actions">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await api.adjustEntry(entry.id, 15);
                            })
                          }
                        >
                          +15m
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => startEdit(entry)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="danger-button"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              await api.deleteEntry(entry.id);
                              if (editingId === entry.id)
                                resetForm(selectedDate);
                            })
                          }
                        >
                          Delete
                        </button>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section className="card" id="entry-form" aria-label="Add or edit entry">
        <h2>{editingId !== null ? "Edit entry" : "Add entry"}</h2>
        <form onSubmit={handleSubmit} className="entry-form">
          <div className="field field-wide">
            <label htmlFor="subject">Subject</label>
            <input
              id="subject"
              type="text"
              value={formSubject}
              onChange={(e) => setFormSubject(e.target.value)}
              placeholder="e.g. React-Redux"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="date">Date</label>
            <input
              id="date"
              type="date"
              value={formDate}
              onChange={(e) => setFormDate(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="note">Note (optional)</label>
            <input
              id="note"
              type="text"
              value={formNote}
              onChange={(e) => setFormNote(e.target.value)}
              placeholder="Optional note"
            />
          </div>
          <div className="field">
            <label htmlFor="target">Target (minutes)</label>
            <input
              id="target"
              type="number"
              min={0}
              step={5}
              value={formTarget}
              onChange={(e) => setFormTarget(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="done">Done (minutes)</label>
            <input
              id="done"
              type="number"
              min={0}
              step={5}
              value={formDone}
              onChange={(e) => setFormDone(e.target.value)}
            />
          </div>
          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={busy}>
              {editingId !== null ? "Save changes" : "Add entry"}
            </button>
            {editingId !== null && (
              <button
                type="button"
                disabled={busy}
                onClick={() => resetForm(selectedDate)}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
        <p className="muted form-hint">
          Tip: subject targets add together. To split a 2-hour day across four
          subjects, set each subject’s target to 30 minutes.
        </p>
      </section>

      <section className="card" aria-label="All days">
        <h2>All days</h2>
        {allDays.length === 0 ? (
          <p className="muted">
            Nothing logged yet. Your days will appear here.
          </p>
        ) : (
          <ul className="all-days-list">
            {allDays.map((day) => (
              <li key={day.date}>
                <button
                  type="button"
                  className={`all-day-row${day.date === selectedDate ? " selected" : ""}`}
                  aria-pressed={day.date === selectedDate}
                  onClick={() => selectDate(day.date, true)}
                >
                  <span className="all-day-main">
                    <span className="all-day-date">
                      {fmtDayShort(day.date)}
                    </span>
                    <span className="all-day-subjects">
                      {day.subjects.join(", ")}
                    </span>
                  </span>
                  <span className="all-day-numbers">
                    {fmtMinutes(day.done)} / {fmtMinutes(day.target)} ·{" "}
                    {pct(day.done, day.target)}%
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="footer muted">
        <p>
          Data is stored locally in <code>data/entries.json</code> on this
          machine.
        </p>
        {entries.length > 0 && (
          <button
            type="button"
            className="danger-button"
            disabled={busy}
            onClick={resetAllData}
          >
            Reset tracker (delete all entries)
          </button>
        )}
      </footer>
    </div>
  );
}
