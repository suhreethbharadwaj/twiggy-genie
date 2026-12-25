"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/components/AuthProvider";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await register(name, email, password);
      router.push("/profile");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto mt-8 max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-8 shadow-sm">
      <h1 className="text-2xl font-bold text-[var(--ink-primary)]">Create your account</h1>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">
        Next, set your diet and allergen exclusions so Genie keeps every order safe.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="text-xs font-medium text-[var(--ink-muted)]">Full Name</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-[var(--ink-muted)]">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-[var(--ink-muted)]">
            Password (min 8 characters)
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--brand-primary-dark)] disabled:opacity-60"
        >
          {submitting ? "Creating account..." : "Create Account"}
        </button>
      </form>

      <p className="mt-5 text-center text-xs text-[var(--ink-muted)]">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-[var(--brand-primary)] hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
