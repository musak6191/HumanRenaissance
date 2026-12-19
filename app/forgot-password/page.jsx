"use client";

import Link from "next/link";
import { useState } from "react";
import { apiBaseUrl } from "../lib/authFetch";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);

    try {
      const response = await fetch(`${apiBaseUrl}/api/auth/password-reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Unable to request a password reset.");
      }

      setMessage(result.message);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to request a password reset.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="prompt-page px-5 text-[#4a4a4a]">
      <header className="prompt-header" aria-label="Human Renaissance">H</header>
      <form
        className="mx-auto flex w-full max-w-[500px] flex-col pt-[176px] sm:pt-[178px]"
        onSubmit={handleSubmit}
      >
        <h1 className="m-0 text-center font-serif text-[46px] font-normal leading-none tracking-[-0.05em]">
          Reset your password
        </h1>
        <p className="mt-8 text-center font-serif text-[18px]">
          Enter your email and we&apos;ll send a reset link if an account exists.
        </p>
        <label className="mx-auto mt-10 flex w-full max-w-[430px] items-end font-sans">
          <span className="w-[90px] shrink-0 text-right">Email:</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 outline-none focus:border-[#ff8800] focus:ring-0"
            required
          />
        </label>
        {message && <p className="mt-5 text-center" role="status">{message}</p>}
        {error && <p className="mt-5 text-center text-[#b42318]" role="alert">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="mx-auto mt-16 border-0 bg-transparent px-4 py-2 text-[#ff8800] hover:underline disabled:opacity-65"
        >
          {submitting ? "Sending..." : "Send reset link"}
        </button>
        <p className="mt-5 text-center font-serif text-[18px]">
          <Link href="/login" className="underline decoration-[#ff8800] underline-offset-2">
            Back to login
          </Link>
        </p>
      </form>
    </main>
  );
}
