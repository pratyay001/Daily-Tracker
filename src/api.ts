export interface Entry {
  id: number;
  date: string; // YYYY-MM-DD
  subject: string;
  targetMinutes: number;
  doneMinutes: number;
  note: string;
}

export interface EntryInput {
  date: string;
  subject: string;
  targetMinutes: number;
  doneMinutes: number;
  note: string;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  async listEntries(): Promise<Entry[]> {
    const data = await request<{ entries: Entry[] }>("/api/entries");
    return data.entries;
  },
  async createEntry(input: EntryInput): Promise<Entry> {
    const data = await request<{ entry: Entry }>("/api/entries", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return data.entry;
  },
  async updateEntry(id: number, input: EntryInput): Promise<Entry> {
    const data = await request<{ entry: Entry }>(`/api/entries/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
    return data.entry;
  },
  async adjustEntry(id: number, deltaMinutes: number): Promise<Entry> {
    const data = await request<{ entry: Entry }>(`/api/entries/${id}/adjust`, {
      method: "POST",
      body: JSON.stringify({ deltaMinutes }),
    });
    return data.entry;
  },
  async deleteEntry(id: number): Promise<void> {
    await request<{ ok: boolean }>(`/api/entries/${id}`, { method: "DELETE" });
  },
};
