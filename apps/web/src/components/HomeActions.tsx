"use client";

import Link from "next/link";
import { useAuth } from "./AuthProvider";

export function HomeActions() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="mt-7 flex flex-wrap gap-3">
        <Link
          href="/chat"
          className="rounded-xl bg-[var(--brand-primary)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--brand-primary-dark)]"
        >
          Start Ordering with Genie
        </Link>
      </div>
    );
  }

  if (user) {
    return (
      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Link
          href="/chat"
          className="rounded-xl bg-[var(--brand-primary)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--brand-primary-dark)]"
        >
          Order with Genie Chat
        </Link>
        <Link
          href="/orders"
          className="rounded-xl border border-[var(--border-subtle)] bg-white px-5 py-3 text-sm font-semibold text-[var(--ink-primary)] transition hover:bg-stone-50"
        >
          My Orders
        </Link>
        <Link
          href="/profile"
          className="rounded-xl border border-[var(--border-subtle)] bg-white px-5 py-3 text-sm font-semibold text-[var(--ink-primary)] transition hover:bg-stone-50"
        >
          Addresses &amp; Profile
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-7 flex flex-wrap gap-3">
      <Link
        href="/chat"
        className="rounded-xl bg-[var(--brand-primary)] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--brand-primary-dark)]"
      >
        Start Ordering with Genie
      </Link>
      <Link
        href="/register"
        className="rounded-xl border border-[var(--border-subtle)] bg-white px-6 py-3 text-sm font-semibold text-[var(--ink-primary)] transition hover:bg-stone-50"
      >
        Create Account
      </Link>
      <Link
        href="/login"
        className="rounded-xl px-4 py-3 text-sm font-medium text-[var(--ink-muted)] transition hover:text-[var(--ink-primary)]"
      >
        Log in →
      </Link>
    </div>
  );
}
