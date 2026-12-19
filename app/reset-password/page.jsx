"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiBaseUrl } from "../lib/authFetch";

export default function ResetPasswordPage() {
  const [token, setToken] = useState("");
  const [validating, setValidating] = useState(true);
  const [validToken, setValidToken] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const resetToken = new URLSearchParams(window.location.search).get("token");
    if (!resetToken) {
      setValidating(false);
      return;
    }

    setToken(resetToken);
    fetch(`${apiBaseUrl}/api/auth/password-reset/${encodeURIComponent(resetToken)}`)
      .then((response) => {
        setValidToken(response.ok);
        if (!response.ok) {
          setError("This password reset link is invalid or expired.");
        }
      })
      .catch(() => {
        setError("Unable to validate this password reset link. Please try again.");
      })
      .finally(() => setValidating(false));
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(
        `${apiBaseUrl}/api/auth/password-reset/${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        },
      );
      const result = await response.json();

      if (!response.ok) {
        setValidToken(false);
        throw new Error(result.message || "Unable to reset your password.");
      }

      setValidToken(false);
      setMessage(result.message);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to reset your password.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="prompt-page px-5 text-[#4a4a4a]">
      <header className="prompt-header" aria-label="Human Renaissance">H</header>
      <section className="mx-auto flex w-full max-w-[500px] flex-col pt-[176px] sm:pt-[178px]">
        <h1 className="m-0 text-center font-serif text-[46px] font-normal leading-none tracking-[-0.05em]">
          Set a new password
        </h1>
        {validating ? (
          <p className="mt-8 text-center" role="status">Checking your reset link...</p>
        ) : validToken ? (
          <form onSubmit={handleSubmit}>
            <label className="mx-auto mt-10 flex w-full max-w-[430px] items-end font-sans">
              <span className="w-[130px] shrink-0 text-right">New password:</span>
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 outline-none focus:border-[#ff8800] focus:ring-0"
                required
              />
            </label>
            <label className="mx-auto mt-8 flex w-full max-w-[430px] items-end font-sans">
              <span className="w-[130px] shrink-0 text-right">Confirm:</span>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 outline-none focus:border-[#ff8800] focus:ring-0"
                required
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="mx-auto mt-12 block border-0 bg-transparent px-4 py-2 text-[#ff8800] hover:underline disabled:opacity-65"
            >
              {submitting ? "Updating..." : "Update password"}
            </button>
          </form>
        ) : (
          <p className="mt-8 text-center" role="status">
            {message || error || "This password reset link is invalid or expired."}
          </p>
        )}
        {error && validToken && (
          <p className="mt-5 text-center text-[#b42318]" role="alert">{error}</p>
        )}
        {!validating && !validToken && (
          <p className="mt-5 text-center font-serif text-[18px]">
            <Link href="/login" className="underline decoration-[#ff8800] underline-offset-2">
              Back to login
            </Link>
          </p>
        )}
      </section>
    </main>
  );
}
