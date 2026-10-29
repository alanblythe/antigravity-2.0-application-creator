"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

interface ApiMeta {
  app: string;
  environment: string;
  prototype_mode: boolean;
  timestamp: string;
}

interface ApiError {
  code: string;
  message: string;
}

interface ApiResponse<T> {
  data: T | null;
  error: ApiError | null;
  meta: ApiMeta;
}

interface ServiceStatus {
  service: string;
  status: string;
  runtime: string;
  prototype_mode: boolean;
  storage_backend: string;
  item_count: number;
}

interface WorkspaceItem {
  id: string;
  title: string;
  category: string;
  completed: boolean;
  created_at: string;
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "";

export default function DashboardPage() {
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [meta, setMeta] = useState<ApiMeta | null>(null);
  const [items, setItems] = useState<WorkspaceItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState<string>("");
  const [newCategory, setNewCategory] = useState<string>("general");
  const [submitting, setSubmitting] = useState<boolean>(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, itemsRes] = await Promise.all([
        fetch(`${API_BASE}/api/v1/status`, { cache: "no-store" }),
        fetch(`${API_BASE}/api/v1/items`, { cache: "no-store" }),
      ]);
      if (!statusRes.ok || !itemsRes.ok) {
        throw new Error(`Backend responded with HTTP ${statusRes.status}/${itemsRes.status}`);
      }
      const statusPayload: ApiResponse<ServiceStatus> = await statusRes.json();
      const itemsPayload: ApiResponse<WorkspaceItem[]> = await itemsRes.json();
      setStatus(statusPayload.data);
      setMeta(statusPayload.meta);
      setItems(itemsPayload.data ?? []);
      setOfflineError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Backend API unreachable";
      setOfflineError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleCreateItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed, category: newCategory }),
      });
      if (!res.ok) {
        throw new Error(`Failed to create item (HTTP ${res.status})`);
      }
      setNewTitle("");
      await loadDashboard();
    } catch (err) {
      setOfflineError(err instanceof Error ? err.message : "Failed to create item");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleItem(item: WorkspaceItem) {
    try {
      const res = await fetch(`${API_BASE}/api/v1/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ completed: !item.completed }),
      });
      if (res.ok) {
        await loadDashboard();
      }
    } catch {
      setOfflineError("Unable to reach backend API to update item.");
    }
  }

  async function handleDeleteItem(itemId: string) {
    try {
      const res = await fetch(`${API_BASE}/api/v1/items/${itemId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadDashboard();
      }
    } catch {
      setOfflineError("Unable to reach backend API to delete item.");
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <header className="mb-8 flex flex-col gap-4 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            Cloud Run Full-Stack Service
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{{APP_NAME}}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1 text-xs font-medium">
            {offlineError ? "API Offline" : status?.status === "healthy" ? "API Healthy" : "Checking..."}
          </span>
          {status?.prototype_mode && (
            <span className="inline-flex items-center rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
              Prototype Mode ({status.storage_backend})
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-medium transition hover:bg-[var(--muted)]"
          >
            Refresh
          </button>
        </div>
      </header>

      {offlineError && (
        <section
          role="alert"
          className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
        >
          <p className="font-semibold">Backend API not currently reachable ({offlineError})</p>
          <p className="mt-1 text-[var(--muted-foreground)]">
            Start the FastAPI server locally with{" "}
            <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 font-mono text-xs">
              cd backend &amp;&amp; uvicorn main:app --reload --port {{PORT}}
            </code>
            .
          </p>
        </section>
      )}

      <section className="mb-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
          <p className="text-xs font-medium text-[var(--muted-foreground)]">Runtime</p>
          <p className="mt-2 text-lg font-semibold">{status?.runtime ?? "{{RUNTIME}}"}</p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
          <p className="text-xs font-medium text-[var(--muted-foreground)]">Environment</p>
          <p className="mt-2 text-lg font-semibold">{meta?.environment ?? "development"}</p>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs">
          <p className="text-xs font-medium text-[var(--muted-foreground)]">Tracked Items</p>
          <p className="mt-2 text-lg font-semibold">{items.length}</p>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-xs">
        <h2 className="text-lg font-semibold">Workspace Checklist</h2>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          Backed by typed FastAPI JSON envelopes at <code className="font-mono">/api/v1/items</code>.
        </p>

        <form onSubmit={handleCreateItem} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Add a domain requirement or task..."
            aria-label="Item title"
            className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3.5 py-2 text-sm focus:outline-2 focus:outline-[var(--primary)]"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            aria-label="Item category"
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
          >
            <option value="general">general</option>
            <option value="architecture">architecture</option>
            <option value="security">security</option>
            <option value="production">production</option>
          </select>
          <button
            type="submit"
            disabled={submitting || !newTitle.trim()}
            className="rounded-lg bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-[var(--primary-foreground)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Adding..." : "Add Item"}
          </button>
        </form>

        <div className="mt-6 divide-y divide-[var(--border)]">
          {loading ? (
            <p className="py-6 text-sm text-[var(--muted-foreground)]">Loading items...</p>
          ) : items.length === 0 ? (
            <p className="py-6 text-sm text-[var(--muted-foreground)]">
              No items recorded yet. Add one above to test the API envelope.
            </p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-4 py-3.5 text-sm"
              >
                <label className="flex flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => void handleToggleItem(item)}
                    className="h-4 w-4 rounded border-[var(--border)]"
                  />
                  <span
                    className={
                      item.completed ? "line-through text-[var(--muted-foreground)]" : "font-medium"
                    }
                  >
                    {item.title}
                  </span>
                  <span className="rounded bg-[var(--muted)] px-2 py-0.5 text-xs text-[var(--muted-foreground)]">
                    {item.category}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => void handleDeleteItem(item.id)}
                  className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                >
                  Delete
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </main>
  );
}
