"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { ApiError, loginAccount, registerAccount } from "@/lib/api";
import { safeNextPath } from "@/lib/auth-redirect";

interface AuthFormProps {
  mode: "login" | "register";
  nextPath?: string;
}

export function AuthForm({ mode, nextPath }: AuthFormProps) {
  const router = useRouter();
  const { setSession } = useAuth();
  const isRegister = mode === "register";

  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isRegister && password.length < 12) {
      setError("Password must be at least 12 characters long.");
      return;
    }
    if (password.length > 128) {
      setError("Password must be 128 characters or fewer.");
      return;
    }

    setSubmitting(true);
    try {
      const session = isRegister
        ? await registerAccount({
            email: email.trim(),
            display_name: displayName.trim(),
            password,
          })
        : await loginAccount({
            email: email.trim(),
            password,
          });
      setSession(session);
      const target = safeNextPath(nextPath, "/progress");
      router.push(target);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to reach the authentication service. Please retry.");
      }
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-card">
      <p className="eyebrow">
        {isRegister ? "Student Account" : "Welcome Back"}
      </p>
      <h1 className="auth-title">
        {isRegister ? "Create your PRAXIS account" : "Sign in to PRAXIS"}
      </h1>
      <p className="auth-subtitle">
        {isRegister
          ? "Save your topic completion and practice attempt history securely. Your local demo progress stays separate."
          : "Access your saved B.Tech CSE progress and practice history across sessions."}
      </p>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {isRegister && (
          <label className="auth-field">
            <span className="viz-label">Display name</span>
            <input
              type="text"
              name="display_name"
              autoComplete="name"
              required
              maxLength={80}
              className="viz-input"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ada Lovelace"
            />
          </label>
        )}

        <label className="auth-field">
          <span className="viz-label">Email address</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            maxLength={254}
            className="viz-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.edu"
          />
        </label>

        <label className="auth-field">
          <span className="viz-label">Password</span>
          <input
            type="password"
            name="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            required
            minLength={isRegister ? 12 : 1}
            maxLength={128}
            className="viz-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              isRegister
                ? "12–128 characters (passphrases welcome)"
                : "Enter password"
            }
          />
          {isRegister && (
            <span className="field-hint">
              Use 12–128 characters. Any Unicode passphrase works — no forced
              symbol rules.
            </span>
          )}
        </label>

        {error && (
          <div className="viz-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          className="action-button action-primary auth-submit"
          disabled={submitting}
        >
          {submitting
            ? isRegister
              ? "Creating account…"
              : "Signing in…"
            : isRegister
              ? "Create account"
              : "Sign in"}
        </button>
      </form>

      <div className="auth-footer">
        <p className="muted-note">
          {isRegister ? (
            <>
              Already have an account?{" "}
              <Link
                href={
                  nextPath
                    ? `/login?next=${encodeURIComponent(safeNextPath(nextPath))}`
                    : "/login"
                }
                className="inline-link"
              >
                Sign in
              </Link>
            </>
          ) : (
            <>
              New to PRAXIS?{" "}
              <Link
                href={
                  nextPath
                    ? `/register?next=${encodeURIComponent(safeNextPath(nextPath))}`
                    : "/register"
                }
                className="inline-link"
              >
                Create a student account
              </Link>
            </>
          )}
        </p>
        <p className="muted-note">
          Or keep exploring the{" "}
          <Link href="/learn/topics/binary-search" className="inline-link">
            Binary Search local demo
          </Link>{" "}
          without an account.
        </p>
      </div>
    </div>
  );
}
