"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { UserSummary } from "@praxis/contracts";
import { useAuth } from "@/components/AuthProvider";
import {
  ApiError,
  changeAccountPassword,
  logoutAllSessions,
  updateProfileDisplayName,
} from "@/lib/api";

export function AccountPanel({ initialUser }: { initialUser: UserSummary }) {
  const router = useRouter();
  const { user, csrfToken, setSession, clearSession } = useAuth();
  const currentUser = user ?? initialUser;

  const [displayName, setDisplayName] = useState(currentUser.display_name);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  const [sessionBusy, setSessionBusy] = useState(false);

  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyTokenInput, setVerifyTokenInput] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);

  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  async function handleRequestVerification() {
    if (!csrfToken) {
      setVerifyError("Session expired. Please sign in again.");
      return;
    }
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyMessage(null);
    try {
      const res = await fetch("/api/v1/auth/request-verification", {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken, Accept: "application/json" },
        credentials: "same-origin",
      });
      const body = (await res.json()) as {
        message?: string;
        dev_token?: string | null;
        detail?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        setVerifyError(
          body.error?.message ??
            body.detail ??
            `Request failed (HTTP ${res.status}).`,
        );
        return;
      }
      setVerifyMessage(
        body.dev_token
          ? `${body.message ?? "Verification token prepared."} (Dev token populated below.)`
          : (body.message ?? "Verification request accepted."),
      );
      if (body.dev_token) setVerifyTokenInput(body.dev_token);
    } catch {
      setVerifyError("Network error while requesting verification.");
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleConfirmVerification(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyMessage(null);
    try {
      const res = await fetch("/api/v1/auth/verify-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ token: verifyTokenInput.trim() }),
        credentials: "same-origin",
      });
      const body = (await res.json()) as {
        message?: string;
        detail?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        setVerifyError(
          body.error?.message ??
            body.detail ??
            `Verification failed (${res.status}).`,
        );
        return;
      }
      setVerifyTokenInput("");
      setVerifyMessage(body.message ?? "Email verified.");
    } catch {
      setVerifyError("Network error while verifying email.");
    } finally {
      setVerifyBusy(false);
    }
  }

  async function handleExportData() {
    setExportBusy(true);
    setExportError(null);
    try {
      const res = await fetch("/api/v1/auth/me/export", {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        setExportError(`Export failed (HTTP ${res.status}).`);
        return;
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "praxis-personal-data.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setExportError("Network error while exporting data.");
    } finally {
      setExportBusy(false);
    }
  }

  async function handleDeleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csrfToken) {
      setDeleteError("Session expired. Please sign in again.");
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/v1/auth/me", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
          Accept: "application/json",
        },
        body: JSON.stringify({ confirm_password: deletePassword }),
        credentials: "same-origin",
      });
      if (!res.ok) {
        let msg = `Could not delete account (HTTP ${res.status}).`;
        try {
          const body = (await res.json()) as {
            error?: { message?: string };
            detail?: string;
          };
          msg = body.error?.message ?? body.detail ?? msg;
        } catch {
          // keep fallback
        }
        setDeleteError(msg);
        return;
      }
      clearSession();
      router.push("/");
      router.refresh();
    } catch {
      setDeleteError("Network error while deleting account.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleSaveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileError(null);
    setProfileMessage(null);
    if (!csrfToken) {
      setProfileError("Session expired. Please sign in again.");
      return;
    }
    try {
      const updated = await updateProfileDisplayName(
        displayName.trim(),
        csrfToken,
      );
      setSession(updated);
      setProfileMessage("Display name updated.");
      router.refresh();
    } catch (err) {
      setProfileError(
        err instanceof ApiError ? err.message : "Could not update profile.",
      );
    }
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPwError(null);
    setPwMessage(null);
    if (!csrfToken) {
      setPwError("Session expired. Please sign in again.");
      return;
    }
    if (newPassword.length < 12 || newPassword.length > 128) {
      setPwError("New password must be between 12 and 128 characters.");
      return;
    }
    try {
      const updated = await changeAccountPassword(
        { current_password: currentPassword, new_password: newPassword },
        csrfToken,
      );
      setSession(updated);
      setCurrentPassword("");
      setNewPassword("");
      setPwMessage(
        "Password updated. All other sessions have been signed out.",
      );
    } catch (err) {
      setPwError(
        err instanceof ApiError ? err.message : "Could not change password.",
      );
    }
  }

  async function handleLogoutAll() {
    if (!csrfToken) return;
    setSessionBusy(true);
    try {
      await logoutAllSessions(csrfToken);
    } finally {
      clearSession();
      router.push("/login");
      router.refresh();
    }
  }

  return (
    <div className="account-container">
      <section className="page-intro">
        <p className="eyebrow">Account &amp; Security</p>
        <h1 className="page-title">{currentUser.display_name}</h1>
        <p className="hero-copy">
          Signed in as <code className="inline-code">{currentUser.email}</code>{" "}
          ({currentUser.role}
          ).
        </p>
      </section>

      <div className="account-grid">
        <section className="account-section" aria-labelledby="profile-heading">
          <h2 id="profile-heading" className="section-title">
            Profile
          </h2>
          <form className="auth-form" onSubmit={handleSaveProfile}>
            <label className="auth-field">
              <span className="viz-label">Display name</span>
              <input
                type="text"
                className="viz-input"
                maxLength={80}
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </label>
            {profileError && (
              <div className="viz-error" role="alert">
                <span>{profileError}</span>
              </div>
            )}
            {profileMessage && (
              <div className="feedback-box feedback-correct" role="status">
                <span>{profileMessage}</span>
              </div>
            )}
            <button type="submit" className="action-button action-primary">
              Save profile
            </button>
          </form>
        </section>

        <section className="account-section" aria-labelledby="password-heading">
          <h2 id="password-heading" className="section-title">
            Change password
          </h2>
          <form className="auth-form" onSubmit={handleChangePassword}>
            <label className="auth-field">
              <span className="viz-label">Current password</span>
              <input
                type="password"
                autoComplete="current-password"
                className="viz-input"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </label>
            <label className="auth-field">
              <span className="viz-label">
                New password (12–128 characters)
              </span>
              <input
                type="password"
                autoComplete="new-password"
                className="viz-input"
                minLength={12}
                maxLength={128}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            {pwError && (
              <div className="viz-error" role="alert">
                <span>{pwError}</span>
              </div>
            )}
            {pwMessage && (
              <div className="feedback-box feedback-correct" role="status">
                <span>{pwMessage}</span>
              </div>
            )}
            <button type="submit" className="action-button action-primary">
              Update password
            </button>
          </form>
        </section>
      </div>

      <section className="account-section" aria-labelledby="sessions-heading">
        <h2 id="sessions-heading" className="section-title">
          Sessions
        </h2>
        <p className="muted-note">
          Sessions use opaque server-side tokens stored in an HttpOnly cookie.
          Sign out everywhere if you used a shared computer.
        </p>
        <div className="account-actions">
          <button
            type="button"
            className="action-button"
            disabled={sessionBusy}
            onClick={handleLogoutAll}
          >
            {sessionBusy ? "Signing out…" : "Sign out of all devices"}
          </button>
        </div>
        <p className="local-note">
          Use the controls below for email verification, personal data export,
          and self-serve account deletion.
        </p>
      </section>

      <div className="account-grid">
        <section className="account-section" aria-labelledby="verify-heading">
          <h2 id="verify-heading" className="section-title">
            Email verification
          </h2>
          <p className="muted-note">
            Request a single-use verification token (stored only as a SHA-256
            hash). In production deployments without SMTP, delivery requires an
            external mail provider.
          </p>
          <div className="account-actions" style={{ marginBottom: "0.75rem" }}>
            <button
              type="button"
              className="action-button"
              disabled={verifyBusy}
              onClick={handleRequestVerification}
            >
              {verifyBusy ? "Working…" : "Request verification token"}
            </button>
          </div>
          <form className="auth-form" onSubmit={handleConfirmVerification}>
            <label className="auth-field">
              <span className="viz-label">Verification token</span>
              <input
                type="text"
                className="viz-input"
                placeholder="Paste verification token"
                required
                value={verifyTokenInput}
                onChange={(e) => setVerifyTokenInput(e.target.value)}
              />
            </label>
            {verifyError && (
              <div className="viz-error" role="alert">
                <span>{verifyError}</span>
              </div>
            )}
            {verifyMessage && (
              <div className="feedback-box feedback-correct" role="status">
                <span>{verifyMessage}</span>
              </div>
            )}
            <button
              type="submit"
              className="action-button action-primary"
              disabled={verifyBusy}
            >
              Verify email
            </button>
          </form>
        </section>

        <section className="account-section" aria-labelledby="data-heading">
          <h2 id="data-heading" className="section-title">
            Personal data &amp; deletion
          </h2>
          <p className="muted-note">
            Download a JSON copy of your profile, progress, attempts,
            assessments, XP ledger, flashcards, and submissions (never includes
            password hashes or session tokens).
          </p>
          <div className="account-actions" style={{ marginBottom: "1rem" }}>
            <button
              type="button"
              className="action-button"
              disabled={exportBusy}
              onClick={handleExportData}
            >
              {exportBusy ? "Exporting…" : "Export my data (JSON)"}
            </button>
          </div>
          {exportError && (
            <div className="viz-error" role="alert">
              <span>{exportError}</span>
            </div>
          )}
          <form className="auth-form" onSubmit={handleDeleteAccount}>
            <label className="auth-field">
              <span className="viz-label">
                Confirm password to permanently delete account
              </span>
              <input
                type="password"
                autoComplete="current-password"
                className="viz-input"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            </label>
            {deleteError && (
              <div className="viz-error" role="alert">
                <span>{deleteError}</span>
              </div>
            )}
            <button
              type="submit"
              className="action-button"
              disabled={deleteBusy}
            >
              {deleteBusy ? "Deleting…" : "Delete my account"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
