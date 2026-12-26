"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import {
  ApiError,
  fetchAcademicReviewQueue,
  updateAcademicReviewItem,
  type AcademicReviewItem,
  type AcademicReviewQueueData,
} from "@/lib/api";

export function AcademicReviewQueuePanel() {
  const { user, csrfToken, isLoading } = useAuth();
  const [queue, setQueue] = useState<AcademicReviewQueueData | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isLoading || !user || user.role !== "admin") return;
    const controller = new AbortController();
    fetchAcademicReviewQueue({
      status: statusFilter || undefined,
      signal: controller.signal,
    })
      .then((res) => {
        setQueue(res);
        setError(null);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Could not load academic review queue.",
          );
        }
      });
    return () => controller.abort();
  }, [isLoading, user, statusFilter]);

  if (isLoading || !user || user.role !== "admin") return null;

  async function decide(
    item: AcademicReviewItem,
    nextStatus: "needs_review" | "approved" | "rejected",
  ) {
    if (!csrfToken) return;
    setBusyId(item.id);
    setError(null);
    try {
      const updated = await updateAcademicReviewItem(
        item.id,
        {
          review_status: nextStatus,
          reviewer_note: notes[item.id] ?? undefined,
        },
        csrfToken,
      );
      setQueue((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((row) =>
                row.id === updated.id ? updated : row,
              ),
            }
          : prev,
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not update review item.",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      className="section-block"
      aria-labelledby="academic-review-queue-h"
      style={{ marginTop: "2rem" }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "1rem",
          flexWrap: "wrap",
          marginBottom: "0.75rem",
        }}
      >
        <div>
          <p className="eyebrow">Academic Governance · Admin Only</p>
          <h2 id="academic-review-queue-h" className="section-title">
            Academic Review Queue{" "}
            {queue
              ? `(${queue.needs_review_count} pending · ${queue.approved_count} approved)`
              : ""}
          </h2>
        </div>
        <select
          aria-label="Filter academic review status"
          className="workspace-tools-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="needs_review">Needs review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {error && (
        <p className="workspace-tools-error" role="alert">
          {error}
        </p>
      )}
      {!queue ? (
        <p className="muted-note">Loading review queue…</p>
      ) : queue.items.length === 0 ? (
        <p className="muted-note">
          No academic review items match this filter.
        </p>
      ) : (
        <div style={{ display: "grid", gap: "0.75rem" }}>
          {queue.items.map((item) => (
            <article
              key={item.id}
              className="panel-card"
              style={{ padding: "1rem", display: "grid", gap: "0.4rem" }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: "0.5rem",
                  flexWrap: "wrap",
                }}
              >
                <span className="mono">
                  {item.subject_code}
                  {item.unit_number !== null
                    ? ` · Unit ${item.unit_number}`
                    : ""}
                  {" · "}
                  {item.item_code}
                </span>
                <span className="demo-tag">{item.review_status}</span>
              </div>
              <p style={{ margin: 0 }}>{item.current_interpretation}</p>
              <p className="muted-note" style={{ margin: 0 }}>
                <strong>Uncertainty:</strong> {item.reason_for_uncertainty}
              </p>
              <p className="muted-note" style={{ margin: 0 }}>
                <strong>Proposed:</strong> {item.proposed_resolution}
              </p>
              <div
                style={{
                  display: "flex",
                  gap: "0.5rem",
                  flexWrap: "wrap",
                  marginTop: "0.4rem",
                }}
              >
                <input
                  type="text"
                  placeholder="Optional reviewer note"
                  className="workspace-tools-select"
                  style={{ flex: "1 1 220px" }}
                  value={notes[item.id] ?? item.reviewer_note ?? ""}
                  onChange={(e) =>
                    setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                />
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busyId === item.id}
                  onClick={() => decide(item, "approved")}
                >
                  Approve
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={busyId === item.id}
                  onClick={() => decide(item, "rejected")}
                >
                  Reject
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
