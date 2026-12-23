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
          Email verification, password recovery, and self-serve account deletion
          are scheduled before public launch.
        </p>
      </section>
    </div>
  );
}
